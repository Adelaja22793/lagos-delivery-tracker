import { Router } from 'express';
import { query } from '../db.js';
import { HttpError } from '../errors.js';
import { findRoute, etaByHour, majorCorridor, getNode } from '../eta/router.js';
import { trafficSnapshot, lagosClock } from '../eta/traffic.js';
import { STATUSES, TRANSITIONS, STATUS_LABELS } from '../services/workflow.js';
import * as deliveries from '../services/deliveries.js';
import * as simulator from '../services/simulator.js';
import * as riders from '../services/riders.js';

export const api = Router();

// Express 5 forwards errors from async handlers to the error middleware.

api.get('/health', (req, res) => res.json({ ok: true }));

api.get('/meta', (req, res) => res.json({ statuses: STATUSES, transitions: TRANSITIONS, labels: STATUS_LABELS }));

api.get('/locations', async (req, res) => {
  const { rows } = await query('SELECT * FROM locations ORDER BY name');
  res.json(rows);
});

api.get('/riders', async (req, res) => {
  res.json(await riders.listRiders());
});

api.post('/riders', async (req, res) => {
  res.status(201).json(await riders.createRider(req.body ?? {}));
});

// Edit details, or { active: false } to deactivate / { active: true } to reactivate.
api.patch('/riders/:id', async (req, res) => {
  res.json(await riders.updateRider(Number(req.params.id), req.body ?? {}));
});

// Live traffic on every corridor. ?at=ISO-date to look at another time.
api.get('/traffic', (req, res) => {
  const at = req.query.at ? new Date(req.query.at) : new Date();
  res.json({ at, lagosHour: lagosClock(at).hour, rain: req.query.rain === 'true', corridors: trafficSnapshot(at, { rain: req.query.rain === 'true' }) });
});

// Price a trip before booking it. Also returns an ETA for every hour of the day.
api.get('/eta', (req, res) => {
  const { origin, destination, vehicle = 'bike' } = req.query;
  if (!getNode(origin) || !getNode(destination)) throw new HttpError(400, 'origin and destination must be location ids');
  if (origin === destination) throw new HttpError(400, 'Origin and destination must differ');
  const departAt = req.query.departAt ? new Date(req.query.departAt) : new Date();
  const opts = { vehicle, rain: req.query.rain === 'true' };
  const route = findRoute(origin, destination, { ...opts, departAt });
  res.json({ ...route, via: majorCorridor(route), byHour: etaByHour(origin, destination, opts, departAt) });
});

api.get('/deliveries', async (req, res) => {
  res.json(await deliveries.listDeliveries({ riderId: req.query.riderId, status: req.query.status }));
});

api.post('/deliveries', async (req, res) => {
  res.status(201).json(await deliveries.createDelivery(req.body ?? {}));
});

api.get('/deliveries/:id', async (req, res) => {
  const d = await deliveries.getDelivery(Number(req.params.id));
  res.json({ ...d, simulating: simulator.isSimulating(d.id) });
});

api.post('/deliveries/:id/status', async (req, res) => {
  const id = Number(req.params.id);
  const { status, riderId, note, lat, lng } = req.body ?? {};
  if (!STATUSES.includes(status)) throw new HttpError(400, `status must be one of ${STATUSES.join(', ')}`);
  if (status === 'delivered' || status === 'cancelled') simulator.stopSimulation(id);
  res.json(await deliveries.changeStatus(id, { status, riderId, note, lat, lng }));
});

api.post('/deliveries/:id/location', async (req, res) => {
  const { lat, lng, riderId } = req.body ?? {};
  res.json(await deliveries.recordLocation(Number(req.params.id), { lat, lng, riderId }));
});

api.post('/deliveries/:id/simulate', async (req, res) => {
  res.json(await simulator.startSimulation(req.params.id, req.body ?? {}));
});

api.delete('/deliveries/:id/simulate', (req, res) => {
  simulator.stopSimulation(req.params.id);
  res.json({ simulating: false });
});

api.get('/deliveries/:id/notifications', async (req, res) => {
  const { rows } = await query(
    `SELECT id, channel, recipient, message, created_at AS "createdAt" FROM notifications WHERE delivery_id = $1 ORDER BY created_at DESC, id DESC`,
    [req.params.id],
  );
  res.json(rows);
});

// Recent outbox across all deliveries, for the dispatcher.
api.get('/notifications', async (req, res) => {
  const { rows } = await query(
    `SELECT n.id, n.delivery_id AS "deliveryId", d.tracking_code AS "trackingCode", n.channel, n.recipient, n.message, n.created_at AS "createdAt"
     FROM notifications n JOIN deliveries d ON d.id = n.delivery_id
     WHERE n.channel = 'sms' ORDER BY n.created_at DESC, n.id DESC LIMIT 50`,
  );
  res.json(rows);
});

// PUBLIC: what the customer's tracking link loads. No phone numbers.
api.get('/track/:code', async (req, res) => {
  res.json(await deliveries.getPublicByCode(req.params.code));
});
