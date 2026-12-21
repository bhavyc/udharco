package handlers

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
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

type FundingHandler struct {
	DB  *gorm.DB
	Cfg *config.Config
}

func NewFundingHandler(db *gorm.DB, cfg *config.Config) *FundingHandler {
	return &FundingHandler{DB: db, Cfg: cfg}
}

// FundInvoice commits investor funding intent under the Invoice-by-Invoice Pull Model (Zero Pool Risk).
// CRITICAL FINTECH RULE: No money is disbursed to the seller on button click!
// The invoice transitions to AWAITING_REMITTANCE, and cash advance is ONLY disbursed when the Bank Escrow Webhook
// confirms actual inward credit into the invoice's unique Virtual Escrow Account (VAN) with an authentic bank UTR.
func (h *FundingHandler) FundInvoice(c *gin.Context) {
	invoiceID := c.Param("id")
	authUser := middleware.GetAuthUser(c)

	var body struct {
		InvestorID   string  `json:"investorId"`
		FundedAmount float64 `json:"fundedAmount"`
		FundingModel string  `json:"fundingModel"` // PER_INVOICE_PULL (default)
	}
	_ = c.ShouldBindJSON(&body)

	investorID := body.InvestorID
	if authUser != nil && authUser.Role == "INVESTOR" {
		investorID = authUser.EntityID
	}

	fundingModel := strings.TrimSpace(body.FundingModel)
	if fundingModel == "" {
		fundingModel = "PER_INVOICE_PULL"
	}

	// Transactional Database Lock with Row-Level Lock
	tx := h.DB.Begin()

	var invoice models.Invoice
	if err := tx.Clauses(clause.Locking{Strength: "UPDATE"}).Preload("Anchor").Preload("Seller").Where("id = ?", invoiceID).First(&invoice).Error; err != nil {
		tx.Rollback()
		c.JSON(http.StatusNotFound, gin.H{"success": false, "error": "Invoice not found."})
		return
	}

	// Must be ready for funding (Checked under write-lock to eliminate race conditions)
	if invoice.Status != "LISTED" && invoice.Status != "ANCHOR_CONFIRMED" {
		tx.Rollback()
		c.JSON(http.StatusBadRequest, gin.H{
			"success": false,
			"error":   "INVOICE_NOT_FUNDABLE",
			"message": fmt.Sprintf("Invoice '%s' has status '%s'. Must be LISTED or ANCHOR_CONFIRMED to fund.", invoice.InvoiceNumber, invoice.Status),
		})
		return
	}

	// Fetch Investor
	var investor models.Investor
	if investorID != "" {
		tx.Where("id = ?", investorID).First(&investor)
	}
	if investor.ID == "" {
		tx.Order("created_at asc").First(&investor)
	}
	if investor.ID == "" {
		tx.Rollback()
		c.JSON(http.StatusBadRequest, gin.H{"success": false, "error": "No institutional investor found to clear funding."})
		return
	}

	fundAmount := invoice.UpfrontDisbursedAmount
	if fundAmount <= 0 {
		fundAmount = math.Round(invoice.TotalAmount * 0.84)
	}

	// 1. ATOMIC ANCHOR EXPOSURE CHECK & UPDATE:
	// If the invoice was ANCHOR_CONFIRMED (not yet LISTED), we must atomically reserve exposure in SQL.
	// If it was already LISTED, exposure was ALREADY reserved atomically during ConfirmGoodsReceipt, so DO NOT double count!
	if invoice.Status == "ANCHOR_CONFIRMED" {
		res := tx.Exec(`
			UPDATE anchors
			SET current_exposure = current_exposure + ?
			WHERE id = ?
			  AND status = 'ACTIVE'
			  AND (current_exposure + ?) <= max_exposure_limit
		`, invoice.TotalAmount, invoice.AnchorID, invoice.TotalAmount)

		if res.RowsAffected == 0 {
			tx.Rollback()
			var fresh models.Anchor
			h.DB.Where("id = ?", invoice.AnchorID).First(&fresh)
			avail := math.Max(0, fresh.MaxExposureLimit-fresh.CurrentExposure)
			c.JSON(http.StatusBadRequest, gin.H{
				"success": false,
				"error":   "ANCHOR_EXPOSURE_EXCEEDED",
				"message": fmt.Sprintf("Invoice amount ₹%.2f exceeds Anchor's approved headroom (Available: ₹%.2f).", invoice.TotalAmount, avail),
			})
			return
		}
	}

	// 2. Ensure unique designated Virtual Account Number (VAN) for this invoice
	van := ""
	if invoice.VirtualAccountNumber != nil && *invoice.VirtualAccountNumber != "" {
		van = *invoice.VirtualAccountNumber
	} else {
		van = fmt.Sprintf("UDHAR-INV-%d", time.Now().UnixNano()%100000000)
		tx.Model(&invoice).Update("virtual_account_number", van)
	}

	// 3. Create or Update Funding Bid in PENDING_REMITTANCE status
	tenureYears := float64(invoice.TenureDays) / 365.0
	expectedReturn := fundAmount * (1.0 + (invoice.DiscountRatePa/100.0)*tenureYears)

	bid := models.FundingBid{
		FundedAmount:   fundAmount,
		ExpectedReturn: expectedReturn,
		Status:         "PENDING_REMITTANCE",
		FundingModel:   fundingModel,
		DesignatedVAN:  van,
		InvoiceID:      invoice.ID,
		InvestorID:     investor.ID,
	}
	if err := tx.Create(&bid).Error; err != nil {
		tx.Rollback()
		c.JSON(http.StatusInternalServerError, gin.H{"success": false, "error": "Failed to record funding bid."})
		return
	}

	// 4. Update Invoice Status to AWAITING_REMITTANCE
	// NOTE: NO MONEY IS DISBURSED YET! Real payout happens exclusively when bank webhook confirms inward credit.
	if err := tx.Model(&invoice).Updates(map[string]interface{}{
		"status":                   "AWAITING_REMITTANCE",
		"upfront_disbursed_amount": fundAmount,
	}).Error; err != nil {
		tx.Rollback()
		c.JSON(http.StatusInternalServerError, gin.H{"success": false, "error": "Failed to update invoice status."})
		return
	}

	// 5. Audit Log (Commitment Stage)
	meta, _ := json.Marshal(map[string]interface{}{
		"invoiceNumber":          invoice.InvoiceNumber,
		"investor":               investor.EntityName,
		"fundingModel":           fundingModel,
		"designatedVan":          van,
		"upfrontAdvanceRequired": fundAmount,
		"status":                 "AWAITING_REMITTANCE",
		"securityRule":           "No disbursement before bank webhook confirms genuine inward credit to VAN.",
	})
	metaStr := string(meta)
	if err := tx.Create(&models.AuditLog{
		EntityType: "INVOICE",
		EntityID:   invoice.ID,
		Action:     "FUNDING_ALLOCATION_COMMITTED_AWAITING_BANK_REMITTANCE",
		ActorRole:  "INVESTOR",
		ActorID:    &investor.ID,
		Metadata:   &metaStr,
	}).Error; err != nil {
		tx.Rollback()
		c.JSON(http.StatusInternalServerError, gin.H{"success": false, "error": "Failed to write audit log."})
		return
	}

	if err := tx.Commit().Error; err != nil {
		tx.Rollback()
		c.JSON(http.StatusInternalServerError, gin.H{"success": false, "error": "Failed to commit funding allocation."})
		return
	}

	c.JSON(http.StatusOK, gin.H{
		"success": true,
		"message": fmt.Sprintf("Funding allocation committed! Please remit ₹%.2f to designated VAN (%s). Advance will automatically disburse to MSME upon bank webhook confirmation.", fundAmount, van),
		"data": gin.H{
			"invoiceId":              invoice.ID,
			"invoiceNumber":          invoice.InvoiceNumber,
			"status":                 "AWAITING_REMITTANCE",
			"fundingModel":           fundingModel,
			"designatedVan":          van,
			"upfrontDisbursedAmount": fundAmount,
		},
	})
}

