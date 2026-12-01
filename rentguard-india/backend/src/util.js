import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { cfg } from './config.js';

export class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
export const ah = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
export const money = n => Math.round(n * 100) / 100;

export function parse(schema, data) {
  const r = schema.safeParse(data);
  if (!r.success) throw new HttpError(400, r.error.issues.map(i => `${i.path.join('.') || 'body'}: ${i.message}`).join('; '));
  return r.data;
}

// ---- auth ----
export const sign = u => jwt.sign({ sub: u.id, role: u.role }, cfg.jwtSecret, { expiresIn: '8h' });
export const auth = (...roles) => (req, res, next) => {
  const h = req.headers.authorization || '';
  if (!h.startsWith('Bearer ')) return res.status(401).json({ error: 'Missing token' });
  try {
    const p = jwt.verify(h.slice(7), cfg.jwtSecret);
    req.user = { id: p.sub, role: p.role };
  } catch {
    return res.status(401).json({ error: 'Invalid or expired token' });
  }
  if (roles.length && !roles.includes(req.user.role)) return res.status(403).json({ error: 'Forbidden for your role' });
  next();
};

// ---- PAN encryption (AES-256-GCM) ----
const key = crypto.createHash('sha256').update(cfg.kycKey).digest();
export function encrypt(text) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', key, iv);
  const enc = Buffer.concat([c.update(text, 'utf8'), c.final()]);
  return [iv, c.getAuthTag(), enc].map(b => b.toString('base64')).join('.');
}
export function decrypt(payload) {
  const [iv, tag, enc] = payload.split('.').map(s => Buffer.from(s, 'base64'));
  const d = crypto.createDecipheriv('aes-256-gcm', key, iv);
  d.setAuthTag(tag);
  return Buffer.concat([d.update(enc), d.final()]).toString('utf8');
}

// ---- fee model ----
export function quote(monthlyRent, depositMonths) {
  const deposit = money(monthlyRent * depositMonths);
  const fee = money(Math.max(cfg.feeMin, (deposit * cfg.feePercent) / 100));
  const gst = money((fee * cfg.gstPercent) / 100);
  const platformShare = money((fee * cfg.platformSharePercent) / 100);
  return {
    cashDeposit: deposit,
    guaranteeAmount: deposit,
    fee, gst,
    total: money(fee + gst),
    platformShare,
    bankShare: money(fee - platformShare),
    upfrontSaving: money(deposit - fee - gst),
  };
}

// ---- risk microservice client ----
export async function risk(path, body) {
  try {
    const r = await fetch(cfg.riskUrl + path, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-api-key': cfg.riskKey },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(8000),
    });
    if (!r.ok) throw new Error(`risk ${r.status}`);
    return await r.json();
  } catch (e) {
    console.error('Risk service error:', e.message);
    throw new HttpError(502, 'Verification service is unavailable. Try again shortly.');
  }
}
