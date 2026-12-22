package admin_test

import (
	"fmt"
	"net/http"
	"net/url"
	"strings"
	"testing"

	"github.com/ffneumarkt/intern/backend/internal/admin"
	"github.com/ffneumarkt/intern/backend/internal/testenv"
)

type logPage struct {
	Entries []struct {
		ID         string   `json:"id"`
		At         string   `json:"at"`
		Admin      string   `json:"admin"`
		Action     string   `json:"action"`
		Collection string   `json:"collection"`
		Target     string   `json:"target"`
		Category   string   `json:"category"`
		Area       string   `json:"area"`
		From       string   `json:"from"`
		To         string   `json:"to"`
		Fields     []string `json:"fields"`
	} `json:"entries"`
	Before string `json:"before"`
}

func TestOnlyAuditHoldersReadTheLog(t *testing.T) {
	e := newRouteEnv(t)
	others := e.admin("others@example.com", admin.Members, admin.Categories, admin.Transport, admin.Corrections)
	for _, c := range []struct {
		name   string
		status int
	}{{"anonymous", http.StatusUnauthorized}, {"other areas", http.StatusForbidden}, {"audit", http.StatusOK}} {
		as := others
		switch c.name {
		case "anonymous":
			as = nil
		case "audit":
			as = e.admin("audit@example.com", admin.Audit)
		}
		if rec := e.do(as, http.MethodGet, "/api/admin/log", "", nil); rec.Code != c.status {
			t.Errorf("%s: %d, want %d", c.name, rec.Code, c.status)
		}
	}
	// The raw rows hold more than the log shows, so no one reads them through the collection API.
	testenv.Create(t, e.app, "admin_audit", map[string]any{"admin": others.Id, "action": "create", "collection": "categories", "record": "x"})
	if rec := e.do(others, http.MethodGet, "/api/collections/admin_audit/records", "", nil); rec.Code != http.StatusForbidden {
		t.Errorf("admin_audit through the collection API: %d", rec.Code)
	}
}

func TestLogNamesWhatChangedButNoAddress(t *testing.T) {
	e := newRouteEnv(t)
	w := testenv.Seed(t, e.app)
	boss := e.admin("boss@example.com", admin.Members, admin.Corrections)
	boss.Set("name", "Die Chefin")
	if err := e.app.Save(boss); err != nil {
		t.Fatal(err)
	}
	reader := e.admin("audit@example.com", admin.Audit)

	var made struct{ ID string }
	e.do(boss, http.MethodPost, "/api/admin/members", `{"name":"Neu","email":"neu@example.com"}`, &made)
	e.do(boss, http.MethodPatch, "/api/admin/members/"+made.ID, `{"email":"anders@example.com"}`, nil)
	e.do(boss, http.MethodPost, "/api/collections/admin_rights/records", fmt.Sprintf(`{"user":%q,"area":"transport"}`, made.ID), nil)
	var permission struct{ ID string }
	e.do(boss, http.MethodPost, "/api/collections/permissions/records", fmt.Sprintf(`{"user":%q,"category":%q,"level":"use"}`, made.ID, w.CategoryA.Id), &permission)
	e.do(boss, http.MethodPatch, "/api/collections/permissions/records/"+permission.ID, `{"level":"check"}`, nil)
	use := testenv.Create(t, e.app, "uses", map[string]any{"item": w.ItemA.Id, "date": "2026-10-01", "kind": "operation", "created_by": w.Use.Id, "note": "geheim"})
	e.do(boss, http.MethodPatch, "/api/admin/uses/"+use.Id, `{"note":"neu"}`, nil)

	var page logPage
	rec := e.do(reader, http.MethodGet, "/api/admin/log", "", &page)
	if strings.Contains(rec.Body.String(), "@") || strings.Contains(rec.Body.String(), "geheim") {
		t.Errorf("the log shows an address or a note: %s", rec.Body)
	}
	category := w.CategoryA.GetString("name")
	want := []string{
		"update uses " + w.ItemA.GetString("name") + " [note]  > ",
		"update permissions Neu [level] " + category + " use>check ",
		"create permissions Neu [] " + category + " >use ",
		"create admin_rights Neu []  > transport",
		"update users Neu [email]  > ",
		"create users Neu []  > ",
	}
	if len(page.Entries) != len(want) {
		t.Fatalf("entries: %+v", page.Entries)
	}
	for i, x := range page.Entries {
		got := fmt.Sprintf("%s %s %s %v %s %s>%s %s", x.Action, x.Collection, x.Target, x.Fields, x.Category, x.From, x.To, x.Area)
		if strings.Join(strings.Fields(got), " ") != strings.Join(strings.Fields(want[i]), " ") {
			t.Errorf("entry %d = %q, want %q", i, got, want[i])
		}
		if x.Admin != "Die Chefin" || x.At == "" {
			t.Errorf("entry %d by %q at %q", i, x.Admin, x.At)
		}
	}
}

