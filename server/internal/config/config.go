package config

import (
	"log"
	"os"
	"strconv"

	"github.com/joho/godotenv"
)

// DefaultSellerLimit is the single source of truth for the default MSME seller facility
// limit (₹5 Lakh) assigned while Account Aggregator scoring is mocked.
// Admin approval is required for higher limits.
const DefaultSellerLimit = 500000.0

type Config struct {
	Port                   string
	DatabaseURL            string
	SessionSecret          string
	AdminSessionSecret     string
	EscrowWebhookSecret    string
	SurepassBaseURL        string
	SurepassBearerToken    string
	BankNameMatchThreshold int
	NodeEnv                string
}
func LoadConfig() *Config {
	// Load .env if present (try parent and current dir)
	_ = godotenv.Load(".env")
	_ = godotenv.Load("../web/.env")

	port := getEnv("PORT", "8080")
	databaseURL := getEnv("DATABASE_URL", "postgres://postgres:123456@localhost:5432/udharco?sslmode=disable")
	if postgresURL := getEnv("POSTGRES_URL", ""); postgresURL != "" {
		databaseURL = postgresURL
	}
	sessionSecret := getEnv("SESSION_SECRET", "udharco_super_secure_user_jwt_secret_key_32bytes_min")
	adminSessionSecret := getEnv("ADMIN_SESSION_SECRET", "udharco_super_secure_admin_jwt_secret_key_32bytes_min")
	escrowWebhookSecret := getEnv("ESCROW_WEBHOOK_SECRET", "")
	surepassBaseURL := getEnv("SUREPASS_BASE_URL", "https://sandbox.surepass.app")
	surepassBearerToken := getEnv("SUREPASS_BEARER_TOKEN", "")
	nodeEnv := getEnv("NODE_ENV", "development")

	if nodeEnv == "production" {
		if len(os.Getenv("SESSION_SECRET")) < 32 {
			log.Fatal("SECURITY_FATAL: SESSION_SECRET must be set and at least 32 characters in production")
		}
		if len(os.Getenv("ADMIN_SESSION_SECRET")) < 32 {
			log.Fatal("SECURITY_FATAL: ADMIN_SESSION_SECRET must be set and at least 32 characters in production")
		}
		if len(os.Getenv("ESCROW_WEBHOOK_SECRET")) < 16 {
			log.Fatal("SECURITY_FATAL: ESCROW_WEBHOOK_SECRET must be set and at least 16 characters in production")
		}
		if os.Getenv("DATABASE_URL") == "" && os.Getenv("POSTGRES_URL") == "" {
			log.Fatal("SECURITY_FATAL: DATABASE_URL or POSTGRES_URL must be explicitly configured in production")
		}
	}

	threshold := 70
	if val := os.Getenv("BANK_NAME_MATCH_THRESHOLD"); val != "" {
		if parsed, err := strconv.Atoi(val); err == nil && parsed > 0 && parsed <= 100 {
			threshold = parsed
		}
	}

	return &Config{
		Port:                   port,
		DatabaseURL:            databaseURL,
		SessionSecret:          sessionSecret,
		AdminSessionSecret:     adminSessionSecret,
		EscrowWebhookSecret:    escrowWebhookSecret,
		SurepassBaseURL:        surepassBaseURL,
		SurepassBearerToken:    surepassBearerToken,
		BankNameMatchThreshold: threshold,
		NodeEnv:                nodeEnv,
	}
}

func (c *Config) IsProduction() bool {
	return c.NodeEnv == "production"
}

func getEnv(key, defaultVal string) string {
	if val := os.Getenv(key); val != "" {
		return val
	}
	return defaultVal
}

