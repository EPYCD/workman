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

type teamShare20261215120000 struct {
	TeamID int64 `xorm:"bigint not null"`
}

func (teamShare20261215120000) TableName() string { return "team_projects" }

func deleteOrphanedTeamShares20261215120000(tx *xorm.Engine) error {
	// Workman has no user_invite_link_teams table, so only team shares are cleaned up.
	_, err := tx.Where(builder.NotIn("team_id", builder.Select("id").From("teams"))).Delete(&teamShare20261215120000{})
	return err
}

func init() {
	migrations = append(migrations, &xormigrate.Migration{
		ID:          "20261215120000",
		Description: "Delete team project shares of teams that no longer exist",
		Migrate:     deleteOrphanedTeamShares20261215120000,
		Rollback: func(tx *xorm.Engine) error {
			return nil
		},
	})
}