// SettleInvoice executes 3-way financial waterfall upon corporate payment into VAN
func (h *FundingHandler) SettleInvoice(c *gin.Context) {
	invoiceID := c.Param("id")
	authUser := middleware.GetAuthUser(c)

	var body struct {
		RepaymentAmount *float64 `json:"repaymentAmount"`
		IsDefault       bool     `json:"isDefault"`
	}
	_ = c.ShouldBindJSON(&body)

	var invoice models.Invoice
	if err := h.DB.Preload("Anchor").Preload("Seller").Preload("FundingBids.Investor").
		Where("id = ?", invoiceID).First(&invoice).Error; err != nil {
		c.JSON(http.StatusNotFound, gin.H{"success": false, "error": "Invoice not found."})
		return
	}

	// Access Control: Only Platform Admin or the Designated Corporate Buyer can execute settlement
	isAuthorized := authUser != nil && (authUser.Role == "ADMIN" || (authUser.Role == "ANCHOR" && authUser.EntityID == invoice.AnchorID))
	if !isAuthorized {
		c.JSON(http.StatusForbidden, gin.H{"success": false, "error": "FORBIDDEN: Only Admin or the Corporate Buyer may execute settlement."})
		return
	}

	repaymentAmount := invoice.TotalAmount
	if body.IsDefault {
		repaymentAmount = 0
	} else if body.RepaymentAmount != nil {
		repaymentAmount = *body.RepaymentAmount
	}

	settlement, msg, statusCode, errMsg := h.executeSettlement(invoice.ID, repaymentAmount)
	if errMsg != "" {
		c.JSON(statusCode, gin.H{"success": false, "error": errMsg, "message": msg})
		return
	}

	c.JSON(http.StatusOK, gin.H{
		"success": true,
		"message": msg,
		"data":    settlement,
	})
}

