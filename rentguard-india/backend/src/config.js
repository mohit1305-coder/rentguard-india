const env = process.env;
const num = (k, d) => (env[k] !== undefined && env[k] !== '' ? Number(env[k]) : d);

export const cfg = {
  port: num('PORT', 4000),
  databaseUrl: env.DATABASE_URL,
  dbSsl: env.DB_SSL === 'true',
  jwtSecret: env.JWT_SECRET,
  kycKey: env.KYC_ENCRYPTION_KEY,
  corsOrigins: (env.CORS_ORIGINS || '').split(',').map(s => s.trim()).filter(Boolean),
  riskUrl: (env.RISK_SERVICE_URL || 'http://risk:5000').replace(/^(?!https?:\/\/)/, 'http://'),
  riskKey: env.RISK_SERVICE_KEY,
  seedDemo: env.SEED_DEMO === 'true',
  // Fee model: one-time, non-refundable (once guarantee is issued) service fee as % of the deposit being replaced
  feePercent: num('FEE_PERCENT', 5),
  feeMin: num('FEE_MIN', 999),
  gstPercent: num('GST_PERCENT', 18),
  platformSharePercent: num('PLATFORM_SHARE_PERCENT', 55), // remainder goes to the partner bank
  // Bank policy
  autoApproveScore: num('BANK_AUTO_APPROVE_SCORE', 750),
  autoRejectScore: num('BANK_AUTO_REJECT_SCORE', 550),
};

for (const k of ['databaseUrl', 'jwtSecret', 'kycKey', 'riskKey']) {
  if (!cfg[k]) throw new Error(`Missing required env var for "${k}" — see .env.example`);
}
if (cfg.jwtSecret.length < 32 || cfg.kycKey.length < 32) throw new Error('JWT_SECRET and KYC_ENCRYPTION_KEY must be at least 32 characters');
