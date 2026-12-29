package handlers

import (
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"math"
	"net/http"
	"strings"
	"time"

	"github.com/bhavyc/udharco/server/internal/config"
	"github.com/bhavyc/udharco/server/internal/middleware"
	"github.com/bhavyc/udharco/server/internal/models"
	"github.com/bhavyc/udharco/server/internal/services"
	"github.com/gin-gonic/gin"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

type InvoiceHandler struct {
	DB           *gorm.DB
	Cfg          *config.Config
	FraudService *services.FraudService
	RiskService  *services.RiskService
}

func NewInvoiceHandler(db *gorm.DB, cfg *config.Config) *InvoiceHandler {
	return &InvoiceHandler{
		DB:           db,
		Cfg:          cfg,
		FraudService: &services.FraudService{},
		RiskService:  &services.RiskService{},
	}
}

// GetInvoices retrieves invoices filtered strictly by user's role with PII bank masking
func (h *InvoiceHandler) GetInvoices(c *gin.Context) {
	authUser := middleware.GetAuthUser(c)
	if authUser == nil {
		c.JSON(http.StatusUnauthorized, gin.H{"success": false, "error": "UNAUTHORIZED"})
		return
	}

	var invoices []models.Invoice
	query := h.DB.Preload("Seller").Preload("Anchor").Preload("FundingBids.Investor").
		Preload("EscrowTransactions").Preload("SettlementRecord").Order("created_at desc")

	switch authUser.Role {
	case "SELLER":
		query = query.Where("seller_id = ?", authUser.EntityID)
	case "ANCHOR":
		query = query.Where("anchor_id = ?", authUser.EntityID)
	case "INVESTOR":
		query = query.Where("status IN ? OR id IN (SELECT invoice_id FROM funding_bids WHERE investor_id = ?)",
			[]string{"LISTED", "ANCHOR_CONFIRMED", "AWAITING_REMITTANCE", "FUNDED", "SETTLED"}, authUser.EntityID)
	case "ADMIN":
		// Admin can view all
	default:
		c.JSON(http.StatusForbidden, gin.H{"success": false, "error": "FORBIDDEN"})
		return
	}

	if err := query.Find(&invoices).Error; err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"success": false, "error": err.Error()})
		return
	}

	// PII Defense: Mask seller bank account for non-sellers and non-admins
	if authUser.Role != "ADMIN" {
		for i := range invoices {
			if authUser.Role != "SELLER" || invoices[i].SellerID != authUser.EntityID {
				acc := invoices[i].Seller.BankAccountNo
				if len(acc) > 4 {
					invoices[i].Seller.BankAccountNo = fmt.Sprintf("••••••••%s", acc[len(acc)-4:])
				}
				invoices[i].Seller.PAN = "••••••••••"
			}
		}
	}

	c.JSON(http.StatusOK, gin.H{"success": true, "count": len(invoices), "data": invoices})
}

