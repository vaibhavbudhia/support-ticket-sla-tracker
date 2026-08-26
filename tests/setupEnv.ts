// Ensures src/config.ts (which eagerly reads required env vars) doesn't throw when
// running unit tests in a clean environment. Real values from a developer's .env
// or CI secrets always take precedence - these are fallbacks only.
process.env["DATABASE_URL"] ??= "postgresql://sla_user:sla_password@localhost:5432/sla_tracker_unused";
process.env["JWT_SECRET"] ??= "test-secret-do-not-use-in-production";
process.env["BUSINESS_TIMEZONE"] ??= "Asia/Kolkata";
