package main

import (
	"fmt"
	"log"
	"time"

	"github.com/bhavyc/udharco/server/internal/config"
	"github.com/bhavyc/udharco/server/internal/database"
	"github.com/bhavyc/udharco/server/internal/handlers"
	"github.com/bhavyc/udharco/server/internal/middleware"
	"github.com/gin-gonic/gin"
)

func main() {
	cfg := config.LoadConfig()
	if cfg.IsProduction() {
		gin.SetMode(gin.ReleaseMode)
	}

	db := database.InitDB(cfg)

	r := gin.Default()
	// Disable trusting arbitrary X-Forwarded-For proxy headers so rate limit cannot be spoofed
	_ = r.SetTrustedProxies(nil)

	// Global Middleware
	r.Use(middleware.SetupCORS())
	rateLimiter := middleware.NewMemoryRateLimiter(60, 1*time.Minute)
	r.Use(rateLimiter.Middleware())

	// Initialize Handlers
	authH := handlers.NewAuthHandler(db, cfg)
	adminAuthH := handlers.NewAdminAuthHandler(db, cfg)
	kycH := handlers.NewKycHandler(db, cfg)
	entityH := handlers.NewEntityHandler(db, cfg)
	invoiceH := handlers.NewInvoiceHandler(db, cfg)
	fundingH := handlers.NewFundingHandler(db, cfg)

	// Health check
	r.GET("/health", func(c *gin.Context) {
		c.JSON(200, gin.H{
			"status":      "HEALTHY",
			"engine":      "UdharCo Clearing House (Golang 1.23+)",
			"environment": cfg.NodeEnv,
			"timestamp":   time.Now(),
		})
	})

	// ─────────────────────────────────────────────────────────────────────────────
	// PUBLIC / CLIENT API ROUTES (/api/v1/...)
	// ─────────────────────────────────────────────────────────────────────────────
	api := r.Group("/api/v1")
	{
		// Auth
		authGroup := api.Group("/auth")
		{
			authGroup.POST("/seller/request-otp", authH.RequestSellerOTP)
			authGroup.POST("/seller/verify-otp", authH.VerifySellerOTP)
			authGroup.POST("/seller/complete-signup", authH.CompleteSellerSignup)
			authGroup.POST("/login", authH.Login)
			authGroup.POST("/logout", authH.Logout)
			authGroup.GET("/invite", authH.Invite)
		}

		// KYC Verification (financial lookups gated behind ONBOARDING/SELLER/ADMIN JWT)
		kycGroup := api.Group("/kyc")
		{
			kycGroup.POST("/gst-lookup", kycH.GstLookup)
			kycGroup.POST("/bank-lookup", middleware.RequireAuth(cfg, "ONBOARDING", "SELLER", "ADMIN"), kycH.BankLookup)
			kycGroup.POST("/enach-mandate", middleware.RequireAuth(cfg, "ONBOARDING", "SELLER", "ADMIN"), kycH.EnachMandate)
			kycGroup.POST("/credit-score", middleware.RequireAuth(cfg, "ONBOARDING", "SELLER", "ADMIN"), kycH.CreditScore)
		}

		// Corporate Self-Serve Application
		api.POST("/corporate/apply", entityH.CorporateApply)

		// Entities Lookup (Role-Isolated and Session-Protected)
		entitiesGroup := api.Group("/entities", middleware.RequireAuth(cfg))
		{
			entitiesGroup.GET("/sellers", entityH.GetSellers)
			entitiesGroup.GET("/anchors", entityH.GetAnchors)
			entitiesGroup.GET("/anchors/:id/pending", middleware.RequireAuth(cfg, "ADMIN"), entityH.GetPendingAnchors)
			entitiesGroup.GET("/investors", middleware.RequireAuth(cfg, "INVESTOR", "ADMIN"), entityH.GetInvestors)
		}

		// Invoices & Factoring Lifecycle (Strict RBAC Protected)
		invoicesGroup := api.Group("/invoices")
		{
			invoicesGroup.GET("", middleware.RequireAuth(cfg), invoiceH.GetInvoices)
			invoicesGroup.POST("", middleware.RequireAuth(cfg, "SELLER"), invoiceH.UploadInvoice)
			invoicesGroup.GET("/:id/noa", middleware.OptionalAuth(cfg), invoiceH.GetInvoiceNOA)
			invoicesGroup.POST("/:id/anchor-confirm", middleware.OptionalAuth(cfg), invoiceH.AnchorConfirmInvoice)
			invoicesGroup.POST("/:id/notice-confirm", middleware.OptionalAuth(cfg), invoiceH.NoticeConfirmInvoice)
			invoicesGroup.POST("/:id/anchor-reject", middleware.OptionalAuth(cfg), invoiceH.AnchorRejectInvoice)
			invoicesGroup.POST("/:id/verify", middleware.RequireAuth(cfg, "ADMIN"), invoiceH.VerifyInvoice)
			invoicesGroup.POST("/:id/fund", middleware.RequireAuth(cfg, "INVESTOR", "ADMIN"), fundingH.FundInvoice)
			invoicesGroup.POST("/:id/settle", middleware.RequireAuth(cfg, "ADMIN", "ANCHOR"), fundingH.SettleInvoice)

			invoicesGroup.POST("/process-anchor-reminders", middleware.RequireAuth(cfg, "ADMIN"), invoiceH.ProcessAnchorReminders)
			invoicesGroup.POST("/verify-irn", middleware.RequireAuth(cfg, "SELLER", "ADMIN"), invoiceH.VerifyIRN)
			invoicesGroup.POST("/generate-irn", middleware.RequireAuth(cfg, "SELLER", "ADMIN"), invoiceH.GenerateIRN)
			invoicesGroup.POST("/estimate", middleware.RequireAuth(cfg), invoiceH.EstimateInvoice)
		}

		// Dashboard Aggregated Endpoint
		api.GET("/dashboard", middleware.RequireAuth(cfg), invoiceH.GetDashboard)

		// Webhooks (Escrow Bank Ingestion)
		api.POST("/webhooks/escrow", fundingH.EscrowWebhook)
	}

	// ─────────────────────────────────────────────────────────────────────────────
	// ROOT PLATFORM OPERATIONS (/admin/api/...)
	// ─────────────────────────────────────────────────────────────────────────────
	adminApi := r.Group("/admin/api")
	{
		// Admin Auth
		adminApi.POST("/auth/login", adminAuthH.AdminLogin)
		adminApi.POST("/auth/logout", adminAuthH.AdminLogout)

		// Protected Admin Routes
		protectedAdmin := adminApi.Group("", middleware.RequireAuth(cfg, "ADMIN"))
		{
			protectedAdmin.GET("/overview", adminAuthH.GetAdminOverview)
			protectedAdmin.GET("/sellers/:id", entityH.GetSellerByID)
			protectedAdmin.PATCH("/sellers/:id", entityH.AdminUpdateSeller)
			protectedAdmin.GET("/investors/:id", entityH.GetInvestorByID)
			protectedAdmin.PATCH("/investors/:id", entityH.AdminTopupInvestor)
			protectedAdmin.POST("/entities/provision", entityH.AdminProvisionEntity)
			protectedAdmin.PATCH("/anchors/:id", entityH.AdminSanctionAnchor)
			protectedAdmin.POST("/invoices/:id/recourse", fundingH.TriggerRecourse)
		}
	}

	addr := fmt.Sprintf(":%s", cfg.Port)
	log.Printf("🚀 UdharCo High-Performance Factoring Engine starting on http://localhost%s", addr)
	if err := r.Run(addr); err != nil {
		log.Fatalf("Server error: %v", err)
	}
}
