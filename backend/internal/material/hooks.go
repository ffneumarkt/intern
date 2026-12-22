package material

import (
	"database/sql"
	"encoding/json"
	"errors"
	"net/url"
	"slices"
	"strings"
	"time"

	validation "github.com/go-ozzo/ozzo-validation/v4"
	"github.com/pocketbase/dbx"
	"github.com/pocketbase/pocketbase/core"

	"github.com/ffneumarkt/intern/backend/internal/due"
)

// Register binds the record hooks.
func Register(app core.App) {
	app.OnRecordCreateExecute("checks").BindFunc(applyCheckResult)
	app.OnRecordCreateExecute("uses").BindFunc(moveItemAfterUse)
	app.OnRecordCreateExecute("moves").BindFunc(applyMove)
	app.OnRecordCreate("locations", "use_kinds").BindFunc(appendToOrder)
	app.OnRecordDelete("use_kinds").BindFunc(guardLastUseKind)
	app.OnRecordDelete("locations").BindFunc(guardLocationDelete)
	app.OnRecordValidate("check_types").BindFunc(validateCheckType)
	app.OnRecordValidate("categories").BindFunc(validateCategoryVariants)
	app.OnRecordValidate("categories").BindFunc(validateCareSteps)
	app.OnRecordCreate("care").BindFunc(prepareCare)
	app.OnRecordValidate("items").BindFunc(validateItemVariant)
	app.OnRecordValidate("stock_goals").BindFunc(validateStockGoalVariant)
	app.OnRecordUpdateExecute("categories").BindFunc(pruneRemovedCategoryVariants)
	app.OnRecordCreateExecute("check_types").BindFunc(keepOneDefault)
	app.OnRecordUpdateExecute("check_types").BindFunc(keepOneDefault)
	app.OnRecordValidate("uses", "checks", "care").BindFunc(rejectFutureDate)
	app.OnRecordValidate("notification_settings").BindFunc(validateTimings)
	app.OnRecordValidate("notification_preferences").BindFunc(validateQuietTime)
	app.OnRecordValidate("push_subscriptions").BindFunc(validateEndpoint)
	app.OnRecordAuthRequest("users").BindFunc(rejectDeactivated)
	app.OnRecordUpdate("users").BindFunc(endSessionsOnDeactivation)
}

// inTransaction runs the rest of the save and then effects in one transaction.
func inTransaction(e *core.RecordEvent, effects func(tx core.App) error) error {
	orig := e.App
	defer func() { e.App = orig }()
	return orig.RunInTransaction(func(tx core.App) error {
		e.App = tx
		if err := e.Next(); err != nil {
			return err
		}
		return effects(tx)
	})
}

// applyCheckResult keeps a check and its effect on the item together.
func applyCheckResult(e *core.RecordEvent) error {
	return inTransaction(e, func(tx core.App) error {
		item, err := tx.FindRecordById("items", e.Record.GetString("item"))
		if err != nil {
			return err
		}
		changed := false
		if status := StatusAfterCheck(item.GetString("status"), e.Record.GetString("result")); status != item.GetString("status") {
			item.Set("status", status)
			changed = true
		}
		// A check with a location moves the item there; without one it records where the item is.
		if place := e.Record.GetString("location"); place == "" {
			e.Record.Set("location", item.GetString("location"))
			if err := tx.Save(e.Record); err != nil {
				return err
			}
		} else if place != item.GetString("location") {
			item.Set("location", place)
			changed = true
		}
		if !changed {
			return nil
		}
		return tx.Save(item)
	})
}

// StatusAfterCheck is the status of an item after a check with the result, given its status before.
func StatusAfterCheck(status, result string) string {
	switch {
	case result == "defect":
		return "defective"
	case result == "retired":
		return "retired"
	case result == "passed" && status == "defective":
		return "active"
	}
	return status
}

// keepOneDefault clears the previous default of the category when a new one is saved.
func keepOneDefault(e *core.RecordEvent) error {
	if !e.Record.GetBool("is_default") {
		return e.Next()
	}
	return inTransaction(e, func(tx core.App) error {
		defaults, err := tx.FindAllRecords("check_types", dbx.HashExp{"category": e.Record.GetString("category"), "is_default": true})
		if err != nil {
			return err
		}
		for _, other := range defaults {
			if other.Id == e.Record.Id {
				continue
			}
			other.Set("is_default", false)
			if err := tx.Save(other); err != nil {
				return err
			}
		}
		return nil
	})
}

func validateCheckType(e *core.RecordEvent) error {
	if e.Record.GetInt("interval_months") == 0 && !e.Record.GetBool("after_use") {
		return validation.Errors{"interval_months": validation.NewError("validation_trigger_required", "an interval or after use is required")}
	}

	targets, err := e.App.FindRecordsByIds("check_types", e.Record.GetStringSlice("also_satisfies"))
	if err != nil {
		return err
	}
	for _, target := range targets {
		if target.GetString("category") != e.Record.GetString("category") {
			return validation.Errors{"also_satisfies": validation.NewError("validation_other_category", "must be of the same category")}
		}
	}
	return e.Next()
}

