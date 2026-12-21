// Opening hours endpoints for the amenities feature.
//
//	GET /api/maps/location/:id/hours   public — weekly hours of an approved location
//	PUT /api/maps/location/:id/hours   admin  — replace a location's whole week
//
// Times are "HH:MM" in 24-hour format in the amenities timezone. closesAt may be
// "24:00" (until midnight); closesAt earlier than opensAt means the slot runs
// past midnight. An empty slots list clears the hours ("Hours not confirmed").
package maps

import (
	"compass/connections"
	"compass/model"
	"errors"
	"fmt"
	"net/http"
	"sort"
	"strconv"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
	"github.com/sirupsen/logrus"
	"gorm.io/gorm"
)

// Upper bound on slots per location: 7 days × several meal windows is ~30.
const maxHoursSlots = 50

type hoursSlotRequest struct {
	Weekday  *int   `json:"weekday"` // 0 = Sunday … 6 = Saturday; pointer so a missing value is not read as Sunday
	OpensAt  string `json:"opensAt"`
	ClosesAt string `json:"closesAt"`
}

type setHoursRequest struct {
	Slots *[]hoursSlotRequest `json:"slots"` // pointer so a missing field is an error, while [] clears
}

type hoursSlotResponse struct {
	Weekday  int    `json:"weekday"`
	Day      string `json:"day"`
	OpensAt  string `json:"opensAt"`
	ClosesAt string `json:"closesAt"`
}

type locationHoursResponse struct {
	LocationID uuid.UUID           `json:"locationId"`
	Confirmed  bool                `json:"confirmed"` // false = no hours stored
	Hours      []hoursSlotResponse `json:"hours"`
	UpdatedAt  *time.Time          `json:"updatedAt,omitempty"`
	Timezone   string              `json:"timezone"`
}

// parseClock reads "HH:MM" (24-hour) into minutes from midnight. "24:00" is only
// accepted when allowMidnightEnd is set (closing times).
func parseClock(raw string, allowMidnightEnd bool) (int, bool) {
	if len(raw) != 5 || raw[2] != ':' {
		return 0, false
	}
	h, errH := strconv.Atoi(raw[:2])
	m, errM := strconv.Atoi(raw[3:])
	if errH != nil || errM != nil || m < 0 || m > 59 || h < 0 {
		return 0, false
	}
	if h == 24 && m == 0 && allowMidnightEnd {
		return minutesPerDay, true
	}
	if h > 23 {
		return 0, false
	}
	return h*60 + m, true
}

func formatClock(minutes int) string {
	return fmt.Sprintf("%02d:%02d", minutes/60, minutes%60)
}

// slotsFromRequest converts and validates the request. Errors name the slot by
// its position so an admin form can point at the right row.
func slotsFromRequest(req []hoursSlotRequest) ([]openingSlot, error) {
	if len(req) > maxHoursSlots {
		return nil, fmt.Errorf("at most %d slots are allowed", maxHoursSlots)
	}
	slots := make([]openingSlot, 0, len(req))
	for i, r := range req {
		n := i + 1
		if r.Weekday == nil || *r.Weekday < 0 || *r.Weekday > 6 {
			return nil, fmt.Errorf("slot %d: weekday must be 0 (Sunday) to 6 (Saturday)", n)
		}
		opens, ok := parseClock(r.OpensAt, false)
		if !ok {
			return nil, fmt.Errorf("slot %d: opensAt must be HH:MM between 00:00 and 23:59", n)
		}
		closes, ok := parseClock(r.ClosesAt, true)
		if !ok {
			return nil, fmt.Errorf("slot %d: closesAt must be HH:MM between 00:01 and 24:00", n)
		}
		if closes == 0 { // "00:00" as a closing time means midnight at the end of the day
			closes = minutesPerDay
		}
		s := openingSlot{Weekday: time.Weekday(*r.Weekday), OpensAt: opens, ClosesAt: closes}
		if !s.valid() {
			return nil, fmt.Errorf("slot %d: opensAt and closesAt must differ", n)
		}
		slots = append(slots, s)
	}
	if err := checkSlotOverlaps(slots); err != nil {
		return nil, err
	}
	return slots, nil
}

// checkSlotOverlaps lays all slots on one week-long timeline (overnight slots
// spill into the next day, Saturday night into Sunday) and rejects overlaps.
// Slots that only touch (one ends as the next starts) are allowed.
func checkSlotOverlaps(slots []openingSlot) error {
	if len(slots) < 2 {
		return nil
	}
	const week = 7 * minutesPerDay
	type span struct {
		start, end int
		slot       openingSlot
	}
	spans := make([]span, 0, len(slots))
	for _, s := range slots {
		dayStart := int(s.Weekday) * minutesPerDay
		closes := s.ClosesAt
		if closes < s.OpensAt {
			closes += minutesPerDay
		}
		spans = append(spans, span{start: dayStart + s.OpensAt, end: dayStart + closes, slot: s})
	}
	sort.Slice(spans, func(i, j int) bool { return spans[i].start < spans[j].start })

	describe := func(s openingSlot) string {
		return fmt.Sprintf("%s %s–%s", s.Weekday, formatClock(s.OpensAt), formatClock(s.ClosesAt))
	}
	for i := 1; i < len(spans); i++ {
		if spans[i].start < spans[i-1].end {
			return fmt.Errorf("slots overlap: %s and %s", describe(spans[i-1].slot), describe(spans[i].slot))
		}
	}
	first, last := spans[0], spans[len(spans)-1]
	if last.end > week && last.end-week > first.start {
		return fmt.Errorf("slots overlap: %s and %s", describe(last.slot), describe(first.slot))
	}
	return nil
}

