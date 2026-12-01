import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import morgan from 'morgan';
import rateLimit from 'express-rate-limit';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { cfg } from './config.js';
import { pool } from './db.js';
import { seed } from './seed.js';
import authRoutes from './routes/auth.js';
import kycRoutes from './routes/kyc.js';
import tenancyRoutes from './routes/tenancies.js';
import bankRoutes from './routes/bank.js';
import claimRoutes from './routes/claims.js';

const app = express();
app.set('trust proxy', 1);
app.use(helmet());
app.use(cors({ origin: cfg.corsOrigins.length ? cfg.corsOrigins : true }));
app.use(express.json({ limit: '100kb' }));
app.use(morgan('tiny'));

app.get('/health', async (_req, res) => {
  try { await pool.query('SELECT 1'); res.json({ ok: true }); } catch { res.status(503).json({ ok: false }); }
});

app.use('/api/auth', rateLimit({ windowMs: 15 * 60 * 1000, limit: 100, standardHeaders: true, legacyHeaders: false }), authRoutes);
app.use('/api/kyc', kycRoutes);
app.use('/api/tenancies', tenancyRoutes);
app.use('/api/bank', bankRoutes);
app.use('/api', claimRoutes);
app.use('/api', (_req, res) => res.status(404).json({ error: 'Not found' }));

app.use((err, _req, res, _next) => {
  let status = err.status || 500;
  if (err.code === '22P02') status = 400; // invalid uuid etc.
  if (status === 500) console.error(err);
  res.status(status).json({ error: status === 500 ? 'Internal server error' : status === 400 && err.code ? 'Invalid request' : err.message });
});

async function start() {
  const schema = fs.readFileSync(fileURLToPath(new URL('../db/schema.sql', import.meta.url)), 'utf8');
  for (let i = 1; ; i++) { // wait for Postgres on cold starts
    try { await pool.query(schema); break; }
    catch (e) { if (i >= 15) throw e; console.log(`DB not ready (${e.code || e.message}), retry ${i}/15`); await new Promise(r => setTimeout(r, 2000)); }
  }
  if (cfg.seedDemo) await seed();
  app.listen(cfg.port, () => console.log(`RentGuard API listening on :${cfg.port}`));
}
start().catch(e => { console.error(e); process.exit(1); });
