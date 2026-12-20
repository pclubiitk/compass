// Initialize routes related to authentication: /login, /signup, /logout
// Use handlers defined in a separate file
package auth

import (
	"compass/middleware"
	"compass/puppylove"
	"net/http"

	"github.com/gin-gonic/gin"
)

func Router(r *gin.Engine) {
	auth := r.Group("/api/auth")
	{
		auth.POST("/login", loginHandler)
		auth.POST("/signup", signupHandler)
		auth.GET("/logout", logoutHandler)
		auth.GET("/verify", verificationRateLimit, verificationHandler)
		auth.POST("/forgot-password", forgotPasswordHandler)
		auth.POST("/reset-password", resetPasswordHandler)
		// Middleware will handel not login state
		auth.GET("/me", middleware.UserAuthenticator, func(c *gin.Context) {
			val, exists := c.Get("visibility")
			// get the user role
			role := c.GetInt("userRole")
			rollNo, _ := c.Get("rollNo")

			// ensure it exists and is a boolean
			isVisible, ok := val.(bool)

			if !exists || !ok {
				// fallback
				isVisible = false
			}
			// TODO: A database query can be heavy here.
			puppyLoveEnabled := puppylove.IsPuppyLoveEnabled()
			puppyLovePermitted := puppylove.IsPuppyLovePermitted()
			puppyLovePublished := puppylove.IsPuppyLoveResultsPublished()
			// 200,202: logged in + visible
			if isVisible {
				if !puppyLoveEnabled {
					// 200: puppylove disabled
					c.JSON(http.StatusOK, gin.H{"success": true, "role": role})
				} else {
					// 202: puppylove enabled
					c.JSON(http.StatusAccepted, gin.H{"success": true, "role": role, "permit": puppyLovePermitted, "publish": puppyLovePublished, "rollNo": rollNo})
				}
			} else {
				// 203: logged in + hidden
				c.JSON(http.StatusNonAuthoritativeInfo, gin.H{"success": true, "role": role, "status": "hidden", "rollNo": rollNo})
			}
		})
	}
	profile := r.Group("/api/profile")
	{
		profile.Use(middleware.UserAuthenticator)
		profile.GET("", getProfileHandler)
		profile.POST("", updateProfile)
		profile.POST("/pfp", UploadProfileImage)
		profile.DELETE("/pfp", DeleteProfileImage)
		profile.GET("/oa", autoC)
	}

	user := r.Group("/api/user")
	{
		user.Use(middleware.UserAuthenticator, middleware.AdminAuthenticator)
		user.GET("", getUserByEmail)
		user.GET("/list", listUsersHandler)
	}

}
