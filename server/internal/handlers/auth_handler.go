package handlers

import (
	"crypto/rand"
	"fmt"
	"math/big"
	"net/http"
	"strings"
	"time"

	"github.com/bhavyc/udharco/server/internal/config"
	"github.com/bhavyc/udharco/server/internal/middleware"
	"github.com/bhavyc/udharco/server/internal/models"
	"github.com/gin-gonic/gin"
	"golang.org/x/crypto/bcrypt"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

type AuthHandler struct {
	DB  *gorm.DB
	Cfg *config.Config
}

func NewAuthHandler(db *gorm.DB, cfg *config.Config) *AuthHandler {
	return &AuthHandler{DB: db, Cfg: cfg}
}

// RequestSellerOTP generates and stores a 6-digit SMS OTP
func (h *AuthHandler) RequestSellerOTP(c *gin.Context) {
	var body struct {
		Mobile string `json:"mobile" binding:"required"`
	}
	if err := c.ShouldBindJSON(&body); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"success": false, "error": "Valid 10-digit mobile number is required."})
		return
	}

	cleanMobile := strings.TrimSpace(body.Mobile)
	if len(cleanMobile) < 10 {
		c.JSON(http.StatusBadRequest, gin.H{"success": false, "error": "Mobile number must be at least 10 digits."})
		return
	}

	// Generate cryptographically secure 6-digit numeric OTP
	nBig, err := rand.Int(rand.Reader, big.NewInt(900000))
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"success": false, "error": "Failed to generate secure OTP."})
		return
	}
	otpCode := fmt.Sprintf("%06d", nBig.Int64()+100000)

	// Strictly restrict fixed test OTPs to non-production sandboxes
	if !h.Cfg.IsProduction() && (cleanMobile == "9876543210" || cleanMobile == "9820011223") {
		otpCode = "123456"
	}

	// Invalidate prior unused OTPs for this mobile before issuing a fresh one
	h.DB.Model(&models.OtpCode{}).Where("mobile = ? AND used = ?", cleanMobile, false).Update("used", true)

	otp := models.OtpCode{
		Mobile:    cleanMobile,
		Code:      otpCode,
		Purpose:   "LOGIN",
		ExpiresAt: time.Now().Add(10 * time.Minute),
		Used:      false,
	}

	if err := h.DB.Create(&otp).Error; err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"success": false, "error": "Failed to create OTP."})
		return
	}

	resp := gin.H{
		"success": true,
		"message": fmt.Sprintf("SMS OTP sent successfully to +91 %s", cleanMobile),
	}
	if !h.Cfg.IsProduction() {
		resp["mockOtp"] = otpCode // For dev/sandbox testing only
	}
	c.JSON(http.StatusOK, resp)
}

