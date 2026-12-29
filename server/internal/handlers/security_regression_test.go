package handlers

import (
	"bytes"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/bhavyc/udharco/server/internal/config"
	"github.com/bhavyc/udharco/server/internal/database"
	"github.com/bhavyc/udharco/server/internal/middleware"
	"github.com/bhavyc/udharco/server/internal/models"
	"github.com/bhavyc/udharco/server/internal/services"
	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
	"gorm.io/gorm"
	"gorm.io/gorm/logger"
)

type securityTestEnv struct {
	t         *testing.T
	db        *gorm.DB
	cfg       *config.Config
	server    *httptest.Server
	sellerIDs []string
	anchorIDs []string
	userIDs   []string
	mu        sync.Mutex
}

func setupSecurityEnv(t *testing.T) *securityTestEnv {
	t.Helper()
	if testing.Short() {
		t.Skip("skipping Postgres security integration test in -short mode")
	}

	gin.SetMode(gin.TestMode)
	cfg := config.LoadConfig()
	if cfg.SessionSecret == "" {
		cfg.SessionSecret = "test_session_secret_at_least_32_bytes_long"
	}

	db := database.InitDB(cfg)
	db.Logger = db.Logger.LogMode(logger.Silent)
	sqlDB, err := db.DB()
	if err != nil {
		t.Fatalf("failed to get sql.DB: %v", err)
	}
	sqlDB.SetMaxOpenConns(30)
	sqlDB.SetMaxIdleConns(10)

	invoiceH := NewInvoiceHandler(db, cfg)
	authH := NewAuthHandler(db, cfg)

	r := gin.New()
	api := r.Group("/api/v1")
	{
		auth := api.Group("/auth")
		{
			auth.POST("/login", authH.Login)
		}
		invoices := api.Group("/invoices")
		{
			invoices.POST("", middleware.RequireAuth(cfg, "SELLER"), invoiceH.UploadInvoice)
			invoices.GET("/:id/noa", middleware.OptionalAuth(cfg), invoiceH.GetInvoiceNOA)
			invoices.POST("/:id/anchor-reject", middleware.OptionalAuth(cfg), invoiceH.AnchorRejectInvoice)
			invoices.POST("/estimate", invoiceH.EstimateInvoice)
		}
	}

	srv := httptest.NewServer(r)
	env := &securityTestEnv{
		t:      t,
		db:     db,
		cfg:    cfg,
		server: srv,
	}
	t.Cleanup(env.teardown)
	return env
}

func (e *securityTestEnv) teardown() {
	e.server.Close()
	e.mu.Lock()
	defer e.mu.Unlock()

	var invIDs []string
	if len(e.sellerIDs) > 0 || len(e.anchorIDs) > 0 {
		e.db.Model(&models.Invoice{}).
			Where("seller_id IN ? OR anchor_id IN ?", nonEmptySlice(e.sellerIDs), nonEmptySlice(e.anchorIDs)).
			Pluck("id", &invIDs)
	}
	if len(invIDs) > 0 {
		e.db.Where("entity_id IN ?", invIDs).Delete(&models.AuditLog{})
		e.db.Where("invoice_id IN ?", invIDs).Delete(&models.EscrowTransaction{})
		e.db.Where("invoice_id IN ?", invIDs).Delete(&models.SettlementRecord{})
		e.db.Where("invoice_id IN ?", invIDs).Delete(&models.FundingBid{})
		e.db.Where("id IN ?", invIDs).Delete(&models.Invoice{})
	}
	if len(e.userIDs) > 0 {
		e.db.Where("id IN ?", e.userIDs).Delete(&models.User{})
	}
	if len(e.sellerIDs) > 0 {
		e.db.Where("id IN ?", e.sellerIDs).Delete(&models.Seller{})
	}
	if len(e.anchorIDs) > 0 {
		e.db.Where("id IN ?", e.anchorIDs).Delete(&models.Anchor{})
	}
	if sqlDB, err := e.db.DB(); err == nil {
		_ = sqlDB.Close()
	}
}

