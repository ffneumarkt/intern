package material

import (
	"errors"
	"net/http"

	"github.com/pocketbase/dbx"
	"github.com/pocketbase/pocketbase/core"

	"github.com/ffneumarkt/intern/backend/internal/audit"
)

var errIncompleteOrder = errors.New("the order must name every location once")

// appendLocation puts a new location at the end, whatever position was sent.
func appendLocation(e *core.RecordEvent) error {
	// The migration that creates the default location runs before the one that adds the position.
	if e.Record.Collection().Fields.GetByName("position") == nil {
		return e.Next()
	}
	var last int
	if err := e.App.DB().NewQuery("SELECT COALESCE(MAX(position), 0) FROM locations").Row(&last); err != nil {
		return err
	}
	e.Record.Set("position", last+1)
	return e.Next()
}

// OrderLocations saves the order the locations are shown in; ids must name every location once.
func OrderLocations(app core.App, ids []string) error {
	return app.RunInTransaction(func(tx core.App) error {
		records, err := tx.FindAllRecords("locations")
		if err != nil {
			return err
		}
		position := make(map[string]int, len(ids))
		for i, id := range ids {
			position[id] = i + 1
		}
		if len(ids) != len(records) || len(position) != len(records) {
			return errIncompleteOrder
		}
		for _, r := range records {
			next, ok := position[r.Id]
			if !ok {
				return errIncompleteOrder
			}
			if r.GetInt("position") == next {
				continue
			}
			r.Set("position", next)
			if err := tx.Save(r); err != nil {
				return err
			}
		}
		return nil
	})
}

// putLocationOrder is open to whoever manages a category, like the locations themselves.
func putLocationOrder(e *core.RequestEvent) error {
	manages, err := e.App.CountRecords("permissions", dbx.HashExp{"user": e.Auth.Id, "level": "manage"})
	if err != nil {
		return err
	}
	if manages == 0 {
		return e.ForbiddenError("", nil)
	}
	var body struct {
		IDs []string `json:"ids"`
	}
	if err := decodeBody(e, &body); err != nil {
		return err
	}
	err = e.App.RunInTransaction(func(tx core.App) error {
		if err := OrderLocations(tx, body.IDs); err != nil {
			return err
		}
		return audit.Log(tx, e.Auth.Id, "update", "locations", "order", map[string]any{"before": map[string]any{}, "after": map[string]any{"order": body.IDs}})
	})
	if errors.Is(err, errIncompleteOrder) {
		return e.BadRequestError("The order must name every location once.", err)
	} else if err != nil {
		return err
	}
	return e.NoContent(http.StatusNoContent)
}
