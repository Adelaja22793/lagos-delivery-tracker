import pg from 'pg';
import { config } from './config.js';

// Hosted Postgres (Neon, Supabase, Render…) gives URLs ending in
// ?sslmode=require. pg treats that as verify-full (encrypted AND certificate
// checked) but prints a warning; saying verify-full explicitly keeps the same
// behaviour without the noise.
const connectionString = config.databaseUrl.replace(/sslmode=(require|prefer|verify-ca)\b/, 'sslmode=verify-full');

// A pool keeps a few connections open and hands them out per query.
export const pool = new pg.Pool({
  connectionString,
  // Neon URLs add channel_binding=require (extra protection for the password exchange)
  enableChannelBinding: /channel_binding=require/.test(connectionString),
  max: 5, // free database tiers allow few connections
});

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
