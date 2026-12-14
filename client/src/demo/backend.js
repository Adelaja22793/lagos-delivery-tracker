// Browser-only "backend" for the GitHub Pages demo (VITE_DEMO=true).
//
// GitHub Pages can only host static files, so there is no Node server or
// PostgreSQL there. This file plays the server's part inside the browser:
//   - data lives in localStorage instead of PostgreSQL
//   - "Socket.IO" events go through a BroadcastChannel, so a tracking page in
//     another tab still updates live
//   - routing, ETAs, traffic and the status workflow use the SAME modules as
//     the real server (imported from ../../../server/src), so the numbers match.
//
// The real app is in server/. Read that to learn the backend; this file only
// exists so the demo works without one.

import { AREAS, SEED_RIDERS, CORRIDORS } from '../../../server/src/data/lagos.js';
import { findRoute, etaByHour, majorCorridor, remainingMinutes, locateOnRoute, advanceAlongRoute, getNode } from '../../../server/src/eta/router.js';
import { trafficSnapshot, lagosClock, congestionMultiplier } from '../../../server/src/eta/traffic.js';
import { canTransition, STATUSES, TRANSITIONS, STATUS_LABELS } from '../../../server/src/services/workflow.js';
import { composeMessage } from '../../../server/src/services/notifications.js';
import { validateRider } from '../../../server/src/services/riderRules.js';

const STORAGE_KEY = 'lagos-tracker-demo-v1';
const NEARBY_MINUTES = 5;
const DELAY_ALERT_MINUTES = 10;

class ApiError extends Error {}
const fail = (msg) => { throw new ApiError(msg); };

// ---------------------------------------------------------------------------
// Fake socket: same shape as the socket.io-client object the app uses
// ---------------------------------------------------------------------------

const listeners = new Map(); // event -> Set(fn)
const joined = new Set();
const channel = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('lagos-tracker-demo') : null;

function deliverLocally(rooms, event, payload) {
  if (!rooms.some((r) => joined.has(r))) return;
  listeners.get(event)?.forEach((fn) => fn(payload));
}

function emit(rooms, event, payload) {
  rooms = [].concat(rooms);
  deliverLocally(rooms, event, payload);
  channel?.postMessage({ rooms, event, payload });
}

channel?.addEventListener('message', ({ data }) => deliverLocally(data.rooms, data.event, data.payload));

export const demoSocket = {
  connected: true,
  on(event, fn) {
    if (!listeners.has(event)) listeners.set(event, new Set());
    listeners.get(event).add(fn);
    if (event === 'connect') setTimeout(fn, 0);
  },
  off(event, fn) { listeners.get(event)?.delete(fn); },
  emit(type, room) {
    if (type === 'join') joined.add(room);
    if (type === 'leave') joined.delete(room);
  },
};

// ---------------------------------------------------------------------------
// Storage
// ---------------------------------------------------------------------------

let db;

function save() { localStorage.setItem(STORAGE_KEY, JSON.stringify(db)); }

function load() {
  const raw = localStorage.getItem(STORAGE_KEY);
  if (raw) { db = JSON.parse(raw); return; }
  seed();
}

export function resetDemo() {
  localStorage.removeItem(STORAGE_KEY);
  Object.keys(simulations).forEach(stopSimulation);
  seed();
  location.reload();
}

const nowIso = (d = new Date()) => d.toISOString();
const trackingUrl = (code) => `${location.origin}${import.meta.env.BASE_URL}track/${code}`;

function generateTrackingCode() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = crypto.getRandomValues(new Uint8Array(6));
  return 'LAG-' + Array.from(bytes, (b) => alphabet[b % alphabet.length]).join('');
}

// ---------------------------------------------------------------------------
// Views (same shapes as server/src/services/deliveries.js)
// ---------------------------------------------------------------------------

const find = (id) => db.deliveries.find((d) => d.id === Number(id)) ?? fail('Delivery not found');
const riderOf = (d) => db.riders.find((r) => r.id === d.riderId) ?? null;
const eventsOf = (d) => db.events.filter((e) => e.deliveryId === d.id);

function internalView(d, withEvents = true) {
  const r = riderOf(d);
  return {
    id: d.id,
    trackingCode: d.trackingCode,
    status: d.status,
    statusLabel: STATUS_LABELS[d.status],
    packageDescription: d.packageDescription,
    origin: d.origin,
    destination: d.destination,
    route: { path: d.route.path, legs: d.route.legs, via: majorCorridor(d.route) },
    distanceKm: d.route.distanceKm,
    etaMinutes: d.etaMinutes,
    etaAt: d.etaAt,
    current: d.current,
    pickedUpAt: d.pickedUpAt,
    deliveredAt: d.deliveredAt,
    createdAt: d.createdAt,
    updatedAt: d.updatedAt,
    customer: { name: d.customerName, phone: d.customerPhone },
    rider: r ? { id: r.id, name: r.name, phone: r.phone, vehicle: r.vehicle, plate: r.plate } : null,
    events: withEvents ? eventsOf(d) : undefined,
  };
}

