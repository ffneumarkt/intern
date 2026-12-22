package due

import (
	"cmp"
	"slices"
	"time"
	_ "time/tzdata" // the location must load in any image
)

// State is the list state of a due date or an item.
type State string

const (
	StateOverdue  State = "overdue"
	StateDueToday State = "dueToday"
	StateDueSoon  State = "dueSoon"
	StateOK       State = "ok"
	// The care states run between a use and the passed after-use check; see CareStep.
	StateCare    State = "care"
	StateWaiting State = "waiting"
	StateToCheck State = "toCheck"
)

// Kind says why something is due.
type Kind string

const (
	KindCheck     Kind = "check"
	KindEndOfLife Kind = "endOfLife"
	KindDefect    Kind = "defect"
)

// defaultSoonDays is how many days ahead an item is due soon when its category does not say.
const defaultSoonDays = 14

var vienna = mustLoadVienna()

func mustLoadVienna() *time.Location {
	loc, err := time.LoadLocation("Europe/Vienna")
	if err != nil {
		panic(err)
	}
	return loc
}

// CheckType is a kind of check. IntervalMonths 0 means no interval.
type CheckType struct {
	ID             string
	IntervalMonths int
	AfterUse       bool
	AlsoSatisfies  []string
}

// Recorded, on checks, uses and care entries, is the instant the entry was saved. It decides the order
// of entries with the same date.

// Check is a recorded check. Result is "passed", "defect" or "retired".
type Check struct {
	CheckTypeID string
	Result      string
	Date        time.Time
	Recorded    time.Time
}

// Use is a recorded use.
type Use struct {
	Date     time.Time
	Recorded time.Time
}

// Item holds what the calculation needs from an item and its category. All dates here and below
// are calendar dates at 00:00 UTC; the zero value means unset.
type Item struct {
	Status           string
	Created          time.Time
	ManufacturedOn   time.Time
	ServiceLifeYears int
	// SoonDays is how many days ahead a due date counts as soon; 0 means defaultSoonDays.
	SoonDays int
}

// Due is one date something is due on.
type Due struct {
	Kind        Kind
	CheckTypeID string
	Date        time.Time
	State       State
	// ReadyAfter is the label of the last care step when this check waited for the steps after a use.
	ReadyAfter string
}

// Input is everything known about one item.
type Input struct {
	Item       Item
	CheckTypes []CheckType
	Checks     []Check
	Uses       []Use
	CareSteps  []CareStep
	Care       []CareEntry
}

// CareStep is one step a category runs after a use, in order: an "action" someone records, or a
// "wait" of Days days.
type CareStep struct {
	ID    string
	Kind  string
	Label string
	Done  string
	Days  int
}

// CareEntry records that an action step was done on a date.
type CareEntry struct {
	StepID   string
	Date     time.Time
	Recorded time.Time
}

// OpenCare is the step an item waits on; Until is set for a wait.
type OpenCare struct {
	Step  CareStep
	Until time.Time
}

// Result holds the item's state and its due dates, earliest first.
type Result struct {
	State State
	Dues  []Due
	Care  *OpenCare
}

// Compute calculates the due dates of one item.
func Compute(in Input, today time.Time) Result {
	if in.Item.Status == "retired" {
		return Result{State: StateOK}
	}

	cycle := openCycle(in)
	var dues []Due
	for _, ct := range in.CheckTypes {
		if cycle.open && ct.AfterUse && slices.Contains(cycle.types, ct.ID) {
			continue // the care state stands for this check
		}
		if date := checkDue(ct, in); !date.IsZero() {
			dues = append(dues, Due{Kind: KindCheck, CheckTypeID: ct.ID, Date: date})
		}
	}
	if !in.Item.ManufacturedOn.IsZero() && in.Item.ServiceLifeYears > 0 {
		date := addMonths(in.Item.ManufacturedOn, in.Item.ServiceLifeYears*12)
		dues = append(dues, Due{Kind: KindEndOfLife, Date: date})
	}
	var care *OpenCare
	state := State("")
	if cycle.open {
		var ready time.Time
		state, care, ready = walkCare(in, cycle.use, today)
		switch {
		case state == StateToCheck && len(cycle.types) == 0:
			state = "" // the steps are done and no check follows: back to the dues
		case state == StateToCheck:
			dues = append(dues, Due{Kind: KindCheck, CheckTypeID: cycle.types[0], Date: ready, ReadyAfter: in.CareSteps[len(in.CareSteps)-1].Label})
		}
	}
	if in.Item.Status == "defective" {
		dues = append(dues, Due{Kind: KindDefect, Date: defectDate(in)})
	}

	slices.SortStableFunc(dues, func(a, b Due) int { return a.Date.Compare(b.Date) })
	for i := range dues {
		dues[i].State = stateOf(dues[i].Date, today, cmp.Or(in.Item.SoonDays, defaultSoonDays))
	}

	result := Result{State: StateOK, Dues: dues, Care: care}
	if len(dues) > 0 {
		result.State = dues[0].State
	}
	if state != "" {
		result.State = state
	}
	return result
}

// InVienna returns the same instant in Europe/Vienna.
func InVienna(t time.Time) time.Time {
	return t.In(vienna)
}