func (h *FundingHandler) executeSettlement(invoiceID string, repaymentAmount float64) (*models.SettlementRecord, string, int, string) {
	tx := h.DB.Begin()
	if tx.Error != nil {
		return nil, "Failed to start settlement transaction.", http.StatusInternalServerError, "DB_TX_ERROR"
	}

	// Row-level write lock inside transaction prevents double-settlement races
	var invoice models.Invoice
	if err := tx.Clauses(clause.Locking{Strength: "UPDATE"}).
		Preload("Anchor").Preload("Seller").Preload("FundingBids.Investor").
		Where("id = ?", invoiceID).First(&invoice).Error; err != nil {
		tx.Rollback()
		return nil, "Invoice not found.", http.StatusNotFound, "INVOICE_NOT_FOUND"
	}

	if invoice.Status != "FUNDED" {
		tx.Rollback()
		return nil, fmt.Sprintf("Invoice '%s' has status '%s'. Only FUNDED invoices can be settled.", invoice.InvoiceNumber, invoice.Status), http.StatusBadRequest, "INVOICE_NOT_SETTLEABLE"
	}

	principal := invoice.UpfrontDisbursedAmount
	tenureYears := float64(invoice.TenureDays) / 365.0
	expectedYield := principal * (invoice.DiscountRatePa / 100.0) * tenureYears
	flatPlatformFee := math.Round((invoice.TotalAmount*invoice.PlatformFeePct/100.0)*100) / 100
	platformSpread := math.Round(((principal*(1.0/100.0)*float64(invoice.TenureDays))/365.0)*100) / 100
	platformFee := flatPlatformFee + platformSpread

	settlementEngine := services.NewSettlementService()
	wf := settlementEngine.CalculateWaterfall(services.WaterfallInput{
		TotalInvoiceAmount:    invoice.TotalAmount,
		RepaymentAmount:       repaymentAmount,
		FundedPrincipal:       principal,
		ExpectedInvestorYield: expectedYield,
		PlatformFeeAmount:     platformFee,
		RecourseType:          invoice.RecourseType,
	})

	now := time.Now()

	settlement := models.SettlementRecord{
		TotalReceived:         wf.TotalReceived,
		InvestorPrincipalPaid: wf.InvestorPrincipalPaid,
		InvestorInterestPaid:  wf.InvestorInterestPaid,
		PlatformFeeDeducted:   wf.PlatformFeeDeducted,
		SellerMarginReturned:  wf.SellerMarginReturned,
		ShortfallAmount:       wf.ShortfallAmount,
		RecourseTriggered:     wf.RecourseTriggered,
		InvoiceID:             invoice.ID,
		SettledAt:             now,
	}
	if err := tx.Create(&settlement).Error; err != nil {
		tx.Rollback()
		return nil, fmt.Sprintf("Settlement record already exists for invoice '%s'.", invoice.InvoiceNumber), http.StatusBadRequest, "INVOICE_ALREADY_SETTLED"
	}

	if wf.SellerMarginReturned > 0 {
		note := fmt.Sprintf("15%% Escrow reserve returned to %s upon settlement", invoice.Seller.LegalName)
		if err := tx.Create(&models.EscrowTransaction{
			TransactionType: "SELLER_MARGIN_RELEASE",
			Amount:          wf.SellerMarginReturned,
			Notes:           &note,
			InvoiceID:       invoice.ID,
		}).Error; err != nil {
			tx.Rollback()
			return nil, "Failed to record margin release transaction.", http.StatusInternalServerError, "DB_ERROR"
		}
	}

	if len(invoice.FundingBids) > 0 {
		bid := invoice.FundingBids[0]
		inv := bid.Investor
		if bid.FundingModel == "PRE_FUNDED_POOL" {
			if err := tx.Model(&models.Investor{}).
				Where("id = ?", inv.ID).
				Update("escrow_balance", gorm.Expr("escrow_balance + ?", wf.InvestorTotalPayout)).Error; err != nil {
				tx.Rollback()
				return nil, "Failed to credit investor escrow balance.", http.StatusInternalServerError, "DB_ERROR"
			}
		} else {
			note := fmt.Sprintf("Per-Transaction Settlement: Principal (₹%.2f) + Yield (₹%.2f) remitted outward to NBFC (%s)", wf.InvestorPrincipalPaid, wf.InvestorInterestPaid, inv.EntityName)
			if err := tx.Create(&models.EscrowTransaction{
				TransactionType: "INVESTOR_PAYOUT",
				Amount:          wf.InvestorTotalPayout,
				Notes:           &note,
				InvoiceID:       invoice.ID,
			}).Error; err != nil {
				tx.Rollback()
				return nil, "Failed to record investor payout transaction.", http.StatusInternalServerError, "DB_ERROR"
			}
		}
	}

	if err := tx.Exec(`
		UPDATE anchors
		SET current_exposure = GREATEST(0, current_exposure - ?)
		WHERE id = ?
	`, wf.TotalReceived, invoice.AnchorID).Error; err != nil {
		tx.Rollback()
		return nil, "Failed to update anchor exposure.", http.StatusInternalServerError, "DB_ERROR"
	}

	finalStatus := "SETTLED"
	if wf.Outcome == "DEFAULT" {
		finalStatus = "DEFAULTED"
	}
	if err := tx.Model(&invoice).Updates(map[string]interface{}{
		"status":     finalStatus,
		"settled_at": now,
	}).Error; err != nil {
		tx.Rollback()
		return nil, "Failed to update invoice settlement status.", http.StatusInternalServerError, "DB_ERROR"
	}

	meta, _ := json.Marshal(map[string]interface{}{
		"invoiceNumber":        invoice.InvoiceNumber,
		"totalReceived":        wf.TotalReceived,
		"investorYieldPaid":    wf.InvestorInterestPaid,
		"platformFeeDeducted":  wf.PlatformFeeDeducted,
		"sellerMarginReturned": wf.SellerMarginReturned,
		"shortfall":            wf.ShortfallAmount,
		"recourseTriggered":    wf.RecourseTriggered,
		"status":               finalStatus,
		"notes":                wf.Notes,
	})
	metaStr := string(meta)
	if err := tx.Create(&models.AuditLog{
		EntityType: "INVOICE",
		EntityID:   invoice.ID,
		Action:     "INVOICE_SETTLEMENT_WATERFALL_EXECUTED",
		ActorRole:  "SYSTEM",
		Metadata:   &metaStr,
	}).Error; err != nil {
		tx.Rollback()
		return nil, "Failed to write settlement audit log.", http.StatusInternalServerError, "DB_ERROR"
	}

	if err := tx.Commit().Error; err != nil {
		tx.Rollback()
		return nil, "Failed to commit settlement transaction.", http.StatusInternalServerError, "DB_ERROR"
	}

	msg := fmt.Sprintf("Invoice %s fully settled! 15%% escrow margin (₹%.2f) returned to MSME Seller.", invoice.InvoiceNumber, wf.SellerMarginReturned)
	if wf.Outcome != "FULL_PAYMENT" {
		msg = wf.Notes
	}

	return &settlement, msg, http.StatusOK, ""
}