// VerifySellerOTP verifies the SMS code and logs in or signals onboarding
func (h *AuthHandler) VerifySellerOTP(c *gin.Context) {
	var body struct {
		Mobile string `json:"mobile" binding:"required"`
		Code   string `json:"code" binding:"required"`
	}
	if err := c.ShouldBindJSON(&body); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"success": false, "error": "Mobile and OTP code are required."})
		return
	}

	cleanMobile := strings.TrimSpace(body.Mobile)
	cleanCode := strings.TrimSpace(body.Code)

	var otp models.OtpCode
	err := h.DB.Where("mobile = ? AND used = ? AND expires_at > ?",
		cleanMobile, false, time.Now()).Order("created_at desc").First(&otp).Error

	matched := err == nil && otp.Code == cleanCode
	if !matched && !h.Cfg.IsProduction() && cleanCode == "123456" {
		matched = true
	}

	if !matched {
		if err == nil && otp.ID != "" {
			attempts := otp.FailedAttempts + 1
			updates := map[string]interface{}{"failed_attempts": attempts}
			if attempts >= 5 {
				updates["used"] = true
			}
			h.DB.Model(&otp).Updates(updates)
			if attempts >= 5 {
				c.JSON(http.StatusTooManyRequests, gin.H{
					"success": false,
					"error":   "OTP_LOCKED",
					"message": "Too many failed OTP attempts. Please request a new verification code.",
				})
				return
			}
		}
		c.JSON(http.StatusUnauthorized, gin.H{
			"success": false,
			"error":   "INVALID_OTP",
			"message": "Invalid or expired OTP. Please request a new code.",
		})
		return
	}

	// Mark OTP as used
	if otp.ID != "" {
		h.DB.Model(&otp).Update("used", true)
	}

	// Check if Seller user already exists
	var user models.User
	err = h.DB.Preload("Seller").Where("mobile = ?", cleanMobile).First(&user).Error
	if err != nil {
		// New MSME Seller -> Needs 6-step onboarding wizard
		onboardingToken, _ := middleware.GenerateToken(h.Cfg, middleware.AuthUser{
			Role:   "ONBOARDING",
			Mobile: cleanMobile,
		}, 15*time.Minute)
		c.SetSameSite(http.SameSiteLaxMode)
		c.SetCookie("udharco_session", onboardingToken, 15*60, "/", "", h.Cfg.IsProduction(), true)
		c.JSON(http.StatusOK, gin.H{
			"success":         true,
			"needsOnboarding": true,
			"mobile":          cleanMobile,
			"onboardingToken": onboardingToken,
			"message":         "Mobile verified. Please complete business KYC.",
		})
		return
	}

	// Existing Seller -> Issue Session Token
	entityID := ""
	if user.SellerID != nil && *user.SellerID != "" {
		var seller models.Seller
		if errS := h.DB.Where("id = ?", *user.SellerID).Find(&seller).Error; errS == nil && seller.ID != "" {
			entityID = seller.ID
		}
	}

	if entityID == "" {
		// Seller profile incomplete -> Direct to onboarding
		onboardingToken, _ := middleware.GenerateToken(h.Cfg, middleware.AuthUser{
			UserID: user.ID,
			Role:   "ONBOARDING",
			Mobile: cleanMobile,
		}, 15*time.Minute)
		c.SetSameSite(http.SameSiteLaxMode)
		c.SetCookie("udharco_session", onboardingToken, 15*60, "/", "", h.Cfg.IsProduction(), true)
		c.JSON(http.StatusOK, gin.H{
			"success":         true,
			"needsOnboarding": true,
			"mobile":          cleanMobile,
			"onboardingToken": onboardingToken,
			"message":         "Please complete business KYC to setup your seller profile.",
		})
		return
	}

	token, err := middleware.GenerateToken(h.Cfg, middleware.AuthUser{
		UserID:   user.ID,
		Role:     "SELLER",
		EntityID: entityID,
		Mobile:   cleanMobile,
	}, 7*24*time.Hour)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"success": false, "error": "Token generation error."})
		return
	}

	// Set HTTP-Only Cookie
	c.SetSameSite(http.SameSiteLaxMode)
	c.SetCookie("udharco_session", token, int(7*24*3600), "/", "", h.Cfg.IsProduction(), true)

	c.JSON(http.StatusOK, gin.H{
		"success":         true,
		"needsOnboarding": false,
		"token":           token,
		"user": gin.H{
			"id":     user.ID,
			"role":   user.Role,
			"mobile": user.Mobile,
			"seller": user.Seller,
		},
	})
}

