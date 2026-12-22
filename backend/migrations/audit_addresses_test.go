package migrations_test

import (
	"strings"
	"testing"

	"github.com/ffneumarkt/intern/backend/internal/testenv"
	"github.com/ffneumarkt/intern/backend/migrations"
)

func TestOldLogEntriesLoseTheAddress(t *testing.T) {
	app := testenv.New(t)
	user := testenv.User(t, app, "m@example.com", "M")
	row := func(collection string, summary map[string]any) string {
		return testenv.Create(t, app, "admin_audit", map[string]any{"admin": user.Id, "action": "update", "collection": collection, "record": "x", "summary": summary}).Id
	}
	withAddress := row("users", map[string]any{"name": "Neu", "email": "neu@example.com"})
	without := row("users", map[string]any{"deactivated": true})
	other := row("categories", map[string]any{"after": map[string]any{"name": "Masken"}})
	if err := migrations.RemoveAuditAddresses(app); err != nil {
		t.Fatal(err)
	}
	summary := func(id string) string {
		r, err := app.FindRecordById("admin_audit", id)
		if err != nil {
			t.Fatal(err)
		}
		return r.GetString("summary")
	}
	if got := summary(withAddress); strings.Contains(got, "@") || !strings.Contains(got, `"email":true`) || !strings.Contains(got, `"name":"Neu"`) {
		t.Errorf("with an address: %s", got)
	}
	if got := summary(without); got != `{"deactivated":true}` {
		t.Errorf("without: %s", got)
	}
	if got := summary(other); got != `{"after":{"name":"Masken"}}` {
		t.Errorf("other: %s", got)
	}
}