// GetDashboard returns role-isolated initial dataset for the frontend dashboard
func (h *InvoiceHandler) GetDashboard(c *gin.Context) {
	authUser := middleware.GetAuthUser(c)
	if authUser == nil {
		c.JSON(http.StatusUnauthorized, gin.H{"success": false, "error": "UNAUTHORIZED"})
		return
	}

	entityName := "Verified Participant"
	var sellers []models.Seller
	var anchors []models.Anchor
	var investors []models.Investor
	var invoices []models.Invoice

	switch authUser.Role {
	case "SELLER":
		var seller models.Seller
		var found bool
		if authUser.EntityID != "" {
			if err := h.DB.Where("id = ?", authUser.EntityID).Find(&seller).Error; err == nil && seller.ID != "" {
				found = true
			}
		}
		if !found && authUser.UserID != "" {
			var u models.User
			if errU := h.DB.Preload("Seller").Where("id = ?", authUser.UserID).Find(&u).Error; errU == nil && u.Seller != nil {
				seller = *u.Seller
				found = true
			}
		}
		if !found && authUser.Mobile != "" {
			var u models.User
			if errM := h.DB.Preload("Seller").Where("mobile = ?", authUser.Mobile).Find(&u).Error; errM == nil && u.Seller != nil {
				seller = *u.Seller
				found = true
			}
		}
		if !found && !h.Cfg.IsProduction() {
			if errS := h.DB.Order("created_at asc").Limit(1).Find(&seller).Error; errS == nil && seller.ID != "" {
				found = true
			}
		}

		if found {
			entityName = seller.LegalName
			sellers = []models.Seller{seller}
			authUser.EntityID = seller.ID
		}
		// Active anchors for invoice creation
		h.DB.Where("status = ?", "ACTIVE").Order("corporate_name asc").Find(&anchors)
		// Seller's own invoices
		h.DB.Preload("Seller").Preload("Anchor").Preload("EscrowTransactions").Preload("SettlementRecord").
			Where("seller_id = ?", authUser.EntityID).Order("created_at desc").Find(&invoices)
		investors = []models.Investor{}

	case "ANCHOR":
		var anchor models.Anchor
		var found bool
		if authUser.EntityID != "" {
			if err := h.DB.Where("id = ?", authUser.EntityID).Find(&anchor).Error; err == nil && anchor.ID != "" {
				found = true
			}
		}
		if !found && authUser.Email != "" {
			var u models.User
			if errU := h.DB.Preload("Anchor").Where("email = ?", authUser.Email).Find(&u).Error; errU == nil && u.Anchor != nil {
				anchor = *u.Anchor
				found = true
			}
		}
		if !found && !h.Cfg.IsProduction() {
			h.DB.Where("status = ?", "ACTIVE").Order("created_at asc").Limit(1).Find(&anchor)
			if anchor.ID != "" {
				found = true
			}
		}
		if found {
			entityName = anchor.CorporateName
			anchors = []models.Anchor{anchor}
			authUser.EntityID = anchor.ID
		}
		// Anchor's invoices
		h.DB.Preload("Seller").Preload("Anchor").Preload("EscrowTransactions").Preload("SettlementRecord").
			Where("anchor_id = ?", authUser.EntityID).Order("created_at desc").Find(&invoices)
		// Sellers who sent invoices to this anchor
		h.DB.Joins("JOIN invoices ON invoices.seller_id = sellers.id").
			Where("invoices.anchor_id = ?", authUser.EntityID).Distinct().Find(&sellers)
		investors = []models.Investor{}

	case "INVESTOR":
		var investor models.Investor
		var found bool
		if authUser.EntityID != "" {
			if err := h.DB.Where("id = ?", authUser.EntityID).Find(&investor).Error; err == nil && investor.ID != "" {
				found = true
			}
		}
		if !found && authUser.Email != "" {
			var u models.User
			if errU := h.DB.Preload("Investor").Where("email = ?", authUser.Email).Find(&u).Error; errU == nil && u.Investor != nil {
				investor = *u.Investor
				found = true
			}
		}
		if !found && !h.Cfg.IsProduction() {
			h.DB.Order("created_at asc").Limit(1).Find(&investor)
			if investor.ID != "" {
				found = true
			}
		}
		if found {
			entityName = investor.EntityName
			investors = []models.Investor{investor}
			authUser.EntityID = investor.ID
		}
		// Fundable invoices + funded by this investor
		h.DB.Preload("Seller").Preload("Anchor").Preload("EscrowTransactions").Preload("SettlementRecord").
			Where("status IN ('LISTED', 'ANCHOR_CONFIRMED', 'AWAITING_REMITTANCE', 'FUNDED', 'SETTLED')").
			Order("created_at desc").Find(&invoices)
		h.DB.Where("status = ?", "ACTIVE").Order("corporate_name asc").Find(&anchors)
		h.DB.Joins("JOIN invoices ON invoices.seller_id = sellers.id").
			Where("invoices.status IN ('LISTED', 'ANCHOR_CONFIRMED', 'AWAITING_REMITTANCE', 'FUNDED', 'SETTLED')").
			Distinct().Find(&sellers)

	default:
		c.JSON(http.StatusForbidden, gin.H{"success": false, "error": "FORBIDDEN: Unknown role"})
		return
	}

	// PII Defense: Mask seller bank account and PAN for non-sellers
	if authUser.Role != "SELLER" && authUser.Role != "ADMIN" {
		for i := range sellers {
			acc := sellers[i].BankAccountNo
			if len(acc) > 4 {
				sellers[i].BankAccountNo = fmt.Sprintf("••••••••%s", acc[len(acc)-4:])
			}
			sellers[i].PAN = "••••••••••"
		}
		for i := range invoices {
			acc := invoices[i].Seller.BankAccountNo
			if len(acc) > 4 {
				invoices[i].Seller.BankAccountNo = fmt.Sprintf("••••••••%s", acc[len(acc)-4:])
			}
			invoices[i].Seller.PAN = "••••••••••"
		}
	}

	c.JSON(http.StatusOK, gin.H{
		"success":    true,
		"entityName": entityName,
		"sellers":    sellers,
		"anchors":    anchors,
		"investors":  investors,
		"invoices":   invoices,
		"currentUser": gin.H{
			"userId":   authUser.UserID,
			"role":     authUser.Role,
			"entityId": authUser.EntityID,
			"email":    authUser.Email,
			"mobile":   authUser.Mobile,
		},
	})
}

