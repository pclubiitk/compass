package model

import (
	"compass/model/puppylove"
	"time"

	"github.com/google/uuid"
	"gorm.io/gorm"
)

type Role int

const (
	SuperAdminRole     Role = 101 // "superadmin"
	PuppyLoveAdminRole Role = 101 // "puppyloveadmin"
	AdminRole          Role = 100 // "admin"
	Bot                Role = 99  // "bot"
	UserRole           Role = 50  // "user"
	// TODO: add roles like Super Admin, Visitors
)

type User struct {
	CreatedAt time.Time      `json:"-"`
	UpdatedAt time.Time      `json:"-"`
	DeletedAt gorm.DeletedAt `gorm:"index"`

	// Internal fields
	UserID            uuid.UUID `gorm:"type:uuid;default:gen_random_uuid();primaryKey"`
	Email             string    `gorm:"unique" json:"email"`
	ProfilePic        bool      `json:"profilePic"`
	ProfilePicRemoved bool      `json:"-"`
	Password          string    `json:"password"`
	IsVerified        bool      `json:"-"`
	VerificationToken string    `json:"-"` //erased after verification
	Role              Role      `json:"role" gorm:"type:int;"`

	// Search Profile
	Profile          Profile                    `gorm:"foreignKey:UserID;references:UserID;constraint:OnUpdate:CASCADE,OnDelete:CASCADE;" json:"profile"`
	PuppyLoveProfile puppylove.PuppyLoveProfile `gorm:"foreignKey:UserID;references:UserID;constraint:OnUpdate:CASCADE,OnDelete:CASCADE;" json:"puppylove_profile,omitempty"`

	// Compass Fields
	ContributedLocations []Location  `gorm:"foreignKey:ContributedBy;references:UserID"`
	ContributedReview    []Review    `gorm:"foreignKey:ContributedBy;references:UserID"`
	ContributedNotice    []Notice    `gorm:"foreignKey:ContributedBy;references:UserID"`
	PersonalEvents       []UserEvent `gorm:"foreignKey:ContributedBy;references:UserID"`
	BioPics              []Image     `gorm:"polymorphic:ParentAsset;" json:"biopics"`
	// CalendarToken is a stable secret token embedded in the user's webcal subscription URL.
	// External calendar clients (Google, Apple, Outlook) poll this URL without cookies.
	// The token acts as the credential — rotating it revokes old subscription URLs.
	CalendarToken string `gorm:"type:uuid;default:gen_random_uuid()" json:"-"`
	// in the syntax * makes it a pointer and when it is null, it return null in json instead of a default values
}
