// Rider management: list, add, edit, deactivate/reactivate.
// We never delete riders: past deliveries point at them, so a rider who
// leaves is marked inactive instead and simply stops appearing for new jobs.

import { query } from '../db.js';
import { HttpError } from '../errors.js';
import { validateRider } from './riderRules.js';
import { broadcastRidersChanged } from '../realtime.js';

const ACTIVE_STATUSES = "('pending','picked_up','in_transit')";

export async function listRiders() {
  const { rows } = await query(
    `SELECT r.*, COUNT(d.id) FILTER (WHERE d.status IN ${ACTIVE_STATUSES})::int AS active_jobs,
            COUNT(d.id) FILTER (WHERE d.status = 'delivered')::int AS completed_jobs
     FROM riders r LEFT JOIN deliveries d ON d.rider_id = r.id
     GROUP BY r.id ORDER BY r.active DESC, r.name`,
  );
  return rows;
}

function clean(input, opts) {
  try {
    return validateRider(input, opts);
  } catch (err) {
    throw new HttpError(400, err.message);
  }
}

async function assertPhoneFree(phone, exceptId = null) {
  const { rows } = await query('SELECT name FROM riders WHERE phone = $1 AND id IS DISTINCT FROM $2', [phone, exceptId]);
  if (rows[0]) throw new HttpError(409, `${rows[0].name} already uses that phone number`);
}

export async function createRider(input) {
  const r = clean(input);
  await assertPhoneFree(r.phone);
  const { rows } = await query(
    'INSERT INTO riders (name, phone, vehicle, plate) VALUES ($1, $2, $3, $4) RETURNING id',
    [r.name, r.phone, r.vehicle, r.plate],
  );
  broadcastRidersChanged();
  return (await listRiders()).find((x) => x.id === rows[0].id);
}

export async function updateRider(id, input) {
  const changes = clean(input, { partial: true });
  if (!Object.keys(changes).length) throw new HttpError(400, 'Nothing to update');

  const existing = await query('SELECT id FROM riders WHERE id = $1', [id]);
  if (!existing.rows[0]) throw new HttpError(404, 'Rider not found');
  if (changes.phone) await assertPhoneFree(changes.phone, id);

  if (changes.active === false) {
    const { rows } = await query(
      `SELECT COUNT(*)::int AS n FROM deliveries WHERE rider_id = $1 AND status IN ${ACTIVE_STATUSES}`,
      [id],
    );
    if (rows[0].n > 0) {
      throw new HttpError(409, `This rider still has ${rows[0].n} active deliver${rows[0].n === 1 ? 'y' : 'ies'}. Finish or cancel them first.`);
    }
  }

  // Build "SET name = $2, phone = $3 ..." from only the fields that changed.
  // Keys come from validateRider, never straight from the request.
  const keys = Object.keys(changes);
  const sets = keys.map((k, i) => `${k} = $${i + 2}`).join(', ');
  await query(`UPDATE riders SET ${sets} WHERE id = $1`, [id, ...keys.map((k) => changes[k])]);
  broadcastRidersChanged();
  return (await listRiders()).find((x) => x.id === id);
}
