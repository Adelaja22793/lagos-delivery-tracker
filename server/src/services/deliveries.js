// Delivery business logic: create, read, change status, record locations.
// Routes in src/routes/api.js are thin wrappers around these functions.

import crypto from 'node:crypto';
import { query, withTransaction } from '../db.js';
import { HttpError } from '../errors.js';
import { findRoute, remainingMinutes, majorCorridor, getNode } from '../eta/router.js';
import { canTransition, isActive, STATUS_LABELS } from './workflow.js';
import { recordNotifications, dispatchNotifications } from './notifications.js';
import { broadcastDelivery, broadcastLocation, broadcastNotification } from '../realtime.js';

const NEARBY_MINUTES = 5;
const DELAY_ALERT_MINUTES = 10;

// One query shape for "a delivery with its place names and rider".
const SELECT_DELIVERY = `
  SELECT d.*,
         o.name AS origin_name, o.lat AS origin_lat, o.lng AS origin_lng,
         t.name AS destination_name, t.lat AS destination_lat, t.lng AS destination_lng,
         r.name AS rider_name, r.phone AS rider_phone, r.vehicle AS rider_vehicle, r.plate AS rider_plate
  FROM deliveries d
  JOIN locations o ON o.id = d.origin_id
  JOIN locations t ON t.id = d.destination_id
  LEFT JOIN riders r ON r.id = d.rider_id`;

/** Readable, unambiguous code: no 0/O or 1/I. */
export function generateTrackingCode() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = crypto.randomBytes(6);
  return 'LAG-' + Array.from(bytes, (b) => alphabet[b % alphabet.length]).join('');
}

async function fetchRow(clientOrNull, where, params, lock = false) {
  const run = clientOrNull ? (t, p) => clientOrNull.query(t, p) : query;
  // FOR UPDATE OF d locks only the delivery row, so two riders/tabs can't
  // change the same delivery at the same moment.
  const { rows } = await run(`${SELECT_DELIVERY} WHERE ${where}${lock ? ' FOR UPDATE OF d' : ''}`, params);
  return rows[0] ?? null;
}

async function fetchEvents(deliveryId) {
  const { rows } = await query(
    `SELECT status, note, lat, lng, created_at AS "createdAt" FROM delivery_events WHERE delivery_id = $1 ORDER BY created_at, id`,
    [deliveryId],
  );
  return rows;
}

// ---------------------------------------------------------------------------
// Views: what we send to the dispatcher/rider vs. the public tracking page
// ---------------------------------------------------------------------------

function baseView(d) {
  return {
    trackingCode: d.tracking_code,
    status: d.status,
    statusLabel: STATUS_LABELS[d.status],
    packageDescription: d.package_description,
    origin: { id: d.origin_id, name: d.origin_name, lat: d.origin_lat, lng: d.origin_lng },
    destination: { id: d.destination_id, name: d.destination_name, lat: d.destination_lat, lng: d.destination_lng },
    route: { path: d.route.path, legs: d.route.legs, via: majorCorridor(d.route) },
    distanceKm: Number(d.distance_km),
    etaMinutes: d.eta_minutes,
    etaAt: d.eta_at,
    current: d.current_lat != null ? { lat: d.current_lat, lng: d.current_lng, at: d.last_location_at } : null,
    pickedUpAt: d.picked_up_at,
    deliveredAt: d.delivered_at,
    createdAt: d.created_at,
    updatedAt: d.updated_at,
  };
}

export function internalView(d, events) {
  return {
    id: d.id,
    ...baseView(d),
    customer: { name: d.customer_name, phone: d.customer_phone },
    rider: d.rider_id
      ? { id: d.rider_id, name: d.rider_name, phone: d.rider_phone, vehicle: d.rider_vehicle, plate: d.rider_plate }
      : null,
    events,
  };
}

/** Safe for anyone with the link: no phone numbers, first names only. */
export function publicView(d, events) {
  return {
    ...baseView(d),
    customerFirstName: d.customer_name.split(/\s+/)[0],
    rider: d.rider_id ? { firstName: d.rider_name.split(/\s+/)[0], vehicle: d.rider_vehicle } : null,
    events: events.map(({ status, note, createdAt }) => ({ status, note, createdAt })),
  };
}

async function broadcastFull(id) {
  const d = await fetchRow(null, 'd.id = $1', [id]);
  const events = await fetchEvents(id);
  broadcastDelivery(internalView(d, events), publicView(d, events));
  return d;
}

async function afterCommit(notifications, trackingCode) {
  await dispatchNotifications(notifications);
  notifications.forEach((n) => broadcastNotification(n, trackingCode));
}

// ---------------------------------------------------------------------------
// Queries
// ---------------------------------------------------------------------------

export async function listDeliveries({ riderId, status } = {}) {
  const where = [];
  const params = [];
  if (riderId) where.push(`d.rider_id = $${params.push(riderId)}`);
  if (status) where.push(`d.status = $${params.push(status)}`);
  const { rows } = await query(
    `${SELECT_DELIVERY} ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY d.created_at DESC LIMIT 200`,
    params,
  );
  return rows.map((d) => internalView(d, undefined));
}