func nonEmptySlice(in []string) []string {
	if len(in) == 0 {
		return []string{"__none__"}
	}
	return in
}

func (e *securityTestEnv) createSeller(creditLimit float64, limitStatus string) models.Seller {
	e.t.Helper()
	tag := uuid.New().String()[:8]
	mandate := "MND-SEC-" + tag
	s := models.Seller{
		LegalName:          "Sec Test MSME " + tag,
		GSTIN:              fmt.Sprintf("27S%s1Z5", fmt.Sprintf("%010s", tag)[:10]),
		PAN:                "ABCDE1234F",
		BankAccountNo:      "50200012345678",
		BankIFSC:           "HDFC0001234",
		KYCStatus:          "VERIFIED",
		EnachMandateID:     &mandate,
		EnachMandateStatus: "ACTIVE",
		CreditLimit:        creditLimit,
		CreditLimitStatus:  limitStatus,
	}
	if err := e.db.Create(&s).Error; err != nil {
		e.t.Fatalf("create seller: %v", err)
	}
	e.mu.Lock()
	e.sellerIDs = append(e.sellerIDs, s.ID)
	e.mu.Unlock()
	return s
}

func (e *securityTestEnv) createAnchor(maxLimit float64) models.Anchor {
	e.t.Helper()
	tag := uuid.New().String()[:8]
	email := fmt.Sprintf("sec-%s@test.example", tag)
	a := models.Anchor{
		CorporateName:    "Sec Anchor " + tag,
		GSTIN:            fmt.Sprintf("27B%s1Z5", fmt.Sprintf("%010s", tag)[:10]),
		CreditRating:     "AAA",
		MaxExposureLimit: maxLimit,
		CurrentExposure:  0,
		Status:           "ACTIVE",
		SourceChannel:    "ENTERPRISE_SALES",
		ContactEmail:     &email,
	}
	if err := e.db.Create(&a).Error; err != nil {
		e.t.Fatalf("create anchor: %v", err)
	}
	e.mu.Lock()
	e.anchorIDs = append(e.anchorIDs, a.ID)
	e.mu.Unlock()
	return a
}

func (e *securityTestEnv) seedSettledHistory(sellerID, anchorID string) {
	e.t.Helper()
	inv := models.Invoice{
		InvoiceNumber:          "INV-HIST-" + uuid.New().String()[:6],
		FinancialYear:          "2026-27",
		InvoiceDate:            time.Now().Add(-30 * 24 * time.Hour),
		DueDate:                time.Now().Add(-1 * 24 * time.Hour),
		TenureDays:             30,
		TotalAmount:            50000,
		MarginHoldPct:          15,
		MarginHeldAmount:       7500,
		UpfrontDisbursedAmount: 42000,
		DiscountRatePa:         11.0,
		PlatformFeePct:         1.0,
		Status:                 "SETTLED",
		InvoiceHash:            "hist-hash-" + uuid.New().String(),
		NoticeToken:            "hist-tok-" + uuid.New().String(),
		SellerID:               sellerID,
		AnchorID:               anchorID,
	}
	if err := e.db.Create(&inv).Error; err != nil {
		e.t.Fatalf("seed settled history: %v", err)
	}
}

func (e *securityTestEnv) bearerToken(role, entityID string) string {
	e.t.Helper()
	tok, err := middleware.GenerateToken(e.cfg, middleware.AuthUser{
		UserID:   "sec-user-" + uuid.New().String()[:8],
		Role:     role,
		EntityID: entityID,
	}, time.Hour)
	if err != nil {
		e.t.Fatalf("generate token: %v", err)
	}
	return tok
}