function publicView(d) {
  const v = internalView(d);
  delete v.id;
  delete v.customer;
  return {
    ...v,
    customerFirstName: d.customerName.split(/\s+/)[0],
    rider: v.rider ? { firstName: v.rider.name.split(/\s+/)[0], vehicle: v.rider.vehicle } : null,
    events: v.events.map(({ status, note, createdAt }) => ({ status, note, createdAt })),
  };
}

function broadcastFull(d) {
  const rooms = ['dispatch'];
  if (d.riderId) rooms.push(`rider:${d.riderId}`);
  emit(rooms, 'delivery:update', internalView(d));
  emit(`track:${d.trackingCode}`, 'delivery:update', publicView(d));
}

function broadcastLocation(d) {
  const payload = { id: d.id, trackingCode: d.trackingCode, lat: d.current?.lat ?? null, lng: d.current?.lng ?? null, etaMinutes: d.etaMinutes, etaAt: d.etaAt, lastLocationAt: d.current?.at };
  const rooms = ['dispatch', `track:${d.trackingCode}`];
  if (d.riderId) rooms.push(`rider:${d.riderId}`);
  emit(rooms, 'delivery:location', payload);
}

function notify(kind, d, at = new Date()) {
  const r = riderOf(d);
  // composeMessage expects the server's snake_case row
  const row = {
    customer_name: d.customerName, package_description: d.packageDescription, origin_name: d.origin.name,
    destination_name: d.destination.name, tracking_code: d.trackingCode, rider_name: r?.name,
    eta_at: d.etaAt, eta_minutes: d.etaMinutes, delivered_at: d.deliveredAt, via: majorCorridor(d.route),
  };
  const message = composeMessage(kind, row, { trackingUrl: trackingUrl(d.trackingCode) });
  for (const channelName of ['sms', 'in_app']) {
    const n = { id: ++db.seq.notification, deliveryId: d.id, trackingCode: d.trackingCode, channel: channelName,
      recipient: channelName === 'sms' ? d.customerPhone : `track:${d.trackingCode}`, message, createdAt: nowIso(at), kind };
    db.notifications.push(n);
    emit(channelName === 'sms' ? 'dispatch' : ['dispatch', `track:${d.trackingCode}`], 'notification', n);
  }
}

// ---------------------------------------------------------------------------
// Commands (mirror server/src/services/deliveries.js)
// ---------------------------------------------------------------------------

function createDelivery(input, { trackingCode, now = new Date() } = {}) {
  for (const key of ['customerName', 'customerPhone', 'packageDescription', 'originId', 'destinationId']) {
    if (!input[key] || String(input[key]).trim() === '') fail(`${key} is required`);
  }
  if (input.originId === input.destinationId) fail('Origin and destination must differ');
  const rider = input.riderId ? db.riders.find((r) => r.id === Number(input.riderId)) ?? fail('Unknown rider') : null;
  if (rider && rider.active === false) fail('That rider is deactivated. Reactivate them or pick another rider.');
  const route = findRoute(input.originId, input.destinationId, { departAt: now, vehicle: rider?.vehicle });
  const place = (id) => { const n = getNode(id); return { id, name: n.name, lat: n.lat, lng: n.lng }; };
  const d = {
    id: ++db.seq.delivery,
    trackingCode: trackingCode ?? generateTrackingCode(),
    customerName: input.customerName.trim(), customerPhone: input.customerPhone.trim(),
    packageDescription: input.packageDescription.trim(),
    origin: place(input.originId), destination: place(input.destinationId),
    riderId: rider?.id ?? null, status: 'pending', route,
    etaMinutes: route.minutes, etaAt: route.arriveAt, notifiedEtaAt: route.arriveAt, nearNotified: false,
    current: null, pickedUpAt: null, deliveredAt: null, createdAt: nowIso(now), updatedAt: nowIso(now),
  };
  db.deliveries.unshift(d);
  addEvent(d, 'pending', `Waiting for pickup at ${d.origin.name}`, null, now);
  notify('created', d, now);
  return d;
}