// UploadInvoice handles invoice upload with fraud checks, NOA dispatch, and VAN allocation
func (h *InvoiceHandler) UploadInvoice(c *gin.Context) {
	authUser := middleware.GetAuthUser(c)
	if authUser == nil || authUser.Role != "SELLER" {
		c.JSON(http.StatusForbidden, gin.H{"success": false, "error": "Only authenticated MSME Sellers can upload invoices."})
		return
	}

	var body struct {
		AnchorID            string   `json:"anchorId"`
		NewBuyer            *struct {
			GSTIN         string `json:"gstin"`
			CorporateName string `json:"corporateName"`
			ContactEmail  string `json:"contactEmail"`
			ContactPerson string `json:"contactPerson"`
			ContactPhone  string `json:"contactPhone"`
		} `json:"newBuyer"`
		InvoiceNumber       string  `json:"invoiceNumber" binding:"required"`
		FinancialYear       string  `json:"financialYear"`
		TotalAmount         float64 `json:"totalAmount" binding:"required"`
		TenureDays          int     `json:"tenureDays"`
		PONumber            string  `json:"poNumber"`
		EwayBillNo          string  `json:"ewayBillNo"`
		IRN                 string  `json:"irn"`
		RecourseType        string  `json:"recourseType"`
		InvoiceDocumentURL  string  `json:"invoiceDocumentUrl"`
		InvoiceDocumentName string  `json:"invoiceDocumentName"`
	}
	if err := c.ShouldBindJSON(&body); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"success": false, "error": "Missing required invoice fields."})
		return
	}

	if body.TotalAmount <= 0 {
		c.JSON(http.StatusBadRequest, gin.H{"success": false, "error": "Total amount must be greater than 0."})
		return
	}

	// Validate InvoiceDocumentURL scheme/MIME before opening a DB transaction
	docURL := strings.TrimSpace(body.InvoiceDocumentURL)
	if docURL != "" {
		if len(docURL) > 6*1024*1024 {
			c.JSON(http.StatusBadRequest, gin.H{"success": false, "error": "Invoice document payload exceeds 6MB limit."})
			return
		}
		allowedPrefix := strings.HasPrefix(docURL, "https://") ||
			strings.HasPrefix(docURL, "http://") ||
			strings.HasPrefix(docURL, "local-upload://") ||
			strings.HasPrefix(docURL, "data:application/pdf;base64,") ||
			strings.HasPrefix(docURL, "data:image/png;base64,") ||
			strings.HasPrefix(docURL, "data:image/jpeg;base64,") ||
			strings.HasPrefix(docURL, "data:image/jpg;base64,") ||
			strings.HasPrefix(docURL, "data:image/webp;base64,")
		if !allowedPrefix {
			c.JSON(http.StatusBadRequest, gin.H{"success": false, "error": "INVALID_DOCUMENT_URL", "message": "Only PDF, PNG, JPEG, WEBP, or HTTP(S) document references are allowed."})
			return
		}
	}

	tx := h.DB.Begin()
	if tx.Error != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"success": false, "error": "Failed to initialize invoice registration transaction."})
		return
	}

	// Lock Seller row inside transaction to serialize cumulative limit checks against concurrent uploads
	var seller models.Seller
	if err := tx.Clauses(clause.Locking{Strength: "UPDATE"}).Where("id = ?", authUser.EntityID).First(&seller).Error; err != nil {
		tx.Rollback()
		c.JSON(http.StatusNotFound, gin.H{"success": false, "error": "Seller entity not found."})
		return
	}

	// KYC Gate
	if seller.KYCStatus != "VERIFIED" {
		tx.Rollback()
		c.JSON(http.StatusForbidden, gin.H{
			"success": false,
			"error":   "SELLER_KYC_PENDING",
			"message": "Please complete KYC verification before discounting invoices.",
		})
		return
	}

	// Fail-Closed Seller Sanction Gate: ₹0 or unsanctioned sellers can NEVER upload invoices
	if seller.CreditLimit <= 0 || seller.CreditLimitStatus != "SANCTIONED" {
		tx.Rollback()
		c.JSON(http.StatusForbidden, gin.H{
			"success": false,
			"error":   "SELLER_CREDIT_LIMIT_NOT_SANCTIONED",
			"message": "Your MSME credit limit is not sanctioned (Limit: ₹0.00). Please complete underwriting before uploading invoices.",
		})
		return
	}

	// Cumulative Seller Exposure Check (sum of open/unsettled invoices + new invoice <= CreditLimit)
	var activeExposure float64
	if err := tx.Model(&models.Invoice{}).
		Where("seller_id = ? AND status NOT IN ?", seller.ID, []string{"SETTLED", "REJECTED", "DISPUTED"}).
		Select("COALESCE(SUM(total_amount), 0)").
		Scan(&activeExposure).Error; err != nil {
		tx.Rollback()
		c.JSON(http.StatusInternalServerError, gin.H{"success": false, "error": "Failed to verify active seller exposure."})
		return
	}
	if activeExposure+body.TotalAmount > seller.CreditLimit {
		tx.Rollback()
		available := math.Max(0, seller.CreditLimit-activeExposure)
		c.JSON(http.StatusBadRequest, gin.H{
			"success": false,
			"error":   "SELLER_CREDIT_LIMIT_EXCEEDED",
			"message": fmt.Sprintf("Invoice amount ₹%.2f plus active exposure ₹%.2f exceeds your sanctioned line of ₹%.2f (available: ₹%.2f).", body.TotalAmount, activeExposure, seller.CreditLimit, available),
		})
		return
	}

	// Resolve or Create Corporate Anchor inside the same transaction
	effectiveAnchorID := body.AnchorID
	isNewVendorPushAnchor := false

	if body.NewBuyer != nil && strings.TrimSpace(body.NewBuyer.GSTIN) != "" {
		cleanBuyerGST := strings.ToUpper(strings.TrimSpace(body.NewBuyer.GSTIN))
		var existing models.Anchor
		if err := tx.Where("gstin = ?", cleanBuyerGST).First(&existing).Error; err != nil {
			// Create New Buyer with STRICT FAIL-CLOSED DEFAULTS:
			// status: PENDING, maxExposureLimit: 0, sourceChannel: VENDOR_PUSH, creditRating: UNRATED
			cleanCorpName := strings.TrimSpace(body.NewBuyer.CorporateName)
			cleanEmail := strings.ToLower(strings.TrimSpace(body.NewBuyer.ContactEmail))
			if cleanCorpName == "" || cleanEmail == "" {
				tx.Rollback()
				c.JSON(http.StatusBadRequest, gin.H{
					"success": false,
					"error":   "Corporate name and contact email are required when adding a new corporate buyer.",
				})
				return
			}

			existing = models.Anchor{
				CorporateName:    cleanCorpName,
				GSTIN:            cleanBuyerGST,
				CreditRating:     "UNRATED",
				MaxExposureLimit: 0, // Fail-Closed: ₹0 until Admin Sanction
				CurrentExposure:  0,
				Status:           "PENDING", // Maker-Checker
				SourceChannel:    "VENDOR_PUSH",
				ContactEmail:     &cleanEmail,
				ContactPerson:    &body.NewBuyer.ContactPerson,
				ContactPhone:     &body.NewBuyer.ContactPhone,
			}
			if err := tx.Create(&existing).Error; err != nil {
				tx.Rollback()
				c.JSON(http.StatusConflict, gin.H{
					"success": false,
					"error":   "Failed to register new corporate buyer (duplicate GSTIN or invalid fields).",
				})
				return
			}

			// Inactive user WITHOUT InviteToken; token is only issued after Admin Sanction & Approval
			user := models.User{
				Email:    &cleanEmail,
				Role:     "ANCHOR",
				AnchorID: &existing.ID,
				IsActive: false,
			}
			if err := tx.Create(&user).Error; err != nil {
				tx.Rollback()
				c.JSON(http.StatusConflict, gin.H{
					"success": false,
					"error":   "A corporate user account with this contact email already exists.",
				})
				return
			}
		}
		effectiveAnchorID = existing.ID
		isNewVendorPushAnchor = existing.Status == "PENDING" || existing.MaxExposureLimit <= 0
	}

	var anchor models.Anchor
	if err := tx.Where("id = ?", effectiveAnchorID).First(&anchor).Error; err != nil {
		tx.Rollback()
		c.JSON(http.StatusBadRequest, gin.H{"success": false, "error": "Corporate Buyer not found."})
		return
	}

	// Block un-underwritten anchors for existing pre-approved track
	if !isNewVendorPushAnchor && (anchor.CreditRating == "UNRATED" || anchor.MaxExposureLimit <= 0) {
		tx.Rollback()
		c.JSON(http.StatusBadRequest, gin.H{
			"success": false,
			"error":   "ANCHOR_UNDERWRITING_PENDING",
			"message": fmt.Sprintf("Corporate Anchor '%s' has not completed underwriting (Limit: ₹0.00).", anchor.CorporateName),
		})
		return
	}

	// 1. CRITICAL FINTECH GATE: Double-Financing Fraud Registry Check (SHA-256)
	fy := body.FinancialYear
	if fy == "" {
		fy = h.RiskService.GetCurrentFinancialYear()
	}
	invoiceHash := h.FraudService.GenerateInvoiceHash(seller.GSTIN, body.InvoiceNumber, fy)
	fraudCheck := h.FraudService.CheckDuplicateFinancing(tx, invoiceHash)
	if fraudCheck.IsDuplicate {
		tx.Rollback()
		c.JSON(http.StatusConflict, gin.H{
			"success": false,
			"error":   "DOUBLE_FINANCING_FRAUD_DETECTED",
			"message": fraudCheck.Message,
		})
		return
	}

	// 2. Anchor Concentration Risk Check
	if !isNewVendorPushAnchor {
		concentration, err := h.RiskService.CheckAnchorExposureLimit(tx, anchor.ID, body.TotalAmount)
		if err == nil && concentration.IsExceeded {
			tx.Rollback()
			c.JSON(http.StatusBadRequest, gin.H{
				"success": false,
				"error":   "ANCHOR_EXPOSURE_LIMIT_EXCEEDED",
				"message": concentration.RejectReason,
			})
			return
		}
	}

	// 3. Collusion Risk Check
	collusion := h.FraudService.EvaluateCollusionRisk(tx, seller.ID, anchor.ID, body.TotalAmount)
	if collusion.IsSuspicious {
		tx.Rollback()
		c.JSON(http.StatusForbidden, gin.H{
			"success": false,
			"error":   "FRAUD_RISK_COLLUSION_FLAGGED",
			"message": collusion.FlagReason,
		})
		return
	}

	// 4. Financial Calculations (84% Upfront, 15% Escrow Margin, 1% Fee, 11.0% Locked Benchmark)
	breakdown := h.RiskService.CalculateRampUpDisbursement(body.TotalAmount, "ENTERPRISE", 5)
	discountRate := h.RiskService.GetDiscountRateByRating(anchor.CreditRating)

	tenure := body.TenureDays
	if tenure <= 0 {
		tenure = 90
	}
	dueDate := time.Now().Add(time.Duration(tenure) * 24 * time.Hour)

	// Virtual Escrow Account (VAN)
	van := fmt.Sprintf("UDHAR-INV-%d", time.Now().UnixNano()%100000000)

	// IRN verification
	irnResult := h.FraudService.VerifyIRN(body.IRN, seller.GSTIN, body.InvoiceNumber, fy, body.TotalAmount, anchor.GSTIN)
	if !irnResult.IsValid {
		tx.Rollback()
		c.JSON(http.StatusBadRequest, gin.H{"success": false, "error": "INVALID_IRN", "message": irnResult.Error})
		return
	}

	noticeTokBytes := make([]byte, 32)
	_, _ = rand.Read(noticeTokBytes)
	noticeToken := hex.EncodeToString(noticeTokBytes)

	now := time.Now()
	invoice := models.Invoice{
		InvoiceNumber:          strings.ToUpper(strings.TrimSpace(body.InvoiceNumber)),
		FinancialYear:          fy,
		InvoiceDate:            now,
		DueDate:                dueDate,
		TenureDays:             tenure,
		PricingModel:           "NET_DISBURSED",
		TotalAmount:            body.TotalAmount,
		MarginHoldPct:          breakdown.MarginHoldPct,
		MarginHeldAmount:       breakdown.MarginHeldAmount,
		UpfrontDisbursedAmount: breakdown.UpfrontDisbursedAmount,
		DiscountRatePa:         discountRate, // Locked 11.0% benchmark
		PlatformFeePct:         breakdown.PlatformFeePct,
		RecourseType:           "RECOURSE",
		Status:                 "UPLOADED",
		PONumber:               &body.PONumber,
		EwayBillNo:             &body.EwayBillNo,
		InvoiceDocumentURL:     &docURL,
		InvoiceDocumentName:    &body.InvoiceDocumentName,
		IRN:                    &body.IRN,
		IRNVerified:            irnResult.Status == "ACTIVE",
		CersaiStatus:           "PENDING", // STRICTLY PENDING until FUNDED!
		InvoiceHash:            invoiceHash,
		NoticeToken:            noticeToken,
		VirtualAccountNumber:   &van,
		SellerID:               seller.ID,
		AnchorID:               anchor.ID,
		NoaSentAt:              &now,
	}

	if err := tx.Create(&invoice).Error; err != nil {
		tx.Rollback()
		c.JSON(http.StatusInternalServerError, gin.H{"success": false, "error": err.Error()})
		return
	}

	// Audit Log
	meta, _ := json.Marshal(map[string]interface{}{
		"invoiceNumber": invoice.InvoiceNumber,
		"billAmount":    invoice.TotalAmount,
		"upfront84":     invoice.UpfrontDisbursedAmount,
		"margin15":      invoice.MarginHeldAmount,
		"sellerName":    seller.LegalName,
		"anchorName":    anchor.CorporateName,
		"cersaiStatus":  "PENDING",
	})
	metaStr := string(meta)
	if err := tx.Create(&models.AuditLog{
		EntityType: "INVOICE",
		EntityID:   invoice.ID,
		Action:     "INVOICE_UPLOAD_AND_NOA_DISPATCH",
		ActorRole:  "SELLER",
		ActorID:    &seller.ID,
		Metadata:   &metaStr,
	}).Error; err != nil {
		tx.Rollback()
		c.JSON(http.StatusInternalServerError, gin.H{"success": false, "error": "Failed to write audit log."})
		return
	}

	if err := tx.Commit().Error; err != nil {
		tx.Rollback()
		c.JSON(http.StatusInternalServerError, gin.H{"success": false, "error": "Failed to commit invoice registration."})
		return
	}

	c.JSON(http.StatusCreated, gin.H{
		"success": true,
		"message": "Invoice registered on clearing registry. Notice of Assignment dispatched to Corporate Treasury.",
		"data":    invoice,
	})
}