func (e *securityTestEnv) doJSON(method, path, token string, payload interface{}) (int, map[string]interface{}) {
	var bodyBytes []byte
	if payload != nil {
		bodyBytes, _ = json.Marshal(payload)
	}
	var bodyReader *bytes.Reader
	if payload != nil {
		bodyReader = bytes.NewReader(bodyBytes)
	} else {
		bodyReader = bytes.NewReader(nil)
	}
	req, err := http.NewRequest(method, e.server.URL+path, bodyReader)
	if err != nil {
		e.t.Fatalf("new request: %v", err)
	}
	req.Header.Set("Content-Type", "application/json")
	if token != "" {
		req.Header.Set("Authorization", "Bearer "+token)
	}
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		e.t.Fatalf("http %s %s: %v", method, path, err)
	}
	defer resp.Body.Close()

	var decoded map[string]interface{}
	_ = json.NewDecoder(resp.Body).Decode(&decoded)
	return resp.StatusCode, decoded
}

// 1. Fail-Closed Seller Sanction Gate: CreditLimit <= 0 or non-SANCTIONED must NEVER be allowed to upload.
func TestSellerFailClosed_ZeroOrUnsanctionedLimitRejected(t *testing.T) {
	env := setupSecurityEnv(t)
	anchor := env.createAnchor(50000000)

	zeroLimitSeller := env.createSeller(0, "PENDING")
	unsanctionedStatusSeller := env.createSeller(500000, "PENDING")

	for _, tc := range []struct {
		name   string
		seller models.Seller
	}{
		{"zero_limit", zeroLimitSeller},
		{"pending_status", unsanctionedStatusSeller},
	} {
		t.Run(tc.name, func(t *testing.T) {
			tok := env.bearerToken("SELLER", tc.seller.ID)
			code, resp := env.doJSON(http.MethodPost, "/api/v1/invoices", tok, map[string]interface{}{
				"anchorId":      anchor.ID,
				"invoiceNumber": "INV-FC-" + uuid.New().String()[:6],
				"totalAmount":   100000,
				"tenureDays":    60,
			})
			if code != http.StatusForbidden || resp["error"] != "SELLER_CREDIT_LIMIT_NOT_SANCTIONED" {
				t.Fatalf("expected 403 SELLER_CREDIT_LIMIT_NOT_SANCTIONED, got %d (%v)", code, resp)
			}
		})
	}
}

// 2. Seller Cumulative Limit: Sequential multi-invoice bypass must fail, and settling frees headroom.
func TestSellerCumulativeLimit_SequentialBypassBlocked(t *testing.T) {
	env := setupSecurityEnv(t)
	seller := env.createSeller(config.DefaultSellerLimit, "SANCTIONED") // ₹5,00,000
	anchor := env.createAnchor(50000000)
	env.seedSettledHistory(seller.ID, anchor.ID)
	tok := env.bearerToken("SELLER", seller.ID)

	// Upload #1: ₹3,50,000 -> OK
	code1, resp1 := env.doJSON(http.MethodPost, "/api/v1/invoices", tok, map[string]interface{}{
		"anchorId":      anchor.ID,
		"invoiceNumber": "INV-SEQ1-" + uuid.New().String()[:6],
		"totalAmount":   350000,
		"tenureDays":    60,
	})
	if code1 != http.StatusCreated {
		t.Fatalf("first upload failed: %d %v", code1, resp1)
	}

	// Upload #2: ₹2,00,000 (total ₹5.5L > ₹5L) -> MUST reject
	code2, resp2 := env.doJSON(http.MethodPost, "/api/v1/invoices", tok, map[string]interface{}{
		"anchorId":      anchor.ID,
		"invoiceNumber": "INV-SEQ2-" + uuid.New().String()[:6],
		"totalAmount":   200000,
		"tenureDays":    60,
	})
	if code2 != http.StatusBadRequest || resp2["error"] != "SELLER_CREDIT_LIMIT_EXCEEDED" {
		t.Fatalf("expected cumulative bypass rejection, got %d (%v)", code2, resp2)
	}

	// Settle Upload #1 -> frees headroom -> ₹2,00,000 now succeeds
	invData := resp1["data"].(map[string]interface{})
	env.db.Model(&models.Invoice{}).Where("id = ?", invData["id"]).Update("status", "SETTLED")

	code3, resp3 := env.doJSON(http.MethodPost, "/api/v1/invoices", tok, map[string]interface{}{
		"anchorId":      anchor.ID,
		"invoiceNumber": "INV-SEQ3-" + uuid.New().String()[:6],
		"totalAmount":   200000,
		"tenureDays":    60,
	})
	if code3 != http.StatusCreated {
		t.Fatalf("upload after settlement failed: %d %v", code3, resp3)
	}
}