export async function getDelivery(id) {
  const d = await fetchRow(null, 'd.id = $1', [id]);
  if (!d) throw new HttpError(404, 'Delivery not found');
  return internalView(d, await fetchEvents(d.id));
}

export async function getPublicByCode(code) {
  const d = await fetchRow(null, 'd.tracking_code = $1', [code.toUpperCase()]);
  if (!d) throw new HttpError(404, 'No delivery with that tracking code');
  return publicView(d, await fetchEvents(d.id));
}

export async function getRow(id) {
  return fetchRow(null, 'd.id = $1', [id]);
}

// ---------------------------------------------------------------------------
// Commands
// ---------------------------------------------------------------------------

export async function createDelivery(input, { trackingCode: fixedCode, now = new Date() } = {}) {
  const required = ['customerName', 'customerPhone', 'packageDescription', 'originId', 'destinationId'];
  for (const key of required) {
    if (!input[key] || String(input[key]).trim() === '') throw new HttpError(400, `${key} is required`);
  }
  if (input.originId === input.destinationId) throw new HttpError(400, 'Origin and destination must differ');
  if (!getNode(input.originId) || !getNode(input.destinationId)) throw new HttpError(400, 'Unknown location');

  let vehicle;
  if (input.riderId) {
    const { rows } = await query('SELECT vehicle, active FROM riders WHERE id = $1', [input.riderId]);
    if (!rows[0]) throw new HttpError(400, 'Unknown rider');
    if (!rows[0].active) throw new HttpError(409, 'That rider is deactivated. Reactivate them or pick another rider.');
    vehicle = rows[0].vehicle;
  }

  const route = findRoute(input.originId, input.destinationId, { departAt: now, vehicle });
  const trackingCode = fixedCode ?? generateTrackingCode();

  const { id, notifications } = await withTransaction(async (client) => {
    const { rows } = await client.query(
      `INSERT INTO deliveries (tracking_code, customer_name, customer_phone, package_description,
         origin_id, destination_id, rider_id, route, distance_km, eta_minutes, eta_at, notified_eta_at, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $11, $12, $12) RETURNING id`,
      [trackingCode, input.customerName.trim(), input.customerPhone.trim(), input.packageDescription.trim(),
        input.originId, input.destinationId, input.riderId || null, route, route.distanceKm, route.minutes, route.arriveAt, now],
    );
    const newId = rows[0].id;
    await client.query(
      `INSERT INTO delivery_events (delivery_id, status, note, created_at) VALUES ($1, 'pending', $2, $3)`,
      [newId, `Waiting for pickup at ${getNode(input.originId).name}`, now],
    );
    const d = await fetchRow(client, 'd.id = $1', [newId]);
    return { id: newId, notifications: await recordNotifications(client, 'created', d) };
  });

  await afterCommit(notifications, trackingCode);
  await broadcastFull(id);
  return getDelivery(id);
}

/**
 * Move a delivery to a new status. Enforces the workflow, and when a rider
 * makes the change, checks it is their delivery.
 */
export async function changeStatus(id, { status, riderId, note, lat, lng, now = new Date() }) {
  const result = await withTransaction(async (client) => {
    const d = await fetchRow(client, 'd.id = $1', [id], true);
    if (!d) throw new HttpError(404, 'Delivery not found');
    if (riderId && Number(riderId) !== d.rider_id) throw new HttpError(403, 'This delivery is assigned to another rider');
    if (!canTransition(d.status, status)) {
      throw new HttpError(409, `Cannot go from "${STATUS_LABELS[d.status]}" to "${STATUS_LABELS[status] ?? status}"`);
    }
    if (status === 'picked_up' && !d.rider_id) throw new HttpError(409, 'Assign a rider before pickup');

    // Where is the package now? Use the GPS fix if we got one, otherwise the
    // obvious place for this step.
    let pos = lat != null && lng != null ? { lat: Number(lat), lng: Number(lng) } : null;
    if (!pos && status === 'picked_up') pos = { lat: d.origin_lat, lng: d.origin_lng };
    if (!pos && status === 'delivered') pos = { lat: d.destination_lat, lng: d.destination_lng };
    if (!pos && d.current_lat != null) pos = { lat: d.current_lat, lng: d.current_lng };

    let etaMinutes = d.eta_minutes;
    if (status === 'delivered' || status === 'cancelled') etaMinutes = status === 'delivered' ? 0 : null;
    else if (pos) etaMinutes = Math.round(remainingMinutes(d.route, pos, now, { vehicle: d.rider_vehicle }));
    const etaAt = etaMinutes == null ? null : new Date(now.getTime() + etaMinutes * 60_000);

    await client.query(
      `UPDATE deliveries SET status = $2, current_lat = $3, current_lng = $4,
         last_location_at = CASE WHEN $3::float8 IS NULL THEN last_location_at ELSE $5 END,
         eta_minutes = $6, eta_at = $7, notified_eta_at = $7, updated_at = $5,
         picked_up_at = CASE WHEN $2 = 'picked_up' THEN $5 ELSE picked_up_at END,
         delivered_at = CASE WHEN $2 = 'delivered' THEN $5 ELSE delivered_at END
       WHERE id = $1`,
      [id, status, pos?.lat ?? null, pos?.lng ?? null, now, etaMinutes, etaAt],
    );
    await client.query(
      `INSERT INTO delivery_events (delivery_id, status, note, lat, lng, created_at) VALUES ($1, $2, $3, $4, $5, $6)`,
      [id, status, note ?? defaultNote(status, d), pos?.lat ?? null, pos?.lng ?? null, now],
    );
    if (pos && d.rider_id) {
      await client.query('UPDATE riders SET current_lat = $2, current_lng = $3 WHERE id = $1', [d.rider_id, pos.lat, pos.lng]);
    }

    const updated = await fetchRow(client, 'd.id = $1', [id]);
    updated.via = majorCorridor(updated.route);
    const notifications = await recordNotifications(client, status, updated);
    return { notifications, trackingCode: d.tracking_code };
  });

  await afterCommit(result.notifications, result.trackingCode);
  await broadcastFull(id);
  return getDelivery(id);
}

