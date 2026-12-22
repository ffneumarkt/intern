package admin

import (
	"time"

	"github.com/charmbracelet/log"
	"github.com/pocketbase/dbx"
	"github.com/pocketbase/pocketbase/core"
	"github.com/pocketbase/pocketbase/tools/types"
)

// logMonths is how long an entry of the log is kept. The Datenschutzerklärung and the page name it too.
const logMonths = 3

// ScheduleLogCleanup deletes old log entries every night.
func ScheduleLogCleanup(app core.App, logger *log.Logger) {
	app.Cron().MustAdd("audit-cleanup", "30 2 * * *", func() {
		n, err := DeleteOldLog(app, time.Now())
		if err != nil {
			logger.Error("delete old log entries", "err", err)
			return
		}
		if n > 0 {
			logger.Info("old log entries deleted", "count", n)
		}
	})
}

// DeleteOldLog deletes the entries older than logMonths and says how many. Corrections of uses and checks
// stay: they are part of the inspection record.
func DeleteOldLog(app core.App, now time.Time) (int64, error) {
	cutoff := now.UTC().AddDate(0, -logMonths, 0).Format(types.DefaultDateLayout)
	result, err := app.DB().Delete("admin_audit", dbx.NewExp("created < {:cutoff}", dbx.Params{"cutoff": cutoff})).Execute()
	if err != nil {
		return 0, err
	}
	return result.RowsAffected()
}