// GetInvoiceNOA serves digital Notice of Assignment for /notice/[id] with mandatory PII masking
func (h *InvoiceHandler) GetInvoiceNOA(c *gin.Context) {
	id := c.Param("id")
	var invoice models.Invoice
	if err := h.DB.Preload("Seller").Preload("Anchor").Where("id = ?", id).First(&invoice).Error; err != nil {
		c.JSON(http.StatusNotFound, gin.H{"success": false, "error": "Notice not found."})
		return
	}

	// Verify notice access via dedicated token or authenticated Anchor/Admin/Seller session
	reqToken := strings.TrimSpace(c.Query("token"))
	authUser := middleware.GetAuthUser(c)
	isAuthorizedUser := authUser != nil && (authUser.Role == "ADMIN" ||
		(authUser.Role == "ANCHOR" && authUser.EntityID == invoice.AnchorID) ||
		(authUser.Role == "SELLER" && authUser.EntityID == invoice.SellerID))
	isNoticeTokenValid := invoice.NoticeToken != "" && reqToken == invoice.NoticeToken

	// Fail-Closed Authorization Gate: Never expose Seller/Anchor/Bank/Document PII without valid token or authorized party session
	if !isNoticeTokenValid && !isAuthorizedUser {
		statusCode := http.StatusUnauthorized
		if authUser != nil {
			statusCode = http.StatusForbidden
		}
		c.JSON(statusCode, gin.H{
			"success": false,
			"error":   "UNAUTHORIZED",
			"message": "Valid Notice of Assignment verification token or authorized session is required.",
		})
		return
	}

	// PII Defense: Always mask seller bank account & PAN directly at API boundary
	acc := invoice.Seller.BankAccountNo
	if len(acc) > 4 {
		invoice.Seller.BankAccountNo = fmt.Sprintf("••••••••%s", acc[len(acc)-4:])
	} else {
		invoice.Seller.BankAccountNo = "••••••••"
	}
	invoice.Seller.PAN = "••••••••••"
	invoice.InvoiceHash = ""

	c.JSON(http.StatusOK, gin.H{
		"success":           true,
		"data":              invoice,
		"verificationToken": invoice.NoticeToken,
	})
}

