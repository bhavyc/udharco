package handlers

import (
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"net/http"
	"strings"
	"time"

	"github.com/bhavyc/udharco/server/internal/config"
	"github.com/bhavyc/udharco/server/internal/middleware"
	"github.com/bhavyc/udharco/server/internal/models"
	"github.com/bhavyc/udharco/server/internal/utils"
	"github.com/gin-gonic/gin"
	"gorm.io/gorm"
)

type EntityHandler struct {
	DB  *gorm.DB
	Cfg *config.Config
}

func NewEntityHandler(db *gorm.DB, cfg *config.Config) *EntityHandler {
	return &EntityHandler{DB: db, Cfg: cfg}
}

// GetSellers returns list of MSME sellers (Tenant-isolated by role)
func (h *EntityHandler) GetSellers(c *gin.Context) {
	authUser := middleware.GetAuthUser(c)
	if authUser == nil {
		c.JSON(http.StatusUnauthorized, gin.H{"success": false, "error": "UNAUTHORIZED"})
		return
	}

	var sellers []models.Seller
	query := h.DB.Order("created_at desc")

	switch authUser.Role {
	case "SELLER":
		// MSME Seller can ONLY view their own profile
		query = query.Where("id = ?", authUser.EntityID)
	case "ANCHOR":
		// Corporate Anchor can only view sellers who have submitted invoices to them
		query = query.Joins("JOIN invoices ON invoices.seller_id = sellers.id").
			Where("invoices.anchor_id = ?", authUser.EntityID).
			Distinct()
	case "INVESTOR":
		// Institutional funders can inspect sellers with listed or funded invoices
		query = query.Joins("JOIN invoices ON invoices.seller_id = sellers.id").
			Where("invoices.status IN ?", []string{"LISTED", "ANCHOR_CONFIRMED", "AWAITING_REMITTANCE", "FUNDED", "SETTLED"}).
			Distinct()
	case "ADMIN":
		// Admin can view all
	default:
		c.JSON(http.StatusForbidden, gin.H{"success": false, "error": "FORBIDDEN"})
		return
	}

	if err := query.Find(&sellers).Error; err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"success": false, "error": err.Error()})
		return
	}

	// PII Defense: Mask seller bank accounts & PAN if not the seller themselves or Admin
	if authUser.Role != "ADMIN" {
		for i := range sellers {
			if authUser.Role != "SELLER" || sellers[i].ID != authUser.EntityID {
				acc := sellers[i].BankAccountNo
				if len(acc) > 4 {
					sellers[i].BankAccountNo = fmt.Sprintf("••••••••%s", acc[len(acc)-4:])
				}
				sellers[i].PAN = "••••••••••"
			}
		}
	}

	c.JSON(http.StatusOK, gin.H{"success": true, "count": len(sellers), "data": sellers})
}

// GetSellerByID returns a single seller by ID (Protected by tenant boundary)
func (h *EntityHandler) GetSellerByID(c *gin.Context) {
	authUser := middleware.GetAuthUser(c)
	if authUser == nil {
		c.JSON(http.StatusUnauthorized, gin.H{"success": false, "error": "UNAUTHORIZED"})
		return
	}

	id := c.Param("id")

	if authUser.Role == "SELLER" && authUser.EntityID != id {
		c.JSON(http.StatusForbidden, gin.H{"success": false, "error": "Access denied: MSME Sellers cannot view other seller profiles."})
		return
	}

	var seller models.Seller
	if err := h.DB.Preload("Invoices").Where("id = ?", id).First(&seller).Error; err != nil {
		c.JSON(http.StatusNotFound, gin.H{"success": false, "error": "Seller MSME not found."})
		return
	}

	if authUser.Role != "ADMIN" && (authUser.Role != "SELLER" || authUser.EntityID != seller.ID) {
		acc := seller.BankAccountNo
		if len(acc) > 4 {
			seller.BankAccountNo = fmt.Sprintf("••••••••%s", acc[len(acc)-4:])
		}
		seller.PAN = "••••••••••"
	}

	c.JSON(http.StatusOK, gin.H{"success": true, "data": seller})
}

