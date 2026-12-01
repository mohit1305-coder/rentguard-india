// RentGuard risk microservice — SANDBOX ADAPTERS.
// The API talks only to these 3 endpoints. To go live, replace each handler body with a call to a
// licensed provider (KYC: NSDL/Protean or DigiLocker aggregator; credit: CIBIL/Experian/CRIF; background: a verification vendor)
// using credentials from env vars (KYC_API_KEY, BUREAU_API_KEY, ...). Keep the request/response shapes.
import express from 'express';
import crypto from 'node:crypto';

const app = express();
app.use(express.json({ limit: '50kb' }));
const KEY = process.env.RISK_SERVICE_KEY;
if (!KEY) throw new Error('RISK_SERVICE_KEY is required');

app.get('/health', (_q, r) => r.json({ ok: true }));
app.use((req, res, next) => {
  const a = Buffer.from(req.headers['x-api-key'] || ''), b = Buffer.from(KEY);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return res.status(401).json({ error: 'Unauthorized' });
  next();
});

// Sandbox rule: PAN 4th letter must be "P" (individual) to verify.
app.post('/kyc/verify', (req, res) => {
  const { pan = '', fullName = '' } = req.body;
  if (pan[3] !== 'P') return res.json({ verified: false, reason: 'PAN does not belong to an individual' });
  if (fullName.trim().split(/\s+/).length < 2) return res.json({ verified: false, reason: 'Enter your full name as on your PAN card' });
  res.json({ verified: true });
});

// Sandbox rule: first PAN letter picks a demo scenario, otherwise a stable pseudo-random score from the PAN hash.
//   A... -> 810 (auto-approve)   B... -> 680 (manual bank review)   C... -> 500 (auto-reject)   D... -> 720 + background flag
const band = s => (s >= 750 ? 'Excellent' : s >= 700 ? 'Good' : s >= 650 ? 'Fair' : s >= 550 ? 'Weak' : 'Poor');
const scoreFor = pan => ({ A: 810, B: 680, C: 500, D: 720 })[pan[0]] ??
  520 + (crypto.createHash('sha256').update(pan).digest().readUInt32BE(0) % 380);
app.post('/credit', (req, res) => {
  const score = scoreFor(req.body.pan || '');
  res.json({ score, band: band(score), bureau: 'sandbox' });
});
app.post('/background', (req, res) => {
  const flagged = (req.body.pan || '')[0] === 'D';
  res.json({ status: flagged ? 'flagged' : 'clear', notes: flagged ? 'Sandbox: prior payment-delay record found' : null });
});

app.listen(5000, () => console.log('Risk service on :5000'));