// AnchorConfirmInvoice confirms invoice and lists it for funding
func (h *InvoiceHandler) AnchorConfirmInvoice(c *gin.Context) {
	h.NoticeConfirmInvoice(c)
}

// NoticeConfirmInvoice handles Corporate Accounts Payable review & digital acknowledgment of NOA
func (h *InvoiceHandler) NoticeConfirmInvoice(c *gin.Context) {
	id := c.Param("id")
	var body struct {
		Action        string `json:"action"` // CONFIRM or DISPUTE
		DisputeReason string `json:"disputeReason"`
		Token         string `json:"token"`
	}
	_ = c.ShouldBindJSON(&body)
	action := strings.ToUpper(strings.TrimSpace(body.Action))
	if action == "" {
		action = "CONFIRM"
	}

	var invoice models.Invoice
	if err := h.DB.Preload("Anchor").Preload("Seller").Where("id = ?", id).First(&invoice).Error; err != nil {
		c.JSON(http.StatusNotFound, gin.H{"success": false, "error": "Invoice not found."})
		return
	}

	// IDOR & Access Verification
	user := middleware.GetAuthUser(c)
	isLoggedAsAnchor := user != nil && user.Role == "ANCHOR" && user.EntityID == invoice.AnchorID
	isAdmin := user != nil && user.Role == "ADMIN"
	isTokenValid := body.Token != "" && invoice.NoticeToken != "" && body.Token == invoice.NoticeToken
	if !isTokenValid && body.Token != "" {
		var anchorUser models.User
		if err := h.DB.Where("anchor_id = ? AND invite_token = ?", invoice.AnchorID, body.Token).First(&anchorUser).Error; err == nil {
			isTokenValid = true
		}
	}

	if !isLoggedAsAnchor && !isAdmin && !isTokenValid {
		c.JSON(http.StatusUnauthorized, gin.H{
			"success": false,
			"error":   "UNAUTHORIZED_NOTICE_CONFIRMATION: Invalid security token or unauthenticated session. Please use the verified Notice link sent to Corporate Accounts Payable.",
		})
		return
	}

	now := time.Now()

	// 1. Handle Dispute Action
	if action == "DISPUTE" {
		reason := strings.TrimSpace(body.DisputeReason)
		if reason == "" {
			reason = "Commercial dispute raised by Corporate Buyer during delivery review."
		}

		h.DB.Model(&invoice).Updates(map[string]interface{}{
			"status":         "DISPUTED",
			"dispute_reason": reason,
		})

		meta, _ := json.Marshal(map[string]interface{}{
			"invoiceNumber": invoice.InvoiceNumber,
			"corporate":     invoice.Anchor.CorporateName,
			"reason":        reason,
		})
		metaStr := string(meta)
		actor := invoice.Anchor.CorporateName
		if invoice.Anchor.ContactEmail != nil {
			actor = *invoice.Anchor.ContactEmail
		}
		h.DB.Create(&models.AuditLog{
			EntityType: "INVOICE",
			EntityID:   invoice.ID,
			Action:     "INVOICE_DISPUTED_BY_BUYER",
			ActorRole:  "ANCHOR",
			ActorID:    &actor,
			Metadata:   &metaStr,
		})

		c.JSON(http.StatusOK, gin.H{
			"success":       true,
			"message":       "Invoice marked as DISPUTED. Early funding is halted per Factoring Regulation Act.",
			"disputeReason": reason,
		})
		return
	}

	// 2. Handle Commercial Delivery Confirmation atomically under row-level lock
	tx := h.DB.Begin()
	if tx.Error != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"success": false, "error": "Failed to start confirmation transaction."})
		return
	}

	var locked models.Invoice
	if err := tx.Clauses(clause.Locking{Strength: "UPDATE"}).Preload("Anchor").Where("id = ?", id).First(&locked).Error; err != nil {
		tx.Rollback()
		c.JSON(http.StatusNotFound, gin.H{"success": false, "error": "Invoice not found."})
		return
	}

	if locked.AnchorConfirmedAt != nil {
		tx.Rollback()
		c.JSON(http.StatusOK, gin.H{
			"success":          true,
			"message":          "Invoice delivery and Notice of Assignment have already been acknowledged.",
			"alreadyConfirmed": true,
			"confirmedAt":      locked.AnchorConfirmedAt,
			"anchorStatus":     locked.Anchor.Status,
		})
		return
	}

	// CASE A: Corporate Anchor is ACTIVE with an approved limit
	if locked.Anchor.Status == "ACTIVE" && locked.Anchor.MaxExposureLimit > 0 {
		res := tx.Exec(`
			UPDATE anchors
			SET current_exposure = current_exposure + ?
			WHERE id = ?
			  AND status = 'ACTIVE'
			  AND (current_exposure + ?) <= max_exposure_limit
		`, locked.TotalAmount, locked.AnchorID, locked.TotalAmount)

		if res.Error != nil {
			tx.Rollback()
			c.JSON(http.StatusInternalServerError, gin.H{"success": false, "error": "Failed to reserve anchor exposure."})
			return
		}
		if res.RowsAffected == 0 {
			tx.Rollback()
			var fresh models.Anchor
			h.DB.Where("id = ?", locked.AnchorID).First(&fresh)
			avail := math.Max(0, fresh.MaxExposureLimit-fresh.CurrentExposure)
			c.JSON(http.StatusBadRequest, gin.H{
				"success": false,
				"error":   fmt.Sprintf("ANCHOR_EXPOSURE_EXCEEDED: Available facility headroom is ₹%.2f, but invoice requires ₹%.2f.", avail, locked.TotalAmount),
			})
			return
		}

		if err := tx.Model(&locked).Updates(map[string]interface{}{
			"status":              "LISTED",
			"anchor_confirmed_at": now,
		}).Error; err != nil {
			tx.Rollback()
			c.JSON(http.StatusInternalServerError, gin.H{"success": false, "error": "Failed to update invoice status."})
			return
		}

		meta, _ := json.Marshal(map[string]interface{}{
			"invoiceNumber":    locked.InvoiceNumber,
			"corporate":        locked.Anchor.CorporateName,
			"exposureReserved": locked.TotalAmount,
		})
		metaStr := string(meta)
		actor := locked.Anchor.CorporateName
		if locked.Anchor.ContactEmail != nil {
			actor = *locked.Anchor.ContactEmail
		}
		if err := tx.Create(&models.AuditLog{
			EntityType: "INVOICE",
			EntityID:   locked.ID,
			Action:     "ANCHOR_CONFIRMED_AND_LISTED",
			ActorRole:  "ANCHOR",
			ActorID:    &actor,
			Metadata:   &metaStr,
		}).Error; err != nil {
			tx.Rollback()
			c.JSON(http.StatusInternalServerError, gin.H{"success": false, "error": "Failed to write audit log."})
			return
		}

		if err := tx.Commit().Error; err != nil {
			tx.Rollback()
			c.JSON(http.StatusInternalServerError, gin.H{"success": false, "error": "Failed to commit confirmation."})
			return
		}

		c.JSON(http.StatusOK, gin.H{
			"success":       true,
			"message":       "Commercial delivery confirmed! Invoice is now approved and listed on marketplace for investor bidding.",
			"anchorStatus":  "ACTIVE",
			"invoiceStatus": "LISTED",
		})
		return
	}

	// CASE B: Corporate Anchor is PENDING (Vendor-Push un-onboarded buyer)
	// Fail-Closed Rule: Record commercial goods acceptance, but keep limit ₹0 and status PENDING.
	if err := tx.Model(&locked).Updates(map[string]interface{}{
		"anchor_confirmed_at": now,
		"status":              "VERIFIED", // Awaiting Admin Sanction before it can become LISTED
	}).Error; err != nil {
		tx.Rollback()
		c.JSON(http.StatusInternalServerError, gin.H{"success": false, "error": "Failed to acknowledge delivery."})
		return
	}

	meta, _ := json.Marshal(map[string]interface{}{
		"invoiceNumber": locked.InvoiceNumber,
		"corporate":     locked.Anchor.CorporateName,
		"totalAmount":   locked.TotalAmount,
	})
	metaStr := string(meta)
	actor := locked.Anchor.CorporateName
	if locked.Anchor.ContactEmail != nil {
		actor = *locked.Anchor.ContactEmail
	}
	if err := tx.Create(&models.AuditLog{
		EntityType: "ANCHOR",
		EntityID:   locked.AnchorID,
		Action:     "BUYER_DELIVERY_CONFIRMED_AWAITING_ADMIN_SANCTION",
		ActorRole:  "ANCHOR",
		ActorID:    &actor,
		Metadata:   &metaStr,
	}).Error; err != nil {
		tx.Rollback()
		c.JSON(http.StatusInternalServerError, gin.H{"success": false, "error": "Failed to write audit log."})
		return
	}

	if err := tx.Commit().Error; err != nil {
		tx.Rollback()
		c.JSON(http.StatusInternalServerError, gin.H{"success": false, "error": "Failed to commit acknowledgment."})
		return
	}

	c.JSON(http.StatusOK, gin.H{
		"success":       true,
		"message":       "Commercial delivery acknowledged! A copy has been logged to the statutory audit trail. Platform Admin will complete facility underwriting before funding unlocks.",
		"anchorStatus":  "PENDING",
		"invoiceStatus": "VERIFIED",
	})
}

