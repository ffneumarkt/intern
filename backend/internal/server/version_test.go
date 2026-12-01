package server

import (
	"testing"

	"github.com/pocketbase/pocketbase/core"
	"github.com/pocketbase/pocketbase/tests"
)

// The frontend's catch-all is registered too: it must not answer /version with the app shell.
func TestVersion(t *testing.T) {
	for _, c := range []struct{ name, commit, want string }{
		{"the commit of the build", "0123abc", "0123abc"},
		{"a build without a commit", "", "unknown"},
	} {
		t.Run(c.name, func(t *testing.T) {
			t.Setenv("GIT_COMMIT", c.commit)
			s := frontendScenario(c.name, "/version", 200)
			s.BeforeTestFunc = func(_ testing.TB, _ *tests.TestApp, e *core.ServeEvent) {
				RegisterVersion(e)
				RegisterFrontend(e, testDist)
			}
			s.ExpectedContent = []string{c.want}
			s.NotExpectedContent = []string{"app shell"}
			s.Test(t)
		})
	}
}