// GetAnchors returns active/pre-approved Corporate Anchors with tenant boundary
func (h *EntityHandler) GetAnchors(c *gin.Context) {
	authUser := middleware.GetAuthUser(c)
	if authUser == nil {
		c.JSON(http.StatusUnauthorized, gin.H{"success": false, "error": "UNAUTHORIZED"})
		return
	}

	var anchors []models.Anchor
	query := h.DB.Order("corporate_name asc")

	if authUser.Role == "ANCHOR" {
		query = query.Where("id = ?", authUser.EntityID)
	} else if authUser.Role != "ADMIN" {
		query = query.Where("status = ?", "ACTIVE")
	}

	if err := query.Find(&anchors).Error; err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"success": false, "error": err.Error()})
		return
	}
	c.JSON(http.StatusOK, gin.H{"success": true, "count": len(anchors), "data": anchors})
}

// GetPendingAnchors returns un-underwritten anchors for Admin maker-checker queue
func (h *EntityHandler) GetPendingAnchors(c *gin.Context) {
	authUser := middleware.GetAuthUser(c)
	if authUser == nil || authUser.Role != "ADMIN" {
		c.JSON(http.StatusForbidden, gin.H{"success": false, "error": "FORBIDDEN: Admin maker-checker access required."})
		return
	}

	var anchors []models.Anchor
	if err := h.DB.Where("status = 'PENDING' OR max_exposure_limit <= 0").
		Order("created_at desc").Find(&anchors).Error; err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"success": false, "error": err.Error()})
		return
	}
	c.JSON(http.StatusOK, gin.H{"success": true, "count": len(anchors), "data": anchors})
}

// GetInvestors returns institutional funders (Banks/NBFCs) - Strictly Protected from non-investors
func (h *EntityHandler) GetInvestors(c *gin.Context) {
	authUser := middleware.GetAuthUser(c)
	if authUser == nil || (authUser.Role != "ADMIN" && authUser.Role != "INVESTOR") {
		c.JSON(http.StatusForbidden, gin.H{"success": false, "error": "FORBIDDEN: Institutional investors directory is restricted."})
		return
	}

	var investors []models.Investor
	query := h.DB.Order("entity_name asc")
	if authUser.Role == "INVESTOR" {
		query = query.Where("id = ?", authUser.EntityID)
	}

	if err := query.Find(&investors).Error; err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"success": false, "error": err.Error()})
		return
	}
	c.JSON(http.StatusOK, gin.H{"success": true, "count": len(investors), "data": investors})
}

// GetInvestorByID returns an institutional investor by ID
func (h *EntityHandler) GetInvestorByID(c *gin.Context) {
	authUser := middleware.GetAuthUser(c)
	if authUser == nil {
		c.JSON(http.StatusUnauthorized, gin.H{"success": false, "error": "UNAUTHORIZED"})
		return
	}

	id := c.Param("id")

	if authUser.Role != "ADMIN" && (authUser.Role != "INVESTOR" || authUser.EntityID != id) {
		c.JSON(http.StatusForbidden, gin.H{"success": false, "error": "Access denied to institutional liquidity account."})
		return
	}

	var investor models.Investor
	if err := h.DB.Preload("Bids").Where("id = ?", id).First(&investor).Error; err != nil {
		c.JSON(http.StatusNotFound, gin.H{"success": false, "error": "Institutional investor not found."})
		return
	}
	c.JSON(http.StatusOK, gin.H{"success": true, "data": investor})
}