function addEvent(d, status, note, pos, at) {
  db.events.push({ id: ++db.seq.event, deliveryId: d.id, status, note, lat: pos?.lat ?? null, lng: pos?.lng ?? null, createdAt: nowIso(at) });
}

function changeStatus(id, { status, riderId, note, lat, lng, now = new Date() }) {
  const d = find(id);
  if (riderId && Number(riderId) !== d.riderId) fail('This delivery is assigned to another rider');
  if (!canTransition(d.status, status)) fail(`Cannot go from "${STATUS_LABELS[d.status]}" to "${STATUS_LABELS[status] ?? status}"`);
  if (status === 'picked_up' && !d.riderId) fail('Assign a rider before pickup');

  let pos = lat != null && lng != null ? { lat: Number(lat), lng: Number(lng) } : null;
  if (!pos && status === 'picked_up') pos = d.origin;
  if (!pos && status === 'delivered') pos = d.destination;
  if (!pos && d.current) pos = d.current;

  const vehicle = riderOf(d)?.vehicle;
  if (status === 'delivered') d.etaMinutes = 0;
  else if (status === 'cancelled') d.etaMinutes = null;
  else if (pos) d.etaMinutes = Math.round(remainingMinutes(d.route, pos, now, { vehicle }));
  d.etaAt = d.etaMinutes == null ? null : nowIso(new Date(now.getTime() + d.etaMinutes * 60_000));
  d.notifiedEtaAt = d.etaAt;
  d.status = status;
  d.updatedAt = nowIso(now);
  if (pos) d.current = { lat: pos.lat, lng: pos.lng, at: nowIso(now) };
  if (status === 'picked_up') d.pickedUpAt = nowIso(now);
  if (status === 'delivered') d.deliveredAt = nowIso(now);
  if (status === 'delivered' || status === 'cancelled') stopSimulation(d.id);

  addEvent(d, status, note ?? {
    picked_up: `Picked up at ${d.origin.name}`, in_transit: `Rider is on the way to ${d.destination.name}`,
    delivered: `Delivered at ${d.destination.name}`, cancelled: 'Cancelled by dispatch',
  }[status], pos, now);
  notify(status, d, now);
  broadcastFull(d);
  return d;
}

function recordLocation(id, { lat, lng, riderId, now = new Date() }) {
  const d = find(id);
  if (riderId && Number(riderId) !== d.riderId) fail('This delivery is assigned to another rider');
  if (d.status !== 'picked_up' && d.status !== 'in_transit') fail('Location updates are only accepted while the package is with the rider');
  const pos = { lat: Number(lat), lng: Number(lng) };
  d.etaMinutes = Math.round(remainingMinutes(d.route, pos, now, { vehicle: riderOf(d)?.vehicle }));
  d.etaAt = nowIso(new Date(now.getTime() + d.etaMinutes * 60_000));
  d.current = { ...pos, at: nowIso(now) };
  d.updatedAt = nowIso(now);
  if (d.status === 'in_transit' && !d.nearNotified && d.etaMinutes <= NEARBY_MINUTES) {
    d.nearNotified = true;
    notify('nearby', d, now);
  } else if (d.notifiedEtaAt && new Date(d.etaAt) - new Date(d.notifiedEtaAt) >= DELAY_ALERT_MINUTES * 60_000) {
    d.notifiedEtaAt = d.etaAt;
    notify('delayed', d, now);
  }
  broadcastLocation(d);
  return { etaMinutes: d.etaMinutes, etaAt: d.etaAt };
}

// ---------------------------------------------------------------------------
// Simulator (mirror server/src/services/simulator.js), runs in this tab
// ---------------------------------------------------------------------------

const simulations = {};

function stopSimulation(id) {
  clearInterval(simulations[id]);
  delete simulations[id];
}

function startSimulation(id, { speedup = 30 } = {}) {
  let d = find(id);
  if (!d.riderId) fail('Assign a rider first');
  if (d.status === 'pending') changeStatus(id, { status: 'picked_up', note: 'Picked up (simulated)' });
  if (d.status === 'picked_up') changeStatus(id, { status: 'in_transit' });
  if (d.status !== 'in_transit') fail(`Cannot simulate a delivery that is ${d.status}`);
  save();
  stopSimulation(d.id);
  let position = d.current ? locateOnRoute(d.route, d.current) : { legIndex: 0, fraction: 0 };
  const vehicle = riderOf(d)?.vehicle;
  speedup = Math.min(600, Math.max(1, Number(speedup) || 30));

  simulations[d.id] = setInterval(() => {
    try {
      load();
      d = find(id);
      if (d.status !== 'in_transit') return stopSimulation(d.id);
      const leg = d.route.legs[position.legIndex];
      const kmh = CORRIDORS[leg.corridor].freeFlowKmh / congestionMultiplier(leg.corridor, leg.direction, new Date(), { vehicle });
      position = advanceAlongRoute(d.route, position, (kmh * speedup) / 3600);
      recordLocation(d.id, { lat: position.lat, lng: position.lng });
      if (position.finished) {
        stopSimulation(d.id);
        changeStatus(d.id, { status: 'delivered', note: 'Delivered (simulated)' });
      }
      save();
    } catch (err) {
      console.warn('[demo simulator]', err.message);
      stopSimulation(id);
    }
  }, 1000);
  return { simulating: true, speedup };
}

