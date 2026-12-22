package notify

import (
	"fmt"
	"slices"
	"strings"

	"github.com/ffneumarkt/intern/backend/internal/due"
)

// maxFilterIDs is the most items a link filters by; beyond it the link shows the whole list.
const maxFilterIDs = 50

// MessageItem is one item in a message, with its most urgent state.
type MessageItem struct {
	ID       string
	Category string // category name
	State    due.State
	Fired    []due.Due // the dues that trigger this message; none for an item that is only summed up
}

// Message is what a user receives. URL is relative to the origin.
type Message struct {
	Title string `json:"title"`
	Body  string `json:"body"`
	URL   string `json:"url"`
}

// dryingLabel is the default wait step of masks; its end gets a title of its own.
const dryingLabel = "Trocknet"

// readyTitle names the end of the care steps when that alone triggered the message, else "".
func readyTitle(items []MessageItem) string {
	title := ""
	for _, it := range items {
		for _, d := range it.Fired {
			if d.ReadyAfter == "" || d.State == due.StateOverdue {
				return ""
			}
			if d.ReadyAfter != dryingLabel {
				title = "Bereit zur Prüfung"
			} else if title == "" {
				title = "Trocknen beendet"
			}
		}
	}
	return title
}

// title names what triggered the message, or stays general when different kinds did.
func title(items []MessageItem) string {
	if ready := readyTitle(items); ready != "" {
		return ready
	}
	var kinds []due.Kind
	overdue := false
	for _, it := range items {
		for _, d := range it.Fired {
			kinds = append(kinds, d.Kind)
			overdue = overdue || d.State == due.StateOverdue
		}
	}
	slices.Sort(kinds)
	kinds = slices.Compact(kinds)
	if len(kinds) == 1 {
		switch kinds[0] {
		case due.KindCheck:
			if overdue {
				return "Prüfung überfällig"
			}
			return "Prüfung fällig"
		case due.KindEndOfLife:
			return "Ausscheiden fällig"
		case due.KindDefect:
			return "Defekt offen"
		}
	}
	return "Material fällig"
}

// BuildMessage groups items by category, with the states in a fixed order.
func BuildMessage(items []MessageItem) Message {
	counts := map[string]*[4]int{}
	var ids []string
	for _, it := range items {
		c := counts[it.Category]
		if c == nil {
			c = &[4]int{}
			counts[it.Category] = c
		}
		switch it.State {
		case due.StateOverdue:
			c[0]++
		case due.StateDueToday:
			c[1]++
		case due.StateToCheck:
			c[2]++
		default:
			c[3]++
		}
		ids = append(ids, it.ID)
	}

	names := make([]string, 0, len(counts))
	for name := range counts {
		names = append(names, name)
	}
	slices.Sort(names)

	labels := [4]string{"überfällig", "heute fällig", "zu prüfen", "bald fällig"}
	lines := make([]string, 0, len(names))
	for _, name := range names {
		var parts []string
		for i, n := range counts[name] {
			if n > 0 {
				parts = append(parts, fmt.Sprintf("%d %s", n, labels[i]))
			}
		}
		lines = append(lines, name+": "+strings.Join(parts, ", "))
	}

	url := "/material/faellig"
	if len(ids) > 0 && len(ids) <= maxFilterIDs {
		slices.Sort(ids)
		url += "?geraete=" + strings.Join(ids, ",")
	}
	return Message{Title: title(items), Body: strings.Join(lines, "\n"), URL: url}
}
