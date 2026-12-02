package migrations

import (
	"github.com/pocketbase/pocketbase/core"
	m "github.com/pocketbase/pocketbase/migrations"
)

func init() {
	m.Register(raisePasswordLength, restorePasswordLength)
}

const (
	// minPasswordLength matches the setup link (internal/admin), so a member cannot pick a shorter password
	// later. It is checked only when a password changes; existing passwords keep working.
	minPasswordLength     = 10
	pocketBasePasswordMin = 8
)

func setPasswordMin(app core.App, minLength int) error {
	users, err := app.FindCollectionByNameOrId("users")
	if err != nil {
		return err
	}
	users.Fields.GetByName("password").(*core.PasswordField).Min = minLength
	return app.Save(users)
}

func raisePasswordLength(app core.App) error { return setPasswordMin(app, minPasswordLength) }

func restorePasswordLength(app core.App) error { return setPasswordMin(app, pocketBasePasswordMin) }
