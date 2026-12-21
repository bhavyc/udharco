package handlers

import (
	"bytes"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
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
	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
	"gorm.io/gorm"
	"gorm.io/gorm/logger"
)

type testEnv struct {
	t          *testing.T
	db         *gorm.DB
	cfg        *config.Config
	server     *httptest.Server
	runID      string
	invoiceIDs []string
	sellerIDs  []string
	anchorIDs  []string
	invIDs     []string
	webhookIDs []string
	mu         sync.Mutex
}

func setupConcurrencyEnv(t *testing.T) *testEnv {
	t.Helper()
	if testing.Short() {
		t.Skip("skipping Postgres HTTP concurrency integration test in -short mode")
	}

	gin.SetMode(gin.TestMode)
	cfg := config.LoadConfig()
	if cfg.EscrowWebhookSecret == "" {
		cfg.EscrowWebhookSecret = "test_escrow_webhook_hmac_secret_32bytes_min"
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
	fundingH := NewFundingHandler(db, cfg)

	r := gin.New()
	api := r.Group("/api/v1")
	{
		invoices := api.Group("/invoices")
		{
			invoices.POST("/:id/anchor-confirm", invoiceH.AnchorConfirmInvoice)
			invoices.POST("/:id/notice-confirm", invoiceH.NoticeConfirmInvoice)
			invoices.POST("/:id/fund", middleware.RequireAuth(cfg, "INVESTOR", "ADMIN"), fundingH.FundInvoice)
			invoices.POST("/:id/settle", middleware.RequireAuth(cfg, "ADMIN", "ANCHOR"), fundingH.SettleInvoice)
		}
		api.POST("/webhooks/escrow", fundingH.EscrowWebhook)
	}
	adminAPI := r.Group("/admin/api", middleware.RequireAuth(cfg, "ADMIN"))
	{
		adminAPI.POST("/invoices/:id/recourse", fundingH.TriggerRecourse)
	}

	srv := httptest.NewServer(r)
	env := &testEnv{
		t:      t,
		db:     db,
		cfg:    cfg,
		server: srv,
		runID:  uuid.New().String()[:8],
	}
	t.Cleanup(env.teardown)
	return env
}

func (e *testEnv) teardown() {
	e.server.Close()
	e.mu.Lock()
	defer e.mu.Unlock()

	if len(e.invoiceIDs) > 0 {
		e.db.Where("entity_id IN ?", e.invoiceIDs).Delete(&models.AuditLog{})
		e.db.Where("invoice_id IN ?", e.invoiceIDs).Delete(&models.EscrowTransaction{})
		e.db.Where("invoice_id IN ?", e.invoiceIDs).Delete(&models.SettlementRecord{})
		e.db.Where("invoice_id IN ?", e.invoiceIDs).Delete(&models.FundingBid{})
		e.db.Where("id IN ?", e.invoiceIDs).Delete(&models.Invoice{})
	}
	if len(e.webhookIDs) > 0 {
		e.db.Where("idempotency_key IN ?", e.webhookIDs).Delete(&models.WebhookEvent{})
	}
	if len(e.invIDs) > 0 {
		e.db.Where("id IN ?", e.invIDs).Delete(&models.Investor{})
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

func (e *testEnv) createSeller() models.Seller {
	e.t.Helper()
	tag := uuid.New().String()[:8]
	mandate := "MND-TEST-" + tag
	s := models.Seller{
		LegalName:          "Test MSME " + tag,
		GSTIN:              fmt.Sprintf("27T%s1Z5", fmt.Sprintf("%010s", tag)[:10]),
		PAN:                "ABCDE1234F",
		BankAccountNo:      "50200012345678",
		BankIFSC:           "HDFC0001234",
		KYCStatus:          "VERIFIED",
		EnachMandateID:     &mandate,
		EnachMandateStatus: "ACTIVE",
		CreditLimit:        5000000,
		CreditLimitStatus:  "SANCTIONED",
	}
	if err := e.db.Create(&s).Error; err != nil {
		e.t.Fatalf("create test seller: %v", err)
	}
	e.mu.Lock()
	e.sellerIDs = append(e.sellerIDs, s.ID)
	e.mu.Unlock()
	return s
}

func (e *testEnv) createAnchor(maxLimit, currentExposure float64) models.Anchor {
	e.t.Helper()
	tag := uuid.New().String()[:8]
	email := fmt.Sprintf("ap-%s@test.example", tag)
	a := models.Anchor{
		CorporateName:    "Test Anchor " + tag,
		GSTIN:            fmt.Sprintf("27A%s1Z5", fmt.Sprintf("%010s", tag)[:10]),
		CreditRating:     "AAA",
		MaxExposureLimit: maxLimit,
		CurrentExposure:  currentExposure,
		Status:           "ACTIVE",
		SourceChannel:    "ENTERPRISE_SALES",
		ContactEmail:     &email,
	}
	if err := e.db.Create(&a).Error; err != nil {
		e.t.Fatalf("create test anchor: %v", err)
	}
	e.mu.Lock()
	e.anchorIDs = append(e.anchorIDs, a.ID)
	e.mu.Unlock()
	return a
}

func (e *testEnv) createInvestor(fundingModel string, escrowBalance float64) models.Investor {
	e.t.Helper()
	tag := uuid.New().String()[:8]
	inv := models.Investor{
		EntityName:    "Test Investor " + tag,
		InvestorType:  "NBFC",
		EscrowBalance: escrowBalance,
		FundingModel:  fundingModel,
	}
	if err := e.db.Create(&inv).Error; err != nil {
		e.t.Fatalf("create test investor: %v", err)
	}
	e.mu.Lock()
	e.invIDs = append(e.invIDs, inv.ID)
	e.mu.Unlock()
	return inv
}

func (e *testEnv) createInvoice(sellerID, anchorID, status string, totalAmount float64, van string) models.Invoice {
	e.t.Helper()
	tag := uuid.New().String()[:8]
	var vanPtr *string
	if van != "" {
		v := van
		vanPtr = &v
	}
	inv := models.Invoice{
		InvoiceNumber:          "TEST-CONC-" + tag,
		FinancialYear:          "2026-27",
		InvoiceDate:            time.Now(),
		DueDate:                time.Now().Add(60 * 24 * time.Hour),
		TenureDays:             60,
		TotalAmount:            totalAmount,
		MarginHoldPct:          15.0,
		MarginHeldAmount:       totalAmount * 0.15,
		UpfrontDisbursedAmount: totalAmount * 0.84,
		DiscountRatePa:         11.0,
		PlatformFeePct:         1.0,
		RecourseType:           "RECOURSE",
		Status:                 status,
		InvoiceHash:            "hash-test-conc-" + uuid.New().String(),
		NoticeToken:            "tok-" + uuid.New().String(),
		VirtualAccountNumber:   vanPtr,
		SellerID:               sellerID,
		AnchorID:               anchorID,
		CersaiStatus:           "PENDING",
	}
	if err := e.db.Create(&inv).Error; err != nil {
		e.t.Fatalf("create test invoice: %v", err)
	}
	e.mu.Lock()
	e.invoiceIDs = append(e.invoiceIDs, inv.ID)
	e.mu.Unlock()
	return inv
}

func (e *testEnv) bearerToken(role, entityID string) string {
	e.t.Helper()
	tok, err := middleware.GenerateToken(e.cfg, middleware.AuthUser{
		UserID:   "test-user-" + uuid.New().String()[:8],
		Role:     role,
		EntityID: entityID,
	}, time.Hour)
	if err != nil {
		e.t.Fatalf("generate token: %v", err)
	}
	return tok
}

func (e *testEnv) postJSON(path, token string, payload interface{}, signWebhook bool) (int, map[string]interface{}) {
	var bodyBytes []byte
	if payload != nil {
		bodyBytes, _ = json.Marshal(payload)
	} else {
		bodyBytes = []byte("{}")
	}
	req, err := http.NewRequest(http.MethodPost, e.server.URL+path, bytes.NewReader(bodyBytes))
	if err != nil {
		e.t.Errorf("new request: %v", err)
		return 0, nil
	}
	req.Header.Set("Content-Type", "application/json")
	if token != "" {
		req.Header.Set("Authorization", "Bearer "+token)
	}
	if signWebhook {
		mac := hmac.New(sha256.New, []byte(e.cfg.EscrowWebhookSecret))
		mac.Write(bodyBytes)
		req.Header.Set("X-Webhook-Signature", hex.EncodeToString(mac.Sum(nil)))
	}

	client := &http.Client{Timeout: 15 * time.Second}
	resp, err := client.Do(req)
	if err != nil {
		e.t.Errorf("HTTP request failed: %v", err)
		return 0, nil
	}
	defer resp.Body.Close()
	respBody, _ := io.ReadAll(resp.Body)
	var parsed map[string]interface{}
	_ = json.Unmarshal(respBody, &parsed)
	return resp.StatusCode, parsed
}

// 1. 50 parallel real HTTP POST /api/v1/invoices/:id/fund on the same LISTED invoice.
func TestConcurrentFundInvoice_50Requests(t *testing.T) {
	env := setupConcurrencyEnv(t)
	seller := env.createSeller()
	anchor := env.createAnchor(5000000, 0)
	investor := env.createInvestor("PER_INVOICE_PULL", 0)
	invoice := env.createInvoice(seller.ID, anchor.ID, "LISTED", 1000000, "")
	token := env.bearerToken("INVESTOR", investor.ID)

	const workers = 50
	var wg sync.WaitGroup
	var okCount, rejectCount int64
	barrier := make(chan struct{})

	for i := 0; i < workers; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			<-barrier
			code, _ := env.postJSON("/api/v1/invoices/"+invoice.ID+"/fund", token, map[string]interface{}{
				"investorId":   investor.ID,
				"fundingModel": "PER_INVOICE_PULL",
			}, false)
			if code == http.StatusOK {
				atomic.AddInt64(&okCount, 1)
			} else if code == http.StatusBadRequest {
				atomic.AddInt64(&rejectCount, 1)
			} else {
				t.Errorf("unexpected status code: %d", code)
			}
		}()
	}
	close(barrier)
	wg.Wait()

	var bidCount int64
	env.db.Model(&models.FundingBid{}).Where("invoice_id = ?", invoice.ID).Count(&bidCount)
	var txCount int64
	env.db.Model(&models.EscrowTransaction{}).Where("invoice_id = ?", invoice.ID).Count(&txCount)
	var updated models.Invoice
	env.db.First(&updated, "id = ?", invoice.ID)

	if okCount != 1 || rejectCount != workers-1 || bidCount != 1 || txCount != 0 || updated.Status != "AWAITING_REMITTANCE" {
		t.Fatalf("FundInvoice race check failed: ok=%d reject=%d bids=%d escrowTx=%d status=%s", okCount, rejectCount, bidCount, txCount, updated.Status)
	}
}

// 2. 5 parallel real HTTP POST /api/v1/invoices/:id/fund on 5 distinct ANCHOR_CONFIRMED invoices
// against the SAME Anchor with ₹15L headroom (each invoice is ₹10L -> at most 1 may succeed).
func TestConcurrentFundInvoice_AnchorExposureCap(t *testing.T) {
	env := setupConcurrencyEnv(t)
	seller := env.createSeller()
	anchor := env.createAnchor(1500000, 0) // ₹15L limit
	investor := env.createInvestor("PER_INVOICE_PULL", 0)
	token := env.bearerToken("INVESTOR", investor.ID)

	const count = 5
	invoices := make([]models.Invoice, count)
	for i := 0; i < count; i++ {
		invoices[i] = env.createInvoice(seller.ID, anchor.ID, "ANCHOR_CONFIRMED", 1000000, "")
	}

	var wg sync.WaitGroup
	var okCount, exceededCount int64
	barrier := make(chan struct{})

	for _, inv := range invoices {
		wg.Add(1)
		go func(id string) {
			defer wg.Done()
			<-barrier
			code, body := env.postJSON("/api/v1/invoices/"+id+"/fund", token, map[string]interface{}{
				"investorId": investor.ID,
			}, false)
			if code == http.StatusOK {
				atomic.AddInt64(&okCount, 1)
			} else if code == http.StatusBadRequest && body["error"] == "ANCHOR_EXPOSURE_EXCEEDED" {
				atomic.AddInt64(&exceededCount, 1)
			} else {
				t.Errorf("unexpected response: code=%d body=%v", code, body)
			}
		}(inv.ID)
	}
	close(barrier)
	wg.Wait()

	var freshAnchor models.Anchor
	env.db.First(&freshAnchor, "id = ?", anchor.ID)
	if okCount != 1 || exceededCount != count-1 || freshAnchor.CurrentExposure != 1000000 {
		t.Fatalf("Anchor exposure race failed: ok=%d exceeded=%d exposure=%.2f (expected 1000000)", okCount, exceededCount, freshAnchor.CurrentExposure)
	}
}

// 3. 20 parallel HMAC-signed webhooks against the same AWAITING_REMITTANCE invoice (10 same key, 10 distinct keys).
func TestConcurrentEscrowWebhook_DisbursementAndIdempotency(t *testing.T) {
	env := setupConcurrencyEnv(t)
	seller := env.createSeller()
	anchor := env.createAnchor(5000000, 1000000)
	investor := env.createInvestor("PER_INVOICE_PULL", 0)
	van := "UDHAR-TEST-" + uuid.New().String()[:8]
	invoice := env.createInvoice(seller.ID, anchor.ID, "AWAITING_REMITTANCE", 1000000, van)
	bid := models.FundingBid{
		FundedAmount:   840000,
		ExpectedReturn: 855189,
		Status:         "PENDING_REMITTANCE",
		FundingModel:   "PER_INVOICE_PULL",
		DesignatedVAN:  van,
		InvoiceID:      invoice.ID,
		InvestorID:     investor.ID,
	}
	if err := env.db.Create(&bid).Error; err != nil {
		t.Fatalf("create bid: %v", err)
	}

	sharedKey := "KEY-SHARED-" + uuid.New().String()[:8]
	env.mu.Lock()
	env.webhookIDs = append(env.webhookIDs, sharedKey)
	env.mu.Unlock()

	const workers = 20
	keys := make([]string, workers)
	for i := 0; i < workers; i++ {
		if i < 10 {
			keys[i] = sharedKey
		} else {
			k := fmt.Sprintf("KEY-UNIQ-%d-%s", i, uuid.New().String()[:6])
			keys[i] = k
			env.mu.Lock()
			env.webhookIDs = append(env.webhookIDs, k)
			env.mu.Unlock()
		}
	}

	var wg sync.WaitGroup
	barrier := make(chan struct{})
	for i := 0; i < workers; i++ {
		wg.Add(1)
		go func(idx int) {
			defer wg.Done()
			<-barrier
			code, _ := env.postJSON("/api/v1/webhooks/escrow", "", map[string]interface{}{
				"event":                "INWARD_REMITTANCE_CONFIRMED",
				"provider":             "ICICI_ESCROW",
				"virtualAccountNumber": van,
				"amount":               840000,
				"utr":                  fmt.Sprintf("UTR%d%s", idx, uuid.New().String()[:5]),
				"idempotencyKey":       keys[idx],
			}, true)
			if code != http.StatusOK {
				t.Errorf("unexpected webhook code: %d", code)
			}
		}(i)
	}
	close(barrier)
	wg.Wait()

	var inwardCount, payoutCount int64
	env.db.Model(&models.EscrowTransaction{}).Where("invoice_id = ? AND transaction_type = ?", invoice.ID, "DIRECT_NBFC_INWARD").Count(&inwardCount)
	env.db.Model(&models.EscrowTransaction{}).Where("invoice_id = ? AND transaction_type = ?", invoice.ID, "INVESTOR_PAYOUT").Count(&payoutCount)
	var updated models.Invoice
	env.db.First(&updated, "id = ?", invoice.ID)
	var freshBid models.FundingBid
	env.db.First(&freshBid, "id = ?", bid.ID)

	if inwardCount != 1 || payoutCount != 1 || updated.Status != "FUNDED" || freshBid.Status != "CONFIRMED" {
		t.Fatalf("EscrowWebhook race failed: inward=%d payout=%d status=%s bidStatus=%s", inwardCount, payoutCount, updated.Status, freshBid.Status)
	}
}

// 4. 20 parallel real HTTP POST /api/v1/invoices/:id/settle on the same FUNDED invoice.
func TestConcurrentSettleInvoice_DoubleSettlementBlocked(t *testing.T) {
	env := setupConcurrencyEnv(t)
	seller := env.createSeller()
	anchor := env.createAnchor(5000000, 1000000)
	investor := env.createInvestor("PRE_FUNDED_POOL", 0)
	invoice := env.createInvoice(seller.ID, anchor.ID, "FUNDED", 1000000, "UDHAR-SET-"+uuid.New().String()[:6])
	bid := models.FundingBid{
		FundedAmount:   840000,
		ExpectedReturn: 855189,
		Status:         "CONFIRMED",
		FundingModel:   "PRE_FUNDED_POOL",
		InvoiceID:      invoice.ID,
		InvestorID:     investor.ID,
	}
	if err := env.db.Create(&bid).Error; err != nil {
		t.Fatalf("create bid: %v", err)
	}
	token := env.bearerToken("ANCHOR", anchor.ID)

	const workers = 20
	var wg sync.WaitGroup
	var okCount, rejectCount int64
	barrier := make(chan struct{})

	for i := 0; i < workers; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			<-barrier
			code, _ := env.postJSON("/api/v1/invoices/"+invoice.ID+"/settle", token, map[string]interface{}{
				"repaymentAmount": 1000000,
			}, false)
			if code == http.StatusOK {
				atomic.AddInt64(&okCount, 1)
			} else if code == http.StatusBadRequest {
				atomic.AddInt64(&rejectCount, 1)
			} else {
				t.Errorf("unexpected settle status: %d", code)
			}
		}()
	}
	close(barrier)
	wg.Wait()

	var settleCount, marginTxCount int64
	env.db.Model(&models.SettlementRecord{}).Where("invoice_id = ?", invoice.ID).Count(&settleCount)
	env.db.Model(&models.EscrowTransaction{}).Where("invoice_id = ? AND transaction_type = ?", invoice.ID, "SELLER_MARGIN_RELEASE").Count(&marginTxCount)
	var freshAnchor models.Anchor
	env.db.First(&freshAnchor, "id = ?", anchor.ID)
	var freshInvestor models.Investor
	env.db.First(&freshInvestor, "id = ?", investor.ID)

	// Expected investor payout for ₹8.4L @ 11% p.a. over 60 days = 840000 + 840000*0.11*60/365 ≈ 855189.04
	if okCount != 1 || rejectCount != workers-1 || settleCount != 1 || marginTxCount != 1 || freshAnchor.CurrentExposure != 0 || freshInvestor.EscrowBalance < 855000 || freshInvestor.EscrowBalance > 856000 {
		t.Fatalf("SettleInvoice race failed: ok=%d reject=%d settlements=%d marginTxs=%d anchorExposure=%.2f investorBalance=%.2f", okCount, rejectCount, settleCount, marginTxCount, freshAnchor.CurrentExposure, freshInvestor.EscrowBalance)
	}
}