function defaultNote(status, d) {
  return {
    picked_up: `Picked up at ${d.origin_name}`,
    in_transit: `Rider is on the way to ${d.destination_name}`,
    delivered: `Delivered at ${d.destination_name}`,
    cancelled: 'Cancelled by dispatch',
  }[status];
}

/**
 * Record a GPS ping from the rider (or the simulator), recompute the ETA
 * and push it to everyone watching. Also fires "nearby" and "delayed" alerts.
 */
export async function recordLocation(id, { lat, lng, riderId, now = new Date() }) {
  if (!Number.isFinite(Number(lat)) || !Number.isFinite(Number(lng))) throw new HttpError(400, 'lat and lng are required numbers');
  const pos = { lat: Number(lat), lng: Number(lng) };

  const result = await withTransaction(async (client) => {
    const d = await fetchRow(client, 'd.id = $1', [id], true);
    if (!d) throw new HttpError(404, 'Delivery not found');
    if (riderId && Number(riderId) !== d.rider_id) throw new HttpError(403, 'This delivery is assigned to another rider');
    if (d.status !== 'picked_up' && d.status !== 'in_transit') {
      throw new HttpError(409, 'Location updates are only accepted while the package is with the rider');
    }
    const etaMinutes = Math.round(remainingMinutes(d.route, pos, now, { vehicle: d.rider_vehicle }));
    const etaAt = new Date(now.getTime() + etaMinutes * 60_000);

    const { rows } = await client.query(
      `UPDATE deliveries SET current_lat = $2, current_lng = $3, last_location_at = $4, eta_minutes = $5, eta_at = $6, updated_at = $4
       WHERE id = $1 RETURNING *`,
      [id, pos.lat, pos.lng, now, etaMinutes, etaAt],
    );
    await client.query('UPDATE riders SET current_lat = $2, current_lng = $3 WHERE id = $1', [d.rider_id, pos.lat, pos.lng]);

    const notifications = [];
    const view = { ...d, ...rows[0] };
    if (d.status === 'in_transit' && !d.near_notified && etaMinutes <= NEARBY_MINUTES) {
      await client.query('UPDATE deliveries SET near_notified = true WHERE id = $1', [id]);
      notifications.push(...(await recordNotifications(client, 'nearby', view)));
    } else if (d.notified_eta_at && etaAt - new Date(d.notified_eta_at) >= DELAY_ALERT_MINUTES * 60_000) {
      await client.query('UPDATE deliveries SET notified_eta_at = $2 WHERE id = $1', [id, etaAt]);
      notifications.push(...(await recordNotifications(client, 'delayed', view)));
    }
    return { row: rows[0], notifications };
  });

  await afterCommit(result.notifications, result.row.tracking_code);
  broadcastLocation(result.row);
  return { etaMinutes: result.row.eta_minutes, etaAt: result.row.eta_at };
}

/**
 * Traffic changes through the day even if nobody moves. Every minute we
 * re-price ETAs for active deliveries and push any that changed.
 */
export async function refreshActiveEtas(now = new Date()) {
  const { rows } = await query(`${SELECT_DELIVERY} WHERE d.status IN ('pending', 'picked_up', 'in_transit')`);
  for (const d of rows) {
    let minutes;
    if (d.status === 'pending' || d.current_lat == null) {
      minutes = findRoute(d.origin_id, d.destination_id, { departAt: now, vehicle: d.rider_vehicle }).minutes;
    } else {
      minutes = Math.round(remainingMinutes(d.route, { lat: d.current_lat, lng: d.current_lng }, now, { vehicle: d.rider_vehicle }));
    }
    const etaAt = new Date(now.getTime() + minutes * 60_000);
    const drift = Math.abs(etaAt - new Date(d.eta_at ?? 0));
    if (minutes !== d.eta_minutes || drift > 60_000) {
      const { rows: updated } = await query(
        'UPDATE deliveries SET eta_minutes = $2, eta_at = $3 WHERE id = $1 RETURNING *',
        [d.id, minutes, etaAt],
      );
      broadcastLocation(updated[0]);
    }
  }
}

export { isActive };
