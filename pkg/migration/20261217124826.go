// Vikunja is a to-do list application to facilitate your life.
// Copyright 2018-present Vikunja and contributors. All rights reserved.
//
// This program is free software: you can redistribute it and/or modify
// it under the terms of the GNU Affero General Public License as published by
// the Free Software Foundation, either version 3 of the License, or
// (at your option) any later version.
//
// This program is distributed in the hope that it will be useful,
// but WITHOUT ANY WARRANTY; without even the implied warranty of
// MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
// GNU Affero General Public License for more details.
//
// You should have received a copy of the GNU Affero General Public License
// along with this program.  If not, see <https://www.gnu.org/licenses/>.

package migration

import (
	"src.techknowlogick.com/xormigrate"
	"xorm.io/builder"
	"xorm.io/xorm"
)

type webhooks20261217124826 struct {
	ID        int64 `xorm:"bigint autoincr not null unique pk"`
	ProjectID int64 `xorm:"bigint"`
	OwnerID   int64 `xorm:"bigint"`
}

func (webhooks20261217124826) TableName() string { return "webhooks" }

type projects20261217124826 struct {
	ID              int64 `xorm:"bigint autoincr not null unique pk"`
	ParentProjectID int64 `xorm:"bigint"`
	OwnerID         int64 `xorm:"bigint"`
}

func (projects20261217124826) TableName() string { return "projects" }

// Upstream joins project_ancestors, which Workman does not have: the chain is walked through parent_project_id instead.
func disableInaccessibleWebhooks(tx *xorm.Engine) error {
	hooks := []*webhooks20261217124826{}
	if err := tx.Where("is_enabled = ? AND project_id > 0", true).Cols("id", "project_id", "owner_id").Find(&hooks); err != nil {
		return err
	}
	if len(hooks) == 0 {
		return nil
	}

	projects := []*projects20261217124826{}
	if err := tx.Cols("id", "parent_project_id", "owner_id").Find(&projects); err != nil {
		return err
	}
	byID := make(map[int64]*projects20261217124826, len(projects))
	for _, p := range projects {
		byID[p.ID] = p
	}

	for _, hook := range hooks {
		chain := []int64{}
		owned := false
		seen := map[int64]bool{}
		for id := hook.ProjectID; id != 0 && !seen[id]; {
			seen[id] = true
			chain = append(chain, id)
			p, ok := byID[id]
			if !ok {
				break
			}
			if p.OwnerID == hook.OwnerID {
				owned = true
			}
			id = p.ParentProjectID
		}
		if owned {
			continue
		}

		admin, err := tx.Table("users").Where(builder.Eq{"id": hook.OwnerID, "is_admin": true}).Exist()
		if err != nil {
			return err
		}
		if admin {
			continue
		}
		shared, err := tx.Table("users_projects").Where(builder.Eq{"user_id": hook.OwnerID}.And(builder.In("project_id", chain))).Exist()
		if err != nil {
			return err
		}
		if shared {
			continue
		}
		viaTeam, err := tx.Table("team_projects").
			Join("INNER", "team_members", "team_members.team_id = team_projects.team_id").
			Where(builder.Eq{"team_members.user_id": hook.OwnerID}.And(builder.In("team_projects.project_id", chain))).
			Exist()
		if err != nil {
			return err
		}
		if viaTeam {
			continue
		}

		if _, err := tx.Table("webhooks").Where(builder.Eq{"id": hook.ID}).Update(map[string]interface{}{"is_enabled": false}); err != nil {
			return err
		}
	}
	return nil
}

func init() {
	migrations = append(migrations, &xormigrate.Migration{
		ID:          "20261217124826",
		Description: "Disable project webhooks whose owners lost access",
		Migrate:     disableInaccessibleWebhooks,
		Rollback: func(tx *xorm.Engine) error {
			return nil
		},
	})
}
