package main

import (
	"fmt"
	"os"
	"path/filepath"

	"github.com/SherClockHolmes/webpush-go"
	"github.com/charmbracelet/log"
	"github.com/pocketbase/pocketbase"
	"github.com/pocketbase/pocketbase/core"
	"github.com/pocketbase/pocketbase/plugins/migratecmd"
	"github.com/spf13/cobra"

	"github.com/ffneumarkt/intern/backend/internal/admin"
	"github.com/ffneumarkt/intern/backend/internal/apidocs"
	"github.com/ffneumarkt/intern/backend/internal/defaults"
	"github.com/ffneumarkt/intern/backend/internal/due"
	"github.com/ffneumarkt/intern/backend/internal/logging"
	"github.com/ffneumarkt/intern/backend/internal/material"
	"github.com/ffneumarkt/intern/backend/internal/notify"
	"github.com/ffneumarkt/intern/backend/internal/passkey"
	"github.com/ffneumarkt/intern/backend/internal/push"
	"github.com/ffneumarkt/intern/backend/internal/server"
	"github.com/ffneumarkt/intern/backend/internal/snapshot"
	_ "github.com/ffneumarkt/intern/backend/migrations"
	"github.com/ffneumarkt/intern/backend/ui"
)

// registerAPI adds the app's own API routes; apidocs/openapi.json describes every one of them (routes_test.go).
func registerAPI(se *core.ServeEvent, logger *log.Logger, passkeys passkey.Config, keys push.Keys, sender notify.Sender) error {
	server.RegisterVersion(se)
	admin.RegisterRoutes(se, logger)
	material.RegisterRoutes(se, due.Today)
	if err := passkey.Register(se, passkeys, logger); err != nil {
		return err
	}
	push.RegisterRoutes(se, keys, sender, logger)
	return nil
}

func main() {
	logger := logging.New(os.Getenv("LOG_LEVEL"))

	app := pocketbase.New()

	material.Register(app)
	admin.Register(app)

	migratecmd.MustRegister(app, app.RootCmd, migratecmd.Config{
		TemplateLang: migratecmd.TemplateLangGo,
		Automigrate:  false,
	})

	app.RootCmd.AddCommand(vapidCommand())
	app.RootCmd.AddCommand(snapshotCommand(app))
	app.RootCmd.AddCommand(adminCommand(app))
	app.RootCmd.AddCommand(bootstrapCommand(app))

	keys, pushEnabled := push.KeysFromEnv()

	app.OnServe().BindFunc(func(se *core.ServeEvent) error {
		// The migrations have run by now. With APPLY_DEFAULTS=true an empty database gets the station's default setup.
		if defaults.Enabled() {
			summary, applied, err := defaults.ApplyIfEmpty(app)
			if err != nil {
				return err
			}
			if applied {
				logger.Info("default setup applied", "categories", summary.Categories, "checkTypes", summary.CheckTypes, "locations", summary.Locations)
			}
		}
		server.ShieldAdminAPI(se)
		admin.ScheduleLogCleanup(app, logger)
		var sender notify.Sender
		if pushEnabled {
			s := &push.Sender{App: app, Keys: keys, Logger: logger}
			sender = s
			notify.Schedule(&notify.Job{App: app, Sender: s, Logger: logger})
		} else {
			logger.Warn("push is not set up, VAPID keys are missing")
		}
		if err := registerAPI(se, logger, passkey.ConfigFromEnv(), keys, sender); err != nil {
			return err
		}
		apidocs.Register(se, ui.Docs())
		server.RegisterFrontend(se, ui.Dist())
		return se.Next()
	})

	if err := app.Start(); err != nil {
		logger.Fatal("app stopped", "err", err)
	}
}

// vapidCommand prints a new VAPID key pair for the environment. It needs no keys itself.
func vapidCommand() *cobra.Command {
	return &cobra.Command{
		Use:   "vapid",
		Short: "Generate a VAPID key pair for web push",
		RunE: func(cmd *cobra.Command, _ []string) error {
			private, public, err := webpush.GenerateVAPIDKeys()
			if err != nil {
				return err
			}
			fmt.Println("VAPID_PUBLIC_KEY=" + public)
			fmt.Println("VAPID_PRIVATE_KEY=" + private)
			return nil
		},
	}
}

// snapshotCommand writes a gzipped, consistent copy of data.db to stdout for the backup (spec §10).
// Diagnostics go to stderr, so stdout carries only the archive.
func snapshotCommand(app core.App) *cobra.Command {
	return &cobra.Command{
		Use:   "snapshot",
		Short: "Write a gzipped consistent copy of data.db to stdout",
		Args:  cobra.NoArgs,
		RunE: func(cmd *cobra.Command, _ []string) error {
			return snapshot.Write(filepath.Join(app.DataDir(), "data.db"), cmd.OutOrStdout())
		},
	}
}