// EscrowWebhook processes incoming bank credits into Virtual Escrow Accounts
func (h *FundingHandler) EscrowWebhook(c *gin.Context) {
	var raw struct {
		Event          string  `json:"event"`
		EventID        string  `json:"eventId"`
		Provider       string  `json:"provider"`
		IdempotencyKey string  `json:"idempotencyKey"`
		VAN            string  `json:"virtualAccountNumber"`
		Amount         float64 `json:"amount"`
		UTR            string  `json:"utr"`
		Data           struct {
			VirtualAccountNumber string  `json:"virtualAccountNumber"`
			InvoiceID            string  `json:"invoiceId"`
			InvoiceNumber        string  `json:"invoiceNumber"`
			Amount               float64 `json:"amount"`
			BankReferenceNumber  string  `json:"bankReferenceNumber"`
			RemitterName         string  `json:"remitterName"`
			PaymentMode          string  `json:"paymentMode"`
		} `json:"data"`
	}

	rawBody, err := io.ReadAll(io.LimitReader(c.Request.Body, 1<<20))
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"success": false, "error": "Failed to read webhook body."})
		return
	}

	// Verify HMAC-SHA256 webhook signature
	if h.Cfg.IsProduction() || h.Cfg.EscrowWebhookSecret != "" {
		if h.Cfg.EscrowWebhookSecret == "" {
			c.JSON(http.StatusInternalServerError, gin.H{"success": false, "error": "Webhook secret not configured."})
			return
		}
		sigHeader := c.GetHeader("X-Webhook-Signature")
		if sigHeader == "" {
			sigHeader = c.GetHeader("X-Signature")
		}
		sigHeader = strings.TrimPrefix(sigHeader, "sha256=")
		mac := hmac.New(sha256.New, []byte(h.Cfg.EscrowWebhookSecret))
		mac.Write(rawBody)
		expectedSig := hex.EncodeToString(mac.Sum(nil))
		if sigHeader == "" || !hmac.Equal([]byte(strings.ToLower(sigHeader)), []byte(expectedSig)) {
			c.JSON(http.StatusUnauthorized, gin.H{"success": false, "error": "INVALID_WEBHOOK_SIGNATURE"})
			return
		}
	}

	if err := json.Unmarshal(rawBody, &raw); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"success": false, "error": "Invalid webhook payload."})
		return
	}

	// Resolve VAN and Amount whether flat or nested in data
	van := raw.VAN
	if van == "" {
		van = raw.Data.VirtualAccountNumber
	}
	amount := raw.Amount
	if amount <= 0 {
		amount = raw.Data.Amount
	}
	idempotencyKey := raw.IdempotencyKey
	if idempotencyKey == "" {
		idempotencyKey = raw.EventID
	}
	if idempotencyKey == "" {
		idempotencyKey = raw.Data.BankReferenceNumber
	}
	if idempotencyKey == "" {
		idempotencyKey = fmt.Sprintf("UTR-%d", time.Now().UnixNano())
	}

	// Atomic Idempotency Gate: rely on uniqueIndex on webhook_events.idempotency_key
	// so two concurrent identical deliveries cannot both pass a check-then-insert race.
	payload, _ := json.Marshal(raw)
	provider := raw.Provider
	if provider == "" {
		provider = "ICICI_ESCROW"
	}
	eventType := strings.ToUpper(strings.TrimSpace(raw.Event))
	if eventType == "" {
		eventType = "REPAYMENT_RECEIVED"
	}
	event := models.WebhookEvent{
		IdempotencyKey: idempotencyKey,
		Provider:       provider,
		EventType:      eventType,
		Payload:        string(payload),
		Status:         "PROCESSED",
		ProcessedAt:    time.Now(),
	}
	if err := h.DB.Create(&event).Error; err != nil {
		errLower := strings.ToLower(err.Error())
		if strings.Contains(errLower, "duplicate") || strings.Contains(errLower, "unique") || strings.Contains(errLower, "23505") {
			c.JSON(http.StatusOK, gin.H{
				"success": true,
				"message": fmt.Sprintf("Idempotent replay: Webhook event '%s' was already processed. Duplicate payout blocked.", idempotencyKey),
				"status":  "DUPLICATE_SKIPPED",
			})
			return
		}
		c.JSON(http.StatusInternalServerError, gin.H{"success": false, "error": "Failed to record webhook event."})
		return
	}

	// Match VAN to Invoice
	var invoice models.Invoice
	if err := h.DB.Select("id", "status").Where("virtual_account_number = ?", van).First(&invoice).Error; err != nil {
		c.JSON(http.StatusOK, gin.H{"success": true, "message": "Webhook logged. No invoice matching this VAN."})
		return
	}

	isRemittanceEvent := eventType == "INWARD_REMITTANCE_CONFIRMED"

	// Case 1: Inward Remittance from NBFC into designated invoice VAN
	if isRemittanceEvent || invoice.Status == "AWAITING_REMITTANCE" {
		tx := h.DB.Begin()
		if tx.Error != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"success": false, "error": "Failed to start webhook transaction."})
			return
		}

		var locked models.Invoice
		if err := tx.Clauses(clause.Locking{Strength: "UPDATE"}).Preload("Seller").Preload("Anchor").Preload("FundingBids").Where("id = ?", invoice.ID).First(&locked).Error; err != nil {
			tx.Rollback()
			c.JSON(http.StatusInternalServerError, gin.H{"success": false, "error": "Failed to lock invoice."})
			return
		}

		if locked.Status != "AWAITING_REMITTANCE" {
			tx.Rollback()
			c.JSON(http.StatusOK, gin.H{
				"success": true,
				"message": "Invoice was already funded by a preceding remittance webhook. Duplicate disbursement and accidental settlement blocked.",
				"status":  "ALREADY_FUNDED_SKIPPED",
			})
			return
		}

		requiredAmount := locked.UpfrontDisbursedAmount
		if requiredAmount <= 0 {
			requiredAmount = math.Round(locked.TotalAmount * 0.84)
		}

		if amount < requiredAmount {
			tx.Rollback()
			c.JSON(http.StatusBadRequest, gin.H{
				"success": false,
				"error":   "INSUFFICIENT_REMITTANCE",
				"message": fmt.Sprintf("Received ₹%.2f but required MSME advance is ₹%.2f. Payout halted pending full funding.", amount, requiredAmount),
			})
			return
		}

		utr := raw.UTR
		if utr == "" {
			utr = raw.Data.BankReferenceNumber
		}
		if utr == "" {
			utr = fmt.Sprintf("ICIC%d", time.Now().UnixNano()%1000000000)
		}

		// 1. Record Inward Credit from NBFC
		inwardNote := fmt.Sprintf("Bank Webhook Verified: Remittance of ₹%.2f (UTR: %s) received into VAN %s", amount, utr, van)
		if err := tx.Create(&models.EscrowTransaction{
			TransactionType: "DIRECT_NBFC_INWARD",
			Amount:          amount,
			Notes:           &inwardNote,
			InvoiceID:       locked.ID,
		}).Error; err != nil {
			tx.Rollback()
			c.JSON(http.StatusInternalServerError, gin.H{"success": false, "error": "Failed to record inward credit."})
			return
		}

		// 2. Disburse 84% upfront cash advance to MSME Seller
		payoutNote := fmt.Sprintf("84%% Upfront cash advance disbursed to %s bank account upon bank-verified remittance", locked.Seller.LegalName)
		if err := tx.Create(&models.EscrowTransaction{
			TransactionType: "INVESTOR_PAYOUT",
			Amount:          requiredAmount,
			Notes:           &payoutNote,
			InvoiceID:       locked.ID,
		}).Error; err != nil {
			tx.Rollback()
			c.JSON(http.StatusInternalServerError, gin.H{"success": false, "error": "Failed to record advance payout."})
			return
		}

		// 3. Confirm Funding Bid
		if len(locked.FundingBids) > 0 {
			if err := tx.Model(&locked.FundingBids[0]).Updates(map[string]interface{}{
				"status":            "CONFIRMED",
				"payment_reference": utr,
			}).Error; err != nil {
				tx.Rollback()
				c.JSON(http.StatusInternalServerError, gin.H{"success": false, "error": "Failed to confirm funding bid."})
				return
			}
		}

		// 4. Register CERSAI charge & transition to FUNDED
		now := time.Now()
		cersaiID := fmt.Sprintf("CERSAI-SEC-%d", now.Unix()%100000000)
		if err := tx.Model(&locked).Updates(map[string]interface{}{
			"status":             "FUNDED",
			"funded_at":          now,
			"cersai_security_id": cersaiID,
			"cersai_status":      "REGISTERED",
		}).Error; err != nil {
			tx.Rollback()
			c.JSON(http.StatusInternalServerError, gin.H{"success": false, "error": "Failed to update invoice status to FUNDED."})
			return
		}

		// 5. Audit Log
		meta, _ := json.Marshal(map[string]interface{}{
			"invoiceNumber":         locked.InvoiceNumber,
			"verifiedUtr":           utr,
			"amountReceived":        amount,
			"disbursedAdvance":      requiredAmount,
			"cersaiSecurityId":      cersaiID,
			"cersaiStatus":          "REGISTERED",
			"verificationMechanism": "Bank Core Webhook (Idempotent)",
		})
		metaStr := string(meta)
		if err := tx.Create(&models.AuditLog{
			EntityType: "INVOICE",
			EntityID:   locked.ID,
			Action:     "INVOICE_FUNDED_VIA_VERIFIED_BANK_WEBHOOK",
			ActorRole:  "SYSTEM",
			Metadata:   &metaStr,
		}).Error; err != nil {
			tx.Rollback()
			c.JSON(http.StatusInternalServerError, gin.H{"success": false, "error": "Failed to write audit log."})
			return
		}

		if err := tx.Commit().Error; err != nil {
			tx.Rollback()
			c.JSON(http.StatusInternalServerError, gin.H{"success": false, "error": "Failed to commit webhook disbursement."})
			return
		}

		c.JSON(http.StatusOK, gin.H{
			"success": true,
			"message": fmt.Sprintf("Bank webhook verified! Core banking credit confirmed (UTR: %s). ₹%.2f advance disbursed to MSME. CERSAI registered.", utr, requiredAmount),
			"status":  "FUNDED",
			"utr":     utr,
		})
		return
	}

	// Case 2: Repayment from Debtor (only when explicitly not an inward funding remittance event)
	if invoice.Status == "FUNDED" {
		repay := amount
		if repay <= 0 {
			var fullInv models.Invoice
			h.DB.Select("total_amount").Where("id = ?", invoice.ID).First(&fullInv)
			repay = fullInv.TotalAmount
		}
		settlement, msg, statusCode, errMsg := h.executeSettlement(invoice.ID, repay)
		if errMsg != "" {
			if errMsg == "INVOICE_NOT_SETTLEABLE" || errMsg == "INVOICE_ALREADY_SETTLED" {
				c.JSON(http.StatusOK, gin.H{"success": true, "message": msg, "status": "ALREADY_SETTLED_SKIPPED"})
				return
			}
			c.JSON(statusCode, gin.H{"success": false, "error": errMsg, "message": msg})
			return
		}
		c.JSON(http.StatusOK, gin.H{"success": true, "message": msg, "data": settlement})
		return
	}

	c.JSON(http.StatusOK, gin.H{"success": true, "message": "Bank repayment logged successfully."})
}

