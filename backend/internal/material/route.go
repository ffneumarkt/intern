package material

import (
	"cmp"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"slices"
	"time"

	validation "github.com/go-ozzo/ozzo-validation/v4"
	"github.com/pocketbase/dbx"
	"github.com/pocketbase/pocketbase/apis"
	"github.com/pocketbase/pocketbase/core"

	"github.com/ffneumarkt/intern/backend/internal/audit"
	"github.com/ffneumarkt/intern/backend/internal/due"
)

const dateFormat = "2006-01-02"

type dueJSON struct {
	Kind        due.Kind  `json:"kind"`
	CheckTypeID string    `json:"checkTypeId,omitempty"`
	Date        string    `json:"date"`
	State       due.State `json:"state"`
}

type itemJSON struct {
	ID             string    `json:"id"`
	CategoryID     string    `json:"categoryId"`
	Name           string    `json:"name"`
	Variant        string    `json:"variant,omitempty"`
	Serial         string    `json:"serial,omitempty"`
	Barcode        string    `json:"barcode,omitempty"`
	ManufacturedOn string    `json:"manufacturedOn,omitempty"`
	Status         string    `json:"status"`
	Note           string    `json:"note,omitempty"`
	LocationID     string    `json:"locationId,omitempty"`
	State          due.State `json:"state"`
	Dues           []dueJSON `json:"dues"`
	Care           *careJSON `json:"care,omitempty"`
}

// careJSON is the care step an item waits on; until is set for a wait.
type careJSON struct {
	ID    string `json:"id"`
	Label string `json:"label"`
	Done  string `json:"done,omitempty"`
	Until string `json:"until,omitempty"`
}

// RegisterRoutes adds material API routes:
// - GET /api/material/due: items with computed due dates for categories the current user may see
// - PUT /api/material/categories/{id}/goals: atomic replacement of stock goals for a category
// - PUT /api/material/locations/order, /api/material/use-kinds/order: the order they are shown in
func RegisterRoutes(se *core.ServeEvent, today func() time.Time) {
	se.Router.GET("/api/material/due", func(e *core.RequestEvent) error {
		categoryIDs, err := PermittedCategories(e.App, e.Auth.Id)
		if err != nil {
			return err
		}
		if only := e.Request.URL.Query().Get("category"); only != "" {
			if !slices.Contains(categoryIDs, only) {
				return e.ForbiddenError("", nil)
			}
			categoryIDs = []string{only}
		}

		items, err := loadItems(e.App, categoryIDs, today())
		if err != nil {
			return err
		}
		return e.JSON(http.StatusOK, map[string]any{"items": items})
	}).Bind(apis.RequireAuth("users"))

	se.Router.PUT("/api/material/categories/{id}/goals", putCategoryGoals).Bind(apis.RequireAuth("users"))
	se.Router.PUT("/api/material/locations/order", putOrder("locations")).Bind(apis.RequireAuth("users"))
	se.Router.PUT("/api/material/use-kinds/order", putOrder("use_kinds")).Bind(apis.RequireAuth("users"))
}

type goalEntry struct {
	LocationID string `json:"locationId"`
	Variant    string `json:"variant"`
	Target     int    `json:"target"`
}

type goalKey struct {
	locationID string
	variant    string
}

func canManageCategory(app core.App, userID, categoryID string) (bool, error) {
	n, err := app.CountRecords("permissions", dbx.HashExp{
		"user":     userID,
		"category": categoryID,
		"level":    "manage",
	})
	return n > 0, err
}

func decodeBody(e *core.RequestEvent, dst any) error {
	decoder := json.NewDecoder(http.MaxBytesReader(e.Response, e.Request.Body, 1<<14))
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(dst); err != nil {
		return e.BadRequestError("Invalid request.", err)
	}
	var trailing any
	if err := decoder.Decode(&trailing); !errors.Is(err, io.EOF) {
		return e.BadRequestError("Invalid request.", nil)
	}
	return nil
}