func hoursResponse(locationID uuid.UUID, rows []model.LocationHours) locationHoursResponse {
	resp := locationHoursResponse{
		LocationID: locationID,
		Confirmed:  len(rows) > 0,
		Hours:      make([]hoursSlotResponse, 0, len(rows)),
	}
	if tz, err := amenityLocation(); err == nil {
		resp.Timezone = tz.String()
	}
	for _, r := range rows {
		resp.Hours = append(resp.Hours, hoursSlotResponse{
			Weekday:  int(r.Weekday),
			Day:      time.Weekday(r.Weekday).String(),
			OpensAt:  formatClock(int(r.OpensAt)),
			ClosesAt: formatClock(int(r.ClosesAt)),
		})
		if resp.UpdatedAt == nil || r.UpdatedAt.After(*resp.UpdatedAt) {
			updated := r.UpdatedAt
			resp.UpdatedAt = &updated
		}
	}
	return resp
}

func loadLocationHours(db *gorm.DB, locationID uuid.UUID) ([]model.LocationHours, error) {
	var rows []model.LocationHours
	err := db.Where("location_id = ?", locationID).Order("weekday, opens_at").Find(&rows).Error
	return rows, err
}

// locationHoursProvider serves GET /location/:id/hours (public, approved only).
func locationHoursProvider(c *gin.Context) {
	locationID, err := uuid.Parse(c.Param("id"))
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Invalid location ID format"})
		return
	}

	var loc model.Location
	if err := connections.DB.Select("location_id").
		Where("location_id = ? AND status = ?", locationID, model.Approved).
		First(&loc).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			c.JSON(http.StatusNotFound, gin.H{"error": "Location not found"})
			return
		}
		logrus.WithError(err).Error("Failed to fetch location for hours")
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to fetch location"})
		return
	}

	rows, err := loadLocationHours(connections.DB, locationID)
	if err != nil {
		logrus.WithError(err).Error("Failed to fetch location hours")
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to fetch opening hours"})
		return
	}

	c.JSON(http.StatusOK, hoursResponse(locationID, rows))
}

// setLocationHours serves PUT /location/:id/hours (admin). The request is the
// complete week; existing rows are replaced in one transaction so a failed save
// never leaves a half-updated week.
func setLocationHours(c *gin.Context) {
	locationID, err := uuid.Parse(c.Param("id"))
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Invalid location ID format"})
		return
	}

	var input setHoursRequest
	if err := c.ShouldBindJSON(&input); err != nil {
		logrus.WithError(err).Warn("JSON binding failed")
		c.JSON(http.StatusBadRequest, gin.H{"error": "Invalid request format"})
		return
	}
	if input.Slots == nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "slots is required (send [] to clear the hours)"})
		return
	}

	slots, err := slotsFromRequest(*input.Slots)
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}

	var loc model.Location
	if err := connections.DB.Select("location_id").
		Where("location_id = ?", locationID).
		First(&loc).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			c.JSON(http.StatusNotFound, gin.H{"error": "Location not found"})
			return
		}
		logrus.WithError(err).Error("Failed to fetch location for hours")
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to fetch location"})
		return
	}

	rows := make([]model.LocationHours, 0, len(slots))
	for _, s := range slots {
		rows = append(rows, model.LocationHours{
			LocationId: locationID,
			Weekday:    int16(s.Weekday),
			OpensAt:    int16(s.OpensAt),
			ClosesAt:   int16(s.ClosesAt),
		})
	}

	err = connections.DB.Transaction(func(tx *gorm.DB) error {
		if err := tx.Where("location_id = ?", locationID).Delete(&model.LocationHours{}).Error; err != nil {
			return err
		}
		if len(rows) > 0 {
			if err := tx.Create(&rows).Error; err != nil {
				return err
			}
		}
		return nil
	})
	if err != nil {
		logrus.WithError(err).Error("Failed to save location hours")
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to save opening hours"})
		return
	}

	saved, err := loadLocationHours(connections.DB, locationID)
	if err != nil {
		logrus.WithError(err).Error("Failed to reload location hours")
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Hours saved but could not be reloaded"})
		return
	}

	logrus.Infof("amenities: opening hours updated for location %s (%d slots)", locationID, len(saved))
	c.JSON(http.StatusOK, hoursResponse(locationID, saved))
}