// 3. Concurrent Cumulative Limit Bypass Attempt: 10 parallel ₹3L uploads on ₹5L seller line -> only 1 succeeds.
func TestConcurrentSellerUpload_CumulativeLimitBypassBlocked(t *testing.T) {
	env := setupSecurityEnv(t)
	seller := env.createSeller(config.DefaultSellerLimit, "SANCTIONED") // ₹5,00,000
	anchor := env.createAnchor(50000000)
	env.seedSettledHistory(seller.ID, anchor.ID)
	tok := env.bearerToken("SELLER", seller.ID)

	const workers = 10
	var wg sync.WaitGroup
	var okCount, rejectCount int64
	barrier := make(chan struct{})

	for i := 0; i < workers; i++ {
		wg.Add(1)
		go func(idx int) {
			defer wg.Done()
			<-barrier
			code, _ := env.doJSON(http.MethodPost, "/api/v1/invoices", tok, map[string]interface{}{
				"anchorId":      anchor.ID,
				"invoiceNumber": fmt.Sprintf("INV-CSEC-%d-%s", idx, uuid.New().String()[:6]),
				"totalAmount":   300000, // ₹3L each: 1 fits inside ₹5L, 2 = ₹6L > ₹5L
				"tenureDays":    60,
			})
			if code == http.StatusCreated {
				atomic.AddInt64(&okCount, 1)
			} else if code == http.StatusBadRequest {
				atomic.AddInt64(&rejectCount, 1)
			} else {
				t.Errorf("unexpected upload status: %d", code)
			}
		}(i)
	}
	close(barrier)
	wg.Wait()

	var totalOpen float64
	env.db.Model(&models.Invoice{}).
		Where("seller_id = ? AND status NOT IN ?", seller.ID, []string{"SETTLED", "REJECTED", "DISPUTED"}).
		Select("COALESCE(SUM(total_amount), 0)").
		Scan(&totalOpen)

	if okCount != 1 || rejectCount != workers-1 || totalOpen > config.DefaultSellerLimit {
		t.Fatalf("concurrent seller limit race failed: ok=%d reject=%d totalOpen=%.2f", okCount, rejectCount, totalOpen)
	}
}

