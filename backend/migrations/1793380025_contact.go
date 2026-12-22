package migrations

import (
	"github.com/pocketbase/pocketbase/core"
	m "github.com/pocketbase/pocketbase/migrations"
	"github.com/pocketbase/pocketbase/tools/types"

	"github.com/ffneumarkt/intern/backend/internal/admin"
)

func init() {
	m.Register(addContact, removeContact)
}

// addContact adds the single record with the person the Impressum names. It is public, like the page. A field
// left empty means the value built into the frontend, so nothing changes until someone edits it.
func addContact(app core.App) error {
	contact := core.NewBaseCollection("contact")
	contact.Fields.Add(
		&core.TextField{Name: "name"},
		&core.TextField{Name: "role"},
		&core.EmailField{Name: "email"},
		&core.TextField{Name: "phone"},
	)
	contact.ListRule, contact.ViewRule = types.Pointer(""), types.Pointer("")
	contact.UpdateRule = types.Pointer(holds(admin.Members))
	if err := app.Save(contact); err != nil {
		return err
	}
	return app.Save(core.NewRecord(contact))
}

func removeContact(app core.App) error {
	contact, err := app.FindCollectionByNameOrId("contact")
	if err != nil {
		return err
	}
	return app.Delete(contact)
}