// 5. 20 parallel real HTTP POST /api/v1/invoices/:id/anchor-confirm on the same VERIFIED invoice.
func TestConcurrentAnchorConfirm_DoubleExposureBlocked(t *testing.T) {
	env := setupConcurrencyEnv(t)
	seller := env.createSeller()
	anchor := env.createAnchor(3000000, 0) // ₹30L limit -> allows double/triple burn if unlocked
	invoice := env.createInvoice(seller.ID, anchor.ID, "VERIFIED", 1000000, "")

	const workers = 20
	var wg sync.WaitGroup
	var freshConfirmCount int64
	barrier := make(chan struct{})

	for i := 0; i < workers; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			<-barrier
			code, body := env.postJSON("/api/v1/invoices/"+invoice.ID+"/anchor-confirm", "", map[string]interface{}{
				"action": "CONFIRM",
				"token":  invoice.NoticeToken,
			}, false)
			if code == http.StatusOK && body["alreadyConfirmed"] != true {
				atomic.AddInt64(&freshConfirmCount, 1)
			}
		}()
	}
	close(barrier)
	wg.Wait()

	var freshAnchor models.Anchor
	env.db.First(&freshAnchor, "id = ?", anchor.ID)
	if freshConfirmCount != 1 || freshAnchor.CurrentExposure != 1000000 {
		t.Fatalf("AnchorConfirm race failed: freshConfirms=%d anchorExposure=%.2f (expected 1000000)", freshConfirmCount, freshAnchor.CurrentExposure)
	}
}