// ViennaDay returns the calendar date of an instant in Europe/Vienna.
func ViennaDay(t time.Time) time.Time {
	y, m, d := t.In(vienna).Date()
	return time.Date(y, m, d, 0, 0, 0, 0, time.UTC)
}

// Today returns the current calendar date in Europe/Vienna.
func Today() time.Time {
	return ViennaDay(time.Now())
}

// moment places an entry in time: by its date, and within a day by when it was recorded.
type moment struct {
	date, recorded time.Time
}

func (m moment) before(other moment) bool {
	if !m.date.Equal(other.date) {
		return m.date.Before(other.date)
	}
	return m.recorded.Before(other.recorded)
}

func (m moment) isZero() bool { return m.date.IsZero() }

func (c Check) at() moment     { return moment{c.Date, c.Recorded} }
func (u Use) at() moment       { return moment{u.Date, u.Recorded} }
func (e CareEntry) at() moment { return moment{e.Date, e.Recorded} }

func checkDue(ct CheckType, in Input) time.Time {
	last := lastRelevantCheck(ct, in)
	if last.isZero() {
		return in.Item.Created
	}

	var date time.Time
	if ct.IntervalMonths > 0 {
		date = addMonths(last.date, ct.IntervalMonths)
	}
	if ct.AfterUse {
		if use := firstUseAfter(last, in.Uses); !use.isZero() && (date.IsZero() || use.date.Before(date)) {
			date = use.date
		}
	}
	return date
}

// lastRelevantCheck looks at one level of also_satisfies, not further.
func lastRelevantCheck(ct CheckType, in Input) moment {
	relevant := []string{ct.ID}
	for _, other := range in.CheckTypes {
		if slices.Contains(other.AlsoSatisfies, ct.ID) {
			relevant = append(relevant, other.ID)
		}
	}

	var last moment
	for _, c := range in.Checks {
		if c.Result == "passed" && slices.Contains(relevant, c.CheckTypeID) && last.before(c.at()) {
			last = c.at()
		}
	}
	return last
}

// firstUseAfter is strict: a use at the same moment as the check counts as before it.
func firstUseAfter(check moment, uses []Use) moment {
	var first moment
	for _, use := range uses {
		if check.before(use.at()) && (first.isZero() || use.at().before(first)) {
			first = use.at()
		}
	}
	return first
}

type careCycle struct {
	open  bool
	use   moment
	types []string // after-use check types not passed since the use
}

// openCycle finds whether the latest use still waits for its care steps and after-use check. A
// defective item follows the defect instead.
func openCycle(in Input) careCycle {
	if len(in.CareSteps) == 0 || in.Item.Status == "defective" {
		return careCycle{}
	}
	var use moment
	for _, u := range in.Uses {
		if use.before(u.at()) {
			use = u.at()
		}
	}
	if use.isZero() {
		return careCycle{}
	}
	c := careCycle{use: use}
	for _, ct := range in.CheckTypes {
		if ct.AfterUse && lastRelevantCheck(ct, in).before(use) {
			c.types = append(c.types, ct.ID)
		}
	}
	hasAfterUse := slices.ContainsFunc(in.CheckTypes, func(ct CheckType) bool { return ct.AfterUse })
	// Without an after-use check type nothing closes the cycle but the steps themselves.
	c.open = len(c.types) > 0 || !hasAfterUse
	return c
}

// walkCare walks the steps from the use; it returns the open stage, or StateToCheck with the day
// the item became ready.
func walkCare(in Input, use moment, today time.Time) (State, *OpenCare, time.Time) {
	start := use
	for _, step := range in.CareSteps {
		if step.Kind == "wait" {
			until := start.date.AddDate(0, 0, step.Days)
			if today.Before(until) {
				return StateWaiting, &OpenCare{Step: step, Until: until}, time.Time{}
			}
			start = moment{date: until}
			continue
		}
		done, ok := firstCareOnOrAfter(in.Care, step.ID, start)
		if !ok {
			return StateCare, &OpenCare{Step: step}, time.Time{}
		}
		start = done
	}
	return StateToCheck, nil, start.date
}

func firstCareOnOrAfter(entries []CareEntry, stepID string, start moment) (moment, bool) {
	var first moment
	for _, e := range entries {
		if e.StepID == stepID && !e.at().before(start) && (first.isZero() || e.at().before(first)) {
			first = e.at()
		}
	}
	return first, !first.isZero()
}

func defectDate(in Input) time.Time {
	var latest time.Time
	for _, c := range in.Checks {
		if c.Result == "defect" && c.Date.After(latest) {
			latest = c.Date
		}
	}
	if latest.IsZero() {
		return in.Item.Created
	}
	return latest
}

// addMonths clamps to the end of the month, unlike time.AddDate, which spills into the next one.
func addMonths(date time.Time, months int) time.Time {
	y, m, d := date.Date()
	lastDay := time.Date(y, m+time.Month(months)+1, 0, 0, 0, 0, 0, time.UTC).Day()
	return time.Date(y, m+time.Month(months), min(d, lastDay), 0, 0, 0, 0, time.UTC)
}

func stateOf(date, today time.Time, soonDays int) State {
	switch {
	case date.Before(today):
		return StateOverdue
	case date.Equal(today):
		return StateDueToday
	case !date.After(today.AddDate(0, 0, soonDays)):
		return StateDueSoon
	default:
		return StateOK
	}
}
