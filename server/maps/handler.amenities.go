package maps

import (
	"math"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
	"github.com/sirupsen/logrus"
	"github.com/spf13/viper"
)

// Defaults, used when config.yaml has no amenities block. Any of these can be
// overridden with amenities.default_radius / min_radius / max_radius /
// default_limit / max_limit.
const (
	defaultAmenityRadius = 500  // metres
	minAmenityRadius     = 50   // metres
	maxAmenityRadius     = 3000 // metres
	defaultAmenityLimit  = 20
	maxAmenityLimit      = 50
)

func amenityConfigInt(key string, fallback int) int {
	if viper.IsSet(key) {
		if v := viper.GetInt(key); v > 0 {
			return v
		}
	}
	return fallback
}

// amenityResponse is the public contract for one result. It deliberately
// excludes ownership, moderation and audit fields of model.Location.
type amenityResponse struct {
	LocationID     uuid.UUID  `json:"locationId"`
	Name           string     `json:"name"`
	Category       string     `json:"category"`
	Latitude       float64    `json:"latitude"`
	Longitude      float64    `json:"longitude"`
	DistanceMeters int        `json:"distanceMeters"`
	OpenStatus     openStatus `json:"openStatus"` // open | closed | unknown
	StatusText     string     `json:"statusText"`
	ClosesAt       *time.Time `json:"closesAt,omitempty"`
	OpensAt        *time.Time `json:"opensAt,omitempty"`
}

type nearbyCenter struct {
	Latitude  float64 `json:"latitude"`
	Longitude float64 `json:"longitude"`
}

type nearbyAmenitiesResponse struct {
	Results      []amenityResponse `json:"results"`
	Count        int               `json:"count"`
	Center       nearbyCenter      `json:"center"`
	RadiusMeters int               `json:"radiusMeters"`
	Category     string            `json:"category"`
	Source       string            `json:"source"` // "placeholder" or "db"
	ServerTime   time.Time         `json:"serverTime"`
	Timezone     string            `json:"timezone"`
}

// parseCoordinate parses lat/lng and rejects NaN and ±Inf, which
// strconv.ParseFloat accepts, as well as values outside [min, max].
func parseCoordinate(raw string, min, max float64) (float64, bool) {
	v, err := strconv.ParseFloat(strings.TrimSpace(raw), 64)
	if err != nil || math.IsNaN(v) || math.IsInf(v, 0) || v < min || v > max {
		return 0, false
	}
	return v, true
}

// parseClampedInt returns fallback when raw is empty, false when raw is not an
// integer, and otherwise the value clamped to [min, max].
func parseClampedInt(raw string, fallback, min, max int) (int, bool) {
	raw = strings.TrimSpace(raw)
	if raw == "" {
		return fallback, true
	}
	v, err := strconv.Atoi(raw)
	if err != nil {
		return 0, false
	}
	if v < min {
		v = min
	}
	if v > max {
		v = max
	}
	return v, true
}

// nearbyAmenitiesHandler serves GET /api/maps/amenities/nearby (public).
//
// Query: lat, lng (required); category = all|canteen|mess|food_outlet|cycle (default all);
// radius in metres (clamped, default 500); limit (clamped, default 20).
// Returns places within the radius, nearest first, each with its distance and
// whether it is open right now in the amenities timezone.
func nearbyAmenitiesHandler(c *gin.Context) {
	lat, ok := parseCoordinate(c.Query("lat"), -90, 90)
	if !ok {
		c.JSON(http.StatusBadRequest, gin.H{"error": "lat is required and must be a number between -90 and 90"})
		return
	}
	lng, ok := parseCoordinate(c.Query("lng"), -180, 180)
	if !ok {
		c.JSON(http.StatusBadRequest, gin.H{"error": "lng is required and must be a number between -180 and 180"})
		return
	}

	category := strings.ToLower(strings.TrimSpace(c.DefaultQuery("category", amenityCategoryAll)))
	if category == "" {
		category = amenityCategoryAll
	}
	types, ok := amenityTypesFor(category)
	if !ok {
		c.JSON(http.StatusBadRequest, gin.H{
			"error":   "unknown category",
			"allowed": append([]string{amenityCategoryAll}, amenityCategoryOrder...),
		})
		return
	}

	minRadius := amenityConfigInt("amenities.min_radius", minAmenityRadius)
	maxRadius := amenityConfigInt("amenities.max_radius", maxAmenityRadius)
	if maxRadius < minRadius {
		maxRadius = minRadius
	}
	defRadius := amenityConfigInt("amenities.default_radius", defaultAmenityRadius)
	radius, ok := parseClampedInt(c.Query("radius"), defRadius, minRadius, maxRadius)
	if !ok {
		c.JSON(http.StatusBadRequest, gin.H{"error": "radius must be a whole number of metres"})
		return
	}

	maxLimit := amenityConfigInt("amenities.max_limit", maxAmenityLimit)
	defLimit := amenityConfigInt("amenities.default_limit", defaultAmenityLimit)
	limit, ok := parseClampedInt(c.Query("limit"), defLimit, 1, maxLimit)
	if !ok {
		c.JSON(http.StatusBadRequest, gin.H{"error": "limit must be a whole number"})
		return
	}

	tz, err := amenityLocation()
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Amenities timezone is misconfigured"})
		return
	}

	ctx := c.Request.Context()
	store := currentAmenityStore()
	box := boundingBox(lat, lng, float64(radius))

	candidates, err := store.Candidates(ctx, types, box)
	if err != nil {
		logrus.Errorf("amenities: failed to fetch candidates: %v", err)
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to fetch nearby places"})
		return
	}

	ranked := rankNearby(lat, lng, float64(radius), limit, candidates)

	// Hours only for the places that survived ranking, in a single call.
	ids := make([]uuid.UUID, len(ranked))
	for i, r := range ranked {
		ids[i] = r.LocationID
	}
	hours := map[uuid.UUID][]openingSlot{}
	if len(ids) > 0 {
		hours, err = store.HoursFor(ctx, ids)
		if err != nil {
			logrus.Errorf("amenities: failed to fetch opening hours: %v", err)
			c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to fetch opening hours"})
			return
		}
	}

	now := time.Now().In(tz)
	results := make([]amenityResponse, 0, len(ranked))
	for _, r := range ranked {
		state := openStatusAt(hours[r.LocationID], now)
		results = append(results, amenityResponse{
			LocationID:     r.LocationID,
			Name:           r.Name,
			Category:       amenityCategoryOf(r.Category),
			Latitude:       r.Latitude,
			Longitude:      r.Longitude,
			DistanceMeters: int(math.Round(r.DistanceMeters)),
			OpenStatus:     state.Status,
			StatusText:     statusText(state, now),
			ClosesAt:       state.ClosesAt,
			OpensAt:        state.OpensAt,
		})
	}

	// Open/closed changes over time, so keep caching short. "private" keeps
	// shared caches from storing responses keyed on users' coordinates.
	c.Header("Cache-Control", "private, max-age=30")
	c.JSON(http.StatusOK, nearbyAmenitiesResponse{
		Results:      results,
		Count:        len(results),
		Center:       nearbyCenter{Latitude: lat, Longitude: lng},
		RadiusMeters: radius,
		Category:     category,
		Source:       store.Source(),
		ServerTime:   now,
		Timezone:     tz.String(),
	})
}