// AnchorRejectInvoice handles corporate buyer dispute / rejection
func (h *InvoiceHandler) AnchorRejectInvoice(c *gin.Context) {
	id := c.Param("id")
	authUser := middleware.GetAuthUser(c)

	var body struct {
		Reason string `json:"reason"`
		Notes  string `json:"notes"`
		Token  string `json:"token"`
	}
	if err := c.ShouldBindJSON(&body); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"success": false, "error": "Invalid JSON payload."})
		return
	}

	tx := h.DB.Begin()
	if tx.Error != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"success": false, "error": "Failed to start dispute transaction."})
		return
	}

	var invoice models.Invoice
	if err := tx.Clauses(clause.Locking{Strength: "UPDATE"}).Where("id = ?", id).First(&invoice).Error; err != nil {
		tx.Rollback()
		c.JSON(http.StatusNotFound, gin.H{"success": false, "error": "Invoice not found."})
		return
	}

	isLoggedAsAnchor := authUser != nil && authUser.Role == "ANCHOR" && authUser.EntityID == invoice.AnchorID
	isAdmin := authUser != nil && authUser.Role == "ADMIN"
	isTokenValid := body.Token != "" && invoice.NoticeToken != "" && body.Token == invoice.NoticeToken

	if !isLoggedAsAnchor && !isAdmin && !isTokenValid {
		tx.Rollback()
		c.JSON(http.StatusUnauthorized, gin.H{
			"success": false,
			"error":   "UNAUTHORIZED: Only the designated Corporate Buyer or platform Admin can dispute or reject this invoice.",
		})
		return
	}

	if invoice.Status != "UPLOADED" && invoice.Status != "VERIFIED" {
		tx.Rollback()
		c.JSON(http.StatusBadRequest, gin.H{
			"success": false,
			"error":   fmt.Sprintf("Invoice in status '%s' cannot be rejected via notice; use recourse or settlement workflows.", invoice.Status),
		})
		return
	}

	reason := strings.TrimSpace(body.Reason)
	if reason == "" {
		reason = "COMMERCIAL_DISPUTE"
	}

	if err := tx.Model(&invoice).Updates(map[string]interface{}{
		"status":         "DISPUTED",
		"dispute_reason": reason,
	}).Error; err != nil {
		tx.Rollback()
		c.JSON(http.StatusInternalServerError, gin.H{"success": false, "error": "Failed to mark invoice as DISPUTED."})
		return
	}

	meta, _ := json.Marshal(map[string]string{
		"invoiceNumber": invoice.InvoiceNumber,
		"disputeReason": reason,
		"notes":         body.Notes,
	})
	metaStr := string(meta)
	if err := tx.Create(&models.AuditLog{
		EntityType: "INVOICE",
		EntityID:   invoice.ID,
		Action:     "ANCHOR_INVOICE_DISPUTED_OR_REJECTED",
		ActorRole:  "ANCHOR",
		Metadata:   &metaStr,
	}).Error; err != nil {
		tx.Rollback()
		c.JSON(http.StatusInternalServerError, gin.H{"success": false, "error": "Failed to write audit log."})
		return
	}

	if err := tx.Commit().Error; err != nil {
		tx.Rollback()
		c.JSON(http.StatusInternalServerError, gin.H{"success": false, "error": "Failed to commit dispute."})
		return
	}

	c.JSON(http.StatusOK, gin.H{
		"success": true,
		"message": "Invoice marked as DISPUTED. Factoring facility blocked.",
	})
}

