# Material views Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fällig, Zeitplan and Bestand become three equal views of the Material tab, Bestand is organised by vehicle,
and items can be moved between locations with a history entry.

**Architecture:** A new `moves` collection with a create hook moves the item (backend). In the web app,
`material/stock.ts` counts only valid items and pivots per vehicle; `/material` redirects by level to one of three
view pages that share a sticky switcher; a vehicle detail page and the item page move items through `moveItem`.

**Tech Stack:** Go + PocketBase migrations/hooks, React + react-router, vitest (jsdom), Playwright.

**Spec:** `docs/superpowers/specs/2026-12-22-material-views-design.md`

## Global Constraints

- UI text German only, in `web/src/content`; code and comments English.
- Lists via `components/ui/list`, shared pieces from `components/ui.tsx`, styles in `theme/ui.css` with tokens.
- Confirm dialogs via `useDialogs`, tests press them with `alertButton`.
- Data pages load with `useResource`.
- Go tests that use `internal/testenv` live in external `_test` packages. Logging via `internal/logging`.
- TDD: failing test first.
- Valid item = status not `retired`, not `defective`, `dueState !== 'overdue'`.

## Review Focus

- An item without a location on a vehicle detail: not listed under any vehicle; counted in „Ohne Standort“. Test in Task 2.
- Moving the last valid mask off a vehicle with goals: the vehicle then shows a gap (data reload). Test in Task 6.
- A `use` user without permission in a category must not see move buttons for it (server refuses). Test in Task 6.
- Old notification link `/material?geraete=a,b` still filters. Test in Task 4.
- Vehicle detail for a location id that does not exist: shows the „nicht gefunden“ empty text, no crash. Test in Task 6.

---

### Task 1: `moves` collection, rules and hook

**Files:**
- Create: `backend/migrations/1793380017_moves.go`, `backend/migrations/moves_rules_test.go`
- Modify: `backend/internal/material/hooks.go`, `backend/internal/material/locations_test.go`

**Interfaces:**
- Produces: collection `moves` {`item` (ownedBy items), `from_location` (optional relation locations),
  `to_location` (reference locations), `moved_by` (reference users), `created`}.

- [ ] Rules test (`TestMoveRules`): `use` in A creates a move of ItemA (`moved_by` = self) → 200; another category → 400;
  `moved_by` another user → 400; `none` → 400; retired item → 400; list by `use` sees own category's move, not B's;
  PATCH and DELETE → 404/403.
- [ ] Hook tests in `locations_test.go`: after a move the item's location is `to_location` and the move's
  `from_location` is the old location, even if the client sent another `from_location`; a move to the current location
  → 400; deleting a location referenced by a move (from or to) → 400.
- [ ] Run `cd backend && go test ./...` → fail.
- [ ] Migration: create the collection, rules `list/view = canSee("item.category")` equivalent (copy the expression
  used for `uses`), `create = anyLevel("item.category") && @request.body.moved_by = @request.auth.id && item.status != "retired"`,
  no update/delete rule (nil = superuser only).
- [ ] Hook `moveItem` on `OnRecordCreateExecute("moves")` with `inTransaction`: sets `from_location`, refuses
  same location with `validation.Errors{"to_location": ...}` before `e.Next()`, saves the item.
  `guardLocationDelete` also counts `moves` by `from_location` and `to_location`.
- [ ] Tests pass; commit.

### Task 2: Stock counting and per-vehicle pivot

**Files:** Modify `web/src/material/stock.ts`, `web/src/material/stock.test.ts`, `web/src/components/StockEvaluation.tsx` (if it reads renamed fields).

**Interfaces:**
- `VariantStock` gains `unusable: number` (overdue or defective non-retired items at the location with that variant);
  `actual` = valid only. `LocationStock` gains `unusable: number` (sum incl. no-variant items).
- `isValid(item: Item): boolean`, `isUnusable(item: Item): boolean` exported.
- `interface VehicleCategory { category: Category; stock: LocationStock }`,
  `interface VehicleStock { location: Location; categories: VehicleCategory[]; missing: number; unusable: number; hasGoals: boolean }`
- `stockByLocation(categories, items, locations, goals): { vehicles: VehicleStock[]; unplaced: number }` — every `hasStock`
  category, vehicles = non-default locations plus the default one if it has a goal, non-default by name then default;
  `unplaced` = non-retired stock-category items without a location.
- `available(categoryId, variant, locationId, evaluation: StockEvaluation, items): Item[]` — valid items of that
  category and variant at other locations: default location first, then locations whose row for the variant has
  `excess > 0`, at most `excess` items from such a location.

- [ ] Tests: overdue active item does not count to `actual`, counts to `unusable`; defective counts to `unusable`;
  dueSoon counts as valid; `stockByLocation` ordering, `missing`/`unusable` sums, default location excluded without goals,
  `unplaced`; `available` order and excess cap.
- [ ] Implement, `npm --prefix web run test -- stock` passes, commit.

### Task 3: API `moveItem` and history