// Re-price ETAs every minute, like the server's refreshActiveEtas job.
// Started on the first API call, so nothing runs in the non-demo build.
let refreshTimer = null;
const startEtaRefresh = () => refreshTimer ??= setInterval(() => {
  load();
  const now = new Date();
  for (const d of db.deliveries) {
    if (!['pending', 'picked_up', 'in_transit'].includes(d.status)) continue;
    const vehicle = riderOf(d)?.vehicle;
    d.etaMinutes = d.status === 'pending' || !d.current
      ? findRoute(d.origin.id, d.destination.id, { departAt: now, vehicle }).minutes
      : Math.round(remainingMinutes(d.route, d.current, now, { vehicle }));
    d.etaAt = nowIso(new Date(now.getTime() + d.etaMinutes * 60_000));
    broadcastLocation(d);
  }
  save();
}, 60_000);

// ---------------------------------------------------------------------------
// Seed (mirror server/src/setup.js)
// ---------------------------------------------------------------------------

function seed() {
  db = { seq: { delivery: 0, event: 0, notification: 0 }, riders: [], deliveries: [], events: [], notifications: [] };
  db.riders = SEED_RIDERS.map((r, i) => ({ id: i + 1, ...r, active: true }));
  const ago = (m) => new Date(Date.now() - m * 60_000);

  createDelivery({ customerName: 'Adaeze Nwosu', customerPhone: '+2348051112233', packageDescription: 'Laptop charger from Computer Village', originId: 'ikeja', destinationId: 'victoria_island', riderId: 1 }, { now: ago(5) });

  const t = createDelivery({ customerName: 'Kelechi Eze', customerPhone: '+2348062223344', packageDescription: 'Jollof rice party pack (2 coolers)', originId: 'yaba', destinationId: 'lekki', riderId: 2 }, { trackingCode: 'LAG-DEMO42', now: ago(35) });
  changeStatus(t.id, { status: 'picked_up', now: ago(25) });
  changeStatus(t.id, { status: 'in_transit', now: ago(24) });
  const pos = advanceAlongRoute(t.route, { legIndex: 0, fraction: 0 }, t.route.distanceKm * 0.4);
  recordLocation(t.id, { lat: pos.lat, lng: pos.lng, now: ago(12) });

  const v = createDelivery({ customerName: 'Bola Hassan', customerPhone: '+2348073334455', packageDescription: 'Carton of spare parts (cleared at port)', originId: 'apapa', destinationId: 'festac', riderId: 3 }, { now: ago(15) });
  changeStatus(v.id, { status: 'picked_up', now: ago(2) });

  const done = createDelivery({ customerName: 'Ngozi Okafor', customerPhone: '+2348084445566', packageDescription: 'Ankara fabric, 6 yards', originId: 'surulere', destinationId: 'ikoyi', riderId: 4 }, { now: ago(26 * 60) });
  changeStatus(done.id, { status: 'picked_up', now: ago(25.5 * 60) });
  changeStatus(done.id, { status: 'in_transit', now: ago(25.4 * 60) });
  changeStatus(done.id, { status: 'delivered', now: ago(24.6 * 60) });
  save();
}

// ---------------------------------------------------------------------------
// Riders (mirror server/src/services/riders.js)
// ---------------------------------------------------------------------------

const ACTIVE = ['pending', 'picked_up', 'in_transit'];

function listRiders() {
  return db.riders.map((r) => ({
    ...r,
    active: r.active !== false,
    active_jobs: db.deliveries.filter((d) => d.riderId === r.id && ACTIVE.includes(d.status)).length,
    completed_jobs: db.deliveries.filter((d) => d.riderId === r.id && d.status === 'delivered').length,
  })).sort((a, b) => (b.active - a.active) || a.name.localeCompare(b.name));
}

function cleanRider(input, opts) {
  try { return validateRider(input, opts); } catch (err) { return fail(err.message); }
}

