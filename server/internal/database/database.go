package database

import (
	"log"
	"strings"

	"github.com/bhavyc/udharco/server/internal/config"
	"github.com/bhavyc/udharco/server/internal/models"
	"gorm.io/driver/postgres"
	"gorm.io/gorm"
	"gorm.io/gorm/logger"
)

var DB *gorm.DB

func InitDB(cfg *config.Config) *gorm.DB {
	logLevel := logger.Warn
	if !cfg.IsProduction() {
		logLevel = logger.Info
	}

	if cfg.DatabaseURL == "" {
		log.Fatalf("FATAL: DATABASE_URL environment variable is missing. UdharCo strictly requires a PostgreSQL connection string.")
	}

	// Enforce PostgreSQL only - no SQLite or alternate databases
	if !strings.HasPrefix(cfg.DatabaseURL, "postgres://") && !strings.HasPrefix(cfg.DatabaseURL, "postgresql://") {
		log.Fatalf("FATAL: Invalid database URL scheme. UdharCo strictly runs on PostgreSQL only (got: %s)", cfg.DatabaseURL)
	}

	db, err := gorm.Open(postgres.Open(cfg.DatabaseURL), &gorm.Config{
		Logger: logger.Default.LogMode(logLevel),
	})
	if err != nil {
		log.Fatalf("FATAL: Failed to connect to PostgreSQL database: %v", err)
	}

// AutoMigrate all 12 models to ensure database tables are created & synchronized in PostgreSQL
	err = db.AutoMigrate(
		&models.User{},
		&models.AdminUser{},
		&models.OtpCode{},
		&models.Seller{},
		&models.Anchor{},
		&models.Investor{},
		&models.Invoice{},
		&models.FundingBid{},
		&models.EscrowTransaction{},
		&models.SettlementRecord{},
		&models.WebhookEvent{},
		&models.AuditLog{},
	)
	if err != nil {
		log.Fatalf("FATAL: Failed to auto-migrate PostgreSQL database schema: %v", err)
	}

	DB = db
	log.Printf("✅ Pure PostgreSQL database connected & schema auto-migrated successfully (PostgreSQL Only)")
	return DB
}
	