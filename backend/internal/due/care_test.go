package due

import (
	"testing"
	"time"
)

func TestCareSteps(t *testing.T) {
	maskSteps := []CareStep{
		{ID: "wash", Kind: "action", Label: "Zu waschen", Done: "Gewaschen"},
		{ID: "dry", Kind: "wait", Label: "Trocknet", Days: 1},
	}
	mask := CheckType{ID: "m", IntervalMonths: 12, AfterUse: true}
	mon, tue, wed, sun := "2026-12-21", "2026-12-22", "2026-12-23", "2026-12-20"
	passed := func(date string) Check { return Check{CheckTypeID: "m", Result: "passed", Date: d(date)} }
	care := func(step, date string) CareEntry { return CareEntry{StepID: step, Date: d(date)} }
	uses := func(dates ...string) []time.Time {
		var out []time.Time
		for _, s := range dates {
			out = append(out, d(s))
		}
		return out
	}
	active := Item{Status: "active", Created: d("2026-01-01")}
	base := func(steps []CareStep, entries []CareEntry, checks []Check, used ...string) Input {
		return Input{Item: active, CheckTypes: []CheckType{mask}, Checks: append([]Check{passed("2026-06-01")}, checks...),
			Uses: uses(used...), CareSteps: steps, Care: entries}
	}

	tests := []struct {
		name     string
		in       Input
		today    string
		state    State
		step     string // open care step, "" for none
		until    string // until of a wait
		checkDue string // date of the after-use check due, "" for none
	}{
		{name: "no steps keeps today's behaviour", in: base(nil, nil, nil, mon), today: mon,
			state: StateDueToday, checkDue: mon},
		{name: "used, not washed", in: base(maskSteps, nil, nil, mon), today: mon, state: StateCare, step: "wash"},
		{name: "washed, drying", in: base(maskSteps, []CareEntry{care("wash", mon)}, nil, mon), today: mon,
			state: StateWaiting, step: "dry", until: tue},
		{name: "dried on the day the wait ends", in: base(maskSteps, []CareEntry{care("wash", mon)}, nil, mon),
			today: tue, state: StateToCheck, checkDue: tue},
		{name: "to check stays to check later", in: base(maskSteps, []CareEntry{care("wash", mon)}, nil, mon),
			today: wed, state: StateToCheck, checkDue: tue},
		{name: "a passed check closes the cycle without care", in: base(maskSteps, nil, []Check{passed(mon)}, mon),
			today: mon, state: StateOK, checkDue: "2027-12-21"},
		{name: "a care entry before the use does not count", in: base(maskSteps, []CareEntry{care("wash", sun)}, nil, mon),
			today: mon, state: StateCare, step: "wash"},
		{name: "a new use reopens the walk",
			in:    base(maskSteps, []CareEntry{care("wash", mon)}, nil, mon, tue),
			today: tue, state: StateCare, step: "wash"},
		{name: "an unknown step id is ignored", in: base(maskSteps, []CareEntry{care("gone", mon)}, nil, mon),
			today: mon, state: StateCare, step: "wash"},
		{name: "a later wash restarts the wait from its date",
			in:    base(maskSteps, []CareEntry{care("wash", tue)}, nil, mon),
			today: tue, state: StateWaiting, step: "dry", until: wed},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got := Compute(tt.in, d(tt.today))
			if got.State != tt.state {
				t.Fatalf("state = %s, want %s", got.State, tt.state)
			}
			switch {
			case tt.step == "" && got.Care != nil:
				t.Fatalf("care = %+v, want none", got.Care)
			case tt.step != "" && (got.Care == nil || got.Care.Step.ID != tt.step):
				t.Fatalf("care = %+v, want step %s", got.Care, tt.step)
			}
			if tt.until != "" && !got.Care.Until.Equal(d(tt.until)) {
				t.Fatalf("until = %s, want %s", got.Care.Until, tt.until)
			}
			var due time.Time
			for _, x := range got.Dues {
				if x.Kind == KindCheck && x.CheckTypeID == "m" {
					due = x.Date
				}
			}
			if tt.checkDue == "" && !due.IsZero() {
				t.Fatalf("after-use check due %s, want none", due)
			}
			if tt.checkDue != "" && !due.Equal(d(tt.checkDue)) {
				t.Fatalf("after-use check due %s, want %s", due, tt.checkDue)
			}
		})
	}
}

func TestCareStepsYieldToDefectAndRetired(t *testing.T) {
	steps := []CareStep{{ID: "wash", Kind: "action", Label: "Zu waschen", Done: "Gewaschen"}}
	mask := CheckType{ID: "m", AfterUse: true}
	mon := d("2026-12-21")
	in := Input{Item: Item{Status: "defective", Created: d("2026-01-01")}, CheckTypes: []CheckType{mask},
		Checks: []Check{{CheckTypeID: "m", Result: "defect", Date: d("2026-12-01")}},
		Uses:   []time.Time{mon}, CareSteps: steps}

	got := Compute(in, mon)
	if got.Care != nil || got.State != StateOverdue {
		t.Fatalf("defective: state %s, care %+v; want overdue from the defect, no care", got.State, got.Care)
	}

	in.Item.Status = "retired"
	got = Compute(in, mon)
	if got.Care != nil || got.State != StateOK {
		t.Fatalf("retired: state %s, care %+v; want ok, no care", got.State, got.Care)
	}
}

// Without an after-use check type the steps still run after a use; once done the item is back to its dues.
func TestCareStepsWithoutAnAfterUseCheck(t *testing.T) {
	steps := []CareStep{
		{ID: "wash", Kind: "action", Label: "Zu waschen", Done: "Gewaschen"},
		{ID: "dry", Kind: "wait", Label: "Trocknet", Days: 1},
	}
	yearly := CheckType{ID: "y", IntervalMonths: 12}
	in := Input{Item: Item{Status: "active", Created: d("2026-01-01")}, CheckTypes: []CheckType{yearly},
		Checks: []Check{{CheckTypeID: "y", Result: "passed", Date: d("2026-06-01")}},
		Uses:   []time.Time{d("2026-12-21")}, CareSteps: steps}

	if got := Compute(in, d("2026-12-21")); got.State != StateCare {
		t.Fatalf("used: state %s, want care", got.State)
	}
	in.Care = []CareEntry{{StepID: "wash", Date: d("2026-12-21")}}
	if got := Compute(in, d("2026-12-21")); got.State != StateWaiting {
		t.Fatalf("washed: state %s, want waiting", got.State)
	}
	got := Compute(in, d("2026-12-22"))
	if got.State != StateOK || got.Care != nil || len(got.Dues) != 1 {
		t.Fatalf("dried: state %s, care %+v, dues %+v; want ok with the yearly due only", got.State, got.Care, got.Dues)
	}
}
