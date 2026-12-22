package migrations

import (
	"github.com/pocketbase/dbx"
	"github.com/pocketbase/pocketbase/core"
	m "github.com/pocketbase/pocketbase/migrations"
	"github.com/pocketbase/pocketbase/tools/types"

	"github.com/ffneumarkt/intern/backend/internal/admin"
)

func init() {
	m.Register(addAuditArea, removeAuditArea)
}

// addAuditArea makes reading the log an area of its own, which nobody holds yet. The log is read through
// GET /api/admin/log, which leaves out the values that changed; the rows themselves are closed.
// Opening the details of a member, the only place with their address, is logged as "view".
func addAuditArea(app core.App) error {
	if err := setAreas(app, []string{admin.Members, admin.Categories, admin.Transport, admin.Corrections, admin.Audit}); err != nil {
		return err
	}
	return setAudit(app, nil, "create", "update", "delete", "view")
}

func removeAuditArea(app core.App) error {
	rows, err := app.FindAllRecords("admin_rights", dbx.HashExp{"area": admin.Audit})
	if err != nil {
		return err
	}
	for _, r := range rows {
		if err := app.Delete(r); err != nil {
			return err
		}
	}
	if err := setAreas(app, []string{admin.Members, admin.Categories, admin.Transport, admin.Corrections}); err != nil {
		return err
	}
	return setAudit(app, types.Pointer(holds(admin.Members)), "create", "update", "delete")
}

func setAreas(app core.App, areas []string) error {
	rights, err := app.FindCollectionByNameOrId("admin_rights")
	if err != nil {
		return err
	}
	rights.Fields.GetByName("area").(*core.SelectField).Values = areas
	return app.Save(rights)
}

func setAudit(app core.App, readers *string, actions ...string) error {
	audit, err := app.FindCollectionByNameOrId("admin_audit")
	if err != nil {
		return err
	}
	audit.ListRule, audit.ViewRule = readers, readers
	audit.Fields.GetByName("action").(*core.SelectField).Values = actions
	return app.Save(audit)
}