function assertPhoneFree(phone, exceptId) {
  const other = db.riders.find((r) => r.phone === phone && r.id !== exceptId);
  if (other) fail(`${other.name} already uses that phone number`);
}

function createRider(input) {
  const r = cleanRider(input);
  assertPhoneFree(r.phone);
  const id = Math.max(0, ...db.riders.map((x) => x.id)) + 1;
  db.riders.push({ id, ...r, active: true });
  emit(['dispatch', 'riders'], 'riders:changed', null);
  return listRiders().find((x) => x.id === id);
}

function updateRider(id, input) {
  id = Number(id);
  const changes = cleanRider(input, { partial: true });
  if (!Object.keys(changes).length) fail('Nothing to update');
  const rider = db.riders.find((r) => r.id === id) ?? fail('Rider not found');
  if (changes.phone) assertPhoneFree(changes.phone, id);
  if (changes.active === false) {
    const n = db.deliveries.filter((d) => d.riderId === id && ACTIVE.includes(d.status)).length;
    if (n > 0) fail(`This rider still has ${n} active deliver${n === 1 ? 'y' : 'ies'}. Finish or cancel them first.`);
  }
  Object.assign(rider, changes);
  emit(['dispatch', 'riders'], 'riders:changed', null);
  return listRiders().find((x) => x.id === id);
}

// ---------------------------------------------------------------------------
// The "REST API"
// ---------------------------------------------------------------------------

export async function handle(method, fullPath, body = {}) {
  await new Promise((r) => setTimeout(r, 60)); // feel like a network call
  startEtaRefresh();
  load();
  const [path, qs = ''] = fullPath.split('?');
  const q = Object.fromEntries(new URLSearchParams(qs));
  const parts = path.split('/').filter(Boolean);
  const route = `${method} /${parts.map((p, i) => (i === 1 && /^\d+$/.test(p) ? ':id' : i === 1 && parts[0] === 'track' ? ':code' : p)).join('/')}`;
  const id = parts[1];

  switch (route) {
      case 'GET /health': return { ok: true, demo: true };
      case 'GET /meta': return { statuses: STATUSES, transitions: TRANSITIONS, labels: STATUS_LABELS };
      case 'GET /locations': return [...AREAS].sort((a, b) => a.name.localeCompare(b.name));
      case 'GET /riders': return listRiders();
      case 'POST /riders': { const r = createRider(body); save(); return r; }
      case 'PATCH /riders/:id': { const r = updateRider(id, body); save(); return r; }
      case 'GET /traffic': {
        const at = q.at ? new Date(q.at) : new Date();
        return { at, lagosHour: lagosClock(at).hour, rain: q.rain === 'true', corridors: trafficSnapshot(at, { rain: q.rain === 'true' }) };
      }
      case 'GET /eta': {
        if (!getNode(q.origin) || !getNode(q.destination)) fail('origin and destination must be location ids');
        const opts = { vehicle: q.vehicle ?? 'bike', rain: q.rain === 'true' };
        const departAt = q.departAt ? new Date(q.departAt) : new Date();
        const r = findRoute(q.origin, q.destination, { ...opts, departAt });
        return { ...r, via: majorCorridor(r), byHour: etaByHour(q.origin, q.destination, opts, departAt) };
      }
      case 'GET /deliveries':
        return db.deliveries.filter((d) => (!q.riderId || d.riderId === Number(q.riderId)) && (!q.status || d.status === q.status)).map((d) => internalView(d, false));
      case 'POST /deliveries': {
        const d = createDelivery(body);
        broadcastFull(d);
        save();
        return internalView(d);
      }
      case 'GET /deliveries/:id': return { ...internalView(find(id)), simulating: Boolean(simulations[id]) };
      case 'POST /deliveries/:id/status': {
        if (!STATUSES.includes(body.status)) fail(`status must be one of ${STATUSES.join(', ')}`);
        const d = changeStatus(id, body);
        save();
        return internalView(d);
      }
      case 'POST /deliveries/:id/location': { const r = recordLocation(id, body); save(); return r; }
      case 'POST /deliveries/:id/simulate': return startSimulation(id, body);
      case 'DELETE /deliveries/:id/simulate': stopSimulation(Number(id)); return { simulating: false };
      case 'GET /notifications':
        return db.notifications.filter((n) => n.channel === 'sms').slice(-50).reverse();
      case 'GET /track/:code': {
        const d = db.deliveries.find((x) => x.trackingCode === id.toUpperCase()) ?? fail('No delivery with that tracking code');
        return publicView(d);
      }
      default: fail(`Not found: ${method} ${path}`);
  }
}
