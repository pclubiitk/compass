// Data access for the amenities feature.
//
// The handler only talks to AmenityStore. config key amenities.source picks it:
//   - "db" (default): approved locations + location_hours (amenities.store.db.go)
//   - "placeholder": the in-memory demo places below. They are never written to
//     the database, so they can never reach the map's /locations/incremental feed.
package maps

import (
	"context"
	"strings"
	"sync"
	"time"

	"github.com/google/uuid"
	"github.com/sirupsen/logrus"
	"github.com/spf13/viper"
)

// Public category → stored location_type values. "food_outlet" covers every
// food place that is not a canteen or mess; it also matches the older "food"
// type that the Add Location form saves, so existing rows keep showing up.
var amenityCategoryTypes = map[string][]string{
	"canteen":     {"canteen"},
	"mess":        {"mess"},
	"food_outlet": {"food_outlet", "food"},
	"cycle":       {"cycle"},
}

// Fixed order for "all" and for listing allowed values in error messages.
var amenityCategoryOrder = []string{"canteen", "mess", "food_outlet", "cycle"}

const amenityCategoryAll = "all"

// amenityTypeToCategory is the reverse of amenityCategoryTypes, so responses
// always carry the public category name and never a stored type like "food".
var amenityTypeToCategory = func() map[string]string {
	m := make(map[string]string)
	for category, types := range amenityCategoryTypes {
		for _, t := range types {
			m[t] = category
		}
	}
	return m
}()

// amenityCategoryOf returns the public category for a stored location_type.
func amenityCategoryOf(storedType string) string {
	storedType = strings.ToLower(strings.TrimSpace(storedType))
	if category, ok := amenityTypeToCategory[storedType]; ok {
		return category
	}
	return storedType
}

// amenityTypesFor returns the stored types for a category, or false if unknown.
func amenityTypesFor(category string) ([]string, bool) {
	if category == amenityCategoryAll {
		var types []string
		for _, c := range amenityCategoryOrder {
			types = append(types, amenityCategoryTypes[c]...)
		}
		return types, true
	}
	types, ok := amenityCategoryTypes[category]
	return types, ok
}

// amenityPlace is the minimum the nearby search needs about a place.
type amenityPlace struct {
	LocationID uuid.UUID
	Name       string
	Category   string // stored location_type
	Latitude   float64
	Longitude  float64
}

type AmenityStore interface {
	// Candidates returns places of the given types inside the box. The caller
	// does the exact radius cut, sorting and limiting.
	Candidates(ctx context.Context, types []string, box geoBox) ([]amenityPlace, error)
	// HoursFor returns the opening slots for the given places in one call.
	// A place missing from the map has no hours stored.
	HoursFor(ctx context.Context, ids []uuid.UUID) (map[uuid.UUID][]openingSlot, error)
	// Source names the data source, returned to clients ("placeholder" or "db").
	Source() string
}

var (
	amenityStoreOnce sync.Once
	amenityStoreInst AmenityStore
)

// currentAmenityStore picks the store from amenities.source once. It is chosen
// lazily because Viper reads config.yaml after package initialisation. The
// default is the database, so demo data is only served when asked for.
func currentAmenityStore() AmenityStore {
	amenityStoreOnce.Do(func() {
		switch source := strings.ToLower(strings.TrimSpace(viper.GetString("amenities.source"))); source {
		case "placeholder":
			logrus.Warn("amenities: serving placeholder data (amenities.source = placeholder)")
			amenityStoreInst = newPlaceholderStore()
		case "", "db":
			amenityStoreInst = dbAmenityStore{}
		default:
			logrus.Errorf("amenities: unknown amenities.source %q, using db", source)
			amenityStoreInst = dbAmenityStore{}
		}
	})
	return amenityStoreInst
}

// ---------------------------------------------------------------------------
// Placeholder store
// ---------------------------------------------------------------------------

type placeholderAmenity struct {
	place amenityPlace
	hours []openingSlot
}

type placeholderStore struct {
	places []placeholderAmenity
}

func (s *placeholderStore) Source() string { return "placeholder" }

func (s *placeholderStore) Candidates(_ context.Context, types []string, box geoBox) ([]amenityPlace, error) {
	wanted := make(map[string]struct{}, len(types))
	for _, t := range types {
		wanted[t] = struct{}{}
	}

	out := make([]amenityPlace, 0)
	for _, p := range s.places {
		if _, ok := wanted[p.place.Category]; !ok {
			continue
		}
		if box.contains(p.place.Latitude, p.place.Longitude) {
			out = append(out, p.place)
		}
	}
	return out, nil
}

func (s *placeholderStore) HoursFor(_ context.Context, ids []uuid.UUID) (map[uuid.UUID][]openingSlot, error) {
	wanted := make(map[uuid.UUID]struct{}, len(ids))
	for _, id := range ids {
		wanted[id] = struct{}{}
	}

	out := make(map[uuid.UUID][]openingSlot)
	for _, p := range s.places {
		if _, ok := wanted[p.place.LocationID]; ok && len(p.hours) > 0 {
			out[p.place.LocationID] = append([]openingSlot(nil), p.hours...)
		}
	}
	return out, nil
}