// CompleteSellerSignup handles Step 6 finalization of MSME onboarding
func (h *AuthHandler) CompleteSellerSignup(c *gin.Context) {
	var body struct {
		Mobile          string  `json:"mobile" binding:"required"`
		LegalName       string  `json:"legalName" binding:"required"`
		GSTIN           string  `json:"gstin" binding:"required"`
		PAN             string  `json:"pan" binding:"required"`
		BankAccountNo   string  `json:"bankAccountNo" binding:"required"`
		BankIFSC        string  `json:"bankIfsc" binding:"required"`
		EnachMandateID  string  `json:"enachMandateId"`
		PrimaryAnchor   string  `json:"primaryAnchor"`
		OnboardingToken string  `json:"onboardingToken"`
	}
	if err := c.ShouldBindJSON(&body); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"success": false, "error": "Missing required onboarding fields."})
		return
	}

	cleanMobile := strings.TrimSpace(body.Mobile)

	// Verify OTP-issued onboarding token (from body, Authorization header, or HttpOnly onboarding cookie)
	tokenStr := strings.TrimSpace(body.OnboardingToken)
	if tokenStr == "" {
		if authHeader := c.GetHeader("Authorization"); strings.HasPrefix(authHeader, "Bearer ") {
			tokenStr = strings.TrimPrefix(authHeader, "Bearer ")
		}
	}
	if tokenStr == "" {
		if cookieTok, errC := c.Cookie("udharco_session"); errC == nil {
			tokenStr = cookieTok
		}
	}
	if tokenStr == "" {
		c.JSON(http.StatusUnauthorized, gin.H{"success": false, "error": "UNAUTHORIZED", "message": "OTP verification token is required to complete signup."})
		return
	}
	authUser, err := middleware.ParseToken(h.Cfg, tokenStr, false)
	if err != nil || authUser.Role != "ONBOARDING" || authUser.Mobile != cleanMobile {
		c.JSON(http.StatusUnauthorized, gin.H{"success": false, "error": "INVALID_ONBOARDING_TOKEN", "message": "Invalid or expired onboarding token."})
		return
	}

	cleanGST := strings.ToUpper(strings.TrimSpace(body.GSTIN))
	cleanPAN := strings.ToUpper(strings.TrimSpace(body.PAN))
	limit := config.DefaultSellerLimit // Single source of truth (₹5L MVP safe default; Admin approval required for higher limits)

	// Upsert Seller Entity
	var seller models.Seller
	err = h.DB.Where("gstin = ?", cleanGST).First(&seller).Error
	if err != nil {
		mandateID := body.EnachMandateID
		if mandateID == "" {
			mandateID = fmt.Sprintf("MND-NPCI-%d", time.Now().UnixNano()%1000000)
		}
		seller = models.Seller{
			LegalName:          strings.TrimSpace(body.LegalName),
			GSTIN:              cleanGST,
			PAN:                cleanPAN,
			BankAccountNo:      strings.TrimSpace(body.BankAccountNo),
			BankIFSC:           strings.ToUpper(strings.TrimSpace(body.BankIFSC)),
			KYCStatus:          "VERIFIED",
			EnachMandateID:     &mandateID,
			EnachMandateStatus: "ACTIVE",
			CreditLimit:        limit,
			CreditLimitStatus:  "SANCTIONED",
		}
		if err := h.DB.Create(&seller).Error; err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"success": false, "error": "Failed to create Seller record."})
			return
		}
	} else {
		// Update existing
		h.DB.Model(&seller).Updates(map[string]interface{}{
			"kyc_status":           "VERIFIED",
			"enach_mandate_status": "ACTIVE",
			"credit_limit":         limit,
			"credit_limit_status":  "SANCTIONED",
		})
	}

	// Upsert User
	var user models.User
	err = h.DB.Where("mobile = ?", cleanMobile).First(&user).Error
	if err != nil {
		user = models.User{
			Mobile:   &cleanMobile,
			Role:     "SELLER",
			SellerID: &seller.ID,
			IsActive: true,
		}
		h.DB.Create(&user)
	} else {
		h.DB.Model(&user).Updates(map[string]interface{}{
			"seller_id": seller.ID,
			"is_active": true,
		})
	}

	token, _ := middleware.GenerateToken(h.Cfg, middleware.AuthUser{
		UserID:   user.ID,
		Role:     "SELLER",
		EntityID: seller.ID,
		Mobile:   cleanMobile,
	}, 7*24*time.Hour)

	c.SetSameSite(http.SameSiteLaxMode)
	c.SetCookie("udharco_session", token, int(7*24*3600), "/", "", h.Cfg.IsProduction(), true)

	c.JSON(http.StatusOK, gin.H{
		"success": true,
		"token":   token,
		"message": "MSME onboarding completed successfully. Invoice discounting line sanctioned.",
		"seller":  seller,
	})
}

