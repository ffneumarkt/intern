# Material views: Fällig, Zeitplan, Bestand: design

The Material tab is the core of the platform. Today `/material` mixes the due list, the timeline (a second
segment), stock charts and the category list, and the full stock evaluation hides behind a segment on each category
page. This design gives **Fällig**, **Zeitplan** and **Bestand** equal, prominent views of their own, organises
Bestand by vehicle, and adds **moving** an item between locations, so a gap or an unusable mask on a vehicle can be
fixed where it is seen.

Extends `2026-11-25-locations-design.md`, which left moving an item without a use or check out of scope; it is in
scope now. Extends §8 (screens) of `2026-10-29-intern-platform-design.md`.

## Users

- **Gerätewarte** (`check` or `manage` in at least one category) maintain the material: what is due, what is
  missing.
- **Normal users** (only `use`, including the shared station account) mostly record uses and want to see whether
  their vehicle is complete.

## Navigation

- Three addresses, each its own page (state and loading start fresh on entry):
  - `paths.materialDue` = `/material/faellig`
  - `paths.materialTimeline` = `/material/zeitplan`
  - `paths.materialStock` = `/material/bestand`
  - `paths.vehicleStock(id)` = `/material/bestand/:locationId` (the vehicle detail)
- `/material` (`paths.dueList` today) only redirects, with `replace`: a Gerätewart to Fällig, a `use`-only user to
  Bestand. Its query is kept, so a delivered notification link `/material?geraete=…` opens Fällig with the filter.
  `paths.dueListOf` points to `/material/faellig?geraete=…` from now on.
- A **switcher** directly under the page header, sticky while scrolling: „Fällig · Zeitplan · Bestand“, the same
  order for everyone. Fällig shows the number of overdue and due-today items, Bestand the number of vehicles with a
  gap or an unusable item; Zeitplan has no count. Switching navigates with `replace`, so Back leaves the tab.
- The three views are tab roots (no slide animation). Tapping the Material tab again goes to `/material`, i.e. the
  start view. The tab covers every `/material/*` address, as today.
- The scan action stays in the header of all three views. For a `use`-only user, Bestand starts with a large
  „Verwendung erfassen“ card leading to `paths.recordUse`.
- The category page's back leads to Bestand. Other addresses (categories, items, record use, record check,
  Verwalten, corrections) stay as they are.

## Counting stock

`material/stock.ts`, `evaluateStock`:

- An item is **valid** when it is not retired, not defective and not overdue. Due soon and due today count as valid
  (the item may still be used today).
- **Ist** counts only valid items; **fehlen** = Soll − Ist (at least 0).
- New per location and variant: **unusable**, the overdue and defective items at that location. An unusable item on
  a vehicle counts as missing *and* raises the warning „nicht einsatzbereit im Fahrzeug“, which outranks a plain
  gap: someone could take it on an operation.
- Items with no variant and items without a location are still reported separately, as today.
- `stockByLocation(categories, items, locations, goals)` pivots the per-category evaluations into
  vehicle → categories → variants, for every category `hasStock` covers. Vehicles are all non-default locations
  plus the default location when it has a goal (`vehicleLocations`), in a stable order: vehicles by name, then the
  default location.

## Bestand view (`/material/bestand`)

- One card per vehicle. Header: name and status, in this order of precedence:
  1. Warning box „N überfällig/defekt im Fahrzeug – nicht verwenden“ (red, red card edge).
  2. „N fehlen“ (red).
  3. „Vollständig“ (green).
  4. „Kein Soll“ (grey) when items are there but no goal is set.
