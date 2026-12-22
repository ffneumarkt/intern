package admin

import (
	"cmp"
	"encoding/json"
	"net/http"
	"reflect"
	"slices"
	"time"

	"github.com/pocketbase/dbx"
	"github.com/pocketbase/pocketbase/core"
	"github.com/pocketbase/pocketbase/tools/types"
)

// logPageSize is the least number of entries on a page that is not the last one.
const logPageSize = 50

// logEntry is one change as the log shows it: who, when, what, and which fields, but not their values.
// Only the level of a permission comes with its old and new value.
type logEntry struct {
	ID         string   `json:"id"`
	At         string   `json:"at"`
	Admin      string   `json:"admin"`
	Action     string   `json:"action"`
	Collection string   `json:"collection"`
	Target     string   `json:"target"`
	Category   string   `json:"category,omitempty"`
	Area       string   `json:"area,omitempty"`
	From       string   `json:"from,omitempty"`
	To         string   `json:"to,omitempty"`
	Fields     []string `json:"fields"`
}

// changes answers with the admin changes and the corrections, newest first. before is the cursor of the
// previous page.
func (a *api) changes(e *core.RequestEvent) error {
	if !Holds(e.App, e.Auth.Id, Audit) {
		return e.ForbiddenError("", nil)
	}
	before := e.Request.URL.Query().Get("before")
	if before != "" {
		if _, err := time.Parse(types.DefaultDateLayout, before); err != nil {
			return e.BadRequestError("Invalid cursor.", err)
		}
	}
	rows, next, err := logRows(e.App, before)
	if err != nil {
		return err
	}
	names := &nameCache{app: e.App, names: map[string]string{}}
	entries := make([]logEntry, 0, len(rows))
	for _, r := range rows {
		if r.Collection().Name == "corrections" {
			entries = append(entries, correctionEntry(r, names))
		} else {
			entries = append(entries, auditEntry(r, names))
		}
	}
	return e.JSON(http.StatusOK, map[string]any{"entries": entries, "before": next})
}

// logRows reads one page of both collections. Rows of the same instant are never split over two pages,
// since the cursor is a time.
func logRows(app core.App, before string) ([]*core.Record, string, error) {
	var rows []*core.Record
	more := false
	for _, collection := range []string{"admin_audit", "corrections"} {
		filter, params := "", dbx.Params{}
		if before != "" {
			filter, params = "created < {:before}", dbx.Params{"before": before}
		}
		found, err := app.FindRecordsByFilter(collection, filter, "-created,-@rowid", logPageSize+1, 0, params)
		if err != nil {
			return nil, "", err
		}
		if len(found) > logPageSize {
			more = true
			same, err := app.FindRecordsByFilter(collection, "created = {:at}", "-@rowid", 0, 0, dbx.Params{"at": found[logPageSize-1].GetString("created")})
			if err != nil {
				return nil, "", err
			}
			for _, r := range same {
				if !slices.ContainsFunc(found, func(f *core.Record) bool { return f.Id == r.Id }) {
					found = append(found, r)
				}
			}
		}
		rows = append(rows, found...)
	}
	slices.SortStableFunc(rows, func(x, y *core.Record) int {
		return cmp.Compare(y.GetString("created"), x.GetString("created"))
	})
	if len(rows) <= logPageSize {
		return rows, "", nil
	}
	last := rows[logPageSize-1].GetString("created")
	end := logPageSize
	for end < len(rows) && rows[end].GetString("created") == last {
		end++
	}
	if end == len(rows) && !more {
		return rows, "", nil
	}
	return rows[:end], last, nil
}

func auditEntry(r *core.Record, names *nameCache) logEntry {
	entry := logEntry{ID: r.Id, At: r.GetString("created"), Admin: names.of("users", r.GetString("admin")),
		Action: r.GetString("action"), Collection: r.GetString("collection"), Fields: []string{}}
	var summary map[string]any
	_ = json.Unmarshal([]byte(r.GetString("summary")), &summary)
	after, _ := summary["after"].(map[string]any)
	was, _ := summary["before"].(map[string]any)
	text := func(values map[string]any, key string) string {
		value, _ := values[key].(string)
		return value
	}
	if entry.Action == "update" {
		if entry.Collection == "users" {
			for field := range summary {
				entry.Fields = append(entry.Fields, field)
			}
			slices.Sort(entry.Fields)
			if active, ok := summary["deactivated"].(bool); ok {
				entry.To = map[bool]string{true: "deactivated", false: "active"}[active]
			}
		} else {
			entry.Fields = changed(was, after)
		}
	}
	switch entry.Collection {
	case "users":
		entry.Target = names.of("users", r.GetString("record"))
	case "admin_rights":
		entry.Target, entry.Area = names.of("users", text(after, "user")), text(after, "area")
	case "permissions":
		entry.Target, entry.Category = names.of("users", text(after, "user")), names.of("categories", text(after, "category"))
		entry.From = text(was, "level")
		// A deleted row holds the level that was taken away.
		if entry.Action == "delete" {
			entry.From = text(after, "level")
		} else {
			entry.To = text(after, "level")
		}
	case "stock_goals":
		entry.Target = names.of("categories", r.GetString("record"))
	default:
		entry.Target = text(after, "name")
	}
	return entry
}

func correctionEntry(r *core.Record, names *nameCache) logEntry {
	entry := logEntry{ID: r.Id, At: r.GetString("created"), Admin: names.of("users", r.GetString("admin")),
		Action: "update", Collection: r.GetString("collection"), Target: names.of("items", r.GetString("item")), Fields: []string{}}
	if r.GetString("action") == "delete" {
		entry.Action = "delete"
		return entry
	}
	var before, after map[string]any
	_ = json.Unmarshal([]byte(r.GetString("before")), &before)
	_ = json.Unmarshal([]byte(r.GetString("after")), &after)
	entry.Fields = changed(before, after)
	return entry
}

// changed lists the fields whose values differ.
func changed(before, after map[string]any) []string {
	fields := []string{}
	for field, value := range after {
		if field != "updated" && !reflect.DeepEqual(before[field], value) {
			fields = append(fields, field)
		}
	}
	slices.Sort(fields)
	return fields
}

// nameCache looks up the name of a record once; one that is gone has none.
type nameCache struct {
	app   core.App
	names map[string]string
}

func (c *nameCache) of(collection, id string) string {
	key := collection + "/" + id
	if name, ok := c.names[key]; ok {
		return name
	}
	name := ""
	if r, err := c.app.FindRecordById(collection, id); err == nil {
		name = r.GetString("name")
	}
	c.names[key] = name
	return name
}
