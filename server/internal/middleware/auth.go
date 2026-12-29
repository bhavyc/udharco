package middleware

import (
	"errors"
	"net/http"
	"strings"
	"time"

	"github.com/bhavyc/udharco/server/internal/config"
	"github.com/gin-gonic/gin"
	"github.com/golang-jwt/jwt/v5"
)

type AuthUser struct {
	UserID   string `json:"userId"`
	Role     string `json:"role"` // SELLER, ANCHOR, INVESTOR, ADMIN
	EntityID string `json:"entityId"`
	Mobile   string `json:"mobile,omitempty"`
	Email    string `json:"email,omitempty"`
}

type CustomClaims struct {
	UserID   string `json:"userId"`
	Role     string `json:"role"`
	EntityID string `json:"entityId"`
	Mobile   string `json:"mobile,omitempty"`
	Email    string `json:"email,omitempty"`
	jwt.RegisteredClaims
}

// GenerateToken creates a signed JWT for platform sessions
func GenerateToken(cfg *config.Config, user AuthUser, duration time.Duration) (string, error) {
	secret := cfg.SessionSecret
	if user.Role == "ADMIN" {
		secret = cfg.AdminSessionSecret
	}

	claims := CustomClaims{
		UserID:   user.UserID,
		Role:     user.Role,
		EntityID: user.EntityID,
		Mobile:   user.Mobile,
		Email:    user.Email,
		RegisteredClaims: jwt.RegisteredClaims{
			ExpiresAt: jwt.NewNumericDate(time.Now().Add(duration)),
			IssuedAt:  jwt.NewNumericDate(time.Now()),
			Issuer:    "udharco-clearing-engine",
		},
	}

	token := jwt.NewWithClaims(jwt.SigningMethodHS256, claims)
	return token.SignedString([]byte(secret))
}

// ParseToken validates a signed JWT strictly against its designated trust domain.
// Admin tokens MUST be signed with AdminSessionSecret and carry Role == "ADMIN".
// Standard user tokens MUST be signed with SessionSecret and MUST NOT carry Role == "ADMIN".
func ParseToken(cfg *config.Config, tokenStr string, isAdmin bool) (*AuthUser, error) {
	secret := cfg.SessionSecret
	if isAdmin {
		secret = cfg.AdminSessionSecret
	}

	token, err := jwt.ParseWithClaims(tokenStr, &CustomClaims{}, func(t *jwt.Token) (interface{}, error) {
		if _, ok := t.Method.(*jwt.SigningMethodHMAC); !ok {
			return nil, errors.New("unexpected signing algorithm")
		}
		return []byte(secret), nil
	})
	if err != nil {
		return nil, err
	}

	claims, ok := token.Claims.(*CustomClaims)
	if !ok || !token.Valid {
		return nil, errors.New("invalid or expired authentication token")
	}

	if isAdmin && claims.Role != "ADMIN" {
		return nil, errors.New("invalid role for admin session token")
	}
	if !isAdmin && claims.Role == "ADMIN" {
		return nil, errors.New("admin role cannot use user session secret")
	}

	return &AuthUser{
		UserID:   claims.UserID,
		Role:     claims.Role,
		EntityID: claims.EntityID,
		Mobile:   claims.Mobile,
		Email:    claims.Email,
	}, nil
}

