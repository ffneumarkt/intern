package server

import (
	"io/fs"
	"strings"

	"github.com/pocketbase/pocketbase/apis"
	"github.com/pocketbase/pocketbase/core"
)

// contentSecurityPolicy limits where the app's scripts may come from and talk to, so an injected script
// cannot run or send the auth token (kept in localStorage) away. 'wasm-unsafe-eval' is for the barcode
// decoder. Images, styles and fonts are left open: default-src would also restrict object-src, and the
// Beförderungspapier opens as a blob: PDF in a new tab, which inherits this policy.
const contentSecurityPolicy = "script-src 'self' 'wasm-unsafe-eval'; connect-src 'self'; worker-src 'self'; " +
	"frame-ancestors 'none'; base-uri 'none'; form-action 'self'"

// RegisterFrontend serves the built frontend at / with index.html as fallback for client-side
// routes. PocketBase's own paths (/api/, /_/) are left to their handlers.
func RegisterFrontend(se *core.ServeEvent, fsys fs.FS) {
	static := apis.Static(fsys, true)
	se.Router.GET("/{path...}", func(e *core.RequestEvent) error {
		p := e.Request.URL.Path
		if strings.HasPrefix(p, "/api/") || strings.HasPrefix(p, "/_/") {
			return e.NotFoundError("", nil)
		}
		e.Response.Header().Set("Content-Security-Policy", contentSecurityPolicy)
		// Browsers ignore it over plain HTTP, so local development is not affected.
		e.Response.Header().Set("Strict-Transport-Security", "max-age=31536000")
		// The setup link is in the address of this page; no request from it may carry the address along.
		if p == "/einrichtung" {
			e.Response.Header().Set("Referrer-Policy", "no-referrer")
		}
		return static(e)
	})
}