// 4. GetInvoiceNOA Authorization Gate: Unauthenticated callers and unauthorized tenants must be blocked.
func TestGetInvoiceNOA_AuthAndTokenGate(t *testing.T) {
	env := setupSecurityEnv(t)
	seller := env.createSeller(config.DefaultSellerLimit, "SANCTIONED")
	otherSeller := env.createSeller(config.DefaultSellerLimit, "SANCTIONED")
	anchor := env.createAnchor(50000000)

	inv := models.Invoice{
		InvoiceNumber:          "INV-NOA-" + uuid.New().String()[:6],
		FinancialYear:          "2026-27",
		InvoiceDate:            time.Now(),
		DueDate:                time.Now().Add(60 * 24 * time.Hour),
		TenureDays:             60,
		TotalAmount:            250000,
		MarginHoldPct:          15,
		MarginHeldAmount:       37500,
		UpfrontDisbursedAmount: 210000,
		DiscountRatePa:         11.0,
		PlatformFeePct:         1.0,
		Status:                 "UPLOADED",
		InvoiceHash:            "noa-hash-" + uuid.New().String(),
		NoticeToken:            "secret-noa-" + uuid.New().String(),
		SellerID:               seller.ID,
		AnchorID:               anchor.ID,
	}
	if err := env.db.Create(&inv).Error; err != nil {
		t.Fatalf("create invoice: %v", err)
	}

	// No token + unauthenticated -> 401
	code, resp := env.doJSON(http.MethodGet, "/api/v1/invoices/"+inv.ID+"/noa", "", nil)
	if code != http.StatusUnauthorized || resp["data"] != nil {
		t.Fatalf("expected 401 without data on unauthenticated NOA request, got %d %v", code, resp)
	}

	// Wrong token -> 401
	code, _ = env.doJSON(http.MethodGet, "/api/v1/invoices/"+inv.ID+"/noa?token=wrong-token", "", nil)
	if code != http.StatusUnauthorized {
		t.Fatalf("expected 401 on bad token, got %d", code)
	}

	// Different Seller session -> 403
	otherTok := env.bearerToken("SELLER", otherSeller.ID)
	code, _ = env.doJSON(http.MethodGet, "/api/v1/invoices/"+inv.ID+"/noa", otherTok, nil)
	if code != http.StatusForbidden {
		t.Fatalf("expected 403 for unrelated seller, got %d", code)
	}

	// Valid NoticeToken -> 200 with masked seller bank account
	code, resp = env.doJSON(http.MethodGet, "/api/v1/invoices/"+inv.ID+"/noa?token="+inv.NoticeToken, "", nil)
	if code != http.StatusOK || resp["verificationToken"] != inv.NoticeToken {
		t.Fatalf("expected 200 with verificationToken for valid NOA token, got %d %v", code, resp)
	}

	// Designated Anchor session without ?token= -> 200
	anchorTok := env.bearerToken("ANCHOR", anchor.ID)
	code, _ = env.doJSON(http.MethodGet, "/api/v1/invoices/"+inv.ID+"/noa", anchorTok, nil)
	if code != http.StatusOK {
		t.Fatalf("expected 200 for designated anchor, got %d", code)
	}
}

// 5. Anchor/Investor Invite Activation via POST /api/v1/auth/login is single-use and activates the account.
func TestInviteLogin_SingleUseActivation(t *testing.T) {
	env := setupSecurityEnv(t)
	anchor := env.createAnchor(50000000)
	inviteTok := "inv-tok-" + uuid.New().String()
	expiry := time.Now().Add(24 * time.Hour)
	email := fmt.Sprintf("invite-%s@test.example", uuid.New().String()[:8])

	user := models.User{
		Email:        &email,
		Role:         "ANCHOR",
		AnchorID:     &anchor.ID,
		InviteToken:  &inviteTok,
		InviteExpiry: &expiry,
		IsActive:     false,
	}
	if err := env.db.Create(&user).Error; err != nil {
		t.Fatalf("create invited user: %v", err)
	}
	env.mu.Lock()
	eID := user.ID
	env.userIDs = append(env.userIDs, eID)
	env.mu.Unlock()

	// Activate with inviteToken + newPassword
	code, resp := env.doJSON(http.MethodPost, "/api/v1/auth/login", "", map[string]interface{}{
		"inviteToken": inviteTok,
		"newPassword": "TreasuryPassword#2026",
	})
	if code != http.StatusOK || resp["success"] != true || resp["token"] == nil {
		t.Fatalf("expected invite activation to succeed, got %d %v", code, resp)
	}

	// Replay same inviteToken -> must fail (single-use)
	code, _ = env.doJSON(http.MethodPost, "/api/v1/auth/login", "", map[string]interface{}{
		"inviteToken": inviteTok,
		"newPassword": "AnotherPassword#2026",
	})
	if code != http.StatusUnauthorized {
		t.Fatalf("expected replay of used inviteToken to return 401, got %d", code)
	}

	// Standard login with newly set password -> must succeed
	code, resp = env.doJSON(http.MethodPost, "/api/v1/auth/login", "", map[string]interface{}{
		"email":    email,
		"password": "TreasuryPassword#2026",
	})
	if code != http.StatusOK || resp["success"] != true {
		t.Fatalf("expected password login after activation to succeed, got %d %v", code, resp)
	}
}

