// Define routes like /directions, /location, etc.
package maps

import (
	"compass/middleware"

	"github.com/gin-gonic/gin"
)

func Router(r *gin.Engine) {
	maps := r.Group("/api/maps")
	{
		maps.Use(func(c *gin.Context) { middleware.UnderDev(c, "maps") })
		// Public routes, will not require login, static data providers
		// use https://gin-gonic.com/en/docs/examples/param-in-path/ and structure the paths to support specific id, and pagination
		maps.GET("/notice", noticeProvider) // provides notice in two ways either all at once or page wise with help of url query parameters
		maps.GET("/notice/:id", noticeDetailProvider)
		maps.GET("/location/:id", locationDetailProvider)               // provide exact details about the location using the id
		maps.GET("/locations/incremental", incrementalLocationProvider) // incremental location updates
		maps.GET("/reviews/:id/:page", reviewProvider)    // provide the reviews of the location id, most recent 50, if there are more do the pagination
        maps.GET("/location/fuzzy", FuzzySearchLocationsHandler)
        maps.GET("/notice/fuzzy", FuzzySearchNoticesHandler)
		maps.GET("/amenities/nearby", nearbyAmenitiesHandler) // places of a category near lat/lng, nearest first, with open-now status
		maps.GET("/location/:id/hours", locationHoursProvider) // weekly opening hours of an approved location
		// WebCal / ICS feed — public, token-authenticated (no session cookie required).
		// External calendar apps (Google, Apple, Outlook) poll this URL directly.
		maps.GET("/calendar/:token", calendarFeedHandler)

		// User-protected routes
		user := maps.Group("/")
		user.Use(middleware.UserAuthenticator, middleware.EmailVerified)
		user.POST("/review", addReview)                 // add a review in the rabbit mq queue for processing
		user.GET("/my/reviews", getMyReviews)           // fetch the authenticated user's contributed reviews
		user.POST("/location", requestLocationAddition) // add a location request in the table
		// Personal calendar events
		user.GET("/user-events", getUserEvents)              // fetch all personal events for the authenticated user
		user.POST("/user-event", createUserEvent)            // create a new personal event
		user.POST("/user-events/batch", batchCreateUserEvents) // bulk-create personal events (timetable import)
		user.DELETE("/user-events/classes", deleteAllClassEvents) // delete all class events (timetable clear)
		user.PUT("/user-event/:id", updateUserEvent)         // update a personal event (owner only)
		user.DELETE("/user-event/:id", deleteUserEvent)      // delete a personal event (owner only)
		// Calendar sync token management (authenticated)
		user.GET("/calendar/token", getCalendarToken)                      // get current token + webcal URL
		user.POST("/calendar/token/regenerate", regenerateCalendarToken)   // rotate token (invalidates old URL)

		// Next we will add user navigation, and location sharing feature
		// ...

		// Admin-protected routes
		admin := maps.Group("/")
		// Static data on dashboard
		admin.Use(middleware.UserAuthenticator, middleware.AdminAuthenticator)
		admin.GET("/logs", systemLogsProvider)
		admin.GET("/flag", flaggedReviewsProvider)
		admin.GET("/newLocation", locationRequestProvider)
		admin.GET("/indicators", indicatorProvider)
		// Actions
		admin.POST("/flag/:id", flagAction) // Allow action like allow or declined, in case of negative action add a mail request in the queue for the mail worker to send a mail of rejection to the user		admin.POST("/location/:id", locationAction) // Allow the action of user like allow or declined
		
		admin.POST("/notice", addNotice)
		admin.POST("/location/:id", LocationAction) // Allow the action of user like allow or declined
		admin.POST("/make-admin", makeAdminHandler)
		admin.POST("/remove-admin", demoteAdminHandler)
		admin.DELETE("/deleteNotice/:id", deleteNotice)
		admin.PUT("/editNotice/:id", editNotice)
		admin.PUT("/editLocation/:id", editLocation)
		admin.PUT("/location/:id/hours", setLocationHours) // replace a location's weekly opening hours
		// TODO: add a env reload route for admin
	}
}
