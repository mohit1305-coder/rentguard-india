import { Router } from 'express';
import { z } from 'zod';
import { q, tx } from '../db.js';
import { ah, parse, HttpError, auth } from '../util.js';

const r = Router();
r.use(auth('bank'));

// Manual decision on assessments the policy did not auto-decide
r.post('/tenancies/:id/decision', ah(async (req, res) => {
  const d = parse(z.object({ approve: z.boolean(), reason: z.string().min(3).max(500) }), req.body);
  await tx(async c => {
    const { rows: [t] } = await c.query("SELECT id FROM tenancies WHERE id=$1 AND bank_id=$2 AND status='pending_bank_review' FOR UPDATE", [req.params.id, req.user.id]);
    if (!t) throw new HttpError(404, 'No pending review found');
    await c.query('UPDATE assessments SET bank_decision=$2,decision_reason=$3,decided_at=now() WHERE tenancy_id=$1', [t.id, d.approve ? 'approved' : 'rejected', d.reason]);
    await c.query('UPDATE tenancies SET status=$2 WHERE id=$1', [t.id, d.approve ? 'awaiting_fee' : 'rejected']);
  });
  res.json({ ok: true });
}));

r.get('/summary', ah(async (req, res) => {
  const { rows: [s] } = await q(
    `SELECT
       (SELECT count(*)::int FROM tenancies WHERE bank_id=$1 AND status='pending_bank_review') pending_reviews,
       (SELECT count(*)::int FROM guarantees WHERE bank_id=$1 AND status='active') active_guarantees,
       (SELECT COALESCE(sum(amount-utilized),0) FROM guarantees WHERE bank_id=$1 AND status='active') exposure,
       (SELECT count(*)::int FROM claims c JOIN guarantees g ON g.id=c.guarantee_id WHERE g.bank_id=$1 AND c.status='filed') open_claims,
       (SELECT COALESCE(sum(liability_amount-recovered_amount),0) FROM recoveries WHERE bank_id=$1 AND status IN ('open','in_progress')) recoverable`, [req.user.id]);
  res.json({ summary: s });
}));

r.get('/ledger', ah(async (req, res) => {
  const { rows: entries } = await q(
    `SELECT l.*, t.property_address FROM fee_ledger l JOIN tenancies t ON t.id=l.tenancy_id
     WHERE t.bank_id=$1 ORDER BY l.id DESC LIMIT 200`, [req.user.id]);
  const { rows: net } = await q(
    `SELECT l.party, COALESCE(sum(CASE WHEN l.direction='out' THEN l.amount ELSE -l.amount END),0) net
     FROM fee_ledger l JOIN tenancies t ON t.id=l.tenancy_id WHERE t.bank_id=$1 GROUP BY l.party`, [req.user.id]);
  const by = Object.fromEntries(net.map(n => [n.party, n.net]));
  res.json({ entries, totals: { collected: -(by.tenant || 0), platform: by.platform || 0, bank: by.bank || 0, gst: by.govt || 0 } });
}));

export default r;