// rejectFutureDate catches typos: a passed check dated years ahead would silently mark an item as
// not due, and users cannot correct history.
func rejectFutureDate(e *core.RecordEvent) error {
	if calendarDate(e.Record, "date").After(due.Today()) {
		return validation.Errors{"date": validation.NewError("validation_future_date", "must not be in the future")}
	}
	return e.Next()
}

// rejectDeactivated covers every way to get a token, and answers like a wrong password.
func rejectDeactivated(e *core.RecordAuthRequestEvent) error {
	if e.Record.GetBool("deactivated") {
		return e.BadRequestError("Failed to authenticate.", nil)
	}
	return e.Next()
}

func endSessionsOnDeactivation(e *core.RecordEvent) error {
	if e.Record.GetBool("deactivated") && !e.Record.Original().GetBool("deactivated") {
		e.Record.RefreshTokenKey()
	}
	return e.Next()
}

// maxTimingDays is how far ahead of a due date a notification can be asked for.
const maxTimingDays = 90

// validateTimings accepts a list of distinct whole days from 0 to maxTimingDays, or nothing.
func validateTimings(e *core.RecordEvent) error {
	raw, err := json.Marshal(e.Record.Get("timings"))
	if err != nil {
		return err
	}
	var days []float64
	if err := json.Unmarshal(raw, &days); err != nil {
		return validation.Errors{"timings": validation.NewError("validation_timings", "must be a list of days")}
	}
	seen := map[float64]bool{}
	for _, day := range days {
		if day != float64(int(day)) || day < 0 || day > maxTimingDays || seen[day] {
			return validation.Errors{"timings": validation.NewError("validation_timings", "must be distinct whole days from 0 to 90")}
		}
		seen[day] = true
	}
	return e.Next()
}

// validateQuietTime requires both times as HH:MM, and different from each other.
func validateQuietTime(e *core.RecordEvent) error {
	from, until := e.Record.GetString("quiet_from"), e.Record.GetString("quiet_until")
	if from == "" && until == "" {
		return e.Next()
	}
	_, errFrom := time.Parse("15:04", from)
	_, errUntil := time.Parse("15:04", until)
	if errFrom != nil || len(from) != 5 {
		return validation.Errors{"quiet_from": validation.NewError("validation_quiet_time", "must be a time as HH:MM")}
	}
	if errUntil != nil || len(until) != 5 {
		return validation.Errors{"quiet_until": validation.NewError("validation_quiet_time", "must be a time as HH:MM")}
	}
	if from == until {
		return validation.Errors{"quiet_until": validation.NewError("validation_quiet_time", "must differ from the start")}
	}
	return e.Next()
}

// pushServiceHost is the host of the browsers' push services: Chrome, Edge (Chromium), Samsung, Opera
// and Brave use FCM, Firefox Mozilla's autopush, Safari Apple's and legacy Edge WNS.
func pushServiceHost(host string) bool {
	if host == "fcm.googleapis.com" {
		return true
	}
	for _, suffix := range []string{".push.services.mozilla.com", ".push.apple.com", ".notify.windows.com"} {
		if strings.HasSuffix(host, suffix) {
			return true
		}
	}
	return false
}

// validateEndpoint accepts only HTTPS URLs of a known push service on the default port, so a member cannot
// make the server send requests to internal addresses or any other host.
func validateEndpoint(e *core.RecordEvent) error {
	u, err := url.Parse(e.Record.GetString("endpoint"))
	if err != nil || u.Scheme != "https" || u.User != nil || u.Port() != "" || !pushServiceHost(strings.ToLower(u.Hostname())) {
		return validation.Errors{"endpoint": validation.NewError("validation_endpoint", "must be the https URL of a push service")}
	}
	return e.Next()
}

// moveItemAfterUse puts an item in the default location after a use, and notes it on the use: a used
// mask goes back to the workshop.
func moveItemAfterUse(e *core.RecordEvent) error {
	return inTransaction(e, func(tx core.App) error {
		home, err := tx.FindFirstRecordByData("locations", "is_default", true)
		if err != nil {
			return err
		}
		e.Record.Set("location", home.Id)
		if err := tx.Save(e.Record); err != nil {
			return err
		}
		item, err := tx.FindRecordById("items", e.Record.GetString("item"))
		if err != nil {
			return err
		}
		if item.GetString("location") == home.Id {
			return nil
		}
		item.Set("location", home.Id)
		return tx.Save(item)
	})
}

