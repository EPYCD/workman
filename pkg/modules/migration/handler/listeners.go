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

package handler

import (
	"encoding/json"
	"errors"
	"fmt"
	"net/http"

	"code.vikunja.io/api/pkg/config"
	"code.vikunja.io/api/pkg/events"
	"code.vikunja.io/api/pkg/log"
	"code.vikunja.io/api/pkg/modules/migration"
	"code.vikunja.io/api/pkg/notifications"
	"code.vikunja.io/api/pkg/user"
	"code.vikunja.io/api/pkg/web"

	"github.com/ThreeDotsLabs/watermill/message"
	"github.com/getsentry/sentry-go"
)

func RegisterListeners() {
	events.RegisterListener((&MigrationRequestedEvent{}).Name(), &MigrationListener{})
}

// Only used for sentry
type migrationFailedError struct {
	MigratorKind  string
	OriginalError error
}

func (m *migrationFailedError) Error() string {
	return fmt.Sprintf("migration from %s failed, original error message was: %s", m.MigratorKind, m.OriginalError.Error())
}

// shouldReportMigrationError filters out failures we cannot fix: a 4xx from the service we migrate from,
// or a domain error that maps to a 4xx, means the user's account, token, url or data is the problem, not
// Vikunja. The user still gets notified, with the actual message instead of the "we have been notified" one.
func shouldReportMigrationError(err error) bool {
	// ErrUpstreamRequestFailed maps to 502 no matter what the upstream said, so it needs its own check.
	var upstreamErr *migration.ErrUpstreamRequestFailed
	if errors.As(err, &upstreamErr) {
		return !upstreamErr.IsClientError()
	}

	var httpErr web.HTTPErrorProcessor
	if errors.As(err, &httpErr) {
		code := httpErr.HTTPError().HTTPCode
		return code < http.StatusBadRequest || code >= http.StatusInternalServerError
	}

	return true
}

// MigrationListener  represents a listener
type MigrationListener struct {
}

// Name defines the name for the MigrationListener listener
func (s *MigrationListener) Name() string {
	return "migration.listener"
}

// Handle is executed when the event MigrationListener listens on is fired
func (s *MigrationListener) Handle(msg *message.Message) (err error) {
	event := &MigrationRequestedEvent{}
	err = json.Unmarshal(msg.Payload, event)
	if err != nil {
		return
	}

	mstr, has := registeredMigrators[event.MigratorKind]
	if !has {
		log.Errorf("[Migration] No migrator registered for kind %s, discarding event", event.MigratorKind)
		return nil
	}
	event.Migrator = mstr()

	// unmarshalling again to make sure the migrator has the correct type now
	err = json.Unmarshal(msg.Payload, event)
	if err != nil {
		return
	}

	ms := event.Migrator.(migration.Migrator)

	m, err := migrateInListener(ms, event)
	if err != nil {
		reportMigrationFailure(event.User, event.MigratorKind, ms, m, err)
	}

	return nil // We do not want the queue to restart this job as we've already handled the error.
}

// reportMigrationFailure must never panic: the queue would retry the message and re-run the whole import.
func reportMigrationFailure(u *user.User, migratorKind string, ms migration.Migrator, m *migration.Status, err error) {
	migrationID := int64(0)
	if m != nil {
		migrationID = m.ID
	}
	// err itself stays for classification, a redacted error loses its type.
	redacted := migration.RedactError(err)
	log.Errorf("[Migration] Migration %d from %s for user %d failed. Error was: %s", migrationID, migratorKind, u.ID, redacted.Error())

	defer func() {
		if r := recover(); r != nil {
			log.Errorf("[Migration] Could not report failure of migration %d for user %d: %v", migrationID, u.ID, r)
		}
	}()

	reportedToUs := config.SentryEnabled.GetBool() && shouldReportMigrationError(err)

	// Sentry and the status go first: neither needs the mail, and both outlive it failing.
	if reportedToUs {
		sentry.CaptureException(&migrationFailedError{
			MigratorKind:  migratorKind,
			OriginalError: redacted,
		})
	}

	// Still need to finish the migration, otherwise restarting will not work
	if m != nil {
		if ferr := migration.FinishMigration(m); ferr != nil {
			log.Errorf("[Migration] Could not finish migration %d for user %d, error was: %s", m.ID, u.ID, ferr.Error())
		}
	}

	var notification notifications.Notification = &MigrationFailedNotification{
		MigratorName: ms.Name(),
		Error:        redacted,
	}
	if reportedToUs {
		notification = &MigrationFailedReportedNotification{MigratorName: ms.Name()}
	}
	if nerr := notifications.Notify(u, notification); nerr != nil {
		log.Errorf("[Migration] Could not send failed migration notification for migration %d to user %d, error was: %s", migrationID, u.ID, nerr.Error())
	}
}

func migrateInListener(ms migration.Migrator, event *MigrationRequestedEvent) (m *migration.Status, err error) {
	if event.MigrationStatusID == 0 {
		// Events queued before claim support must acquire one during an upgrade.
		m, err = migration.ClaimMigration(ms, event.User)
		if err != nil {
			return
		}
	} else {
		m, err = migration.GetMigrationStatusByID(event.MigrationStatusID)
		if err != nil {
			return
		}
		if !m.FinishedAt.IsZero() {
			log.Debugf("[Migration] Skipping stale migration event for status %d of user %d", m.ID, event.User.ID)
			return
		}
	}

	// Convert panics to errors so the caller releases the claim.
	defer func() {
		if r := recover(); r != nil {
			log.Errorf("[Migration] Migration %d from %s for user %d panicked: %v", m.ID, event.MigratorKind, event.User.ID, r)
			err = fmt.Errorf("migration panicked: %v", r)
		}
	}()

	log.Debugf("[Migration] Starting migration %d from %s for user %d", m.ID, event.MigratorKind, event.User.ID)
	err = ms.Migrate(event.User)
	if err != nil {
		return
	}

	err = migration.FinishMigration(m)
	if err != nil {
		log.Errorf("[Migration] Could not finish migration %d for user %d, error was: %s", m.ID, event.User.ID, err.Error())
		return
	}

	err = notifications.Notify(event.User, &MigrationDoneNotification{
		MigratorName: ms.Name(),
	})
	if err != nil {
		log.Errorf("[Migration] Could not sent migration success notification for migration %d to user %d, error was: %s", m.ID, event.User.ID, err.Error())
		return
	}

	log.Debugf("[Migration] Successfully done migration %d from %s for user %d", m.ID, event.MigratorKind, event.User.ID)
	return
}
