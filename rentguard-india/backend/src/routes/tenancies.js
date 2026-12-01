import { Router } from 'express';
import crypto from 'node:crypto';
import { z } from 'zod';
import { q, tx } from '../db.js';
import { cfg } from '../config.js';
import { ah, parse, HttpError, auth, quote, decrypt, risk, money } from '../util.js';

const r = Router();
r.use(auth());

const SCOPE = { tenant: 't.tenant_id', landlord: 't.landlord_id', bank: 't.bank_id' };
const BASE = `
  SELECT t.*, tu.name tenant_name, lu.name landlord_name, bu.organization bank_name,
         a.credit_score, a.credit_band, a.background_status, a.bank_decision, a.decision_reason,
         g.id guarantee_id, g.guarantee_number, g.status guarantee_status, g.amount guarantee_amount,
         g.utilized guarantee_utilized, g.valid_until
  FROM tenancies t
  JOIN users tu ON tu.id=t.tenant_id JOIN users lu ON lu.id=t.landlord_id
  LEFT JOIN users bu ON bu.id=t.bank_id
  LEFT JOIN assessments a ON a.tenancy_id=t.id
  LEFT JOIN guarantees g ON g.tenancy_id=t.id`;
// Landlords see verification status, never the tenant's credit details
const shape = (role, t) => (role === 'landlord' ? { ...t, credit_score: undefined, credit_band: undefined, decision_reason: undefined } : t);

async function load(id, user, db = { query: q }) {
  const { rows: [t] } = await db.query(`${BASE} WHERE t.id=$1 AND ${SCOPE[user.role]}=$2`, [id, user.id]);
  if (!t) throw new HttpError(404, 'Tenancy not found');
  return t;
}

// Side-by-side comparison: cash deposit vs RentGuard
r.get('/quote', ah(async (req, res) => {
  const d = parse(z.object({ monthlyRent: z.coerce.number().positive().max(10000000), depositMonths: z.coerce.number().int().min(1).max(12) }), req.query);
  res.json({ quote: quote(d.monthlyRent, d.depositMonths) });
}));

r.get('/', ah(async (req, res) => {
  const { rows } = await q(`${BASE} WHERE ${SCOPE[req.user.role]}=$1 ORDER BY t.created_at DESC`, [req.user.id]);
  res.json({ tenancies: rows.map(t => shape(req.user.role, t)) });
}));

r.get('/:id', ah(async (req, res) => {
  const t = await load(req.params.id, req.user);
  const { rows: claims } = await q('SELECT * FROM claims WHERE tenancy_id=$1 ORDER BY created_at DESC', [t.id]);
  res.json({ tenancy: shape(req.user.role, t), claims, quote: quote(t.monthly_rent, t.deposit_months) });
}));

const createSchema = z.object({
  landlordEmail: z.string().email(),
  propertyAddress: z.string().min(8).max(300),
  city: z.string().min(2).max(80),
  monthlyRent: z.number().positive().max(10000000),
  depositMonths: z.number().int().min(1).max(12),
  leaseStart: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  leaseMonths: z.number().int().min(1).max(60),
  option: z.enum(['cash', 'rentguard']),
});

r.post('/', auth('tenant'), ah(async (req, res) => {
  const d = parse(createSchema, req.body);
  const { rows: [l] } = await q("SELECT id FROM users WHERE email=lower($1) AND role='landlord'", [d.landlordEmail]);
  if (!l) throw new HttpError(404, 'No landlord account found for that email. Ask your landlord to sign up on RentGuard first.');
  const { rows: [t] } = await q(
    `INSERT INTO tenancies(tenant_id,landlord_id,property_address,city,monthly_rent,deposit_months,cash_deposit_amount,lease_start,lease_months,option,status)
     VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING id`,
    [req.user.id, l.id, d.propertyAddress, d.city, d.monthlyRent, d.depositMonths, money(d.monthlyRent * d.depositMonths),
     d.leaseStart, d.leaseMonths, d.option, d.option === 'cash' ? 'cash_deposit' : 'draft']);
  res.status(201).json({ tenancy: await load(t.id, req.user) });
}));

