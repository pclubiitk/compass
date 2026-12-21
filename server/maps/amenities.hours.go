// Opening hours and "open right now" logic for the amenities feature.
//
// Hours are stored per weekday as minutes from midnight in the amenities
// timezone (Asia/Kolkata by default):
//   - several slots on one day are allowed (mess meal times),
//   - closesAt < opensAt means the slot runs past midnight (night canteen),
//   - closesAt == 1440 means "until midnight at the end of the day",
//   - a weekday with no slot means closed that day,
//   - a place with no slots at all means "Hours not confirmed".
package maps

import (
	"fmt"
	"sort"
	"sync"
	"time"
	_ "time/tzdata" // embed the timezone database: the runtime image (debian slim) has no tzdata

	"github.com/sirupsen/logrus"
	"github.com/spf13/viper"
)

const (
	defaultAmenityTimezone = "Asia/Kolkata"
	minutesPerDay          = 24 * 60
	// Slots are expanded from yesterday (overnight slots still running) up to a
	// week ahead (the next opening of a place that is closed today).
	hoursLookBehindDays = 1
	hoursLookAheadDays  = 7
)

type openStatus string

const (
	statusOpen    openStatus = "open"
	statusClosed  openStatus = "closed"
	statusUnknown openStatus = "unknown"
)

// openingSlot is one opening window on one weekday.
type openingSlot struct {
	Weekday  time.Weekday // 0 = Sunday, same as time.Weekday
	OpensAt  int          // minutes from midnight, 0–1439
	ClosesAt int          // minutes from midnight, 1–1440; < OpensAt means next day
}

func (s openingSlot) valid() bool {
	return s.Weekday >= time.Sunday && s.Weekday <= time.Saturday &&
		s.OpensAt >= 0 && s.OpensAt < minutesPerDay &&
		s.ClosesAt > 0 && s.ClosesAt <= minutesPerDay &&
		s.OpensAt != s.ClosesAt
}

type openState struct {
	Status     openStatus
	AlwaysOpen bool       // open through the whole look-ahead window (24×7)
	ClosesAt   *time.Time // set when open and not AlwaysOpen
	OpensAt    *time.Time // set when closed: the next opening
}

type timeInterval struct{ start, end time.Time }

// openStatusAt reports whether a place with the given slots is open at now.
// now must already be in the amenities timezone; the slot minutes are read in
// now's location.
func openStatusAt(slots []openingSlot, now time.Time) openState {
	intervals := expandSlots(slots, now)
	if len(intervals) == 0 {
		return openState{Status: statusUnknown}
	}

	for _, iv := range intervals {
		if !now.Before(iv.start) && now.Before(iv.end) {
			// Covered for the whole expanded window: treat as 24×7.
			if iv.end.Sub(iv.start) >= hoursLookAheadDays*24*time.Hour {
				return openState{Status: statusOpen, AlwaysOpen: true}
			}
			end := iv.end
			return openState{Status: statusOpen, ClosesAt: &end}
		}
	}

	for _, iv := range intervals {
		if iv.start.After(now) {
			start := iv.start
			return openState{Status: statusClosed, OpensAt: &start}
		}
	}

	// Slots exist but none fall in the window (cannot happen with valid weekly
	// slots, as every weekday occurs within the next 7 days).
	return openState{Status: statusClosed}
}

// expandSlots turns weekly slots into concrete, merged time intervals around now.
// Adjacent or overlapping intervals are merged so that e.g. Mon 00:00–24:00 and
// Tue 00:00–24:00 read as one continuous opening rather than closing at midnight.
func expandSlots(slots []openingSlot, now time.Time) []timeInterval {
	y, m, d := now.Date()
	loc := now.Location()

	var intervals []timeInterval
	for offset := -hoursLookBehindDays; offset <= hoursLookAheadDays; offset++ {
		weekday := time.Date(y, m, d+offset, 0, 0, 0, 0, loc).Weekday()
		for _, s := range slots {
			if !s.valid() || s.Weekday != weekday {
				continue
			}
			closes := s.ClosesAt
			if closes < s.OpensAt { // overnight slot: ends on the next day
				closes += minutesPerDay
			}
			// time.Date normalises minute overflow into the following day.
			intervals = append(intervals, timeInterval{
				start: time.Date(y, m, d+offset, 0, s.OpensAt, 0, 0, loc),
				end:   time.Date(y, m, d+offset, 0, closes, 0, 0, loc),
			})
		}
	}
	if len(intervals) == 0 {
		return nil
	}

	sort.Slice(intervals, func(i, j int) bool { return intervals[i].start.Before(intervals[j].start) })

	merged := []timeInterval{intervals[0]}
	for _, iv := range intervals[1:] {
		last := &merged[len(merged)-1]
		if !iv.start.After(last.end) {
			if iv.end.After(last.end) {
				last.end = iv.end
			}
			continue
		}
		merged = append(merged, iv)
	}
	return merged
}

// statusText is the ready-to-show label for a result card.
func statusText(state openState, now time.Time) string {
	switch state.Status {
	case statusUnknown:
		return "Hours not confirmed"
	case statusOpen:
		if state.AlwaysOpen || state.ClosesAt == nil {
			return "Open 24 hours"
		}
		return "Open · closes " + describeTime(*state.ClosesAt, now, true)
	default:
		if state.OpensAt == nil {
			return "Closed"
		}
		return "Closed · opens " + describeTime(*state.OpensAt, now, false)
	}
}

// describeTime formats t relative to now: "22:00", "07:30 tomorrow", "Mon 09:00".
// Closing at the coming midnight reads "at midnight".
func describeTime(t, now time.Time, closing bool) string {
	clock := t.Format("15:04")

	ty, tm, td := t.Date()
	ny, nm, nd := now.Date()
	tDay := time.Date(ty, tm, td, 0, 0, 0, 0, t.Location())
	nDay := time.Date(ny, nm, nd, 0, 0, 0, 0, now.Location())
	days := int(tDay.Sub(nDay).Hours()/24 + 0.5)

	if closing && days == 1 && t.Hour() == 0 && t.Minute() == 0 {
		return "at midnight"
	}

	switch {
	case days <= 0:
		return clock
	case days == 1:
		if closing { // an overnight closing time is understood without "tomorrow"
			return clock
		}
		return clock + " tomorrow"
	default:
		return fmt.Sprintf("%s %s", t.Format("Mon"), clock)
	}
}

var (
	amenityTZOnce sync.Once
	amenityTZ     *time.Location
	amenityTZErr  error
)

// amenityLocation loads the configured timezone once. It is loaded lazily because
// Viper reads config.yaml after package initialisation. An invalid name is an
// error, never a silent fallback to UTC.
func amenityLocation() (*time.Location, error) {
	amenityTZOnce.Do(func() {
		name := viper.GetString("amenities.timezone")
		if name == "" {
			name = defaultAmenityTimezone
		}
		amenityTZ, amenityTZErr = time.LoadLocation(name)
		if amenityTZErr != nil {
			logrus.Errorf("amenities: failed to load timezone %q: %v", name, amenityTZErr)
		}
	})
	return amenityTZ, amenityTZErr
}
