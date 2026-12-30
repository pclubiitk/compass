// Routing between two points, backed by the OSRM servers in /routing.
// The source is either a saved location or raw coordinates (the user's current
// location); the destination is always a saved location.
package maps

import (
	"compass/connections"
	"compass/model"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
	"github.com/sirupsen/logrus"
	"github.com/spf13/viper"
)

// Must match the bounding box in routing/scripts/prepare.sh. OSRM has no road
// data outside it, so requests outside get a clear error instead of a failed route.
const (
	coverageMinLng = 80.21
	coverageMinLat = 26.49
	coverageMaxLng = 80.26
	coverageMaxLat = 26.54
)

var (
	errNoRoute            = errors.New("no route between the points for this mode")
	errNoSegment          = errors.New("a point is not near a road or path for this mode")
	errRoutingUnavailable = errors.New("routing service unavailable")
)

// Each travel mode is served by its own OSRM process. The URLs can be overridden
// in config (osrm.walk_url, osrm.cycle_url, osrm.drive_url).
type routeMode struct {
	configKey string
	fallback  string
}

var routeModes = map[string]routeMode{
	"walk":  {configKey: "osrm.walk_url", fallback: "http://127.0.0.1:5000"},
	"cycle": {configKey: "osrm.cycle_url", fallback: "http://127.0.0.1:5001"},
	"drive": {configKey: "osrm.drive_url", fallback: "http://127.0.0.1:5002"},
}

type routePoint struct {
	Latitude  float64 `json:"latitude"`
	Longitude float64 `json:"longitude"`
}

// POST body rather than query params: gin.Logger writes query strings to the
// access log, and the source may be the user's exact current location.
type routeRequest struct {
	Mode           string      `json:"mode"`
	ToLocationID   uuid.UUID   `json:"toLocationId" binding:"required"`
	FromLocationID *uuid.UUID  `json:"fromLocationId"`
	From           *routePoint `json:"from"`
}

type routeGeometry struct {
	Type        string       `json:"type"`
	Coordinates [][2]float64 `json:"coordinates"`
}

type routeResponse struct {
	Mode            string        `json:"mode"`
	DistanceMeters  float64       `json:"distanceMeters"`
	DurationSeconds float64       `json:"durationSeconds"`
	Geometry        routeGeometry `json:"geometry"`
}

type osrmRoute struct {
	Distance float64       `json:"distance"`
	Duration float64       `json:"duration"`
	Geometry routeGeometry `json:"geometry"`
}

type osrmResponse struct {
	Code   string      `json:"code"`
	Routes []osrmRoute `json:"routes"`
}

var routeClient = &http.Client{Timeout: 5 * time.Second}

// POST /api/maps/route
func routeHandler(c *gin.Context) {
	var req routeRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "toLocationId is required"})
		return
	}

	mode, ok := routeModes[req.Mode]
	if !ok {
		c.JSON(http.StatusBadRequest, gin.H{"error": "mode must be walk, cycle or drive"})
		return
	}

	if (req.FromLocationID == nil) == (req.From == nil) {
		c.JSON(http.StatusBadRequest, gin.H{"error": "provide exactly one of fromLocationId or from"})
		return
	}

	dest, err := findApprovedLocation(req.ToLocationID)
	if err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "destination not found"})
		return
	}

	var origin routePoint
	if req.FromLocationID != nil {
		origin, err = findApprovedLocation(*req.FromLocationID)
		if err != nil {
			c.JSON(http.StatusNotFound, gin.H{"error": "source location not found"})
			return
		}
	} else {
		if !validCoordinates(*req.From) {
			c.JSON(http.StatusBadRequest, gin.H{"error": "from coordinates are out of range"})
			return
		}
		origin = *req.From
	}

	if !inCoverage(origin) || !inCoverage(dest) {
		c.JSON(http.StatusUnprocessableEntity, gin.H{"error": "routing is only available within the campus area"})
		return
	}

	route, err := fetchRoute(c.Request.Context(), routeClient, baseURLFor(mode), origin, dest)
	switch {
	case errors.Is(err, errNoRoute):
		c.JSON(http.StatusUnprocessableEntity, gin.H{"error": "no route found for this mode between these points"})
		return
	case errors.Is(err, errNoSegment):
		c.JSON(http.StatusUnprocessableEntity, gin.H{"error": "one of the points is too far from a road or path for this mode"})
		return
	case err != nil:
		// Logged without coordinates
		logrus.WithError(err).WithField("mode", req.Mode).Error("routing request failed")
		c.JSON(http.StatusBadGateway, gin.H{"error": "routing is unavailable right now"})
		return
	}

	c.JSON(http.StatusOK, routeResponse{
		Mode:            req.Mode,
		DistanceMeters:  route.Distance,
		DurationSeconds: route.Duration,
		Geometry:        route.Geometry,
	})
}

