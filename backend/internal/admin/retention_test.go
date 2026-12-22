package admin_test

import (
	"testing"
	"time"

	"github.com/pocketbase/pocketbase/core"
	"github.com/pocketbase/pocketbase/tools/types"

	"github.com/ffneumarkt/intern/backend/internal/admin"
	"github.com/ffneumarkt/intern/backend/internal/testenv"
)

func TestOldLogEntriesGoButCorrectionsStay(t *testing.T) {
	app := testenv.New(t)
	w := testenv.Seed(t, app)
	now := time.Date(2026, 12, 22, 3, 0, 0, 0, time.UTC)
	at := func(r *core.Record, created time.Time) *core.Record {
		t.Helper()
		_, err := app.DB().NewQuery("UPDATE " + r.Collection().Name + " SET created = {:at} WHERE id = {:id}").
			Bind(map[string]any{"at": created.Format(types.DefaultDateLayout), "id": r.Id}).Execute()
		if err != nil {
			t.Fatal(err)
		}
		return r
	}
	entry := func(record string) *core.Record {
		return testenv.Create(t, app, "admin_audit", map[string]any{"admin": w.Manage.Id, "action": "view", "collection": "users", "record": record})
	}
	at(entry("old"), time.Date(2026, 9, 22, 2, 59, 59, 0, time.UTC))
	at(entry("young"), time.Date(2026, 9, 22, 3, 0, 0, 0, time.UTC))
	at(testenv.Create(t, app, "corrections", map[string]any{"admin": w.Manage.Id, "action": "edit", "collection": "uses", "record": "x", "item": w.ItemA.Id}),
		time.Date(2020, 1, 1, 0, 0, 0, 0, time.UTC))

	n, err := admin.DeleteOldLog(app, now)
	if err != nil || n != 1 {
		t.Fatalf("deleted %d, %v", n, err)
	}
	if rows := auditRows(t, app); len(rows) != 1 || rows[0].GetString("record") != "young" {
		t.Errorf("left: %v", rows)
	}
	if n, _ := app.CountRecords("corrections"); n != 1 {
		t.Errorf("corrections left: %d", n)
	}
}
