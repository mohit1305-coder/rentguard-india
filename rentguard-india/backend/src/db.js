import pg from 'pg';
import { cfg } from './config.js';

pg.types.setTypeParser(1700, v => parseFloat(v)); // numeric -> number (amounts are INR, 2dp)
export const pool = new pg.Pool({
  connectionString: cfg.databaseUrl,
  ssl: cfg.dbSsl ? { rejectUnauthorized: false } : undefined,
  max: 10,
});
export const q = (text, params) => pool.query(text, params);

export async function tx(fn) {
  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    const r = await fn(c);
    await c.query('COMMIT');
    return r;
  } catch (e) {
    await c.query('ROLLBACK');
    throw e;
  } finally {
    c.release();
  }
}