// --- helpers to describe placeholder hours ---------------------------------

// hm converts a 24-hour clock time to minutes from midnight. hm(24, 0) = 1440.
func hm(hour, minute int) int { return hour*60 + minute }

type window struct{ opens, closes int }

var allWeek = []time.Weekday{
	time.Sunday, time.Monday, time.Tuesday, time.Wednesday,
	time.Thursday, time.Friday, time.Saturday,
}

func weekExcept(skip ...time.Weekday) []time.Weekday {
	var days []time.Weekday
outer:
	for _, d := range allWeek {
		for _, s := range skip {
			if d == s {
				continue outer
			}
		}
		days = append(days, d)
	}
	return days
}

func slotsOn(days []time.Weekday, windows ...window) []openingSlot {
	var slots []openingSlot
	for _, d := range days {
		for _, w := range windows {
			slots = append(slots, openingSlot{Weekday: d, OpensAt: w.opens, ClosesAt: w.closes})
		}
	}
	return slots
}

// Placeholder places sit around the campus centre taken from
// parser/locations.geojson. Names are clearly marked "Demo" so they are never
// mistaken for real places. IDs are fixed so clients can key on them.
const (
	placeholderCenterLat = 26.5094
	placeholderCenterLng = 80.2350
)

func newPlaceholderStore() *placeholderStore {
	at := func(dLat, dLng float64) (float64, float64) {
		return placeholderCenterLat + dLat, placeholderCenterLng + dLng
	}
	place := func(id, name, category string, dLat, dLng float64, hours []openingSlot) placeholderAmenity {
		lat, lng := at(dLat, dLng)
		return placeholderAmenity{
			place: amenityPlace{
				LocationID: uuid.MustParse(id),
				Name:       name,
				Category:   category,
				Latitude:   lat,
				Longitude:  lng,
			},
			hours: hours,
		}
	}

	messMeals := []window{
		{hm(7, 30), hm(9, 30)},   // breakfast
		{hm(12, 0), hm(14, 0)},   // lunch
		{hm(17, 0), hm(18, 0)},   // snacks
		{hm(19, 30), hm(21, 30)}, // dinner
	}

	return &placeholderStore{places: []placeholderAmenity{
		// Canteens
		place("00000000-0000-4000-8000-000000000001", "Demo Canteen A", "canteen", 0.0010, 0.0008,
			slotsOn(allWeek, window{hm(8, 0), hm(22, 0)})),
		place("00000000-0000-4000-8000-000000000002", "Demo Night Canteen", "canteen", -0.0020, 0.0030,
			slotsOn(allWeek, window{hm(22, 0), hm(3, 0)})), // overnight
		place("00000000-0000-4000-8000-000000000003", "Demo Canteen C", "canteen", 0.0045, -0.0040,
			nil), // no hours → "Hours not confirmed"

		// Messes
		place("00000000-0000-4000-8000-000000000004", "Demo Hall Mess 1", "mess", -0.0012, -0.0015,
			slotsOn(allWeek, messMeals...)), // split meal times
		place("00000000-0000-4000-8000-000000000005", "Demo Hall Mess 2", "mess", 0.0030, 0.0050,
			slotsOn(weekExcept(time.Sunday), messMeals...)), // closed on Sunday
		place("00000000-0000-4000-8000-000000000006", "Demo Hall Mess 3", "mess", -0.0060, 0.0010,
			nil),

		// Other food outlets
		place("00000000-0000-4000-8000-000000000007", "Demo Juice Corner", "food_outlet", 0.0005, -0.0006,
			slotsOn(weekExcept(time.Sunday), window{hm(10, 0), hm(23, 0)})),
		place("00000000-0000-4000-8000-000000000008", "Demo 24h Cafe", "food_outlet", -0.0025, -0.0035,
			slotsOn(allWeek, window{hm(0, 0), hm(24, 0)})), // open 24 hours
		place("00000000-0000-4000-8000-000000000009", "Demo Bakery", "food_outlet", 0.0070, 0.0020,
			slotsOn(allWeek, window{hm(9, 0), hm(21, 0)})),
		place("00000000-0000-4000-8000-000000000010", "Demo Food Stall", "food_outlet", 0.0015, 0.0065,
			nil),

		// Cycle shops
		place("00000000-0000-4000-8000-000000000011", "Demo Cycle Shop", "cycle", -0.0008, 0.0012,
			slotsOn(weekExcept(time.Sunday), window{hm(9, 0), hm(13, 0)}, window{hm(15, 0), hm(19, 0)})), // lunch break
		place("00000000-0000-4000-8000-000000000012", "Demo Cycle Repair", "cycle", 0.0040, -0.0010,
			slotsOn(weekExcept(time.Tuesday), window{hm(10, 0), hm(18, 0)})),
		place("00000000-0000-4000-8000-000000000013", "Demo Cycle Point", "cycle", -0.0090, -0.0060,
			nil),
	}}
}
