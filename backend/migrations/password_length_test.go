package migrations_test

import (
	"strings"
	"testing"

	"github.com/ffneumarkt/intern/backend/internal/testenv"
)

// A member who changes their own password gets the same minimum as through a setup link.
func TestUserPasswordsNeedTenCharacters(t *testing.T) {
	app := testenv.New(t)
	w := testenv.Seed(t, app)
	user, err := app.FindRecordById("users", w.Use.Id)
	if err != nil {
		t.Fatal(err)
	}

	user.SetPassword(strings.Repeat("x", 9))
	if err := app.Save(user); err == nil || !strings.Contains(err.Error(), "password") {
		t.Errorf("9 characters: err %v, want a password error", err)
	}

	user.SetPassword(strings.Repeat("x", 10))
	if err := app.Save(user); err != nil {
		t.Errorf("10 characters: %v", err)
	}
}
