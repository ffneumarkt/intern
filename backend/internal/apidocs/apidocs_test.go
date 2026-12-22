package apidocs_test

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"testing/fstest"

	"github.com/pocketbase/pocketbase/apis"
	"github.com/pocketbase/pocketbase/core"

	"github.com/ffneumarkt/intern/backend/internal/apidocs"
	"github.com/ffneumarkt/intern/backend/internal/testenv"
)

func serve(t *testing.T, path string) *httptest.ResponseRecorder {
	t.Helper()
	app := testenv.New(t)
	pb, err := apis.NewRouter(app)
	if err != nil {
		t.Fatal(err)
	}
	se := &core.ServeEvent{App: app, Router: pb}
	apidocs.Register(se, fstest.MapFS{"swagger-ui-bundle.js": {Data: []byte("bundle")}})
	mux, err := pb.BuildMux()
	if err != nil {
		t.Fatal(err)
	}
	rec := httptest.NewRecorder()
	mux.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, path, nil))
	return rec
}

func TestServesTheDocument(t *testing.T) {
	rec := serve(t, "/api/openapi.json")
	if rec.Code != http.StatusOK || !strings.HasPrefix(rec.Header().Get("Content-Type"), "application/json") {
		t.Fatalf("status %d, type %q", rec.Code, rec.Header().Get("Content-Type"))
	}
	var doc struct {
		OpenAPI string         `json:"openapi"`
		Paths   map[string]any `json:"paths"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &doc); err != nil {
		t.Fatal(err)
	}
	if doc.OpenAPI != "3.1.0" || len(doc.Paths) == 0 {
		t.Errorf("openapi %q with %d paths", doc.OpenAPI, len(doc.Paths))
	}
}

func TestServesTheDocsPageWithItsOwnPolicy(t *testing.T) {
	rec := serve(t, "/api/docs")
	if rec.Code != http.StatusOK || !strings.Contains(rec.Body.String(), `src="/api/docs/init.js"`) {
		t.Fatalf("status %d, body %q", rec.Code, rec.Body.String())
	}
	if csp := rec.Header().Get("Content-Security-Policy"); !strings.Contains(csp, "script-src 'self'") || !strings.Contains(csp, "connect-src 'self'") {
		t.Errorf("CSP %q", csp)
	}
}

func TestServesTheSwaggerFiles(t *testing.T) {
	rec := serve(t, "/api/docs/swagger-ui-bundle.js")
	if rec.Code != http.StatusOK || rec.Body.String() != "bundle" {
		t.Errorf("status %d, body %q", rec.Code, rec.Body.String())
	}
}

func TestTheInitScriptLoadsTheDocument(t *testing.T) {
	rec := serve(t, "/api/docs/init.js")
	if rec.Code != http.StatusOK || !strings.Contains(rec.Body.String(), "/api/openapi.json") {
		t.Errorf("status %d, body %q", rec.Code, rec.Body.String())
	}
}