// CorporateApply handles self-serve onboarding from /corporate/apply
func (h *EntityHandler) CorporateApply(c *gin.Context) {
	var body struct {
		GSTIN                string   `json:"gstin" binding:"required"`
		CorporateName        string   `json:"corporateName" binding:"required"`
		ContactEmail         string   `json:"contactEmail" binding:"required"`
		ContactPerson        string   `json:"contactPerson"`
		ContactPhone         string   `json:"contactPhone"`
		AnnualProcurement    *float64 `json:"annualProcurement"`
		StandardPaymentTerms *int     `json:"standardPaymentTerms"`
	}
	if err := c.ShouldBindJSON(&body); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"success": false, "error": "GSTIN, Corporate Name, and Treasury Email are required."})
		return
	}

	cleanGST := strings.ToUpper(strings.TrimSpace(body.GSTIN))
	cleanEmail := strings.ToLower(strings.TrimSpace(body.ContactEmail))

	// Strict Anti-Fraud Gate: Block public free email providers (Gmail, Yahoo, etc.)
	if valid, _, err := utils.ValidateCorporateEmail(cleanEmail); !valid {
		c.JSON(http.StatusBadRequest, gin.H{
			"success": false,
			"error":   err.Error(),
		})
		return
	}

	// Check if already exists
	var existing models.Anchor
	if err := h.DB.Where("gstin = ?", cleanGST).First(&existing).Error; err == nil {
		c.JSON(http.StatusOK, gin.H{
			"success": true,
			"data":    existing,
			"message": "Corporate entity is already registered. Status: " + existing.Status,
		})
		return
	}

	// STRICT FAIL-CLOSED DEFAULTS:
	// status: PENDING, maxExposureLimit: 0, creditRating: UNRATED
	anchor := models.Anchor{
		CorporateName:        strings.TrimSpace(body.CorporateName),
		GSTIN:                cleanGST,
		CreditRating:         "UNRATED",
		MaxExposureLimit:     0, // Fail-Closed
		CurrentExposure:      0,
		Status:               "PENDING", // Maker-Checker
		SourceChannel:        "VENDOR_PUSH",
		ContactEmail:         &cleanEmail,
		ContactPerson:        &body.ContactPerson,
		ContactPhone:         &body.ContactPhone,
		AnnualProcurement:    body.AnnualProcurement,
		StandardPaymentTerms: body.StandardPaymentTerms,
	}

	if err := h.DB.Create(&anchor).Error; err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"success": false, "error": "Failed to create Corporate record."})
		return
	}

	// Create inactive user WITHOUT InviteToken; token is only issued after Admin Sanction & Approval
	user := models.User{
		Email:    &cleanEmail,
		Role:     "ANCHOR",
		AnchorID: &anchor.ID,
		IsActive: false,
	}
	h.DB.Create(&user)

	// Audit Log
	meta, _ := json.Marshal(map[string]interface{}{
		"corporateName": anchor.CorporateName,
		"gstin":         anchor.GSTIN,
		"contactEmail":  cleanEmail,
		"status":        "PENDING_MAKER_CHECKER_APPROVAL",
	})
	metaStr := string(meta)
	h.DB.Create(&models.AuditLog{
		EntityType: "ANCHOR",
		EntityID:   anchor.ID,
		Action:     "CORPORATE_SELF_SERVE_APPLICATION_SUBMITTED",
		ActorRole:  "ANCHOR",
		Metadata:   &metaStr,
	})

	c.JSON(http.StatusOK, gin.H{
		"success": true,
		"data":    anchor,
		"message": "Corporate facility application submitted. Status is PENDING maker-checker underwriting.",
	})
}

