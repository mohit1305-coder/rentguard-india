import { Router } from 'express';
import { z } from 'zod';
import { q } from '../db.js';
import { ah, parse, auth, encrypt, risk } from '../util.js';

const r = Router();
r.use(auth('tenant'));

r.get('/', ah(async (req, res) => {
  const { rows: [k] } = await q('SELECT full_name,dob,pan_masked,aadhaar_last4,status,failure_reason,verified_at FROM kyc WHERE user_id=$1', [req.user.id]);
  res.json({ kyc: k || null });
}));

const schema = z.object({
  fullName: z.string().min(2).max(100),
  dob: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD'),
  pan: z.string().toUpperCase().regex(/^[A-Z]{5}[0-9]{4}[A-Z]$/, 'Invalid PAN format'),
  aadhaar: z.string().regex(/^\d{12}$/, 'Aadhaar must be 12 digits'),
});

r.post('/', ah(async (req, res) => {
  const d = parse(schema, req.body);
  const age = (Date.now() - new Date(d.dob).getTime()) / 31557600000;
  const v = age < 18
    ? { verified: false, reason: 'You must be 18 or older' }
    : await risk('/kyc/verify', { fullName: d.fullName, dob: d.dob, pan: d.pan });
  const masked = d.pan.slice(0, 2) + 'XXXXX' + d.pan.slice(-3);
  const { rows: [k] } = await q(
    `INSERT INTO kyc(user_id,full_name,dob,pan_enc,pan_masked,aadhaar_last4,status,failure_reason,verified_at,updated_at)
     VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,now())
     ON CONFLICT (user_id) DO UPDATE SET full_name=$2,dob=$3,pan_enc=$4,pan_masked=$5,aadhaar_last4=$6,status=$7,failure_reason=$8,verified_at=$9,updated_at=now()
     RETURNING full_name,dob,pan_masked,aadhaar_last4,status,failure_reason,verified_at`,
    [req.user.id, d.fullName, d.dob, encrypt(d.pan), masked, d.aadhaar.slice(-4),
     v.verified ? 'verified' : 'failed', v.verified ? null : v.reason, v.verified ? new Date() : null]);
  res.status(201).json({ kyc: k });
}));

export default r;