// RequireAuth middleware protects routes and enforces strict role-secret isolation
func RequireAuth(cfg *config.Config, allowedRoles ...string) gin.HandlerFunc {
	adminAllowed := len(allowedRoles) == 0
	nonAdminAllowed := len(allowedRoles) == 0
	for _, r := range allowedRoles {
		if r == "ADMIN" {
			adminAllowed = true
		} else {
			nonAdminAllowed = true
		}
	}

	return func(c *gin.Context) {
		isAdminRoute := strings.HasPrefix(c.Request.URL.Path, "/admin")
		if isAdminRoute {
			nonAdminAllowed = false
		}

		// Try Bearer header first, otherwise select cookie strictly matching allowed trust domain
		authHeader := c.GetHeader("Authorization")
		var user *AuthUser
		var err error

		if strings.HasPrefix(authHeader, "Bearer ") {
			tokenStr := strings.TrimPrefix(authHeader, "Bearer ")
			if adminAllowed && !nonAdminAllowed {
				user, err = ParseToken(cfg, tokenStr, true)
			} else if nonAdminAllowed && !adminAllowed {
				user, err = ParseToken(cfg, tokenStr, false)
			} else {
				// Mixed route: try user secret first (rejects ADMIN role), then admin secret (requires ADMIN role)
				user, err = ParseToken(cfg, tokenStr, false)
				if err != nil {
					user, err = ParseToken(cfg, tokenStr, true)
				}
			}
		} else {
			var adminCookie, userCookie string
			if adminAllowed {
				adminCookie, _ = c.Cookie("udharco_admin_session")
			}
			if nonAdminAllowed {
				userCookie, _ = c.Cookie("udharco_session")
			}

			if isAdminRoute || (adminAllowed && !nonAdminAllowed) {
				if adminCookie == "" {
					c.JSON(http.StatusUnauthorized, gin.H{
						"success": false,
						"error":   "UNAUTHORIZED",
						"message": "Admin authentication required. Please log in to access this resource.",
					})
					c.Abort()
					return
				}
				user, err = ParseToken(cfg, adminCookie, true)
			} else if nonAdminAllowed && !adminAllowed {
				if userCookie == "" {
					c.JSON(http.StatusUnauthorized, gin.H{
						"success": false,
						"error":   "UNAUTHORIZED",
						"message": "Authentication required. Please log in to access this resource.",
					})
					c.Abort()
					return
				}
				user, err = ParseToken(cfg, userCookie, false)
			} else {
				// Mixed route (e.g., GET /invoices or POST /fund where INVESTOR or ADMIN allowed)
				if adminCookie != "" {
					user, err = ParseToken(cfg, adminCookie, true)
				}
				if (user == nil || err != nil) && userCookie != "" {
					user, err = ParseToken(cfg, userCookie, false)
				}
				if adminCookie == "" && userCookie == "" {
					c.JSON(http.StatusUnauthorized, gin.H{
						"success": false,
						"error":   "UNAUTHORIZED",
						"message": "Authentication required. Please log in to access this resource.",
					})
					c.Abort()
					return
				}
			}
		}

		if err != nil || user == nil {
			c.JSON(http.StatusUnauthorized, gin.H{
				"success": false,
				"error":   "TOKEN_INVALID_OR_EXPIRED",
				"message": "Session expired or invalid token. Please log in again.",
			})
			c.Abort()
			return
		}

		// Role Check
		if len(allowedRoles) > 0 {
			roleAllowed := false
			for _, r := range allowedRoles {
				if user.Role == r {
					roleAllowed = true
					break
				}
			}
			if !roleAllowed {
				c.JSON(http.StatusForbidden, gin.H{
					"success": false,
					"error":   "FORBIDDEN_ROLE",
					"message": "You do not have administrative permissions to perform this action.",
				})
				c.Abort()
				return
			}
		}

		c.Set("user", user)
		c.Next()
	}
}

// OptionalAuth extracts authenticated user context (Bearer token, admin cookie, or user cookie)
// without aborting anonymous requests (used by Notice of Assignment endpoints that also accept NoticeToken).
func OptionalAuth(cfg *config.Config) gin.HandlerFunc {
	return func(c *gin.Context) {
		var user *AuthUser
		authHeader := c.GetHeader("Authorization")
		if strings.HasPrefix(authHeader, "Bearer ") {
			tokenStr := strings.TrimPrefix(authHeader, "Bearer ")
			if u, err := ParseToken(cfg, tokenStr, false); err == nil {
				user = u
			} else if u, err := ParseToken(cfg, tokenStr, true); err == nil {
				user = u
			}
		} else {
			if adminCookie, err := c.Cookie("udharco_admin_session"); err == nil && adminCookie != "" {
				if u, err := ParseToken(cfg, adminCookie, true); err == nil {
					user = u
				}
			}
			if user == nil {
				if userCookie, err := c.Cookie("udharco_session"); err == nil && userCookie != "" {
					if u, err := ParseToken(cfg, userCookie, false); err == nil {
						user = u
					}
				}
			}
		}
		if user != nil {
			c.Set("user", user)
		}
		c.Next()
	}
}

// GetAuthUser retrieves authenticated user from gin context
func GetAuthUser(c *gin.Context) *AuthUser {
	val, exists := c.Get("user")
	if !exists {
		return nil
	}
	u, ok := val.(*AuthUser)
	if !ok {
		return nil
	}
	return u
}
