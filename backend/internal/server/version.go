package server

import (
	"cmp"
	"net/http"
	"os"

	"github.com/pocketbase/pocketbase/core"
)

// RegisterVersion serves GET /version: the Git commit the image was built from, as plain text, so one can see
// what a server runs. The image sets GIT_COMMIT (see Dockerfile); without it the answer is "unknown".
func RegisterVersion(se *core.ServeEvent) {
	se.Router.GET("/version", func(e *core.RequestEvent) error {
		return e.String(http.StatusOK, cmp.Or(os.Getenv("GIT_COMMIT"), "unknown"))
	})
}
