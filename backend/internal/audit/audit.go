// Package audit writes the record of who changed the setup of the app.
package audit

import "github.com/pocketbase/pocketbase/core"

// Log saves one row: who did what to which record. The summary must hold nothing secret and no address.
func Log(app core.App, adminID, action, collection, recordID string, summary map[string]any) error {
	audit, err := app.FindCollectionByNameOrId("admin_audit")
	if err != nil {
		return err
	}
	row := core.NewRecord(audit)
	row.Set("admin", adminID)
	row.Set("action", action)
	row.Set("collection", collection)
	row.Set("record", recordID)
	row.Set("summary", summary)
	return app.Save(row)
}
