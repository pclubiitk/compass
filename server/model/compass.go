package model

import (
	"time"

	"github.com/google/uuid"
	"gorm.io/gorm"
)

type Status string

const (
	Pending       Status = "pending"
	Approved      Status = "approved"
	Rejected      Status = "rejected"      // if rejected by admin finally
	RejectedByBot Status = "rejectedByBot" // if rejected by bot
)

type Location struct {
	CreatedAt     time.Time
	UpdatedAt     time.Time
	DeletedAt     gorm.DeletedAt `gorm:"index"`
	LocationId    uuid.UUID      `json:"locationId" gorm:"type:uuid;default:gen_random_uuid();primaryKey"`
	Name          string         `json:"name" binding:"required"`
	Description   string         `json:"description"`
	Latitude      float32        `json:"latitude" binding:"required"`
	Longitude     float32        `json:"longitude" binding:"required"`
	LocationType  string         `json:"locationType"`
	Layer         int            `json:"layer"`
	Status        Status         `json:"status" gorm:"type:varchar(20);check:status IN ('pending','approved','rejected')"`          // once the location is approved by the admin it will be publicly available
	ContributedBy uuid.UUID      `json:"contributedBy"`                                                                             // This is the foreign key
	User          *User          `gorm:"foreignKey:ContributedBy;references:UserID;constraint:OnUpdate:CASCADE,OnDelete:SET NULL;"` // many location to single user binding
	AverageRating float32        `json:"avgRating"`
	ReviewCount   int64          `json:"reviewCount"`
	Tag           string         `json:"tag"`
	Contact       string         `json:"contact"`
	Time          string         `json:"time"`
	Reviews       []Review       `gorm:"foreignKey:LocationId;references:LocationId"` // one location to multi review binding
	Hours         []LocationHours `gorm:"foreignKey:LocationId;references:LocationId;constraint:OnUpdate:CASCADE,OnDelete:CASCADE;" json:"-"` // weekly opening hours (amenities)
	CoverPic      *Image         `gorm:"polymorphic:ParentAsset;" json:"coverpic"`
	BioPics       []Image        `gorm:"polymorphic:ParentAsset;" json:"biopics"`
}

type Notice struct { // change this to ritika's PR, can remove the contributedBy field
	CreatedAt     time.Time      `json:"created_at"`
	UpdatedAt     time.Time      `json:"-"`
	DeletedAt     gorm.DeletedAt `gorm:"index" json:"-"`
	Entity        string         `json:"entity"`       // Department / Club / Cell
	EventTime     time.Time      `json:"eventTime"`    // When the event/notice is relevant
	EventEndTime  time.Time      `json:"eventEndTime"` // When the event/notice is relevant
	Location      string         `json:"location"`     // Venue or online link
	NoticeId      uuid.UUID      `gorm:"type:uuid;default:gen_random_uuid();primaryKey"`
	Title         string         `json:"title" binding:"required"`
	Description   string         `gorm:"type:text" json:"description"`
	Body          string         `json:"body,omitempty"` // added omitempty
	ContributedBy uuid.UUID      `json:"contributedBy"`
	User          *User          `gorm:"foreignKey:ContributedBy;references:UserID;constraint:OnUpdate:CASCADE,OnDelete:SET NULL;" json:"user,omitempty"`
	CoverPic      *Image         `gorm:"polymorphic:ParentAsset;" json:"coverpic,omitempty"`
	BioPics       []Image        `gorm:"polymorphic:ParentAsset;" json:"biopics,omitempty"`
}

type Review struct {
    CreatedAt     time.Time
    UpdatedAt     time.Time
    DeletedAt     gorm.DeletedAt `gorm:"index"`
    ReviewId      uuid.UUID      `gorm:"type:uuid;default:gen_random_uuid();primaryKey" json:"reviewId"`
    Description   string         `gorm:"type:text" json:"description"`
    Rating        int8           `json:"rating"`
    Status        Status         `gorm:"type:varchar(20);check:status IN ('pending','approved','rejected', 'rejectedByBot')" json:"status"`
    ContributedBy uuid.UUID      `json:"contributedBy"`
    LocationId    uuid.UUID      `json:"locationId"`
    User          *User          `gorm:"foreignKey:ContributedBy;references:UserID;constraint:OnUpdate:CASCADE,OnDelete:SET NULL;" json:"user"`
    Images        []Image        `gorm:"polymorphic:ParentAsset;polymorphicValue:Review" json:"images"`
}

// UserEvent represents a personal calendar event created by a user.
// Completely separate from admin-published Notices.
// Users can only see, edit, and delete their own events.
type UserEvent struct {
	CreatedAt            time.Time      `json:"created_at"`
	UpdatedAt            time.Time      `json:"-"`
	DeletedAt            gorm.DeletedAt `gorm:"index" json:"-"`
	EventId              uuid.UUID      `gorm:"type:uuid;default:gen_random_uuid();primaryKey" json:"eventId"`
	Title                string         `json:"title" binding:"required"`
	Description          string         `gorm:"type:text" json:"description"`
	EventTime            time.Time      `json:"eventTime"`
	EventEndTime         time.Time      `json:"eventEndTime"`
	Color                string         `json:"color"`
	RecurrenceType       string         `json:"recurrenceType"`                    // "" (one-off) or "weekly"
	RecurrenceEnd        *time.Time     `json:"recurrenceEnd"`                     // nil = repeats forever; set to bound recurrence
	RecurrenceExceptions string         `gorm:"type:text" json:"recurrenceExceptions"` // comma-separated YYYY-MM-DD dates to skip (holidays, breaks)
	ContributedBy        uuid.UUID      `gorm:"index" json:"contributedBy"`
	User                 *User          `gorm:"foreignKey:ContributedBy;references:UserID;constraint:OnUpdate:CASCADE,OnDelete:CASCADE;" json:"-"`
}

// LocationHours is one opening window of a location on one weekday, used by the
// amenities "near me" feature to compute whether a place is open right now.
//   - Times are minutes from midnight in the amenities timezone (Asia/Kolkata).
//   - Several rows on the same weekday are allowed (e.g. mess meal times).
//   - ClosesAt < OpensAt means the window runs past midnight into the next day.
//   - ClosesAt == 1440 means "until midnight at the end of the day".
//   - A weekday with no row means closed that day; a location with no rows at
//     all means its hours are not confirmed.
//
// Rows are hard-deleted: an admin update replaces a location's full week.
type LocationHours struct {
	CreatedAt  time.Time `json:"-"`
	UpdatedAt  time.Time `json:"updatedAt"`
	HoursId    uuid.UUID `gorm:"type:uuid;default:gen_random_uuid();primaryKey" json:"-"`
	LocationId uuid.UUID `gorm:"type:uuid;not null;index;uniqueIndex:idx_location_hours_slot,priority:1" json:"locationId"`
	Weekday    int16     `gorm:"not null;check:weekday >= 0 AND weekday <= 6;uniqueIndex:idx_location_hours_slot,priority:2" json:"weekday"` // 0 = Sunday
	OpensAt    int16     `gorm:"not null;check:opens_at >= 0 AND opens_at <= 1439;uniqueIndex:idx_location_hours_slot,priority:3" json:"opensAt"`
	ClosesAt   int16     `gorm:"not null;check:closes_at >= 1 AND closes_at <= 1440" json:"closesAt"`
	// The foreign key to locations is declared on Location.Hours. A back-reference
	// here would make GORM read the relation in reverse (both sides use LocationId).
}

func (LocationHours) TableName() string { return "location_hours" }
