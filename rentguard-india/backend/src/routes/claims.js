import { Router } from 'express';
import { z } from 'zod';
import { q, tx } from '../db.js';
import { ah, parse, HttpError, auth, money } from '../util.js';

const r = Router();
r.use(auth());

// ---------- Claims ----------
const CLAIM_SCOPE = { tenant: 't.tenant_id', landlord: 't.landlord_id', bank: 'g.bank_id' };
r.get('/claims', ah(async (req, res) => {
  const { rows } = await q(
    `SELECT c.*, t.property_address, g.guarantee_number, tu.name tenant_name
     FROM claims c JOIN guarantees g ON g.id=c.guarantee_id JOIN tenancies t ON t.id=c.tenancy_id JOIN users tu ON tu.id=t.tenant_id
     WHERE ${CLAIM_SCOPE[req.user.role]}=$1 ORDER BY c.created_at DESC`, [req.user.id]);
  res.json({ claims: rows });
}));

r.post('/claims', auth('landlord'), ah(async (req, res) => {
  const d = parse(z.object({
    tenancyId: z.string().uuid(),
    claimType: z.enum(['rent_default', 'property_damage']),
    amount: z.number().positive(),
    description: z.string().min(10).max(2000),
  }), req.body);
  const claim = await tx(async c => {
    const { rows: [g] } = await c.query(
      `SELECT g.*, t.landlord_id FROM guarantees g JOIN tenancies t ON t.id=g.tenancy_id WHERE g.tenancy_id=$1 FOR UPDATE OF g`, [d.tenancyId]);
    if (!g || g.landlord_id !== req.user.id) throw new HttpError(404, 'Guarantee not found');
    if (g.status !== 'active') throw new HttpError(400, 'This guarantee is not active');
    const { rows: [o] } = await c.query("SELECT COALESCE(sum(amount_claimed),0) open FROM claims WHERE guarantee_id=$1 AND status='filed'", [g.id]);
    const remaining = money(g.amount - g.utilized - o.open);
    if (d.amount > remaining) throw new HttpError(400, `Claim exceeds the remaining guarantee cover of ₹${remaining}`);
    const { rows: [cl] } = await c.query(
      `INSERT INTO claims(guarantee_id,tenancy_id,filed_by,claim_type,amount_claimed,description,status) VALUES($1,$2,$3,$4,$5,$6,'filed') RETURNING *`,
      [g.id, d.tenancyId, req.user.id, d.claimType, d.amount, d.description]);
    return cl;
  });
  res.status(201).json({ claim });
}));

// Bank decides a claim; approval pays the landlord and logs the tenant's liability for recovery
r.post('/claims/:id/decision', auth('bank'), ah(async (req, res) => {
  const d = parse(z.object({ approve: z.boolean(), approvedAmount: z.number().positive().optional(), note: z.string().min(3).max(1000) }), req.body);
  await tx(async c => {
    const { rows: [cl] } = await c.query(
      `SELECT c.*, g.bank_id, g.amount gamount, g.utilized, t.tenant_id FROM claims c
       JOIN guarantees g ON g.id=c.guarantee_id JOIN tenancies t ON t.id=c.tenancy_id
       WHERE c.id=$1 AND g.bank_id=$2 AND c.status='filed' FOR UPDATE OF c, g`, [req.params.id, req.user.id]);
    if (!cl) throw new HttpError(404, 'No open claim found');
    if (!d.approve) {
      await c.query("UPDATE claims SET status='rejected',bank_note=$2,decided_at=now() WHERE id=$1", [cl.id, d.note]);
      return;
    }
    const amt = money(d.approvedAmount ?? cl.amount_claimed);
    if (amt > cl.amount_claimed || amt > money(cl.gamount - cl.utilized)) throw new HttpError(400, 'Approved amount exceeds the claim or remaining cover');
    await c.query("UPDATE claims SET status='paid',amount_approved=$2,bank_note=$3,decided_at=now() WHERE id=$1", [cl.id, amt, d.note]);
    await c.query("UPDATE guarantees SET utilized=utilized+$2, status=CASE WHEN utilized+$2>=amount THEN 'exhausted' ELSE status END WHERE id=$1", [cl.guarantee_id, amt]);
    const { rows: [rec] } = await c.query(
      "INSERT INTO recoveries(claim_id,tenant_id,bank_id,liability_amount,status) VALUES($1,$2,$3,$4,'open') RETURNING id", [cl.id, cl.tenant_id, req.user.id, amt]);
    await c.query("INSERT INTO recovery_events(recovery_id,event_type,amount,note) VALUES($1,'liability_logged',$2,$3)", [rec.id, amt, 'Bank paid landlord; liability logged against tenant']);
  });
  res.json({ ok: true });
}));

// ---------- Recoveries (default management) ----------
r.get('/recoveries', auth('tenant', 'bank'), ah(async (req, res) => {
  const col = req.user.role === 'tenant' ? 'r.tenant_id' : 'r.bank_id';
  const { rows } = await q(
    `SELECT r.*, c.claim_type, t.property_address, tu.name tenant_name, g.guarantee_number
     FROM recoveries r JOIN claims c ON c.id=r.claim_id JOIN tenancies t ON t.id=c.tenancy_id
     JOIN users tu ON tu.id=r.tenant_id JOIN guarantees g ON g.id=c.guarantee_id
     WHERE ${col}=$1 ORDER BY r.created_at DESC`, [req.user.id]);
  const ids = rows.map(x => x.id);
  const { rows: ev } = ids.length ? await q('SELECT * FROM recovery_events WHERE recovery_id=ANY($1) ORDER BY id', [ids]) : { rows: [] };
  res.json({ recoveries: rows.map(x => ({ ...x, events: ev.filter(e => e.recovery_id === x.id) })) });
}));

r.post('/recoveries/:id/events', auth('bank'), ah(async (req, res) => {
  const d = parse(z.object({
    eventType: z.enum(['notice_sent', 'payment_received', 'legal_action', 'written_off']),
    amount: z.number().positive().optional(),
    note: z.string().min(3).max(1000),
  }), req.body);
  await tx(async c => {
    const { rows: [rec] } = await c.query("SELECT * FROM recoveries WHERE id=$1 AND bank_id=$2 FOR UPDATE", [req.params.id, req.user.id]);
    if (!rec) throw new HttpError(404, 'Recovery not found');
    if (['recovered', 'written_off'].includes(rec.status)) throw new HttpError(400, 'This recovery is already closed');
    let status = 'in_progress', recovered = rec.recovered_amount;
    if (d.eventType === 'payment_received') {
      if (!d.amount) throw new HttpError(400, 'Amount is required for a payment');
      recovered = money(Math.min(rec.liability_amount, rec.recovered_amount + d.amount));
      if (recovered >= rec.liability_amount) status = 'recovered';
    } else if (d.eventType === 'written_off') status = 'written_off';
    await c.query('UPDATE recoveries SET status=$2,recovered_amount=$3 WHERE id=$1', [rec.id, status, recovered]);
    await c.query('INSERT INTO recovery_events(recovery_id,event_type,amount,note) VALUES($1,$2,$3,$4)', [rec.id, d.eventType, d.amount || null, d.note]);
  });
  res.json({ ok: true });
}));

export default r;