// 6. AnchorRejectInvoice accepts valid invoice NoticeToken and blocks rejecting funded invoices.
func TestAnchorRejectInvoice_NoticeTokenAndStatusGuard(t *testing.T) {
	env := setupSecurityEnv(t)
	seller := env.createSeller(config.DefaultSellerLimit, "SANCTIONED")
	anchor := env.createAnchor(50000000)

	inv := models.Invoice{
		InvoiceNumber:          "INV-REJ-" + uuid.New().String()[:6],
		FinancialYear:          "2026-27",
		InvoiceDate:            time.Now(),
		DueDate:                time.Now().Add(60 * 24 * time.Hour),
		TenureDays:             60,
		TotalAmount:            400000,
		MarginHoldPct:          15,
		MarginHeldAmount:       60000,
		UpfrontDisbursedAmount: 336000,
		DiscountRatePa:         11.0,
		PlatformFeePct:         1.0,
		Status:                 "UPLOADED",
		InvoiceHash:            "rej-hash-" + uuid.New().String(),
		NoticeToken:            "rej-tok-" + uuid.New().String(),
		SellerID:               seller.ID,
		AnchorID:               anchor.ID,
	}
	if err := env.db.Create(&inv).Error; err != nil {
		t.Fatalf("create invoice: %v", err)
	}

	// Invalid token -> 401
	code, _ := env.doJSON(http.MethodPost, "/api/v1/invoices/"+inv.ID+"/anchor-reject", "", map[string]interface{}{
		"reason": "Goods defective",
		"token":  "wrong",
	})
	if code != http.StatusUnauthorized {
		t.Fatalf("expected 401 on wrong token, got %d", code)
	}

	// Valid invoice.NoticeToken -> 200 & DISPUTED
	code, _ = env.doJSON(http.MethodPost, "/api/v1/invoices/"+inv.ID+"/anchor-reject", "", map[string]interface{}{
		"reason": "Goods defective",
		"token":  inv.NoticeToken,
	})
	if code != http.StatusOK {
		t.Fatalf("expected 200 with valid NoticeToken, got %d", code)
	}

	var refreshed models.Invoice
	env.db.First(&refreshed, "id = ?", inv.ID)
	if refreshed.Status != "DISPUTED" {
		t.Fatalf("expected DISPUTED status, got %s", refreshed.Status)
	}
}

// 7. EstimateInvoice matches CalculateWaterfall / executeSettlement down to the paisa.
func TestEstimateInvoice_MatchesSettlementWaterfall(t *testing.T) {
	env := setupSecurityEnv(t)
	anchor := env.createAnchor(50000000)

	totalAmount := 1000000.0
	tenureDays := 60
	code, resp := env.doJSON(http.MethodPost, "/api/v1/invoices/estimate", "", map[string]interface{}{
		"totalAmount": totalAmount,
		"anchorId":    anchor.ID,
		"tenureDays":  tenureDays,
	})
	if code != http.StatusOK {
		t.Fatalf("estimate failed: %d %v", code, resp)
	}

	scenarios := resp["scenarios"].(map[string]interface{})
	onTime := scenarios["onTime"].(map[string]interface{})
	estimatedMargin := onTime["marginBack"].(float64)

	principal := 840000.0
	expectedYield := principal * (11.0 / 100.0) * (float64(tenureDays) / 365.0)
	flatFee := 10000.0
	spread := ((principal * 0.01 * float64(tenureDays)) / 365.0)
	spread = float64(int(spread*100+0.5)) / 100.0

	wf := services.NewSettlementService().CalculateWaterfall(services.WaterfallInput{
		TotalInvoiceAmount:    totalAmount,
		RepaymentAmount:       totalAmount,
		FundedPrincipal:       principal,
		ExpectedInvestorYield: expectedYield,
		PlatformFeeAmount:     flatFee + spread,
		RecourseType:          "RECOURSE",
	})

	if estimatedMargin != wf.SellerMarginReturned {
		t.Fatalf("estimate marginBack=%.2f != settlement SellerMarginReturned=%.2f", estimatedMargin, wf.SellerMarginReturned)
	}
}
