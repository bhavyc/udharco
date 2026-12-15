package main

import (
	"log"
	"time"

	"github.com/bhavyc/udharco/server/internal/config"
	"github.com/bhavyc/udharco/server/internal/database"
	"github.com/bhavyc/udharco/server/internal/models"
	"golang.org/x/crypto/bcrypt"
)

func main() {
	cfg := config.LoadConfig()
	db := database.InitDB(cfg)

	log.Println("🌱 Seeding UdharCo Golang Database with standard entities and users...")

	// 1. Seed MSME Seller: Raju Steel & Pipes Pvt Ltd
	mandateID := "MND-NPCI-882910"
	seller := models.Seller{
		LegalName:          "Raju Steel & Pipes Pvt Ltd",
		GSTIN:              "27AABCU9603R1ZX",
		PAN:                "AABCU9603R",
		BankAccountNo:      "50200012345678",
		BankIFSC:           "HDFC0001234",
		KYCStatus:          "VERIFIED",
		EnachMandateID:     &mandateID,
		EnachMandateStatus: "ACTIVE",
		CreditLimit:        5000000, // ₹50 Lakh
		CreditLimitStatus:  "SANCTIONED",
	}

	var existingSeller models.Seller
	if err := db.Where("gstin = ?", seller.GSTIN).First(&existingSeller).Error; err != nil {
		db.Create(&seller)
		log.Println("✅ Seeded Seller:", seller.LegalName)
	} else {
		seller = existingSeller
	}

	// Seller User
	sellerMobile := "9876543210"
	var sellerUser models.User
	if err := db.Where("mobile = ?", sellerMobile).First(&sellerUser).Error; err != nil {
		sellerUser = models.User{
			Mobile:   &sellerMobile,
			Role:     "SELLER",
			SellerID: &seller.ID,
			IsActive: true,
		}
		db.Create(&sellerUser)
		log.Println("✅ Seeded Seller User (Mobile):", sellerMobile)
	}

	// 2. Seed Corporate Anchor 1 (Active AAA): Tata Motors Ltd
	procurement := 250000000.0 // ₹25 Cr
	paymentTerms := 60
	emailTata := "treasury@tatamotors.com"
	tataAnchor := models.Anchor{
		CorporateName:        "Tata Motors Ltd",
		GSTIN:                "27AAACT2727Q1ZW",
		CreditRating:         "AAA",
		MaxExposureLimit:     50000000, // ₹5.0 Cr Limit
		CurrentExposure:      0,
		Status:               "ACTIVE",
		SourceChannel:        "ENTERPRISE_SALES",
		ContactEmail:         &emailTata,
		AnnualProcurement:    &procurement,
		StandardPaymentTerms: &paymentTerms,
	}

	var existingTata models.Anchor
	if err := db.Where("gstin = ?", tataAnchor.GSTIN).First(&existingTata).Error; err != nil {
		db.Create(&tataAnchor)
		log.Println("✅ Seeded Active Anchor:", tataAnchor.CorporateName)
	} else {
		tataAnchor = existingTata
	}

	// Anchor User: treasury@tatamotors.com
	hashedPassword, _ := bcrypt.GenerateFromPassword([]byte("admin123"), bcrypt.DefaultCost)
	hashStr := string(hashedPassword)
	var tataUser models.User
	if err := db.Where("email = ?", emailTata).First(&tataUser).Error; err != nil {
		tataUser = models.User{
			Email:        &emailTata,
			PasswordHash: &hashStr,
			Role:         "ANCHOR",
			AnchorID:     &tataAnchor.ID,
			IsActive:     true,
		}
		db.Create(&tataUser)
		log.Println("✅ Seeded Anchor User (Email):", emailTata)
	}
	// Also alias tata.motors@tatamotors.com (if no anchor user exists for this anchor)
	aliasTata := "tata.motors@tatamotors.com"
	var tataUser2 models.User
	if err := db.Where("email = ? OR anchor_id = ?", aliasTata, tataAnchor.ID).First(&tataUser2).Error; err != nil {
		tataUser2 = models.User{
			Email:        &aliasTata,
			PasswordHash: &hashStr,
			Role:         "ANCHOR",
			AnchorID:     &tataAnchor.ID,
			IsActive:     true,
		}
		db.Create(&tataUser2)
	}

	// 2b. Seed Corporate Anchor 2 (Pending Underwriting): Mahindra Auto Ancillaries
	emailMahindra := "treasury@mahindra-ancillaries.com"
	phoneMahindra := "+91 98200 11223"
	contactPersonMahindra := "Rajesh Sharma"
	pendingAnchor := models.Anchor{
		CorporateName: "Mahindra Auto Ancillaries Ltd",
		GSTIN:         "27AABCM6789P1Z3",
		CreditRating:  "UNRATED",
		MaxExposureLimit: 0, // Unsanctioned ₹0.00
		CurrentExposure: 0,
		Status:        "PENDING",
		SourceChannel: "VENDOR_PUSH",
		ContactEmail:  &emailMahindra,
		ContactPhone:  &phoneMahindra,
		ContactPerson: &contactPersonMahindra,
	}
	var existingMahindra models.Anchor
	if err := db.Where("gstin = ?", pendingAnchor.GSTIN).First(&existingMahindra).Error; err != nil {
		db.Create(&pendingAnchor)
		log.Println("✅ Seeded Pending Anchor:", pendingAnchor.CorporateName)
	}

	// 2c. Seed Corporate Anchor 3 (Active AA+): Reliance Retail
	emailReliance := "ap.finance@relianceretail.com"
	procureReliance := 400000000.0
	termsReliance := 45
	relianceAnchor := models.Anchor{
		CorporateName:        "Reliance Retail Ventures Ltd",
		GSTIN:                "27AABCR5544K1ZV",
		CreditRating:         "AA+",
		MaxExposureLimit:     30000000, // ₹3.0 Cr
		CurrentExposure:      0,
		Status:               "ACTIVE",
		SourceChannel:        "ENTERPRISE_SALES",
		ContactEmail:         &emailReliance,
		AnnualProcurement:    &procureReliance,
		StandardPaymentTerms: &termsReliance,
	}
	var existingReliance models.Anchor
	if err := db.Where("gstin = ?", relianceAnchor.GSTIN).First(&existingReliance).Error; err != nil {
		db.Create(&relianceAnchor)
		log.Println("✅ Seeded Active Anchor:", relianceAnchor.CorporateName)
	} else {
		relianceAnchor = existingReliance
	}

	// 3. Seed Institutional Investor: Institutional Capital NBFC
	investorAccount := "002205001234"
	investorIFSC := "ICIC0000022"
	investor := models.Investor{
		EntityName:    "Institutional Capital NBFC",
		InvestorType:  "NBFC",
		EscrowBalance: 25000000, // Optional legacy facility
		FundingModel:  "PER_INVOICE_PULL", // Primary: Invoice-by-Invoice Direct Rails (Zero Pool Risk)
		BankAccountNo: &investorAccount,
		BankIFSC:      &investorIFSC,
	}
	var existingInvestor models.Investor
	if err := db.Where("entity_name = ?", investor.EntityName).First(&existingInvestor).Error; err != nil {
		db.Create(&investor)
		log.Println("✅ Seeded Investor:", investor.EntityName)
	} else {
		investor = existingInvestor
	}

	// Investor User
	investorEmail := "treasury@capitalpartner.in"
	var investorUser models.User
	if err := db.Where("email = ?", investorEmail).First(&investorUser).Error; err != nil {
		investorUser = models.User{
			Email:        &investorEmail,
			PasswordHash: &hashStr,
			Role:         "INVESTOR",
			InvestorID:   &investor.ID,
			IsActive:     true,
		}
		db.Create(&investorUser)
		log.Println("✅ Seeded Investor User:", investorEmail)
	}

	// 4. Seed Root Admin User: admin@udharco.com
	adminEmail := "admin@udharco.com"
	var admin models.AdminUser
	if err := db.Where("email = ?", adminEmail).First(&admin).Error; err != nil {
		admin = models.AdminUser{
			Email:        adminEmail,
			PasswordHash: hashStr,
			IsActive:     true,
		}
		db.Create(&admin)
		log.Println("✅ Seeded Root Admin:", adminEmail, "(Password: admin123)")
	}

	// 5. Seed Realistic Indian B2B Factoring Invoices
	po1 := "PO-TATA-2026-8891"
	ewb1 := "271099882211"
	irn1 := "f7a8b9c0d1e2f3a4b5c6d7e8f9a0b1c2d3e4f5a6b7c8d9e0f1a2b3c4d5e6f7a8"
	van1 := "VAN-KOTAK-RAJU-001"
	cersai1 := "CERSAI-SEC-2026-99182"
	now := time.Now()
	inv1Date := now.AddDate(0, 0, -20)
	inv1Due := now.AddDate(0, 0, 70)
	confAt := now.AddDate(0, 0, -18)
	fundedAt := now.AddDate(0, 0, -17)

	inv1 := models.Invoice{
		InvoiceNumber:          "INV-2026-0881",
		FinancialYear:          "2026-2027",
		InvoiceDate:            inv1Date,
		DueDate:                inv1Due,
		TenureDays:             90,
		PricingModel:           "NET_DISBURSED",
		TotalAmount:            1850000, // ₹18.5 Lakh
		MarginHoldPct:          15.0,
		MarginHeldAmount:       277500,  // ₹2,77,500 in Escrow
		UpfrontDisbursedAmount: 1554000, // ₹15,54,000 (84%)
		DiscountRatePa:         11.0,
		PlatformFeePct:         1.0,
		RecourseType:           "RECOURSE",
		Status:                 "FUNDED",
		PONumber:               &po1,
		EwayBillNo:             &ewb1,
		IRN:                    &irn1,
		IRNVerified:            true,
		CersaiSecurityID:       &cersai1,
		CersaiStatus:           "REGISTERED",
		InvoiceHash:            "hash_inv_2026_0881_tata",
		VirtualAccountNumber:   &van1,
		SellerID:               seller.ID,
		AnchorID:               tataAnchor.ID,
		AnchorConfirmedAt:      &confAt,
		FundedAt:               &fundedAt,
	}
	var existingInv1 models.Invoice
	if err := db.Where("invoice_number = ?", inv1.InvoiceNumber).First(&existingInv1).Error; err != nil {
		db.Create(&inv1)
		// Bid
		db.Create(&models.FundingBid{
			FundedAmount:   inv1.UpfrontDisbursedAmount,
			ExpectedReturn: inv1.UpfrontDisbursedAmount * 1.027,
			Status:         "CONFIRMED",
			InvoiceID:      inv1.ID,
			InvestorID:     investor.ID,
		})
		// Escrow Tx
		note1 := "84% Upfront Cash Advance Disbursed to Raju Steel Current Account"
		db.Create(&models.EscrowTransaction{
			TransactionType: "ADVANCE_DISBURSEMENT",
			Amount:          inv1.UpfrontDisbursedAmount,
			Notes:           &note1,
			InvoiceID:       inv1.ID,
		})
		log.Println("✅ Seeded Live Invoice (FUNDED):", inv1.InvoiceNumber)
	}

	// Invoice 2: LISTED (Tata Motors confirmed delivery, ready for Investor funding)
	po2 := "PO-TATA-2026-9042"
	ewb2 := "271099882233"
	irn2 := "e1f2a3b4c5d6e7f8a9b0c1d2e3f4a5b6c7d8e9f0a1b2c3d4e5f6a7b8c9d0e1f2"
	inv2Date := now.AddDate(0, 0, -5)
	inv2Due := now.AddDate(0, 0, 55)
	conf2At := now.AddDate(0, 0, -2)

	inv2 := models.Invoice{
		InvoiceNumber:          "INV-2026-0914",
		FinancialYear:          "2026-2027",
		InvoiceDate:            inv2Date,
		DueDate:                inv2Due,
		TenureDays:             60,
		PricingModel:           "NET_DISBURSED",
		TotalAmount:            1280000, // ₹12.8 Lakh
		MarginHoldPct:          15.0,
		MarginHeldAmount:       192000,
		UpfrontDisbursedAmount: 1075200, // ₹10,75,200 (84%)
		DiscountRatePa:         11.0,
		PlatformFeePct:         1.0,
		RecourseType:           "RECOURSE",
		Status:                 "LISTED", // Ready for instant funding on marketplace!
		PONumber:               &po2,
		EwayBillNo:             &ewb2,
		IRN:                    &irn2,
		IRNVerified:            true,
		CersaiStatus:           "PENDING",
		InvoiceHash:            "hash_inv_2026_0914_tata",
		SellerID:               seller.ID,
		AnchorID:               tataAnchor.ID,
		AnchorConfirmedAt:      &conf2At,
	}
	var existingInv2 models.Invoice
	if err := db.Where("invoice_number = ?", inv2.InvoiceNumber).First(&existingInv2).Error; err != nil {
		db.Create(&inv2)
		log.Println("✅ Seeded Live Invoice (LISTED - Ready for Funding):", inv2.InvoiceNumber)
	}

	// Invoice 3: SETTLED (Completed full factoring cycle with reserve release)
	po3 := "PO-TATA-2026-8420"
	inv3Date := now.AddDate(0, 0, -95)
	inv3Due := now.AddDate(0, 0, -5)
	settledAt := now.AddDate(0, 0, -4)

	inv3 := models.Invoice{
		InvoiceNumber:          "INV-2026-0740",
		FinancialYear:          "2026-2027",
		InvoiceDate:            inv3Date,
		DueDate:                inv3Due,
		TenureDays:             90,
		PricingModel:           "NET_DISBURSED",
		TotalAmount:            2400000, // ₹24 Lakh
		MarginHoldPct:          15.0,
		MarginHeldAmount:       360000,
		UpfrontDisbursedAmount: 2016000,
		DiscountRatePa:         11.0,
		PlatformFeePct:         1.0,
		RecourseType:           "RECOURSE",
		Status:                 "SETTLED",
		PONumber:               &po3,
		IRNVerified:            true,
		CersaiStatus:           "REGISTERED",
		InvoiceHash:            "hash_inv_2026_0740_settled",
		SellerID:               seller.ID,
		AnchorID:               tataAnchor.ID,
		FundedAt:               &inv3Date,
		SettledAt:              &settledAt,
	}
	var existingInv3 models.Invoice
	if err := db.Where("invoice_number = ?", inv3.InvoiceNumber).First(&existingInv3).Error; err != nil {
		db.Create(&inv3)
		db.Create(&models.SettlementRecord{
			TotalReceived:         2400000,
			InvestorPrincipalPaid: 2016000,
			InvestorInterestPaid:  54674,
			PlatformFeeDeducted:   24000,
			SellerMarginReturned:  360000,
			ShortfallAmount:       0,
			RecourseTriggered:     false,
			InvoiceID:             inv3.ID,
			SettledAt:             settledAt,
		})
		log.Println("✅ Seeded Live Invoice (SETTLED):", inv3.InvoiceNumber)
	}

	// Invoice 4: VERIFIED (Dispatched, Under Corporate Accounts Payable Review)
	po4 := "PO-REL-2026-4412"
	ewb4 := "271099882255"
	inv4Date := now.AddDate(0, 0, -3)
	inv4Due := now.AddDate(0, 0, 42)

	inv4 := models.Invoice{
		InvoiceNumber:          "INV-2026-0955",
		FinancialYear:          "2026-2027",
		InvoiceDate:            inv4Date,
		DueDate:                inv4Due,
		TenureDays:             45,
		PricingModel:           "NET_DISBURSED",
		TotalAmount:            920000, // ₹9.2 Lakh
		MarginHoldPct:          15.0,
		MarginHeldAmount:       138000,
		UpfrontDisbursedAmount: 772800,
		DiscountRatePa:         12.0, // Reliance AA+ rate
		PlatformFeePct:         1.0,
		RecourseType:           "RECOURSE",
		Status:                 "VERIFIED",
		PONumber:               &po4,
		EwayBillNo:             &ewb4,
		IRNVerified:            true,
		CersaiStatus:           "PENDING",
		InvoiceHash:            "hash_inv_2026_0955_rel",
		SellerID:               seller.ID,
		AnchorID:               relianceAnchor.ID,
	}
	var existingInv4 models.Invoice
	if err := db.Where("invoice_number = ?", inv4.InvoiceNumber).First(&existingInv4).Error; err != nil {
		db.Create(&inv4)
		log.Println("✅ Seeded Live Invoice (VERIFIED - NOA Dispatched):", inv4.InvoiceNumber)
	}

	log.Println("🎉 Database seeding complete!")
}