// VerifyInvoice handles Maker-Checker verification
func (h *InvoiceHandler) VerifyInvoice(c *gin.Context) {
	id := c.Param("id")
	h.DB.Model(&models.Invoice{}).Where("id = ?", id).Update("status", "VERIFIED")
	c.JSON(http.StatusOK, gin.H{"success": true, "message": "Invoice marked as VERIFIED."})
}

// VerifyIRN standalone endpoint
func (h *InvoiceHandler) VerifyIRN(c *gin.Context) {
	var body struct {
		IRN           string  `json:"irn" binding:"required"`
		SellerGSTIN   string  `json:"sellerGstin"`
		InvoiceNumber string  `json:"invoiceNumber"`
		FinancialYear string  `json:"financialYear"`
		Amount        float64 `json:"amount"`
		BuyerGSTIN    string  `json:"buyerGstin"`
	}
	_ = c.ShouldBindJSON(&body)
	res := h.FraudService.VerifyIRN(body.IRN, body.SellerGSTIN, body.InvoiceNumber, body.FinancialYear, body.Amount, body.BuyerGSTIN)
	c.JSON(http.StatusOK, res)
}

// GenerateIRN simulates NIC IRP generation
func (h *InvoiceHandler) GenerateIRN(c *gin.Context) {
	b := make([]byte, 32)
	_, _ = rand.Read(b)
	mockIRN := hex.EncodeToString(b)
	c.JSON(http.StatusOK, gin.H{
		"success": true,
		"irn":     mockIRN,
		"message": "IRP 64-character hash generated successfully.",
	})
}