**Files:** Modify `web/src/api/material.ts`, `web/src/test/fakeMaterial.ts`, `web/src/pages/ItemPage.tsx`, `web/src/content/*` (copy).

**Interfaces:**
- `moveItem(itemId: string, toLocationId: string): Promise<void>` (creates a `moves` record with `moved_by`).
- `HistoryEntry.kind` becomes `'use' | 'check' | 'move'`; a move entry: title „Umgelagert: RLF → AS-Werkstatt“,
  detail = mover name. Date = `created` date.
- Fake: `calls.moves: {itemId, toLocationId}[]`, `failing.move`, updates `data.items` location, unshifts a history entry.
- Item page: move entries never link to a correction.

- [ ] Test (pages.test.tsx): a history move entry renders and has no correction link for a `corrections` holder.
- [ ] Implement; tests pass; commit.

### Task 4: Routes, start redirect, switcher, Fällig and Zeitplan pages

**Files:**
- Create: `web/src/pages/MaterialStart.tsx`, `web/src/pages/DuePage.tsx`, `web/src/pages/TimelinePage.tsx`, `web/src/components/MaterialViews.tsx`
- Delete: `web/src/pages/DueListPage.tsx`
- Modify: `web/src/routes.ts`, `web/src/App.tsx`, `web/src/pages/CategoryPage.tsx` (back), `web/src/pages/pages.test.tsx`, `web/src/App.test.tsx`, `web/src/theme/ui.css`, content.

**Interfaces:**
- `paths.materialDue = '/material/faellig'`, `paths.materialTimeline = '/material/zeitplan'`, `paths.materialStock = '/material/bestand'`,
  `paths.vehicleStock(id = ':locationId') = '/material/bestand/' + id`; `paths.dueListOf(ids)` → `/material/faellig?geraete=…`.
- `MaterialViews({ active: 'due' | 'timeline' | 'stock', dueCount?: number, stockCount?: number })` — sticky `Segment`
  of three links (navigate with `replace`), counts as badges.
- `MaterialStart`: `canAnywhere('check')` → `materialDue`, else `materialStock`; keeps `location.search`.

- [ ] Tests: `/material` as `check` lands on Fällig, as `use` on Bestand; `/material?geraete=m01` lands on Fällig filtered;
  switcher shows the overdue+due-today count; Zeitplan reachable via switcher; existing due-list tests move to
  `paths.materialDue` and lose stock-chart / category-list assertions.
- [ ] Implement (DuePage = today's due branch of DueListPage + the "im RLF" hint for overdue items at a non-default
  location in `ItemRow`; TimelinePage = the timeline branch). Roots in `App.tsx` include the three views.
- [ ] `make test` passes; commit.

### Task 5: Bestand view

**Files:** Create `web/src/pages/StockPage.tsx`; modify `App.tsx`, `theme/ui.css`, content, tests.

- [ ] Tests: one card per vehicle in order; warning box when an unusable item is on a vehicle and it wins over „fehlen“;
  „N fehlen“; „Vollständig“; card links to `vehicleStock`; „Ohne Standort“ card only with unplaced items;
  Kategorien list; empty state with admin link for `manage`; „Verwendung erfassen“ card only for `use`-only users;
  switcher Bestand count = vehicles with `missing > 0 || unusable > 0`.
- [ ] Implement; tests pass; commit.

### Task 6: Vehicle detail with moves

**Files:** Create `web/src/pages/VehicleStockPage.tsx`; modify `App.tsx`, content, `theme/ui.css`, tests.

- [ ] Tests: lists items on the vehicle with name and state, unusable first; „In Werkstatt“ asks and calls
  `moveItem(id, defaultId)`, then the item is gone from the list; „Fehlt: 2 × 5-Punkt“; „Verfügbar“ lists valid items
  from the workshop; „Ins Fahrzeug“ asks and moves; failed move shows an alert; buttons only where
  `can(categoryId, 'use')`; unknown location id shows the not-found text; back leads to Bestand.
- [ ] Implement; tests pass; commit.

### Task 7: „Umlagern“ on the item page

**Files:** Modify `web/src/pages/ItemPage.tsx`, content, tests.

- [ ] Tests: `use` user sees „Umlagern“, picks RLF, confirms, `calls.moves` has it; not shown for retired items or
  without permission.
- [ ] Implement with `SelectField` + confirm; commit.

### Task 8: E2E, seed and docs

**Files:** Create `web/e2e/stock.spec.ts`; modify affected e2e specs (`/material` paths), `backend/internal/devseed/devseed.go`
(an overdue mask on RLF so the warning is visible), `docs/superpowers/STATUS.md`, `docs/superpowers/specs/2026-11-25-locations-design.md`.

- [ ] E2E: overdue mask on a vehicle → Bestand shows the warning → vehicle → „In Werkstatt“ → warning gone, history
  shows „Umgelagert“; a `?geraete=` link opens Fällig.
- [ ] `make test` and `npm --prefix web run e2e -- --project=chromium --project=firefox` pass; commit; open PR.