// putCategoryGoals replaces all stock goals of a category inside one transaction so a partial save
// can never leave inconsistent targets behind.
func putCategoryGoals(e *core.RequestEvent) error {
	categoryID := e.Request.PathValue("id")
	allowed, err := canManageCategory(e.App, e.Auth.Id, categoryID)
	if err != nil {
		return err
	}
	if !allowed {
		return e.ForbiddenError("", nil)
	}
	var body struct {
		Goals *[]goalEntry `json:"goals"`
	}
	if err := decodeBody(e, &body); err != nil {
		return err
	}
	if body.Goals == nil {
		return e.BadRequestError("Missing goals list.", nil)
	}

	desired := make(map[goalKey]int, len(*body.Goals))
	seen := make(map[goalKey]bool, len(*body.Goals))
	for _, entry := range *body.Goals {
		if entry.Target < 0 {
			return e.BadRequestError("Target must not be negative.", nil)
		}
		key := goalKey{locationID: entry.LocationID, variant: entry.Variant}
		if seen[key] {
			return e.BadRequestError("Duplicate location and variant in goals.", nil)
		}
		seen[key] = true
		if entry.Target > 0 {
			desired[key] = entry.Target
		}
	}

	var validationErr error
	err = e.App.RunInTransaction(func(tx core.App) error {
		collection, err := tx.FindCollectionByNameOrId("stock_goals")
		if err != nil {
			return err
		}
		existingList, err := tx.FindAllRecords("stock_goals", dbx.HashExp{"category": categoryID})
		if err != nil {
			return err
		}
		existing := make(map[goalKey]*core.Record, len(existingList))
		for _, rec := range existingList {
			existing[goalKey{locationID: rec.GetString("location"), variant: rec.GetString("variant")}] = rec
		}

		for key, rec := range existing {
			if _, keep := desired[key]; !keep {
				if err := tx.Delete(rec); err != nil {
					return err
				}
			}
		}

		for key, target := range desired {
			if rec, ok := existing[key]; ok {
				if rec.GetInt("target") == target {
					continue
				}
				rec.Set("target", target)
				if err := tx.Save(rec); err != nil {
					if isValidationError(err) {
						validationErr = err
					}
					return err
				}
				continue
			}
			rec := core.NewRecord(collection)
			rec.Set("category", categoryID)
			rec.Set("location", key.locationID)
			rec.Set("variant", key.variant)
			rec.Set("target", target)
			if err := tx.Save(rec); err != nil {
				if isValidationError(err) {
					validationErr = err
				}
				return err
			}
		}
		return audit.Log(tx, e.Auth.Id, "update", "stock_goals", categoryID, map[string]any{"after": map[string]any{"goals": *body.Goals}})
	})
	if validationErr != nil {
		return e.BadRequestError("Invalid stock goal.", validationErr)
	}
	if err != nil {
		return err
	}
	return e.NoContent(http.StatusNoContent)
}

func isValidationError(err error) bool {
	var ve validation.Errors
	return errors.As(err, &ve)
}

func loadItems(app core.App, categoryIDs []string, today time.Time) ([]itemJSON, error) {
	loaded, err := LoadDues(app, categoryIDs, today)
	if err != nil {
		return nil, err
	}
	result := make([]itemJSON, 0, len(loaded))
	for _, l := range loaded {
		result = append(result, toItemJSON(l.Record, l.Result))
	}
	slices.SortFunc(result, func(a, b itemJSON) int { return cmp.Compare(a.Name, b.Name) })
	return result, nil
}

func toItemJSON(r *core.Record, computed due.Result) itemJSON {
	dues := make([]dueJSON, 0, len(computed.Dues))
	for _, d := range computed.Dues {
		dues = append(dues, dueJSON{Kind: d.Kind, CheckTypeID: d.CheckTypeID, Date: d.Date.Format(dateFormat), State: d.State})
	}
	item := itemJSON{
		ID:         r.Id,
		CategoryID: r.GetString("category"),
		Name:       r.GetString("name"),
		Variant:    r.GetString("variant"),
		Serial:     r.GetString("serial"),
		Barcode:    r.GetString("barcode"),
		Status:     r.GetString("status"),
		Note:       r.GetString("note"),
		LocationID: r.GetString("location"),
		State:      computed.State,
		Dues:       dues,
	}
	if c := computed.Care; c != nil {
		item.Care = &careJSON{ID: c.Step.ID, Label: c.Step.Label, Done: c.Step.Done}
		if !c.Until.IsZero() {
			item.Care.Until = c.Until.Format(dateFormat)
		}
	}
	if manufactured := calendarDate(r, "manufactured_on"); !manufactured.IsZero() {
		item.ManufacturedOn = manufactured.Format(dateFormat)
	}
	return item
}