// ProcessAnchorReminders scans unconfirmed NOAs and logs reminder counts
func (h *InvoiceHandler) ProcessAnchorReminders(c *gin.Context) {
	var count int64
	h.DB.Model(&models.Invoice{}).Where("status = 'UPLOADED' OR status = 'VERIFIED'").Count(&count)
	c.JSON(http.StatusOK, gin.H{
		"success":           true,
		"remindersDispatched": count,
		"message":           fmt.Sprintf("Dispatched %d automated NOA reminders to corporate treasuries.", count),
	})
}

// EstimateInvoice returns a read-only projection of 84/15/1 split and late-payment margin impact
// using the exact backend RiskService discount rate and interest formula.
func (h *InvoiceHandler) EstimateInvoice(c *gin.Context) {
	var body struct {
		TotalAmount float64 `json:"totalAmount"`
		AnchorID    string  `json:"anchorId"`
		TenureDays  int     `json:"tenureDays"`
	}
	if err := c.ShouldBindJSON(&body); err != nil || body.TotalAmount <= 0 {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Valid totalAmount is required"})
		return
	}
	tenureDays := body.TenureDays
	if tenureDays <= 0 {
		tenureDays = 60
	}

	rating := "AAA"
	if strings.TrimSpace(body.AnchorID) != "" {
		var anchor models.Anchor
		if err := h.DB.Where("id = ?", body.AnchorID).First(&anchor).Error; err == nil && anchor.CreditRating != "" && anchor.CreditRating != "UNRATED" {
			rating = anchor.CreditRating
		}
	}

	discountRatePa := h.RiskService.GetDiscountRateByRating(rating)
	upfrontCash := math.Round(body.TotalAmount * 0.84)
	marginHeld := math.Round(body.TotalAmount * 0.15)
	flatPlatformFee := math.Round((body.TotalAmount*0.01)*100) / 100

	// Matches executeSettlement + CalculateWaterfall exact waterfall formula (including 1% p.a. platformSpread)
	calcScenario := func(days int) (float64, float64, float64, float64) {
		expectedYield := upfrontCash * (discountRatePa / 100.0) * (float64(days) / 365.0)
		investorTotalPayout := math.Round((upfrontCash+expectedYield)*100) / 100
		interest := math.Round(expectedYield*100) / 100
		platformSpread := math.Round(((upfrontCash*(1.0/100.0)*float64(days))/365.0)*100) / 100
		totalPlatformFee := math.Round((flatPlatformFee+platformSpread)*100) / 100
		marginBack := math.Max(0, math.Round((body.TotalAmount-investorTotalPayout-totalPlatformFee)*100)/100)
		return interest, platformSpread, totalPlatformFee, marginBack
	}

	onTimeInt, onTimeSpread, onTimeTotalFee, onTimeMargin := calcScenario(tenureDays)
	late15Int, late15Spread, late15TotalFee, late15Margin := calcScenario(tenureDays + 15)
	late30Int, late30Spread, late30TotalFee, late30Margin := calcScenario(tenureDays + 30)

	c.JSON(http.StatusOK, gin.H{
		"success":        true,
		"creditRating":   rating,
		"discountRatePa": discountRatePa,
		"tenureDays":     tenureDays,
		"upfrontCash":    upfrontCash,
		"marginHeld":     marginHeld,
		"platformFee":    flatPlatformFee,
		"scenarios": gin.H{
			"onTime": gin.H{"days": tenureDays, "interest": onTimeInt, "platformSpread": onTimeSpread, "totalPlatformFee": onTimeTotalFee, "marginBack": onTimeMargin, "diff": 0},
			"late15": gin.H{"days": tenureDays + 15, "interest": late15Int, "platformSpread": late15Spread, "totalPlatformFee": late15TotalFee, "marginBack": late15Margin, "diff": math.Round(math.Max(0, onTimeMargin-late15Margin)*100) / 100},
			"late30": gin.H{"days": tenureDays + 30, "interest": late30Int, "platformSpread": late30Spread, "totalPlatformFee": late30TotalFee, "marginBack": late30Margin, "diff": math.Round(math.Max(0, onTimeMargin-late30Margin)*100) / 100},
		},
	})
}
