// Package ui embeds the built frontend; web/ (Vite) builds into ui/dist.
package ui

import (
	"embed"
	"io/fs"
)

//go:embed all:dist
var dist embed.FS

// The Swagger UI files of the API docs, copied here by the web build; kept out of dist so the PWA does not precache them.
//
//go:embed all:docs
var docs embed.FS

// Dist returns the built frontend with dist/ as its root.
func Dist() fs.FS {
	sub, err := fs.Sub(dist, "dist")
	if err != nil {
		panic(err)
	}
	return sub
}

// Docs returns the Swagger UI files with docs/ as its root.
func Docs() fs.FS {
	sub, err := fs.Sub(docs, "docs")
	if err != nil {
		panic(err)
	}
	return sub
}
