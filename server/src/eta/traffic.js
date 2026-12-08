// Time-of-day traffic model for Lagos.
//
// The idea: every road belongs to a corridor (Third Mainland Bridge,
// Lekki-Epe Expressway, ...). A corridor has a free-flow speed (what you
// get at 3 a.m.) and a congestion multiplier that changes through the day:
//
//   multiplier = base
//              + am     * bump(hour, 7:30, width 1.3h)
//              + midday * bump(hour, 13:00, width 2h)
//              + pm     * bump(hour, 18:00, width 1.6h)
//
// "bump" is a smooth bell curve, so traffic builds up and eases off instead
// of jumping at fixed hours. The am/midday/pm amounts depend on direction:
// going TO the Island in the morning is the painful direction, coming back
// in the evening is the painful direction.
//
// Travel time on a road = distance / freeFlowSpeed * multiplier.

import { CORRIDORS } from '../data/lagos.js';

const LAGOS_UTC_OFFSET_HOURS = 1; // West Africa Time, no daylight saving

/** Hour of day in Lagos as a decimal (e.g. 17.5 = 5:30 p.m.) and the weekday (0 = Sunday). */
export function lagosClock(date = new Date()) {
  const shifted = new Date(date.getTime() + LAGOS_UTC_OFFSET_HOURS * 3600_000);
  return {
    hour: shifted.getUTCHours() + shifted.getUTCMinutes() / 60,
    weekday: shifted.getUTCDay(),
  };
}

function bump(hour, center, width) {
  // Wrap around midnight so 23:30 and 00:30 are an hour apart, not 23.
  let d = Math.abs(hour - center);
  d = Math.min(d, 24 - d);
  return Math.exp(-((d / width) ** 2));
}

// Weekends are lighter. Saturday still has markets and owambe parties.
function dayScale(weekday) {
  if (weekday === 0) return { am: 0.15, midday: 0.6, pm: 0.4 }; // Sunday
  if (weekday === 6) return { am: 0.3, midday: 1.1, pm: 0.6 }; // Saturday
  return { am: 1, midday: 1, pm: 1 };
}

// Dispatch bikes filter between cars, so they feel only part of the jam.
const VEHICLE_CONGESTION_SHARE = { bike: 0.55, van: 1.0, car: 1.0 };

/**
 * Congestion multiplier for a corridor at a given time.
 * @param {string} corridorId
 * @param {'inbound'|'outbound'} direction
 * @param {Date} date
 * @param {{vehicle?: string, rain?: boolean}} opts
 */
export function congestionMultiplier(corridorId, direction, date, opts = {}) {
  const corridor = CORRIDORS[corridorId];
  if (!corridor) throw new Error(`Unknown corridor: ${corridorId}`);
  const { hour, weekday } = lagosClock(date);
  const peaks = corridor[direction];
  const scale = dayScale(weekday);

  const extra =
    (corridor.base - 1) +
    peaks.am * scale.am * bump(hour, 7.5, 1.3) +
    peaks.midday * scale.midday * bump(hour, 13, 2) +
    peaks.pm * scale.pm * bump(hour, 18, 1.6);

  const share = VEHICLE_CONGESTION_SHARE[opts.vehicle] ?? 1;
  let multiplier = 1 + extra * share;
  if (opts.rain) multiplier *= 1.35; // Lagos rain + flooded roads
  return multiplier;
}

/** Minutes to drive `distanceKm` on a corridor, leaving at `date`. */
export function travelMinutes(distanceKm, corridorId, direction, date, opts = {}) {
  const corridor = CORRIDORS[corridorId];
  const freeFlowMinutes = (distanceKm / corridor.freeFlowKmh) * 60;
  return freeFlowMinutes * congestionMultiplier(corridorId, direction, date, opts);
}

/** A human label for a multiplier, used in the UI. */
export function trafficLevel(multiplier) {
  if (multiplier < 1.4) return 'light';
  if (multiplier < 2.2) return 'moderate';
  if (multiplier < 3.2) return 'heavy';
  return 'standstill';
}

/** Snapshot of every corridor right now, both directions. */
export function trafficSnapshot(date = new Date(), opts = {}) {
  return Object.entries(CORRIDORS).map(([id, c]) => {
    const inbound = congestionMultiplier(id, 'inbound', date, opts);
    const outbound = congestionMultiplier(id, 'outbound', date, opts);
    return {
      id,
      name: c.name,
      inbound: { multiplier: round1(inbound), level: trafficLevel(inbound) },
      outbound: { multiplier: round1(outbound), level: trafficLevel(outbound) },
    };
  });
}

const round1 = (n) => Math.round(n * 10) / 10;