// Step 2: KYC check -> risk checks -> route to a partner bank -> bank policy decision
r.post('/:id/submit', auth('tenant'), ah(async (req, res) => {
  const t = await load(req.params.id, req.user);
  if (t.option !== 'rentguard' || t.status !== 'draft') throw new HttpError(400, 'This tenancy cannot be submitted for assessment');
  const { rows: [k] } = await q('SELECT * FROM kyc WHERE user_id=$1', [req.user.id]);
  if (!k || k.status !== 'verified') throw new HttpError(400, 'Complete KYC verification before applying');

  const pan = decrypt(k.pan_enc);
  const [credit, bg] = await Promise.all([
    risk('/credit', { pan, dob: k.dob, fullName: k.full_name }),
    risk('/background', { pan, fullName: k.full_name }),
  ]);

  let decision = 'pending', status = 'pending_bank_review', reason = 'Routed for manual review by the partner bank';
  if (credit.score < cfg.autoRejectScore) { decision = 'rejected'; status = 'rejected'; reason = 'Credit score is below the bank minimum'; }
  else if (bg.status === 'clear' && credit.score >= cfg.autoApproveScore) { decision = 'approved'; status = 'awaiting_fee'; reason = 'Auto-approved under bank policy'; }

  await tx(async c => {
    // Route to the partner bank with the fewest reviews in progress
    const { rows: [b] } = await c.query(
      `SELECT u.id FROM users u LEFT JOIN tenancies x ON x.bank_id=u.id AND x.status='pending_bank_review'
       WHERE u.role='bank' GROUP BY u.id ORDER BY count(x.id), u.created_at LIMIT 1`);
    if (!b) throw new HttpError(503, 'No partner bank is available right now');
    await c.query('UPDATE tenancies SET bank_id=$1,status=$2 WHERE id=$3', [b.id, status, t.id]);
    await c.query(
      `INSERT INTO assessments(tenancy_id,credit_score,credit_band,background_status,risk_notes,bank_decision,decision_reason,decided_at)
       VALUES($1,$2,$3,$4,$5,$6,$7,$8)`,
      [t.id, credit.score, credit.band, bg.status, bg.notes || null, decision, reason, decision === 'pending' ? null : new Date()]);
  });
  res.json({ tenancy: await load(t.id, req.user) });
}));

// Step 3: pay the one-time fee -> split in ledger -> bond issued
r.post('/:id/pay-fee', auth('tenant'), ah(async (req, res) => {
  const out = await tx(async c => {
    const t = await load(req.params.id, req.user, c);
    if (t.status !== 'awaiting_fee') throw new HttpError(400, 'Fee is not payable at this stage');
    const qt = quote(t.monthly_rent, t.deposit_months);
    // PRODUCTION: create a Razorpay/Cashfree order here and confirm via signed webhook before continuing.
    const ref = 'mock_' + crypto.randomBytes(6).toString('hex');
    const rows = [
      ['fee_collected', 'tenant', 'in', qt.total, 'Service fee + GST received from tenant'],
      ['platform_share', 'platform', 'out', qt.platformShare, `Platform share (${cfg.platformSharePercent}%)`],
      ['bank_share', 'bank', 'out', qt.bankShare, `Partner bank share (${100 - cfg.platformSharePercent}%)`],
      ['gst', 'govt', 'out', qt.gst, `GST @ ${cfg.gstPercent}%`],
    ];
    for (const [type, party, dir, amt, memo] of rows)
      await c.query('INSERT INTO fee_ledger(tenancy_id,entry_type,party,direction,amount,memo) VALUES($1,$2,$3,$4,$5,$6)', [t.id, type, party, dir, amt, memo]);

    const number = `RG-${new Date().getFullYear()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    const end = new Date(t.lease_start); end.setMonth(end.getMonth() + t.lease_months + 2); // +2 months claim window
    await c.query(
      `INSERT INTO guarantees(tenancy_id,bank_id,guarantee_number,amount,status,valid_until) VALUES($1,$2,$3,$4,'issued',$5)`,
      [t.id, t.bank_id, number, qt.guaranteeAmount, end.toISOString().slice(0, 10)]);
    await c.query("UPDATE tenancies SET status='guarantee_issued',fee_amount=$2,gst_amount=$3,payment_ref=$4 WHERE id=$1", [t.id, qt.fee, qt.gst, ref]);
    return t.id;
  });
  res.json({ tenancy: await load(out, req.user) });
}));

// Step 4: landlord accepts the bank bond in place of cash (or declines -> fee reversed)
r.post('/:id/landlord-response', auth('landlord'), ah(async (req, res) => {
  const { accept } = parse(z.object({ accept: z.boolean() }), req.body);
  await tx(async c => {
    const t = await load(req.params.id, req.user, c);
    if (t.status !== 'guarantee_issued') throw new HttpError(400, 'No bond is awaiting your response');
    if (accept) {
      await c.query("UPDATE guarantees SET status='active',landlord_accepted_at=now() WHERE tenancy_id=$1", [t.id]);
      await c.query("UPDATE tenancies SET status='active' WHERE id=$1", [t.id]);
    } else {
      await c.query("UPDATE guarantees SET status='released' WHERE tenancy_id=$1", [t.id]);
      await c.query("UPDATE tenancies SET status='declined' WHERE id=$1", [t.id]);
      await c.query(
        `INSERT INTO fee_ledger(tenancy_id,entry_type,party,direction,amount,memo)
         SELECT tenancy_id,'reversal',party,CASE direction WHEN 'in' THEN 'out' ELSE 'in' END,amount,'Reversed: landlord declined bond'
         FROM fee_ledger WHERE tenancy_id=$1 AND entry_type<>'reversal'`, [t.id]);
    }
  });
  res.json({ tenancy: shape('landlord', await load(req.params.id, req.user)) });
}));

export default r;
