// Package apidocs serves the OpenAPI document of the app's own routes and a Swagger UI page for it, an entry
// point for people and agents who work with the API. Both are behind the admin shield (local requests only).
package apidocs

import (
	_ "embed"
	"io/fs"
	"net/http"

	"github.com/pocketbase/pocketbase/apis"
	"github.com/pocketbase/pocketbase/core"
)

//go:embed openapi.json
var document []byte

//go:embed docs.html
var page []byte

//go:embed init.js
var initScript []byte

// The docs page runs only its own files: the Swagger UI bundle and the init script, both from /api/docs/.
const pagePolicy = "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; " +
	"frame-ancestors 'none'; base-uri 'none'; form-action 'none'"

// Document is the OpenAPI document (JSON).
func Document() []byte { return document }

// Register serves GET /api/openapi.json, GET /api/docs and the Swagger UI files from assets at /api/docs/*.
func Register(se *core.ServeEvent, assets fs.FS) {
	se.Router.GET("/api/openapi.json", func(e *core.RequestEvent) error {
		return e.Blob(http.StatusOK, "application/json", document)
	})
	se.Router.GET("/api/docs", func(e *core.RequestEvent) error {
		e.Response.Header().Set("Content-Security-Policy", pagePolicy)
		return e.HTML(http.StatusOK, string(page))
	})
	se.Router.GET("/api/docs/init.js", func(e *core.RequestEvent) error {
		return e.Blob(http.StatusOK, "text/javascript", initScript)
	})
	static := apis.Static(assets, false)
	se.Router.GET("/api/docs/{path...}", func(e *core.RequestEvent) error {
		e.Response.Header().Set("Content-Security-Policy", pagePolicy)
		return static(e)
	})
}