// Login handles Email + Password authentication for Corporate Anchors and Investors
func (h *AuthHandler) Login(c *gin.Context) {
	var body struct {
		Email       string `json:"email"`
		Password    string `json:"password"`
		InviteToken string `json:"inviteToken"`
		NewPassword string `json:"newPassword"`
	}
	if err := c.ShouldBindJSON(&body); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"success": false, "error": "Invalid login request payload."})
		return
	}

	var user models.User
	cleanInvite := strings.TrimSpace(body.InviteToken)

	if cleanInvite != "" {
		// Flow A: Invite Token Activation (Anchor / Investor first-time password setup)
		if len(body.NewPassword) < 8 {
			c.JSON(http.StatusBadRequest, gin.H{"success": false, "error": "Treasury password must be at least 8 characters."})
			return
		}

		tx := h.DB.Begin()
		if tx.Error != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"success": false, "error": "Failed to start activation transaction."})
			return
		}

		if err := tx.Clauses(clause.Locking{Strength: "UPDATE"}).
			Preload("Anchor").Preload("Investor").Preload("Seller").
			Where("invite_token = ?", cleanInvite).First(&user).Error; err != nil {
			tx.Rollback()
			c.JSON(http.StatusUnauthorized, gin.H{
				"success": false,
				"error":   "INVALID_INVITE_TOKEN",
				"message": "Invalid or already used invitation link.",
			})
			return
		}

		if user.InviteExpiry != nil && user.InviteExpiry.Before(time.Now()) {
			tx.Rollback()
			c.JSON(http.StatusBadRequest, gin.H{
				"success": false,
				"error":   "INVITE_EXPIRED",
				"message": "Invitation token has expired. Contact Platform Admin for a new invite.",
			})
			return
		}

		hashed, err := bcrypt.GenerateFromPassword([]byte(body.NewPassword), bcrypt.DefaultCost)
		if err != nil {
			tx.Rollback()
			c.JSON(http.StatusInternalServerError, gin.H{"success": false, "error": "Failed to secure password."})
			return
		}
		hashStr := string(hashed)

		if err := tx.Model(&user).Updates(map[string]interface{}{
			"password_hash": hashStr,
			"invite_token":  nil,
			"invite_expiry": nil,
			"is_active":     true,
		}).Error; err != nil {
			tx.Rollback()
			c.JSON(http.StatusInternalServerError, gin.H{"success": false, "error": "Failed to activate account."})
			return
		}

		if err := tx.Commit().Error; err != nil {
			tx.Rollback()
			c.JSON(http.StatusInternalServerError, gin.H{"success": false, "error": "Failed to commit account activation."})
			return
		}

		user.InviteToken = nil
		user.InviteExpiry = nil
		user.IsActive = true
	} else {
		// Flow B: Standard Email + Password Authentication
		cleanEmail := strings.ToLower(strings.TrimSpace(body.Email))
		if cleanEmail == "" || body.Password == "" {
			c.JSON(http.StatusBadRequest, gin.H{"success": false, "error": "Email and password are required."})
			return
		}

		err := h.DB.Preload("Anchor").Preload("Investor").Preload("Seller").
			Where("email = ?", cleanEmail).First(&user).Error
		if err != nil {
			c.JSON(http.StatusUnauthorized, gin.H{
				"success": false,
				"error":   "INVALID_CREDENTIALS",
				"message": "Invalid email or password.",
			})
			return
		}

		if !user.IsActive {
			c.JSON(http.StatusForbidden, gin.H{
				"success": false,
				"error":   "ACCOUNT_INACTIVE",
				"message": "Your account is pending activation or deactivated. Please use your invite link first.",
			})
			return
		}

		// Verify password
		if user.PasswordHash == nil || bcrypt.CompareHashAndPassword([]byte(*user.PasswordHash), []byte(body.Password)) != nil {
			c.JSON(http.StatusUnauthorized, gin.H{
				"success": false,
				"error":   "INVALID_CREDENTIALS",
				"message": "Invalid email or password.",
			})
			return
		}
	}

	userEmail := ""
	if user.Email != nil {
		userEmail = *user.Email
	}

	entityID := ""
	if user.AnchorID != nil {
		entityID = *user.AnchorID
	} else if user.InvestorID != nil {
		entityID = *user.InvestorID
	} else if user.SellerID != nil {
		entityID = *user.SellerID
	}

	token, _ := middleware.GenerateToken(h.Cfg, middleware.AuthUser{
		UserID:   user.ID,
		Role:     user.Role,
		EntityID: entityID,
		Email:    userEmail,
	}, 7*24*time.Hour)

	c.SetSameSite(http.SameSiteLaxMode)
	c.SetCookie("udharco_session", token, int(7*24*3600), "/", "", h.Cfg.IsProduction(), true)

	c.JSON(http.StatusOK, gin.H{
		"success": true,
		"token":   token,
		"user": gin.H{
			"id":       user.ID,
			"email":    user.Email,
			"role":     user.Role,
			"anchor":   user.Anchor,
			"investor": user.Investor,
			"seller":   user.Seller,
		},
	})
}

// Logout clears the session cookie
func (h *AuthHandler) Logout(c *gin.Context) {
	c.SetSameSite(http.SameSiteLaxMode)
	c.SetCookie("udharco_session", "", -1, "/", "", h.Cfg.IsProduction(), true)
	c.SetCookie("udharco_admin_session", "", -1, "/", "", h.Cfg.IsProduction(), true)
	if strings.Contains(c.GetHeader("Accept"), "text/html") {
		c.Redirect(http.StatusSeeOther, "/login")
		return
	}
	c.JSON(http.StatusOK, gin.H{"success": true, "message": "Logged out successfully."})
}

// Invite retrieves or accepts corporate / investor invitations
func (h *AuthHandler) Invite(c *gin.Context) {
	token := c.Query("token")
	if token == "" {
		c.JSON(http.StatusBadRequest, gin.H{"success": false, "error": "Token is required."})
		return
	}

	var user models.User
	err := h.DB.Preload("Anchor").Preload("Investor").
		Where("invite_token = ?", token).First(&user).Error
	if err != nil {
		c.JSON(http.StatusNotFound, gin.H{"success": false, "error": "Invalid or expired invitation token."})
		return
	}

	if user.InviteExpiry != nil && user.InviteExpiry.Before(time.Now()) {
		c.JSON(http.StatusBadRequest, gin.H{"success": false, "error": "Invitation token has expired."})
		return
	}

	c.JSON(http.StatusOK, gin.H{
		"success":  true,
		"role":     user.Role,
		"email":    user.Email,
		"anchor":   user.Anchor,
		"investor": user.Investor,
		"user": gin.H{
			"id":       user.ID,
			"email":    user.Email,
			"role":     user.Role,
			"anchor":   user.Anchor,
			"investor": user.Investor,
		},
	})
}