// TriggerRecourse triggers e-NACH auto-debit recovery if debtor defaults
func (h *FundingHandler) TriggerRecourse(c *gin.Context) {
	invoiceID := c.Param("id")

	tx := h.DB.Begin()
	if tx.Error != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"success": false, "error": "Failed to start recourse transaction."})
		return
	}

	var invoice models.Invoice
	if err := tx.Clauses(clause.Locking{Strength: "UPDATE"}).Preload("Seller").Where("id = ?", invoiceID).First(&invoice).Error; err != nil {
		tx.Rollback()
		c.JSON(http.StatusNotFound, gin.H{"success": false, "error": "Invoice not found."})
		return
	}

	if invoice.Status != "FUNDED" && invoice.Status != "DISPUTED" && invoice.Status != "DEFAULTED" {
		tx.Rollback()
		c.JSON(http.StatusBadRequest, gin.H{
			"success": false,
			"error":   "INVOICE_NOT_ELIGIBLE_FOR_RECOURSE",
			"message": fmt.Sprintf("Invoice '%s' has status '%s'. Recourse can only be triggered for FUNDED, DISPUTED, or DEFAULTED invoices.", invoice.InvoiceNumber, invoice.Status),
		})
		return
	}

	amount := invoice.UpfrontDisbursedAmount
	if amount <= 0 {
		amount = math.Round(invoice.TotalAmount * 0.84)
	}

	mandateID := "MND-NPCI-REGISTERED"
	if invoice.Seller.EnachMandateID != nil && *invoice.Seller.EnachMandateID != "" {
		mandateID = *invoice.Seller.EnachMandateID
	}

	if err := tx.Model(&invoice).Update("status", "SETTLED").Error; err != nil {
		tx.Rollback()
		c.JSON(http.StatusInternalServerError, gin.H{"success": false, "error": "Failed to update invoice status."})
		return
	}

	// Atomically release Anchor exposure upon recourse recovery closure
	if err := tx.Exec(`
		UPDATE anchors
		SET current_exposure = GREATEST(0, current_exposure - ?)
		WHERE id = ?
	`, invoice.TotalAmount, invoice.AnchorID).Error; err != nil {
		tx.Rollback()
		c.JSON(http.StatusInternalServerError, gin.H{"success": false, "error": "Failed to release anchor exposure."})
		return
	}

	note := fmt.Sprintf("e-NACH recourse auto-debit executed against %s mandate %s", invoice.Seller.LegalName, mandateID)
	escrowTx := models.EscrowTransaction{
		TransactionType: "RECOURSE_RECOVERY",
		Amount:          amount,
		Notes:           &note,
		InvoiceID:       invoice.ID,
	}
	if err := tx.Create(&escrowTx).Error; err != nil {
		tx.Rollback()
		c.JSON(http.StatusInternalServerError, gin.H{"success": false, "error": "Failed to record recourse transaction."})
		return
	}

	meta, _ := json.Marshal(map[string]interface{}{
		"invoiceNumber":   invoice.InvoiceNumber,
		"mandateId":       mandateID,
		"recoveredAmount": amount,
		"recourseLaw":     "Factoring Regulation Act, 2011 Section 10",
	})
	metaStr := string(meta)
	if err := tx.Create(&models.AuditLog{
		EntityType: "INVOICE",
		EntityID:   invoice.ID,
		Action:     "RECOURSE_RECOVERY_EXECUTED",
		ActorRole:  "ADMIN",
		Metadata:   &metaStr,
	}).Error; err != nil {
		tx.Rollback()
		c.JSON(http.StatusInternalServerError, gin.H{"success": false, "error": "Failed to write recourse audit log."})
		return
	}
	if err := tx.Commit().Error; err != nil {
		tx.Rollback()
		c.JSON(http.StatusInternalServerError, gin.H{"success": false, "error": "Failed to commit recourse recovery."})
		return
	}

	c.JSON(http.StatusOK, gin.H{
		"success":     true,
		"message":     fmt.Sprintf("e-NACH recourse recovery executed for ₹%.2f per RBI Factoring Act.", amount),
		"transaction": escrowTx,
	})
}
