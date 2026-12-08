// Route finding and ETA calculation on the Lagos road graph.
//
// We run Dijkstra's shortest-path algorithm, but the "length" of each road
// is its travel TIME at the moment you would reach it. That way a route
// that avoids the Third Mainland Bridge at 7:30 a.m. can win, while at
// midday the bridge is the fastest way across.

import { AREAS, JUNCTIONS, EDGES, CORRIDORS, CBD } from '../data/lagos.js';
import { travelMinutes, congestionMultiplier, trafficLevel } from './traffic.js';

const NODES = new Map([...AREAS, ...JUNCTIONS].map((n) => [n.id, n]));
const DEFAULT_ROAD_FACTOR = 1.25;

/** Great-circle distance in km between two {lat, lng} points. */
export function haversineKm(a, b) {
  const R = 6371;
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

// Build an adjacency list once at startup. Every road is two-way.
const GRAPH = new Map([...NODES.keys()].map((id) => [id, []]));
for (const [from, to, corridor, factor = DEFAULT_ROAD_FACTOR] of EDGES) {
  if (!NODES.has(from) || !NODES.has(to)) throw new Error(`Edge ${from}-${to} uses an unknown node`);
  if (!CORRIDORS[corridor]) throw new Error(`Edge ${from}-${to} uses unknown corridor ${corridor}`);
  const distanceKm = haversineKm(NODES.get(from), NODES.get(to)) * factor;
  GRAPH.get(from).push({ to, corridor, distanceKm });
  GRAPH.get(to).push({ to: from, corridor, distanceKm });
}

/** Is driving from a to b heading towards the Island business district? */
export function directionOf(fromNode, toNode) {
  return haversineKm(toNode, CBD) < haversineKm(fromNode, CBD) ? 'inbound' : 'outbound';
}

export function getNode(id) {
  return NODES.get(id);
}

function describeLeg(fromId, edge, departAt, opts) {
  const from = NODES.get(fromId);
  const to = NODES.get(edge.to);
  const direction = directionOf(from, to);
  const multiplier = congestionMultiplier(edge.corridor, direction, departAt, opts);
  return {
    from: fromId,
    to: edge.to,
    fromName: from.name,
    toName: to.name,
    corridor: edge.corridor,
    corridorName: CORRIDORS[edge.corridor].name,
    direction,
    distanceKm: edge.distanceKm,
    minutes: travelMinutes(edge.distanceKm, edge.corridor, direction, departAt, opts),
    multiplier,
    level: trafficLevel(multiplier),
    coords: [
      [from.lat, from.lng],
      [to.lat, to.lng],
    ],
  };
}

/**
 * Fastest route between two nodes, leaving at departAt.
 * @returns {{legs, distanceKm, minutes, departAt, arriveAt, path}}
 */
export function findRoute(originId, destinationId, { departAt = new Date(), vehicle, rain } = {}) {
  if (!NODES.has(originId)) throw new Error(`Unknown origin: ${originId}`);
  if (!NODES.has(destinationId)) throw new Error(`Unknown destination: ${destinationId}`);
  const opts = { vehicle, rain };
  const start = departAt.getTime();

  // Time-dependent Dijkstra. arrival[node] = earliest time we can be there.
  // The graph has ~35 nodes, so a simple array scan beats a heap for clarity.
  const arrival = new Map([[originId, start]]);
  const previous = new Map();
  const done = new Set();

  while (true) {
    let current = null;
    for (const [id, t] of arrival) {
      if (!done.has(id) && (current === null || t < arrival.get(current))) current = id;
    }
    if (current === null || current === destinationId) break;
    done.add(current);

    const now = new Date(arrival.get(current));
    for (const edge of GRAPH.get(current)) {
      if (done.has(edge.to)) continue;
      const dir = directionOf(NODES.get(current), NODES.get(edge.to));
      const t = arrival.get(current) + travelMinutes(edge.distanceKm, edge.corridor, dir, now, opts) * 60_000;
      if (!arrival.has(edge.to) || t < arrival.get(edge.to)) {
        arrival.set(edge.to, t);
        previous.set(edge.to, { from: current, edge });
      }
    }
  }

  if (!arrival.has(destinationId)) throw new Error(`No route from ${originId} to ${destinationId}`);

  // Walk back from the destination to rebuild the legs in order.
  const steps = [];
  for (let id = destinationId; id !== originId; id = previous.get(id).from) steps.unshift(previous.get(id));

  const legs = [];
  let clock = new Date(start);
  for (const { from, edge } of steps) {
    const leg = describeLeg(from, edge, clock, opts);
    legs.push(leg);
    clock = new Date(clock.getTime() + leg.minutes * 60_000);
  }

  return summarise(legs, new Date(start));
}

function summarise(legs, departAt) {
  const minutes = legs.reduce((s, l) => s + l.minutes, 0);
  const path = legs.length ? [legs[0].coords[0], ...legs.map((l) => l.coords[1])] : [];
  return {
    legs: legs.map((l) => ({ ...l, distanceKm: round2(l.distanceKm), minutes: round1(l.minutes), multiplier: round1(l.multiplier) })),
    distanceKm: round2(legs.reduce((s, l) => s + l.distanceKm, 0)),
    minutes: Math.max(1, Math.round(minutes)),
    departAt: departAt.toISOString(),
    arriveAt: new Date(departAt.getTime() + minutes * 60_000).toISOString(),
    path,
  };
}

/**
 * ETA for 24 departure hours today (Lagos time). Used for the
 * "what if I send it at 7 a.m. instead?" chart in the dispatcher.
 */
export function etaByHour(originId, destinationId, opts = {}, date = new Date()) {
  const lagosMidnightUtc = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()) - 3600_000;
  return Array.from({ length: 24 }, (_, hour) => {
    const departAt = new Date(lagosMidnightUtc + hour * 3600_000);
    const r = findRoute(originId, destinationId, { ...opts, departAt });
    return { hour, minutes: r.minutes, via: majorCorridor(r) };
  });
}

