package notify

import (
	"fmt"
	"testing"

	"github.com/ffneumarkt/intern/backend/internal/due"
)

func TestBuildMessage(t *testing.T) {
	m := BuildMessage([]MessageItem{
		{ID: "c", Category: "Masken", State: due.StateDueToday},
		{ID: "b", Category: "Masken", State: due.StateOverdue},
		{ID: "a", Category: "Masken", State: due.StateOverdue},
		{ID: "d", Category: "Leitern", State: due.StateDueSoon},
	})
	if m.Title != "Material fällig" {
		t.Errorf("title %q", m.Title)
	}
	if want := "Leitern: 1 bald fällig\nMasken: 2 überfällig, 1 heute fällig"; m.Body != want {
		t.Errorf("body %q, want %q", m.Body, want)
	}
	if want := "/material/faellig?geraete=a,b,c,d"; m.URL != want {
		t.Errorf("url %q, want %q", m.URL, want)
	}
}

func TestBuildMessageTitleFollowsWhatFired(t *testing.T) {
	check := func(s due.State) due.Due { return due.Due{Kind: due.KindCheck, State: s} }
	ready := func(after string, s due.State) due.Due {
		return due.Due{Kind: due.KindCheck, State: s, ReadyAfter: after}
	}
	endOfLife := due.Due{Kind: due.KindEndOfLife, State: due.StateOverdue}
	defect := due.Due{Kind: due.KindDefect, State: due.StateOverdue}
	item := func(fired ...due.Due) MessageItem { return MessageItem{ID: "a", Category: "X", Fired: fired} }

	for _, tc := range []struct {
		name  string
		items []MessageItem
		want  string
	}{
		{"check coming up", []MessageItem{item(check(due.StateDueSoon))}, "Prüfung fällig"},
		{"check due today", []MessageItem{item(check(due.StateDueToday))}, "Prüfung fällig"},
		{"one check overdue", []MessageItem{item(check(due.StateDueSoon)), item(check(due.StateOverdue))}, "Prüfung überfällig"},
		{"dried", []MessageItem{item(ready("Trocknet", due.StateDueToday))}, "Trocknen beendet"},
		{"ready after another step", []MessageItem{item(ready("Zu waschen", due.StateDueToday))}, "Bereit zur Prüfung"},
		{"dried and another check due", []MessageItem{item(ready("Trocknet", due.StateDueToday)), item(check(due.StateDueToday))}, "Prüfung fällig"},
		{"dried a week ago", []MessageItem{item(ready("Trocknet", due.StateOverdue))}, "Prüfung überfällig"},
		{"end of life", []MessageItem{item(endOfLife)}, "Ausscheiden fällig"},
		{"defect", []MessageItem{item(defect)}, "Defekt offen"},
		{"kinds mixed across items", []MessageItem{item(check(due.StateOverdue)), item(defect)}, "Material fällig"},
		{"kinds mixed in one item", []MessageItem{item(defect, check(due.StateDueSoon))}, "Material fällig"},
	} {
		if got := BuildMessage(tc.items).Title; got != tc.want {
			t.Errorf("%s: title %q, want %q", tc.name, got, tc.want)
		}
	}
}

func TestBuildMessageOKCountsAsSoon(t *testing.T) {
	m := BuildMessage([]MessageItem{{ID: "a", Category: "X", State: due.StateOK}})
	if want := "X: 1 bald fällig"; m.Body != want {
		t.Errorf("body %q, want %q", m.Body, want)
	}
}

func TestBuildMessageURLLimit(t *testing.T) {
	items := func(n int) []MessageItem {
		var out []MessageItem
		for i := range n {
			out = append(out, MessageItem{ID: fmt.Sprintf("i%03d", i), Category: "X", State: due.StateOverdue})
		}
		return out
	}
	if got := BuildMessage(items(50)).URL; len(got) <= len("/material/faellig") {
		t.Errorf("50 items lost the filter: %q", got)
	}
	if got := BuildMessage(items(51)).URL; got != "/material/faellig" {
		t.Errorf("51 items: %q", got)
	}
}

func TestBuildMessageCountsToCheckOnItsOwn(t *testing.T) {
	m := BuildMessage([]MessageItem{{ID: "a", Category: "Masken", State: due.StateToCheck}})
	if want := "Masken: 1 zu prüfen"; m.Body != want {
		t.Errorf("body %q, want %q", m.Body, want)
	}
}