// AdminProvisionEntity creates an Anchor or Investor with direct admin provisioning.
// Supports both nested { type, email, entityData } (frontend format) and flat { role, entityName, ... }.
func (h *EntityHandler) AdminProvisionEntity(c *gin.Context) {
	authUser := middleware.GetAuthUser(c)

	var body struct {
		Role             string   `json:"role"`
		Type             string   `json:"type"`
		EntityName       string   `json:"entityName"`
		GSTIN            string   `json:"gstin"`
		Email            string   `json:"email" binding:"required"`
		MaxExposureLimit *float64 `json:"maxExposureLimit"`
		CreditRating     string   `json:"creditRating"`
		InvestorType     string   `json:"investorType"`
		EscrowBalance    *float64 `json:"escrowBalance"`
		EntityData       *struct {
			CorporateName    string   `json:"corporateName"`
			EntityName       string   `json:"entityName"`
			GSTIN            string   `json:"gstin"`
			CreditRating     string   `json:"creditRating"`
			MaxExposureLimit *float64 `json:"maxExposureLimit"`
			InvestorType     string   `json:"investorType"`
			InitialEscrow    *float64 `json:"initialEscrow"`
			EscrowBalance    *float64 `json:"escrowBalance"`
		} `json:"entityData"`
	}
	if err := c.ShouldBindJSON(&body); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"success": false, "error": "Missing required provisioning parameters (email is required)."})
		return
	}

	role := strings.ToUpper(strings.TrimSpace(body.Role))
	if role == "" {
		role = strings.ToUpper(strings.TrimSpace(body.Type))
	}

	entityName := strings.TrimSpace(body.EntityName)
	gstin := strings.ToUpper(strings.TrimSpace(body.GSTIN))
	rating := strings.ToUpper(strings.TrimSpace(body.CreditRating))
	limitPtr := body.MaxExposureLimit
	invType := strings.ToUpper(strings.TrimSpace(body.InvestorType))
	balPtr := body.EscrowBalance

	if body.EntityData != nil {
		if entityName == "" {
			if body.EntityData.CorporateName != "" {
				entityName = strings.TrimSpace(body.EntityData.CorporateName)
			} else {
				entityName = strings.TrimSpace(body.EntityData.EntityName)
			}
		}
		if gstin == "" {
			gstin = strings.ToUpper(strings.TrimSpace(body.EntityData.GSTIN))
		}
		if rating == "" {
			rating = strings.ToUpper(strings.TrimSpace(body.EntityData.CreditRating))
		}
		if limitPtr == nil {
			limitPtr = body.EntityData.MaxExposureLimit
		}
		if invType == "" {
			invType = strings.ToUpper(strings.TrimSpace(body.EntityData.InvestorType))
		}
		if balPtr == nil {
			if body.EntityData.InitialEscrow != nil {
				balPtr = body.EntityData.InitialEscrow
			} else {
				balPtr = body.EntityData.EscrowBalance
			}
		}
	}

	if entityName == "" {
		c.JSON(http.StatusBadRequest, gin.H{"success": false, "error": "Entity / Corporate name is required."})
		return
	}

	cleanEmail := strings.ToLower(strings.TrimSpace(body.Email))
	if !strings.Contains(cleanEmail, "@") {
		c.JSON(http.StatusBadRequest, gin.H{"success": false, "error": "Please enter a valid email address."})
		return
	}

	// Prevent duplicate User email conflict
	var existingUser models.User
	if err := h.DB.Where("email = ?", cleanEmail).First(&existingUser).Error; err == nil {
		c.JSON(http.StatusConflict, gin.H{"success": false, "error": fmt.Sprintf("A user account with email '%s' already exists.", cleanEmail)})
		return
	}

	b := make([]byte, 32)
	_, _ = rand.Read(b)
	inviteToken := hex.EncodeToString(b)
	expiry := time.Now().Add(30 * 24 * time.Hour)

	if role == "ANCHOR" {
		if len(gstin) != 15 {
			c.JSON(http.StatusBadRequest, gin.H{"success": false, "error": "A valid 15-character Corporate GSTIN is required."})
			return
		}
		var existingAnchor models.Anchor
		if err := h.DB.Where("gstin = ?", gstin).First(&existingAnchor).Error; err == nil {
			c.JSON(http.StatusConflict, gin.H{"success": false, "error": fmt.Sprintf("Corporate Anchor with GSTIN '%s' already exists (%s).", gstin, existingAnchor.CorporateName)})
			return
		}

		limit := 0.0
		if limitPtr != nil {
			if *limitPtr < 0 {
				c.JSON(http.StatusBadRequest, gin.H{"success": false, "error": "Max exposure limit cannot be negative."})
				return
			}
			limit = *limitPtr
		}
		if rating == "" {
			rating = "UNRATED"
		} else {
			validRatings := map[string]bool{"UNRATED": true, "AAA": true, "AA+": true, "AA": true, "A": true, "BBB": true}
			if !validRatings[rating] {
				c.JSON(http.StatusBadRequest, gin.H{"success": false, "error": "Invalid credit rating. Must be UNRATED, AAA, AA+, AA, A, or BBB."})
				return
			}
		}
		status := "PENDING"
		if limit > 0 {
			status = "ACTIVE"
		}

		anchor := models.Anchor{
			CorporateName:    entityName,
			GSTIN:            gstin,
			CreditRating:     rating,
			MaxExposureLimit: limit,
			CurrentExposure:  0,
			Status:           status,
			SourceChannel:    "ENTERPRISE_SALES",
			ContactEmail:     &cleanEmail,
		}
		if err := h.DB.Create(&anchor).Error; err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"success": false, "error": err.Error()})
			return
		}

		user := models.User{
			Email:        &cleanEmail,
			Role:         "ANCHOR",
			AnchorID:     &anchor.ID,
			InviteToken:  &inviteToken,
			InviteExpiry: &expiry,
			IsActive:     false,
		}
		if err := h.DB.Create(&user).Error; err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"success": false, "error": err.Error()})
			return
		}

		meta, _ := json.Marshal(map[string]interface{}{
			"action":        "ADMIN_PROVISION_ANCHOR",
			"provisionedBy": authUser.Email,
			"anchorName":    anchor.CorporateName,
			"limit":         anchor.MaxExposureLimit,
			"rating":        anchor.CreditRating,
		})
		metaStr := string(meta)
		h.DB.Create(&models.AuditLog{
			EntityType: "ANCHOR",
			EntityID:   anchor.ID,
			Action:     "PROVISION_ANCHOR_SUCCESS",
			ActorRole:  "ADMIN",
			ActorID:    &authUser.UserID,
			Metadata:   &metaStr,
		})

		c.JSON(http.StatusOK, gin.H{
			"success":     true,
			"message":     "Corporate Anchor provisioned successfully.",
			"entityId":    anchor.ID,
			"data":        anchor,
			"inviteToken": inviteToken,
			"inviteUrl":   fmt.Sprintf("/login?invite=%s", inviteToken),
		})
		return
	} else if role == "INVESTOR" {
		if invType == "" {
			invType = "NBFC"
		}
		bal := 25000000.0 // Default ₹2.5 Cr test facility
		if balPtr != nil {
			if *balPtr < 0 {
				c.JSON(http.StatusBadRequest, gin.H{"success": false, "error": "Escrow balance cannot be negative."})
				return
			}
			bal = *balPtr
		}

		investor := models.Investor{
			EntityName:    entityName,
			InvestorType:  invType,
			EscrowBalance: bal,
			FundingModel:  "PER_INVOICE_PULL",
		}
		if err := h.DB.Create(&investor).Error; err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"success": false, "error": err.Error()})
			return
		}

		user := models.User{
			Email:        &cleanEmail,
			Role:         "INVESTOR",
			InvestorID:   &investor.ID,
			InviteToken:  &inviteToken,
			InviteExpiry: &expiry,
			IsActive:     false,
		}
		if err := h.DB.Create(&user).Error; err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"success": false, "error": err.Error()})
			return
		}

		meta, _ := json.Marshal(map[string]interface{}{
			"action":        "ADMIN_PROVISION_INVESTOR",
			"provisionedBy": authUser.Email,
			"investorName":  investor.EntityName,
			"investorType":  investor.InvestorType,
		})
		metaStr := string(meta)
		h.DB.Create(&models.AuditLog{
			EntityType: "INVESTOR",
			EntityID:   investor.ID,
			Action:     "PROVISION_INVESTOR_SUCCESS",
			ActorRole:  "ADMIN",
			ActorID:    &authUser.UserID,
			Metadata:   &metaStr,
		})

		c.JSON(http.StatusOK, gin.H{
			"success":     true,
			"message":     "Institutional Investor provisioned successfully.",
			"entityId":    investor.ID,
			"data":        investor,
			"inviteToken": inviteToken,
			"inviteUrl":   fmt.Sprintf("/login?invite=%s", inviteToken),
		})
		return
	}

	c.JSON(http.StatusBadRequest, gin.H{"success": false, "error": "Invalid role/type: must be ANCHOR or INVESTOR."})
}