func TestMemberRowsKeepNoAddress(t *testing.T) {
	e := newRouteEnv(t)
	boss := e.admin("boss@example.com", admin.Members)
	var made struct{ ID string }
	e.do(boss, http.MethodPost, "/api/admin/members", `{"name":"Neu","email":"neu@example.com"}`, &made)
	e.do(boss, http.MethodPatch, "/api/admin/members/"+made.ID, `{"email":"anders@example.com"}`, nil)
	for _, r := range auditRows(t, e.app) {
		if strings.Contains(r.GetString("summary"), "@") {
			t.Errorf("the row keeps an address: %s", r.GetString("summary"))
		}
	}
}

func TestSetupOfTheMaterialIsLogged(t *testing.T) {
	e := newRouteEnv(t)
	w := testenv.Seed(t, e.app)
	e.do(w.Manage, http.MethodPost, "/api/collections/locations/records", `{"name":"RLF"}`, nil)
	e.do(w.Manage, http.MethodPatch, "/api/collections/check_types/records/"+w.CheckTypeA.Id, `{"interval_months":7}`, nil)
	var page logPage
	e.do(e.admin("audit@example.com", admin.Audit), http.MethodGet, "/api/admin/log", "", &page)
	if len(page.Entries) != 2 || page.Entries[1].Target != "RLF" || page.Entries[0].Target != w.CheckTypeA.GetString("name") ||
		fmt.Sprint(page.Entries[0].Fields) != "[interval_months]" {
		t.Errorf("entries: %+v", page.Entries)
	}
}

func TestLogComesInPagesWithoutGaps(t *testing.T) {
	e := newRouteEnv(t)
	boss := e.admin("boss@example.com", admin.Members)
	reader := e.admin("audit@example.com", admin.Audit)
	const rows = 130
	for i := range rows {
		testenv.Create(t, e.app, "admin_audit", map[string]any{"admin": boss.Id, "action": "create", "collection": "categories", "record": fmt.Sprint(i)})
	}
	seen := map[string]bool{}
	before := ""
	for pages := 0; ; pages++ {
		if pages > 10 {
			t.Fatal("the pages do not end")
		}
		var page logPage
		e.do(reader, http.MethodGet, "/api/admin/log?before="+url.QueryEscape(before), "", &page)
		for _, x := range page.Entries {
			if seen[x.ID] {
				t.Fatalf("%s came twice", x.ID)
			}
			seen[x.ID] = true
		}
		if before = page.Before; before == "" {
			break
		}
	}
	if len(seen) != rows {
		t.Errorf("saw %d of %d", len(seen), rows)
	}
	if rec := e.do(reader, http.MethodGet, "/api/admin/log?before=x", "", nil); rec.Code != http.StatusBadRequest {
		t.Errorf("a bad cursor: %d", rec.Code)
	}
}
