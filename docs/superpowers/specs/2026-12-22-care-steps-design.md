# Care steps after use

## Goal

A used mask is not ready again until it is washed, dried and checked. Today a use only makes the after-use check
due on the same day ("Heute fällig"), so a used mask in the workshop counts as valid and is drawn green in Bestand.
Each category gets a configurable, ordered list of **care steps** that run after a use. The item's state follows
these steps, so everyone can see what a mask needs next: zu waschen → trocknet → zu prüfen → gültig → überfällig.

Decided with the user:

- Steps are configured per category (option B: a linear list). There are no branches and no free state machine.
- A step is either an **action** that someone records (e.g. washing) or a **wait** of a number of days (e.g. drying).
- Anyone with a level in the category (`use` and above) may record an action step.
- Every state between a use and the passed check is unusable: it does not count towards the Soll, and on a vehicle
  it raises the "überfällig oder defekt im Fahrzeug" warning.
- Colours: open action, zu prüfen, überfällig and Mangel are red; a wait is amber; gültig is green; ausgeschieden
  is grey everywhere.

## Configuration

`categories.care_steps` is a JSON list, in order, with one entry per step:

| field | action | wait | meaning |
|---|---|---|---|
| `id` | yes | yes | stable random id; history entries refer to it, so a rename keeps them |
| `kind` | `"action"` | `"wait"` | |
| `label` | yes | yes | state text while the step is open, e.g. "Zu waschen", "Trocknet" |
| `done` | yes | no | button and history text, e.g. "Gewaschen" |
| `days` | no | yes, ≥ 1 | length of the wait |

A hook validates the list: known kinds, non-empty texts, `days ≥ 1` on waits, and unique ids. An empty list means
the category behaves as it does today.

A migration adds the field and gives an existing "Atemschutzmasken" category (found by name, like the variants
backfill) the steps `[Zu waschen / Gewaschen (action), Trocknet (wait, 1 day)]`. The dev seed does the same.

Admin UI: the category form gets a "Nach Verwendung" section. It lists the steps in order, with Nach oben and Nach
unten buttons and Entfernen; "Schritt hinzufügen" asks for the kind, then the texts or the days. The form follows
the required-field rules of the other forms. The after-use check is not a step: it stays a check type with
`after_use` and always comes after the steps.

## Recording an action

There is a new `care` collection, kept as history like `moves`:

| field | |
|---|---|
| `item` | non-cascading reference to `items` |
| `step` | step id |
| `step_done` | snapshot of the step's `done` text at the time, used for the history line |
| `date` | calendar date; not in the future (same hook as uses and checks) |
| `done_by` | must be the logged-in user |
| `created` | |

The rules follow the uses rules: any level in the item's category, in the user's own name, and the item must not be
retired. There is no update and no delete. A hook refuses a step id that the category does not have (now) as an
action. Care entries keep an item from being deleted, like uses and moves. The history shows them as "Gewaschen"
with the person. They are not correctable here (left out of scope like moves).

## State computation (`internal/due`)

The state stays computed. Nothing stores it, and no scheduler changes it. `due.Input` gains the category's steps
and the item's care entries; `Result` gains the open care stage.

1. Retired → `retired`. Defective → as today (Mangel takes precedence).
2. Let U be the date of the latest use. The cycle is **open** if no passed check of an after-use check type is
   dated on or after U. A check closes the cycle even if no care step was recorded: the Gerätewart did it all.
   This also means items used before this change, and already checked since, start out closed.
3. For an open cycle, walk the steps from `start = U`:
   - action: done if a care entry for this step is dated on or after `start`; then `start` = that entry's date.
     Otherwise the state is `care` (open action), with the step.
   - wait: done if `today ≥ start + days`; then `start = start + days`. Otherwise the state is `waiting`, with the
     step and `until = start + days`.
   - all steps done: the state is `toCheck`, ready since `start`.
   A category with steps but no after-use check type opens a cycle on every use; once all steps are done it
   falls back to the interval dues (no `toCheck`).
4. A closed cycle, or a category without steps, falls back to today's behaviour: the interval dues give `ok`,
   `dueSoon`, `dueToday` or `overdue`. For a category with steps, the after-use check of an open cycle is not also
   reported as a separate due date: it is the `toCheck` state.

Example: used on Monday, Gewaschen on Monday, so it is trocknet until Tuesday; zu prüfen from Tuesday; after the
passed Maskenprüfung it is gültig until the interval runs out, then überfällig.

Valid (counts towards the Soll): `ok`, `dueSoon`, `dueToday`. Unusable: `care`, `waiting`, `toCheck`, `overdue`,
defective.

The API's item state (`state` in the material route, `dueState` in the web app) gains `care`, `waiting` and
`toCheck`, plus the open step (`id`, `label`, `done`) and `until` for a wait.

## Web

- `isValid` and `isUnusable` (`material/stock.ts`) use the new states. Bestand, the vehicle page and the switcher
  count follow automatically. A used mask in the workshop is no longer green; there it still raises no warning.
- `DueStateBadge` texts: open action shows its `label` ("Zu waschen"), wait shows "{label} bis {Datum}"
  ("Trocknet bis 23.12."), zu prüfen shows "Zu prüfen". The tones follow the colours above. Ausgeschieden is grey
  wherever an item state is shown.
- Fällig: a group "Nach Verwendung" comes first. It lists the open actions with a button labelled with the step's
  `done` text ("Gewaschen", confirmed with `useDialogs` and recorded for today), zu prüfen with the existing Prüfen
  action, and the waits as information without a button.
- Item page: the state, without a button.
- Verwendung erfassen: when a category's first step is an action, „Umfang“ offers „Verwendung + {done}“ (default,
  records the step on the date of the use) or „Nur Verwendung“ (the item goes to the open action).
- Zeitplan: a wait shows on its `until` date.

## Notifications

`toCheck` notifies like a check that is due today (from the day it is ready), titled „Trocknen beendet“ after a
„Trocknet“ step and „Bereit zur Prüfung“ otherwise, and counted as „zu prüfen“. `care` and `waiting` do not notify.
Everything else is unchanged.

## API document

The OpenAPI intro text lists the `care` collection and explains how to record a step, like moves.

## Testing

- `due`: table tests for every path: no steps; an open action; a wait not yet over or over; all done → toCheck; a
  passed check closing the cycle with or without care entries; a new use reopening the cycle; defective and
  retired precedence; a care entry dated before the use not counting.
- Rules: care create/list per level, own name, retired items, no update or delete, unknown or wait step refused,
  future date refused.
- Category steps validation; the migration backfill.
- Vitest: the badge texts and tones, Bestand counting, the Fällig group and the button, the item page button, the
  category form step editor, ausgeschieden grey.
- e2e: use a mask, wash it, see it trocknet, and check it the next day by setting the date through the API fixture.

## Out of scope

Branches or conditions between steps, steps per variant, a level per step, correcting or deleting care entries,
recording several items at once, notifications for open actions.
