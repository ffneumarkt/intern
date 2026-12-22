package migrations

import (
	"github.com/pocketbase/pocketbase/core"
	m "github.com/pocketbase/pocketbase/migrations"
)

func init() {
	m.Register(RemoveAuditAddresses, keepAuditAddressesRemoved)
}

// RemoveAuditAddresses takes the email addresses out of the log entries about members. They keep that the
// address was set, as newer entries do.
func RemoveAuditAddresses(app core.App) error {
	_, err := app.DB().NewQuery(`UPDATE admin_audit SET summary = json_set(summary, '$.email', json('true'))
		WHERE collection = 'users' AND json_valid(summary) AND json_type(summary, '$.email') = 'text'`).Execute()
	return err
}

// The addresses are gone for good.
func keepAuditAddressesRemoved(core.App) error { return nil }