// AdminSanctionAnchor approves, rejects, or updates credit rating and exposure limit for an Anchor
func (h *EntityHandler) AdminSanctionAnchor(c *gin.Context) {
	authUser := middleware.GetAuthUser(c)
	anchorID := c.Param("id")

	var body struct {
		Status           string   `json:"status"`
		CreditRating     string   `json:"creditRating"`
		MaxExposureLimit *float64 `json:"maxExposureLimit"`
	}
	if err := c.ShouldBindJSON(&body); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"success": false, "error": "Invalid anchor update payload."})
		return
	}

	var anchor models.Anchor
	if err := h.DB.Where("id = ?", anchorID).First(&anchor).Error; err != nil {
		c.JSON(http.StatusNotFound, gin.H{"success": false, "error": "Corporate Anchor not found."})
		return
	}

	reqStatus := strings.ToUpper(strings.TrimSpace(body.Status))

	// Case 1: Admin Rejects Anchor Application
	if reqStatus == "REJECTED" {
		h.DB.Model(&anchor).Updates(map[string]interface{}{
			"status":             "REJECTED",
			"max_exposure_limit": 0,
		})
		// Revoke any pending invite token so rejected buyer cannot activate
		h.DB.Model(&models.User{}).Where("anchor_id = ? AND is_active = ?", anchor.ID, false).Updates(map[string]interface{}{
			"invite_token":  nil,
			"invite_expiry": nil,
		})

		meta, _ := json.Marshal(map[string]interface{}{
			"rejectedBy": authUser.Email,
			"corporate":  anchor.CorporateName,
		})
		metaStr := string(meta)
		h.DB.Create(&models.AuditLog{
			EntityType: "ANCHOR",
			EntityID:   anchor.ID,
			Action:     "ANCHOR_APPLICATION_REJECTED",
			ActorRole:  "ADMIN",
			ActorID:    &authUser.UserID,
			Metadata:   &metaStr,
		})

		h.DB.Preload("User").Where("id = ?", anchor.ID).First(&anchor)
		c.JSON(http.StatusOK, gin.H{
			"success": true,
			"message": fmt.Sprintf("Corporate Anchor '%s' marked as REJECTED.", anchor.CorporateName),
			"anchor":  anchor,
			"data":    anchor,
		})
		return
	}

	// Case 2: Sanction / Approve / Update Limit & Rating
	oldRating := anchor.CreditRating
	oldLimit := anchor.MaxExposureLimit

	newRating := anchor.CreditRating
	if strings.TrimSpace(body.CreditRating) != "" {
		candidate := strings.ToUpper(strings.TrimSpace(body.CreditRating))
		validRatings := map[string]bool{"UNRATED": true, "AAA": true, "AA+": true, "AA": true, "A": true, "BBB": true}
		if !validRatings[candidate] {
			c.JSON(http.StatusBadRequest, gin.H{"success": false, "error": "Invalid credit rating."})
			return
		}
		newRating = candidate
	}
	newLimit := anchor.MaxExposureLimit
	if body.MaxExposureLimit != nil {
		if *body.MaxExposureLimit < 0 {
			c.JSON(http.StatusBadRequest, gin.H{"success": false, "error": "Max exposure limit cannot be negative."})
			return
		}
		newLimit = *body.MaxExposureLimit
	}
	newStatus := anchor.Status
	if reqStatus != "" {
		newStatus = reqStatus
	} else if newLimit > 0 {
		newStatus = "ACTIVE"
	}

	h.DB.Model(&anchor).Updates(map[string]interface{}{
		"credit_rating":      newRating,
		"max_exposure_limit": newLimit,
		"status":             newStatus,
	})

	// Issue 30-day InviteToken ONLY upon Admin Sanction & Activation
	var issuedToken string
	var inviteUrl string
	if newStatus == "ACTIVE" {
		var anchorUser models.User
		if err := h.DB.Where("anchor_id = ?", anchor.ID).First(&anchorUser).Error; err == nil && !anchorUser.IsActive {
			if anchorUser.InviteToken != nil && *anchorUser.InviteToken != "" {
				issuedToken = *anchorUser.InviteToken
			} else {
				b := make([]byte, 32)
				_, _ = rand.Read(b)
				issuedToken = hex.EncodeToString(b)
				expiry := time.Now().Add(30 * 24 * time.Hour)
				h.DB.Model(&anchorUser).Updates(map[string]interface{}{
					"invite_token":  issuedToken,
					"invite_expiry": expiry,
				})
			}
			inviteUrl = fmt.Sprintf("/login?invite=%s", issuedToken)
		}
	}

	// Reload fresh Anchor with User for frontend sync
	h.DB.Preload("User").Where("id = ?", anchor.ID).First(&anchor)

	meta, _ := json.Marshal(map[string]interface{}{
		"sanctionedBy":          authUser.Email,
		"oldRating":             oldRating,
		"newRating":             newRating,
		"oldLimit":              oldLimit,
		"newLimit":              newLimit,
		"status":                newStatus,
		"inviteTokenDispatched": issuedToken != "",
	})
	metaStr := string(meta)
	h.DB.Create(&models.AuditLog{
		EntityType: "ANCHOR",
		EntityID:   anchor.ID,
		Action:     "ANCHOR_CREDIT_SANCTIONED_AND_ACTIVATED",
		ActorRole:  "ADMIN",
		ActorID:    &authUser.UserID,
		Metadata:   &metaStr,
	})

	c.JSON(http.StatusOK, gin.H{
		"success":     true,
		"message":     fmt.Sprintf("Corporate facility updated: Rating %s, Limit ₹%.2f (%s).", newRating, newLimit, newStatus),
		"anchor":      anchor,
		"data":        anchor,
		"inviteToken": issuedToken,
		"inviteUrl":   inviteUrl,
	})
}

