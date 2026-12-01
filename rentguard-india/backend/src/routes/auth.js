import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { q } from '../db.js';
import { ah, parse, HttpError, sign, auth } from '../util.js';

const r = Router();
const reg = z.object({
  name: z.string().min(2).max(100),
  email: z.string().email().max(200),
  password: z.string().min(8).max(100),
  phone: z.string().regex(/^[6-9]\d{9}$/, 'Enter a 10-digit Indian mobile number').optional(),
  role: z.enum(['tenant', 'landlord']), // bank partner accounts are provisioned by RentGuard ops, not self-signup
});

r.post('/register', ah(async (req, res) => {
  const d = parse(reg, req.body);
  const hash = await bcrypt.hash(d.password, 12);
  try {
    const { rows: [u] } = await q(
      'INSERT INTO users(name,email,phone,password_hash,role) VALUES($1,lower($2),$3,$4,$5) RETURNING id,name,email,role',
      [d.name, d.email, d.phone || null, hash, d.role]);
    res.status(201).json({ token: sign(u), user: u });
  } catch (e) {
    if (e.code === '23505') throw new HttpError(409, 'This email is already registered');
    throw e;
  }
}));

r.post('/login', ah(async (req, res) => {
  const d = parse(z.object({ email: z.string().email(), password: z.string().min(1) }), req.body);
  const { rows: [u] } = await q('SELECT * FROM users WHERE email=lower($1)', [d.email]);
  const ok = u && (await bcrypt.compare(d.password, u.password_hash));
  if (!ok) throw new HttpError(401, 'Incorrect email or password');
  res.json({ token: sign(u), user: { id: u.id, name: u.name, email: u.email, role: u.role, organization: u.organization } });
}));

r.get('/me', auth(), ah(async (req, res) => {
  const { rows: [u] } = await q('SELECT id,name,email,phone,role,organization FROM users WHERE id=$1', [req.user.id]);
  if (!u) throw new HttpError(401, 'Account no longer exists');
  res.json({ user: u });
}));

export default r;