- Body: per category a block with one line per variant: bar (the look of today's `StockChart`), „Ist / Soll“,
  „−N“ in red for a gap, „+N“ muted for excess, „N defekt“ / „N überfällig“ as notes.
- The whole card opens the vehicle detail.
- At the end a card „Ohne Standort / ohne Variante“, only when such items exist.
- Then the „Kategorien“ list (links to the category pages), moved here from the due list.
- Empty state when no category has stock configured; users with `manage` get a link to the category admin.

## Vehicle detail (`/material/bestand/:locationId`)

One section per stock category with:

- „Im Fahrzeug“ and „Verfügbar“ have one list per Ausführung; every item shows its next due date.
  „Verfügbar“ is ordered by it, the nearest first.
- **Im Fahrzeug**: every non-retired item at the location with its name (code, e.g. N28), variant and state.
  Unusable ones first, marked red, with the button **„In Werkstatt“** (moves to the default location).
- **Fehlt**: „2 × 5-Punkt“ per variant with a gap.
- **Verfügbar**: valid items of a missing variant at the default location and on other vehicles
  with excess for that variant. Items another vehicle needs to reach its own Soll are not offered. Button
  **„Ins Fahrzeug“**.
- Every move asks first through `useDialogs` („N28 von AS-Werkstatt nach RLF verschieben?“), then the page
  reloads its data. A failed move shows the error with `ErrorText` (`role="alert"`).
- A tap on an item opens its item page.

## Moving items

### Data

- New collection `moves`: `item` (→ items, required, cascade delete), `from_location` (→ locations, optional),
  `to_location` (→ locations, required), `moved_by` (→ users), `created` (autodate).
- Rules: create with `use` or higher in the item's category; list and view like `uses`; no update, no delete.
- A location that a move refers to cannot be deleted (same guard as for uses and checks).

### Hook (server side)

On create, in one transaction:

- `moved_by` is the authenticated user; `from_location` is set from the item's current location (a client value is
  ignored).
- Refused: a retired item, a move to the location the item is already at.
- The item's location becomes `to_location`.

### Screens

- The item history shows „Umgelagert: RLF → AS-Werkstatt · date · name“, among uses and checks by date.
- The item page gets an action **„Umlagern“** (for every user with `use` in the category, not for retired items): a
  `SelectField` of all locations except the current one, then the same confirm dialog.
- `api/material.ts` gets `moveItem(itemId, toLocationId)`; `test/fakeMaterial.ts` mirrors it.

## Fällig (`/material/faellig`)

Today's due list without the stock charts and the category list: category chips, the groups Überfällig / Heute
fällig / Bald fällig with the check button, „Alles in Ordnung“, and the notification filter (`?geraete=`,
„Alle anzeigen“, Demnächst). New: an overdue item on a vehicle (non-default location) shows a red location hint in
its row („im RLF“).

## Zeitplan (`/material/zeitplan`)

Only for members who may check in some category; others do not see the switch and are sent to Bestand.

Today's timeline with the due-kind chips and „Mehr anzeigen“, unchanged.

## Code layout

- `DueListPage` splits into `DuePage`, `TimelinePage`, `StockPage`, `VehicleStockPage`; `MaterialStart` is the
  redirect; `components/MaterialViews.tsx` is the switcher with counts.
- `StockChart` stays only where it is still used (the category Bestand); otherwise it is removed.
- All new text goes into `content` (German), styles into `theme/ui.css` with the tokens.

## Out of scope

Correcting or deleting moves, moving several items at once, a location history page, the location admin UI.

## Testing

TDD, each test first.

- Go (`internal/material`, external `_test` packages with `testenv`): `moves` rules per level including the station
  account; the hook sets the item's location and `from_location`; it refuses retired items and the same location;
  update and delete are refused; a location with moves cannot be deleted.
- Vitest: `evaluateStock` (valid vs unusable, overdue counts as missing); `stockByLocation`; the redirect by level
  and the forwarded `?geraete=` link; switcher counts; Bestand cards (warning outranks „fehlen“, empty state, the
  „Verwendung erfassen“ card only for `use`-only users); vehicle detail (lists, „In Werkstatt“ and „Ins Fahrzeug“
  with the confirm dialog, error); „Umlagern“ on the item page; the move in the history.
- E2E: an overdue mask on a vehicle → Bestand shows the warning → „In Werkstatt“ → the warning is gone and the
  history shows the move; a notification link opens Fällig with the filter.