// AdminUpdateSeller updates an MSME seller's credit limit, facility status, or KYC status
func (h *EntityHandler) AdminUpdateSeller(c *gin.Context) {
	authUser := middleware.GetAuthUser(c)
	sellerID := c.Param("id")

	var body struct {
		CreditLimit       *float64 `json:"creditLimit"`
		CreditLimitStatus string   `json:"creditLimitStatus"`
		KYCStatus         string   `json:"kycStatus"`
	}
	if err := c.ShouldBindJSON(&body); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"success": false, "error": "Invalid seller update payload."})
		return
	}

	var seller models.Seller
	if err := h.DB.Where("id = ?", sellerID).First(&seller).Error; err != nil {
		c.JSON(http.StatusNotFound, gin.H{"success": false, "error": "Seller not found."})
		return
	}

	updates := map[string]interface{}{}
	if body.CreditLimit != nil {
		if *body.CreditLimit < 0 {
			c.JSON(http.StatusBadRequest, gin.H{"success": false, "error": "Credit limit cannot be negative."})
			return
		}
		updates["credit_limit"] = *body.CreditLimit
	}
	if strings.TrimSpace(body.CreditLimitStatus) != "" {
		cls := strings.ToUpper(strings.TrimSpace(body.CreditLimitStatus))
		validCLS := map[string]bool{"PENDING": true, "SANCTIONED": true, "REJECTED": true}
		if !validCLS[cls] {
			c.JSON(http.StatusBadRequest, gin.H{"success": false, "error": "Invalid creditLimitStatus."})
			return
		}
		updates["credit_limit_status"] = cls
	}
	if strings.TrimSpace(body.KYCStatus) != "" {
		ks := strings.ToUpper(strings.TrimSpace(body.KYCStatus))
		validKS := map[string]bool{"PENDING": true, "VERIFIED": true, "REJECTED": true}
		if !validKS[ks] {
			c.JSON(http.StatusBadRequest, gin.H{"success": false, "error": "Invalid kycStatus."})
			return
		}
		updates["kyc_status"] = ks
	}

	if len(updates) > 0 {
		h.DB.Model(&seller).Updates(updates)
	}
	h.DB.Where("id = ?", seller.ID).First(&seller)

	meta, _ := json.Marshal(map[string]interface{}{
		"updatedBy":         authUser.Email,
		"seller":            seller.LegalName,
		"creditLimit":       seller.CreditLimit,
		"creditLimitStatus": seller.CreditLimitStatus,
		"kycStatus":         seller.KYCStatus,
	})
	metaStr := string(meta)
	h.DB.Create(&models.AuditLog{
		EntityType: "SELLER",
		EntityID:   seller.ID,
		Action:     "ADMIN_SELLER_FACILITY_UPDATED",
		ActorRole:  "ADMIN",
		ActorID:    &authUser.UserID,
		Metadata:   &metaStr,
	})

	c.JSON(http.StatusOK, gin.H{
		"success": true,
		"message": fmt.Sprintf("Seller '%s' updated successfully.", seller.LegalName),
		"seller":  seller,
	})
}