// applyMove takes the item to the move's destination and notes where it was; a client value for the
// origin is ignored, so the history always says where the item really came from. The item is read,
// checked and moved in one transaction, so two moves at once cannot both start from the same place.
func applyMove(e *core.RecordEvent) error {
	orig := e.App
	defer func() { e.App = orig }()
	return orig.RunInTransaction(func(tx core.App) error {
		e.App = tx
		item, err := tx.FindRecordById("items", e.Record.GetString("item"))
		if err != nil {
			return err
		}
		if item.GetString("status") == "retired" {
			return validation.Errors{"item": validation.NewError("validation_item_retired", "a retired item cannot be moved")}
		}
		to := e.Record.GetString("to_location")
		if to == item.GetString("location") {
			return validation.Errors{"to_location": validation.NewError("validation_same_location", "the item is already there")}
		}
		e.Record.Set("from_location", item.GetString("location"))
		if err := e.Next(); err != nil {
			return err
		}
		item.Set("location", to)
		return tx.Save(item)
	})
}

// validateItemVariant ensures an item's variant is empty or allowed by its category.
func validateItemVariant(e *core.RecordEvent) error {
	variant := e.Record.GetString("variant")
	if variant == "" {
		return e.Next()
	}
	category, err := e.App.FindRecordById("categories", e.Record.GetString("category"))
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return e.Next()
		}
		return err
	}
	if !slices.Contains(category.GetStringSlice("variants"), variant) {
		return validation.Errors{"variant": validation.NewError("validation_invalid_variant", "variant is not allowed for this category")}
	}
	return e.Next()
}

// validateStockGoalVariant ensures a stock goal's variant is configured on its category.
func validateStockGoalVariant(e *core.RecordEvent) error {
	variant := e.Record.GetString("variant")
	category, err := e.App.FindRecordById("categories", e.Record.GetString("category"))
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return e.Next()
		}
		return err
	}
	if variant == "" || !slices.Contains(category.GetStringSlice("variants"), variant) {
		return validation.Errors{"variant": validation.NewError("validation_invalid_variant", "variant is not allowed for this category")}
	}
	return e.Next()
}

// pruneRemovedCategoryVariants deletes dependent stock goals and clears item variants when a category
// drops one or more variants, so no orphaned variant values remain.
func pruneRemovedCategoryVariants(e *core.RecordEvent) error {
	next := e.Record.GetStringSlice("variants")
	// Compare against the persisted category rather than e.Record.Original(), which can be stale when
	// a record instance is saved more than once.
	stored, err := e.App.FindRecordById("categories", e.Record.Id)
	if err != nil {
		return err
	}
	hasRemoved := false
	for _, v := range stored.GetStringSlice("variants") {
		if !slices.Contains(next, v) {
			hasRemoved = true
			break
		}
	}
	if !hasRemoved {
		return e.Next()
	}
	return inTransaction(e, func(tx core.App) error {
		conds := []dbx.Expression{
			dbx.HashExp{"category": e.Record.Id},
			dbx.NewExp("variant != ''"),
		}
		if len(next) > 0 {
			conds = append(conds, dbx.NotIn("variant", toAny(next)...))
		}
		filter := dbx.And(conds...)
		goals, err := tx.FindAllRecords("stock_goals", filter)
		if err != nil {
			return err
		}
		for _, g := range goals {
			if err := tx.Delete(g); err != nil {
				return err
			}
		}
		items, err := tx.FindAllRecords("items", filter)
		if err != nil {
			return err
		}
		for _, item := range items {
			item.Set("variant", "")
			if err := tx.Save(item); err != nil {
				return err
			}
		}
		return nil
	})
}

// guardLocationDelete keeps the default location, and any location that an item, a use, a check or a
// move still refers to, so history never points at nothing.
func guardLocationDelete(e *core.RecordEvent) error {
	if e.Record.GetBool("is_default") {
		return validation.Errors{"is_default": validation.NewError("validation_default_location", "the default location cannot be deleted")}
	}
	references := []struct{ collection, field string }{
		{"items", "location"}, {"uses", "location"}, {"checks", "location"},
		{"moves", "from_location"}, {"moves", "to_location"},
	}
	for _, r := range references {
		n, err := e.App.CountRecords(r.collection, dbx.HashExp{r.field: e.Record.Id})
		if err != nil {
			return err
		}
		if n > 0 {
			return validation.Errors{"location": validation.NewError("validation_location_in_use", "the location is still in use")}
		}
	}
	return e.Next()
}

// guardLastUseKind keeps one kind, since a use cannot be recorded without. One in use stays because the
// uses refer to it.
func guardLastUseKind(e *core.RecordEvent) error {
	n, err := e.App.CountRecords("use_kinds")
	if err != nil {
		return err
	}
	if n <= 1 {
		return validation.Errors{"use_kind": validation.NewError("validation_last_use_kind", "the last kind of use cannot be deleted")}
	}
	return e.Next()
}