// findApprovedLocation returns the coordinates of a publicly visible location.
func findApprovedLocation(id uuid.UUID) (routePoint, error) {
	var loc model.Location
	err := connections.DB.
		Model(&model.Location{}).
		Select("latitude", "longitude").
		Where("location_id = ? AND status = ?", id, model.Approved).
		First(&loc).Error
	if err != nil {
		return routePoint{}, err
	}
	return routePoint{Latitude: float64(loc.Latitude), Longitude: float64(loc.Longitude)}, nil
}

func baseURLFor(mode routeMode) string {
	base := viper.GetString(mode.configKey)
	if base == "" {
		base = mode.fallback
	}
	return strings.TrimRight(base, "/")
}

func validCoordinates(p routePoint) bool {
	return p.Latitude >= -90 && p.Latitude <= 90 && p.Longitude >= -180 && p.Longitude <= 180
}

func inCoverage(p routePoint) bool {
	return p.Longitude >= coverageMinLng && p.Longitude <= coverageMaxLng &&
		p.Latitude >= coverageMinLat && p.Latitude <= coverageMaxLat
}

// fetchRoute asks one OSRM process for a route. The profile in the URL is
// ignored by osrm-routed (the profile is fixed when the data is built), so the
// same path works for every mode.
func fetchRoute(ctx context.Context, client *http.Client, baseURL string, from, to routePoint) (osrmRoute, error) {
	url := fmt.Sprintf(
		"%s/route/v1/driving/%.6f,%.6f;%.6f,%.6f?overview=full&geometries=geojson",
		baseURL, from.Longitude, from.Latitude, to.Longitude, to.Latitude,
	)

	httpReq, err := http.NewRequestWithContext(ctx, http.MethodGet, url, nil)
	if err != nil {
		return osrmRoute{}, fmt.Errorf("%w: %v", errRoutingUnavailable, err)
	}

	resp, err := client.Do(httpReq)
	if err != nil {
		return osrmRoute{}, fmt.Errorf("%w: %v", errRoutingUnavailable, err)
	}
	defer resp.Body.Close()

	// OSRM returns a JSON body with a "code" even on 4xx (NoRoute, NoSegment),
	// so the status code is not checked here.
	body, err := io.ReadAll(io.LimitReader(resp.Body, 1<<20))
	if err != nil {
		return osrmRoute{}, fmt.Errorf("%w: %v", errRoutingUnavailable, err)
	}

	var out osrmResponse
	if err := json.Unmarshal(body, &out); err != nil {
		return osrmRoute{}, fmt.Errorf("%w: unreadable response (status %d)", errRoutingUnavailable, resp.StatusCode)
	}

	switch out.Code {
	case "Ok":
		if len(out.Routes) == 0 {
			return osrmRoute{}, fmt.Errorf("%w: ok response without routes", errRoutingUnavailable)
		}
		return out.Routes[0], nil
	case "NoRoute":
		return osrmRoute{}, errNoRoute
	case "NoSegment":
		return osrmRoute{}, errNoSegment
	default:
		return osrmRoute{}, fmt.Errorf("%w: osrm code %q", errRoutingUnavailable, out.Code)
	}
}
