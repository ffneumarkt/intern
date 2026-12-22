package main

import (
	"encoding/json"
	"net/http"
	"reflect"
	"slices"
	"strings"
	"testing"

	"github.com/pocketbase/pocketbase/core"
	"github.com/pocketbase/pocketbase/tools/router"

	"github.com/ffneumarkt/intern/backend/internal/apidocs"
	"github.com/ffneumarkt/intern/backend/internal/logging"
	"github.com/ffneumarkt/intern/backend/internal/passkey"
	"github.com/ffneumarkt/intern/backend/internal/push"
	"github.com/ffneumarkt/intern/backend/internal/testenv"
)

// routes walks a router's groups and lists "METHOD /path" of every route; the router keeps its children
// unexported, so this reads them by reflection.
func routes(group reflect.Value, prefix string, out *[]string) {
	children := group.Elem().FieldByName("children")
	for i := range children.Len() {
		child := children.Index(i).Elem()
		if strings.HasSuffix(child.Type().String(), "RouterGroup[*github.com/pocketbase/pocketbase/core.RequestEvent]") {
			routes(child, prefix+child.Elem().FieldByName("Prefix").String(), out)
			continue
		}
		route := child.Elem()
		*out = append(*out, route.FieldByName("Method").String()+" "+prefix+route.FieldByName("Path").String())
	}
}

func TestTheDocumentDescribesEveryOwnRoute(t *testing.T) {
	app := testenv.New(t)
	r := router.NewRouter(func(w http.ResponseWriter, req *http.Request) (*core.RequestEvent, router.EventCleanupFunc) {
		return new(core.RequestEvent), nil
	})
	se := &core.ServeEvent{App: app, Router: r}
	if err := registerAPI(se, logging.New(""), passkey.Config{RPID: "localhost", Origins: []string{"http://localhost"}}, push.Keys{}, nil); err != nil {
		t.Fatal(err)
	}
	var registered []string
	routes(reflect.ValueOf(r.RouterGroup), "", &registered)

	var doc struct {
		Paths map[string]map[string]any `json:"paths"`
	}
	if err := json.Unmarshal(apidocs.Document(), &doc); err != nil {
		t.Fatal(err)
	}
	var documented []string
	for path, operations := range doc.Paths {
		for method := range operations {
			if method != "parameters" {
				documented = append(documented, strings.ToUpper(method)+" "+path)
			}
		}
	}
	slices.Sort(registered)
	slices.Sort(documented)
	for _, route := range registered {
		if !slices.Contains(documented, route) {
			t.Errorf("%s is not in openapi.json", route)
		}
	}
	for _, route := range documented {
		if !slices.Contains(registered, route) {
			t.Errorf("openapi.json describes %s, which does not exist", route)
		}
	}
}