/**
 * The named road that covers most of the trip ("via Third Mainland
 * Bridge"). Local streets only win if the trip uses nothing else.
 */
export function majorCorridor(route) {
  const byCorridor = {};
  for (const l of route.legs) byCorridor[l.corridor] = (byCorridor[l.corridor] ?? 0) + l.distanceKm;
  const ranked = Object.entries(byCorridor).sort((a, b) => b[1] - a[1]);
  const named = ranked.filter(([id]) => !id.endsWith('_local'));
  const best = (named[0] ?? ranked[0])?.[0];
  return best ? CORRIDORS[best].name : null;
}

// ---------------------------------------------------------------------------
// Positions along a stored route (for live tracking and the simulator)
// ---------------------------------------------------------------------------

/** Closest point on a leg's straight segment to `point`, as a fraction 0..1. */
function projectOntoLeg(leg, point) {
  const [[aLat, aLng], [bLat, bLng]] = leg.coords;
  const dx = bLng - aLng;
  const dy = bLat - aLat;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return 0;
  const t = ((point.lng - aLng) * dx + (point.lat - aLat) * dy) / lenSq;
  return Math.min(1, Math.max(0, t));
}

function pointOnLeg(leg, fraction) {
  const [[aLat, aLng], [bLat, bLng]] = leg.coords;
  return { lat: aLat + (bLat - aLat) * fraction, lng: aLng + (bLng - aLng) * fraction };
}

/** Where on the route is this GPS point? Returns { legIndex, fraction, offRouteKm }. */
export function locateOnRoute(route, point) {
  let best = { legIndex: 0, fraction: 0, offRouteKm: Infinity };
  route.legs.forEach((leg, legIndex) => {
    const fraction = projectOntoLeg(leg, point);
    const offRouteKm = haversineKm(point, pointOnLeg(leg, fraction));
    if (offRouteKm < best.offRouteKm) best = { legIndex, fraction, offRouteKm };
  });
  return best;
}

/**
 * Minutes left from a GPS point to the end of the route, using traffic
 * conditions at `now` and advancing the clock leg by leg.
 */
export function remainingMinutes(route, point, now = new Date(), opts = {}) {
  if (!route.legs.length) return 0;
  const { legIndex, fraction, offRouteKm } = locateOnRoute(route, point);
  let clock = now.getTime();
  let total = 0;
  // If the rider is off the drawn line, add time to get back to it on local streets.
  if (offRouteKm > 0.2) total += (offRouteKm * DEFAULT_ROAD_FACTOR / CORRIDORS.mainland_local.freeFlowKmh) * 60;

  route.legs.slice(legIndex).forEach((leg, i) => {
    const share = i === 0 ? 1 - fraction : 1;
    const mins = travelMinutes(leg.distanceKm * share, leg.corridor, leg.direction, new Date(clock), opts);
    total += mins;
    clock += mins * 60_000;
  });
  return total;
}

/**
 * Move `km` further along the route from a position. Used by the simulator.
 * Returns the new { legIndex, fraction, lat, lng, finished }.
 */
export function advanceAlongRoute(route, { legIndex, fraction }, km) {
  let i = legIndex;
  let f = fraction;
  let left = km;
  while (i < route.legs.length) {
    const legKm = route.legs[i].distanceKm;
    const remainingOnLeg = legKm * (1 - f);
    if (left < remainingOnLeg) {
      f += left / legKm;
      return { legIndex: i, fraction: f, ...pointOnLeg(route.legs[i], f), finished: false };
    }
    left -= remainingOnLeg;
    i += 1;
    f = 0;
  }
  const last = route.legs[route.legs.length - 1];
  return { legIndex: route.legs.length - 1, fraction: 1, ...pointOnLeg(last, 1), finished: true };
}

const round1 = (n) => Math.round(n * 10) / 10;
const round2 = (n) => Math.round(n * 100) / 100;
