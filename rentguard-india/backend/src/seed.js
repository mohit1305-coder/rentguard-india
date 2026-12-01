import bcrypt from 'bcryptjs';
import { q } from './db.js';

// Demo accounts for local/staging only (SEED_DEMO=true). Never enable in production.
export async function seed() {
  const hash = await bcrypt.hash('Passw0rd!', 10);
  const users = [
    ['Demo Tenant', 'tenant@demo.in', 'tenant', null],
    ['Demo Landlord', 'landlord@demo.in', 'landlord', null],
    ['Partner Bank A', 'bank.a@demo.in', 'bank', 'Demo Bank A'],
    ['Partner Bank B', 'bank.b@demo.in', 'bank', 'Demo Bank B'],
  ];
  for (const [name, email, role, org] of users)
    await q('INSERT INTO users(name,email,password_hash,role,organization) VALUES($1,$2,$3,$4,$5) ON CONFLICT (email) DO NOTHING', [name, email, hash, role, org]);
  console.log('Demo users seeded (password: Passw0rd!)');
}
