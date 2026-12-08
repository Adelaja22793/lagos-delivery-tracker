import pg from 'pg';
import { config } from './config.js';

// A pool keeps a few connections open and hands them out per query.
export const pool = new pg.Pool({ connectionString: config.databaseUrl });

export const query = (text, params) => pool.query(text, params);

/**
 * Run `fn(client)` inside a transaction. If fn throws, everything it did is
 * rolled back. Used for status changes so the delivery row, its event and its
 * notifications are written together or not at all.
 */
export async function withTransaction(fn) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}
