# Care Steps Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Categories configure ordered care steps after a use (action or wait); an item's state follows them: open
action → wait → zu prüfen → gültig → überfällig.

**Architecture:** The state stays computed in `internal/due` from uses, care entries and checks. A new `care`
collection records action steps; `categories.care_steps` (JSON) holds the steps. The material route exposes the
new states and the open step; the web app maps them to badges, Bestand validity, a Fällig group and buttons.

**Tech Stack:** Go + PocketBase v0.40.6, React + Vite, vitest/jsdom, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-22-care-steps-design.md`

## Global Constraints

- UI text German, code English. Copy in `web/src/content/de/material.json`.
- Migration file `backend/migrations/1793380020_care_steps.go` (19 is taken by PR #106).
- Valid (counts to Soll): `ok`, `dueSoon`, `dueToday`. Unusable: `care`, `waiting`, `toCheck`, `overdue`, defective.
- Tones: `care`, `toCheck`, `overdue`, Mangel → danger; `waiting` → warn; `ok` → ok; ausgeschieden → muted (grey).
- A passed after-use check dated on or after the latest use closes the cycle, with or without care entries.
- Any level in the category may record a care entry, in their own name, item not retired, date not in the future.
- Care entries are history: no update, no delete, non-cascading reference to the item.
- Confirms through `useDialogs`; data pages through `useResource`; Go tests with testenv in `_test` packages.

## Review Focus

1. A use, a care entry and a check on the same calendar day: the entry counts (≥ use), the check closes the cycle.
2. A category's steps edited while items are mid-cycle (step removed or reordered): unknown step ids in entries are
   ignored; the walk uses the current list.
3. A second use while a cycle is open restarts the walk from the new use (entries before it do not count).
4. A wait of N days ends on `start + N` exactly (`today == start + N` is done).
5. A defective or retired item never shows a care state.

---

### Task 1: Care states in `internal/due`

**Files:**
- Modify: `backend/internal/due/due.go`
- Test: `backend/internal/due/care_test.go`

**Interfaces:**
- Produces:
  - `const StateCare State = "care"`, `StateWaiting State = "waiting"`, `StateToCheck State = "toCheck"`
  - `type CareStep struct { ID, Kind, Label, Done string; Days int }` (`Kind` is `"action"` or `"wait"`)
  - `type CareEntry struct { StepID string; Date time.Time }`
  - `Input` gains `CareSteps []CareStep` and `Care []CareEntry`
  - `type OpenCare struct { Step CareStep; Until time.Time }` (Until set for a wait)
  - `Result` gains `Care *OpenCare` (set for `StateCare` and `StateWaiting`)

- [ ] **Step 1: Write the failing table test** `TestCareSteps` in `care_test.go`, with masks steps `[action wash "Zu waschen"/"Gewaschen", wait dry "Trocknet" 1]` and an after-use check type (interval 12). The cases and their expected `State`, `Care.Step.ID`, `Care.Until`:
  - no steps, used today, no check → `dueToday` (today's behaviour);
  - used Monday, nothing else, today Monday → `care` wash;
  - used Monday, washed Monday, today Monday → `waiting` dry, Until Tuesday;
  - same, today Tuesday → `toCheck`, and `Dues` contains the after-use check with Date Tuesday;
  - same, washed Monday, today Wednesday → `toCheck`, check due Tuesday (state stays `toCheck`, not overdue);
  - used Monday, passed after-use check Monday, no wash → `ok` (cycle closed);
  - care entry Sunday, use Monday → `care` wash (an entry before the use does not count);
  - used Monday, washed Monday, used again Tuesday, today Tuesday → `care` wash;
  - care entry with an unknown step id → ignored;
  - defective item, open cycle → defective behaviour (state from defect due, `Care` nil);
  - retired → `ok`, `Care` nil;
  - while `care` or `waiting`, `Dues` has no after-use check entry.
- [ ] **Step 2: Run** `cd backend && go test ./internal/due -run TestCareSteps` — Expected: FAIL (undefined types).
- [ ] **Step 3: Implement** in `Compute`: after the retired check, if `Status == "defective"` keep today's path. Otherwise find the latest use U; the cycle is open if `len(CareSteps) > 0` and some after-use check type's `lastRelevantCheck` is before U (or zero). If open, walk the steps (spec §State computation) to get the stage and `ready`; drop after-use check dues from `dues`; for `toCheck` add `Due{Kind: KindCheck, CheckTypeID: <first after-use type>, Date: ready}`; compute the other dues' states as now; the result state is the care state (care/waiting/toCheck) regardless of the dues.
- [ ] **Step 4: Run** `go test ./internal/due` — Expected: PASS, old tests too.
- [ ] **Step 5: Commit** "Compute care states after a use".

### Task 2: Care collection, steps field, validation, seed

**Files:**
- Create: `backend/migrations/1793380020_care_steps.go`, `backend/migrations/care_rules_test.go`
- Create: `backend/internal/material/care.go`, `backend/internal/material/care_test.go`
- Modify: `backend/internal/material/hooks.go` (bind), `backend/internal/devseed/devseed.go`

**Interfaces:**
- Produces: collection `care` (fields `item` reference, `step` text required, `step_done` text, `date` date
  required, `done_by` reference users, `created`); `categories.care_steps` JSON field;
  `material.CareSteps(r *core.Record) []due.CareStep`; `material.MaskCareSteps() []due.CareStep` (the default
  masks list, ids `"waschen"` and `"trocknen"`).

- [ ] **Step 1: Failing tests**:
  - `TestCareRules` (rules env): use level creates a care entry for its category (200); another category (400); in another name (400); retired item (400); no update (403); no delete (403); list by level contains / lacks.
  - `TestCareStepsValidation` (material): kinds other than action/wait refused; empty label refused; action without `done` refused; wait with `days < 1` refused; duplicate ids refused; a valid list is stored trimmed.
  - `TestCareEntryNeedsAnActionStepOfTheCategory`: unknown step id refused; a wait step's id refused; the hook fills `step_done` from the step.
  - `TestCareEntryDateNotInFuture` via the existing `rejectFutureDate` binding.
  - `TestMasksGetCareStepsOnMigration`: a category named "Atemschutzmasken" gets `MaskCareSteps()`; another category stays empty.
- [ ] **Step 2: Run** `go test ./migrations ./internal/material -run 'Care|MasksGetCareSteps'` — Expected: FAIL.
- [ ] **Step 3: Implement**:
  - the migration: JSON field `care_steps` on categories; the `care` collection with rules like moves (`anyLevel("item.category")`, `@request.body.done_by = @request.auth.id`, `item.status != "retired"`); the masks backfill; Down removes both.
  - `care.go`: `validateCareSteps` on `OnRecordValidate("categories")` (normalises and stores the list); `prepareCare` on `OnRecordCreate("care")`: looks up the item's category steps, refuses unless the step is an action (`validation_unknown_care_step`), sets `step_done`.
  - Add `"care"` to the `rejectFutureDate` binding.
  - The dev seed gives masks `MaskCareSteps()` and uses mask 02 on today without a wash, so the seed shows `care`.
- [ ] **Step 4: Run** `go test ./migrations ./internal/...` — Expected: PASS.
- [ ] **Step 5: Commit** "Record care steps in a care collection".

### Task 3: Load, route and notifications

**Files:**
- Modify: `backend/internal/material/load.go`, `backend/internal/material/route.go`, `backend/internal/notify/message.go`
- Test: `backend/internal/material/load_test.go`, `route_test.go`, `backend/internal/notify/message_test.go`

**Interfaces:**
- Consumes: Task 1 types, Task 2 `CareSteps`.
- Produces: item JSON gains `"care": {"id","label","done","until"?}` when `Result.Care != nil`; `state` may be
  `care`, `waiting`, `toCheck`.

- [ ] **Step 1: Failing tests**: `TestLoadDuesFollowsCareSteps` (a used mask with masks steps loads as `care`; after a care entry as `waiting`); route test: the JSON of such an item has `state: "care"` and `care.done == "Gewaschen"`, a waiting one has `care.until`; `TestMessageCountsToCheckAsDueToday` (`StateToCheck` counts under "heute fällig"; `care`/`waiting` items are not listed).
- [ ] **Step 2: Run** — Expected: FAIL.
- [ ] **Step 3: Implement**: `LoadDues` loads `care` records of the items and passes `CareSteps(category)` and entries; `route.go` adds the `care` field (date as `dateFormat`); `BuildMessage` maps `StateToCheck` to the dueToday bucket; the job skips items whose state is `care` or `waiting` and that have no trigger.
- [ ] **Step 4: Run** `go test ./...` — Expected: PASS.
- [ ] **Step 5: Commit** "Serve care states and notify when a check is ready".

### Task 4: Web data, validity and badges

**Files:**
- Modify: `web/src/components/DueStateBadge.tsx`, `web/src/api/material.ts`, `web/src/material/stock.ts`,
  `web/src/test/fakeMaterial.ts`, `web/src/content/de/material.json`, `web/src/components/ItemRow.tsx`
- Test: `web/src/components/DueStateBadge.test.tsx`, `web/src/material/stock.test.ts`

**Interfaces:**
- Produces: `DueState` adds `'care' | 'waiting' | 'toCheck'`; `Item.care?: { id: string; label: string; done: string; until?: string }`;
  `Category.careSteps?: CareStep[]` with `CareStep = { id: string; kind: 'action' | 'wait'; label: string; done?: string; days?: number }`;
  `recordCare(itemId: string, stepId: string): Promise<void>` (date today, `done_by` current user);
  `HistoryEntry.kind` adds `'care'` (title = `step_done`); `DueStateBadge` takes `{ state, care? }`.

- [ ] **Step 1: Failing tests**: badge shows "Zu waschen" danger for `care`, "Trocknet bis 23.12." warn for `waiting` (until `2026-12-23`), "Zu prüfen" danger for `toCheck`; `isValid` false and `isUnusable` true for the three states; `evaluateStock` does not count a `care` mask as actual; the retired pill in `ItemRow` has `data-tone="muted"`.
- [ ] **Step 2: Run** `npx vitest run src/components/DueStateBadge.test.tsx src/material/stock.test.ts` — Expected: FAIL.
- [ ] **Step 3: Implement**: badge map with the care label from `care`; `isValid = active && state in {ok,dueSoon,dueToday}`; `isUnusable = defective || active && !isValid`; `countOverdue` stays `overdue`, a new `countCare` feeds `unusable` (so the `VariantStock.overdue` note stays accurate and a care note "1 nach Verwendung" is added to `StockBars`/`StockEvaluation`); api mapping of `care`, `careSteps`, `recordCare`, history of `care`; fakes (`recordCare`, `calls.care`, `failing.care`).
- [ ] **Step 4: Run** `npm run typecheck && npx vitest run` — Expected: PASS (fix tests that assumed the old `isValid`).
- [ ] **Step 5: Commit** "Show care states in the web app".

### Task 5: Fällig group, item page and Zeitplan

**Files:**
- Modify: `web/src/pages/DuePage.tsx`, `web/src/pages/ItemPage.tsx`, `web/src/pages/TimelinePage.tsx`,
  `web/src/components/MaterialViews.tsx` (`dueNowCount`), `web/src/components/ItemRow.tsx`
- Test: `web/src/pages/pages.test.tsx`

**Interfaces:**
- Consumes: Task 4 `recordCare`, `Item.care`.

- [ ] **Step 1: Failing tests** (`describe('care steps')`):
  - Fällig shows a group "Nach Verwendung" first, holding `care`, `waiting` and `toCheck` items;
  - a `care` row has a button "Gewaschen"; pressing it asks "Maske 02 als gewaschen erfassen?" (copy `careConfirm` with `{name}` and `{done}`), records `calls.care == [{itemId, stepId}]` and reloads;
  - a `waiting` row has no button and says "Trocknet bis 23.12.";
  - a `toCheck` row has the Prüfen action;
  - the Fällig count includes `care` and `toCheck`, not `waiting`;
  - the item page shows the button for an open action and records it;
  - a failed record shows `role="alert"` "Speichern fehlgeschlagen.";
  - Zeitplan lists a waiting item on its until date.
- [ ] **Step 2: Run** — Expected: FAIL.
- [ ] **Step 3: Implement** with `useDialogs` confirm; the row button reuses the `item-row-check` placement.
- [ ] **Step 4: Run** `npx vitest run` — Expected: PASS.
- [ ] **Step 5: Commit** "Record care steps from Fällig and the item page".

### Task 6: Step editor in the category form

**Files:**
- Modify: `web/src/pages/CategoryEditPage.tsx`, `web/src/api/admin.ts` (`CategoryInput.careSteps`), `web/src/test/fakeAdmin.ts`
- Test: `web/src/pages/pages.test.tsx` (`describe('care steps in the category form')`)

- [ ] **Step 1: Failing tests**: the form lists the masks steps in order under "Nach Verwendung"; "Schritt hinzufügen" adds an action (fields "Zustand" and "Erledigt-Text") or a wait (fields "Zustand" and "Tage"); "Nach oben" reorders; "Entfernen" removes; saving sends the list with stable ids for existing steps and new ids for new ones; empty texts or days < 1 show "Bitte ausfüllen." and save nothing.
- [ ] **Step 2: Run** — Expected: FAIL.
- [ ] **Step 3: Implement** with `Field`/`SelectField`, required + `tried`, `showFirstInvalid()`; new ids via `crypto.randomUUID().slice(0, 8)`.
- [ ] **Step 4: Run** `npx vitest run` — Expected: PASS.
- [ ] **Step 5: Commit** "Edit a category's care steps".

### Task 7: Docs, e2e and finish

**Files:**
- Modify: `backend/internal/apidocs/openapi.json` (intro: `care` collection), `docs/superpowers/STATUS.md`, `web/e2e/fixtures.ts` (cleanup deletes `care`)
- Create: `web/e2e/care.spec.ts`

- [ ] **Step 1: e2e**: log in as pruefung, record a use for a mask, see "Zu waschen" on Fällig, press "Gewaschen", see "Trocknet bis …"; then create a care entry dated yesterday through the API fixture for a second used mask and see "Zu prüfen".
- [ ] **Step 2: Run** `make test` and `npm --prefix web run e2e -- --project=chromium --project=firefox` — Expected: all pass.
- [ ] **Step 3: Commit** "Cover care steps end to end".