// AdminTopupInvestor atomically tops up an Institutional Investor's escrow facility balance
func (h *EntityHandler) AdminTopupInvestor(c *gin.Context) {
	authUser := middleware.GetAuthUser(c)
	investorID := c.Param("id")

	var body struct {
		AddAmount float64 `json:"addAmount" binding:"required"`
	}
	if err := c.ShouldBindJSON(&body); err != nil || body.AddAmount <= 0 {
		c.JSON(http.StatusBadRequest, gin.H{"success": false, "error": "A positive top-up amount is required."})
		return
	}

	res := h.DB.Exec(`
		UPDATE investors
		SET escrow_balance = escrow_balance + ?, updated_at = ?
		WHERE id = ?
	`, body.AddAmount, time.Now(), investorID)

	if res.RowsAffected == 0 {
		c.JSON(http.StatusNotFound, gin.H{"success": false, "error": "Investor not found."})
		return
	}

	var investor models.Investor
	h.DB.Preload("User").Where("id = ?", investorID).First(&investor)

	meta, _ := json.Marshal(map[string]interface{}{
		"toppedUpBy":  authUser.Email,
		"investor":    investor.EntityName,
		"addedAmount": body.AddAmount,
		"newBalance":  investor.EscrowBalance,
	})
	metaStr := string(meta)
	h.DB.Create(&models.AuditLog{
		EntityType: "INVESTOR",
		EntityID:   investor.ID,
		Action:     "ADMIN_INVESTOR_ESCROW_TOPUP",
		ActorRole:  "ADMIN",
		ActorID:    &authUser.UserID,
		Metadata:   &metaStr,
	})

	c.JSON(http.StatusOK, gin.H{
		"success":  true,
		"message":  fmt.Sprintf("Added ₹%.2f to %s escrow facility.", body.AddAmount, investor.EntityName),
		"investor": investor,
	})
}
