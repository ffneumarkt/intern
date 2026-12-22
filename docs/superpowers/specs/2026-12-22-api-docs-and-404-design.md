# API docs and 404 page: design

## 404 page

An unknown address showed an empty page: the server answers every non-API path with `index.html` and the router had
no route for it. A catch-all route (`path="*"`) renders `NotFoundPage`: title „Seite nicht gefunden“, a hint, and
a button to the start page. The tab bar stays. No login needed.

## OpenAPI document and docs UI

Purpose: other agents (and people) start from a description of the app's own API instead of reading the code.

- `backend/internal/apidocs/openapi.json`, hand-written OpenAPI 3.1, embedded in the binary. It describes the app's
  own routes: `/api/material/*`, `/api/admin/*`, `/api/setup/*`, `/api/push/*`, `/api/passkey/*`, `/version`. The
  PocketBase collection API (items, uses, checks, moves, …) stays out: the dashboard describes it, and the document
  says so and points to the collection names.
- `GET /api/openapi.json` serves it; `GET /api/docs` serves a Swagger UI page that loads it. The Swagger UI files
  (`swagger-ui-dist`, no dependencies) are copied by the Vite build into `backend/ui/docs/` (embedded, not in
  `ui/dist`, so the PWA does not precache 2 MB) and served at `/api/docs/*`.
- Both are behind the admin shield: answered only for local requests or with `ADMIN_API_ALLOW=true`, like `/_/`.
- The docs page sends its own CSP: scripts and styles from `'self'` only, `connect-src 'self'`.
- A Go test registers the app's routes as `main` does and fails when a custom route is missing from the document or
  the document names a route that does not exist.

## Testing

Vitest: the 404 page for an unknown address and its button. Go: the shield blocks the two paths remotely and lets
them through locally; the handlers answer with the document and the page; the route coverage test.