// 6. 20 parallel real HTTP POST /admin/api/invoices/:id/recourse on the same FUNDED invoice.
func TestConcurrentTriggerRecourse_SingleExecution(t *testing.T) {
	env := setupConcurrencyEnv(t)
	seller := env.createSeller()
	anchor := env.createAnchor(5000000, 1000000)
	invoice := env.createInvoice(seller.ID, anchor.ID, "FUNDED", 1000000, "")
	adminToken := env.bearerToken("ADMIN", "admin-test")

	const workers = 20
	var wg sync.WaitGroup
	var okCount, rejectCount int64
	barrier := make(chan struct{})

	for i := 0; i < workers; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			<-barrier
			code, _ := env.postJSON("/admin/api/invoices/"+invoice.ID+"/recourse", adminToken, nil, false)
			if code == http.StatusOK {
				atomic.AddInt64(&okCount, 1)
			} else if code == http.StatusBadRequest {
				atomic.AddInt64(&rejectCount, 1)
			} else {
				t.Errorf("unexpected recourse status: %d", code)
			}
		}()
	}
	close(barrier)
	wg.Wait()

	var recourseTxCount int64
	env.db.Model(&models.EscrowTransaction{}).Where("invoice_id = ? AND transaction_type = ?", invoice.ID, "RECOURSE_RECOVERY").Count(&recourseTxCount)
	var freshAnchor models.Anchor
	env.db.First(&freshAnchor, "id = ?", anchor.ID)
	if okCount != 1 || rejectCount != workers-1 || recourseTxCount != 1 || freshAnchor.CurrentExposure != 0 {
		t.Fatalf("TriggerRecourse race failed: ok=%d reject=%d recourseTxs=%d anchorExposure=%.2f", okCount, rejectCount, recourseTxCount, freshAnchor.CurrentExposure)
	}
}
