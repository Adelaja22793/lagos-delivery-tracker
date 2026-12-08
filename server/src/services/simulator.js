// Drive simulator: moves a rider along the delivery route so you can watch
// the tracking page update without riding through Lagos yourself.
//
// Speed comes from the same traffic model as the ETA, so a bike crawls on
// the Third Mainland Bridge at 7:30 a.m. and flies across at midnight.
// `speedup` compresses time: at 30x, one real second = 30 seconds of riding.

import { HttpError } from '../errors.js';
import { CORRIDORS } from '../data/lagos.js';
import { congestionMultiplier } from '../eta/traffic.js';
import { locateOnRoute, advanceAlongRoute } from '../eta/router.js';
import { getRow, recordLocation, changeStatus } from './deliveries.js';

const TICK_MS = 1000;
const running = new Map(); // deliveryId -> { timer, speedup }

export function isSimulating(id) {
  return running.has(Number(id));
}

export function stopSimulation(id) {
  const sim = running.get(Number(id));
  if (sim) clearInterval(sim.timer);
  running.delete(Number(id));
}

export async function startSimulation(id, { speedup = 30, autoDeliver = true } = {}) {
  id = Number(id);
  speedup = Math.min(600, Math.max(1, Number(speedup) || 30));
  let d = await getRow(id);
  if (!d) throw new HttpError(404, 'Delivery not found');
  if (!d.rider_id) throw new HttpError(409, 'Assign a rider first');
  if (d.status === 'pending') await changeStatus(id, { status: 'picked_up', note: 'Picked up (simulated)' });
  d = await getRow(id);
  if (d.status === 'picked_up') await changeStatus(id, { status: 'in_transit' });
  d = await getRow(id);
  if (d.status !== 'in_transit') throw new HttpError(409, `Cannot simulate a delivery that is ${d.status}`);

  stopSimulation(id);
  const route = d.route;
  let position = d.current_lat != null
    ? locateOnRoute(route, { lat: d.current_lat, lng: d.current_lng })
    : { legIndex: 0, fraction: 0 };

  const tick = async () => {
    try {
      const leg = route.legs[position.legIndex];
      const multiplier = congestionMultiplier(leg.corridor, leg.direction, new Date(), { vehicle: d.rider_vehicle });
      const kmh = CORRIDORS[leg.corridor].freeFlowKmh / multiplier;
      const km = (kmh * (TICK_MS / 1000) * speedup) / 3600;
      position = advanceAlongRoute(route, position, km);

      await recordLocation(id, { lat: position.lat, lng: position.lng });
      if (position.finished) {
        stopSimulation(id);
        if (autoDeliver) await changeStatus(id, { status: 'delivered', note: 'Delivered (simulated)' });
      }
    } catch (err) {
      // e.g. someone marked it delivered or cancelled mid-drive
      console.warn(`[simulator] stopping delivery ${id}: ${err.message}`);
      stopSimulation(id);
    }
  };

  running.set(id, { timer: setInterval(tick, TICK_MS), speedup });
  return { simulating: true, speedup };
}

export function stopAll() {
  for (const id of running.keys()) stopSimulation(id);
}
