// Small, idempotent schema upgrades for databases created by an older
// version of the app (e.g. your live Neon database). Each statement must be
// safe to run on every start. db/schema.sql already includes all of them for
// fresh databases.
import { query } from './db.js';

const MIGRATIONS = [
  // 2026-12: riders can be deactivated instead of deleted
  'ALTER TABLE riders ADD COLUMN IF NOT EXISTS active BOOLEAN NOT NULL DEFAULT true',
];

export async function migrate() {
  for (const sql of MIGRATIONS) await query(sql);
}
