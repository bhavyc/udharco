package handlers

import (
	"crypto/hmac"
	"crypto/sha1"
	"encoding/base32"
	"encoding/binary"
	"encoding/json"
	"fmt"
	"net/http"
	"strings"
	"time"

	"github.com/bhavyc/udharco/server/internal/config"
	"github.com/bhavyc/udharco/server/internal/middleware"
	"github.com/bhavyc/udharco/server/internal/models"
	"github.com/gin-gonic/gin"
	"golang.org/x/crypto/bcrypt"
	"gorm.io/gorm"
)

type AdminAuthHandler struct {
	DB  *gorm.DB
	Cfg *config.Config
}

func NewAdminAuthHandler(db *gorm.DB, cfg *config.Config) *AdminAuthHandler {
	return &AdminAuthHandler{DB: db, Cfg: cfg}
}

func (h *AdminAuthHandler) AdminLogin(c *gin.Context) {
	var body struct {
		Email       string `json:"email" binding:"required"`
		Password    string `json:"password" binding:"required"`
		TwoFactorCode string `json:"twoFactorCode"`
	}
	if err := c.ShouldBindJSON(&body); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"success": false, "error": "Email and password are required."})
		return
	}

	cleanEmail := strings.ToLower(strings.TrimSpace(body.Email))

	var admin models.AdminUser
	if err := h.DB.Where("email = ?", cleanEmail).First(&admin).Error; err != nil {
		c.JSON(http.StatusUnauthorized, gin.H{
			"success": false,
			"error":   "INVALID_ADMIN_CREDENTIALS",
			"message": "Invalid admin email or password.",
		})
		return
	}

	if !admin.IsActive {
		c.JSON(http.StatusForbidden, gin.H{
			"success": false,
			"error":   "ACCOUNT_DISABLED",
			"message": "This root admin account has been suspended.",
		})
		return
	}

	// Verify password
	if bcrypt.CompareHashAndPassword([]byte(admin.PasswordHash), []byte(body.Password)) != nil {
		c.JSON(http.StatusUnauthorized, gin.H{
			"success": false,
			"error":   "INVALID_ADMIN_CREDENTIALS",
			"message": "Invalid admin email or password.",
		})
		return
	}

	// Enforce TOTP 2FA verification when enabled on root admin account
	if admin.TwoFactorEnabled {
		if admin.TwoFactorSecret == nil || !verifyTOTP(*admin.TwoFactorSecret, strings.TrimSpace(body.TwoFactorCode)) {
			c.JSON(http.StatusUnauthorized, gin.H{
				"success": false,
				"error":   "INVALID_TWO_FACTOR_CODE",
				"message": "A valid 6-digit 2FA authenticator code is required.",
			})
			return
		}
	}

	now := time.Now()
	h.DB.Model(&admin).Update("last_login_at", now)

	// Issue Admin JWT
	token, _ := middleware.GenerateToken(h.Cfg, middleware.AuthUser{
		UserID:   admin.ID,
		Role:     "ADMIN",
		EntityID: "ROOT_ADMIN",
		Email:    cleanEmail,
	}, 12*time.Hour)

	c.SetSameSite(http.SameSiteLaxMode)
	c.SetCookie("udharco_admin_session", token, int(12*3600), "/", "", h.Cfg.IsProduction(), true)

	// Audit log login
	meta, _ := json.Marshal(map[string]string{"ip": c.ClientIP(), "email": cleanEmail})
	metaStr := string(meta)
	h.DB.Create(&models.AuditLog{
		EntityType: "ADMIN",
		EntityID:   admin.ID,
		Action:     "ROOT_ADMIN_LOGIN_SUCCESS",
		ActorRole:  "ADMIN",
		ActorID:    &admin.ID,
		Metadata:   &metaStr,
	})

	c.JSON(http.StatusOK, gin.H{
		"success": true,
		"token":   token,
		"admin": gin.H{
			"id":          admin.ID,
			"email":       admin.Email,
			"role":        "ADMIN",
			"lastLoginAt": now,
		},
	})
}

func (h *AdminAuthHandler) AdminLogout(c *gin.Context) {
	c.SetSameSite(http.SameSiteLaxMode)
	c.SetCookie("udharco_admin_session", "", -1, "/", "", h.Cfg.IsProduction(), true)
	c.JSON(http.StatusOK, gin.H{"success": true, "message": "Admin logged out successfully."})
}

// GetAdminOverview returns the complete dataset for Admin dashboard
func (h *AdminAuthHandler) GetAdminOverview(c *gin.Context) {
	var sellers []models.Seller
	var anchors []models.Anchor
	var investors []models.Investor
	var invoices []models.Invoice
	var transactions []models.EscrowTransaction
	var auditLogs []models.AuditLog

	h.DB.Order("created_at desc").Find(&sellers)
	h.DB.Preload("User").Order("created_at desc").Find(&anchors)
	h.DB.Preload("User").Order("created_at desc").Find(&investors)
	h.DB.Preload("Seller").Preload("Anchor").Order("created_at desc").Find(&invoices)
	h.DB.Preload("Invoice").Order("created_at desc").Limit(100).Find(&transactions)
	h.DB.Order("timestamp desc").Limit(100).Find(&auditLogs)

	c.JSON(http.StatusOK, gin.H{
		"success":      true,
		"sellers":      sellers,
		"anchors":      anchors,
		"investors":    investors,
		"invoices":     invoices,
		"transactions": transactions,
		"auditLogs":    auditLogs,
	})
}

func verifyTOTP(base32Secret, code string) bool {
	if len(code) != 6 {
		return false
	}
	clean := strings.ToUpper(strings.ReplaceAll(strings.TrimSpace(base32Secret), " ", ""))
	key, err := base32.StdEncoding.WithPadding(base32.NoPadding).DecodeString(clean)
	if err != nil {
		return false
	}
	nowCounter := time.Now().Unix() / 30
	for offset := int64(-1); offset <= 1; offset++ {
		var buf [8]byte
		binary.BigEndian.PutUint64(buf[:], uint64(nowCounter+offset))
		mac := hmac.New(sha1.New, key)
		mac.Write(buf[:])
		sum := mac.Sum(nil)
		idx := sum[len(sum)-1] & 0x0f
		binCode := (int(sum[idx]&0x7f) << 24) |
			(int(sum[idx+1]&0xff) << 16) |
			(int(sum[idx+2]&0xff) << 8) |
			int(sum[idx+3]&0xff)
		expected := fmt.Sprintf("%06d", binCode%1000000)
		if hmac.Equal([]byte(expected), []byte(code)) {
			return true
		}
	}
	return false
}
