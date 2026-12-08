// Unit tests for the traffic model, router and workflow. No database needed.
// Run: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { congestionMultiplier, lagosClock } from '../src/eta/traffic.js';
import { findRoute, remainingMinutes, advanceAlongRoute, directionOf, getNode } from '../src/eta/router.js';
import { canTransition, nextRiderStatus } from '../src/services/workflow.js';

// A Tuesday in Lagos at the given local hour (Lagos is UTC+1).
const tuesdayAt = (hour) => new Date(Date.UTC(2026, 11, 8, hour - 1, 0));
const sundayAt = (hour) => new Date(Date.UTC(2026, 11, 6, hour - 1, 0));

test('lagosClock converts UTC to West Africa Time', () => {
  assert.equal(lagosClock(new Date('2026-12-08T06:30:00Z')).hour, 7.5);
});

test('Third Mainland Bridge is worst inbound in the morning and outbound in the evening', () => {
  const inAm = congestionMultiplier('third_mainland', 'inbound', tuesdayAt(7.5));
  const outAm = congestionMultiplier('third_mainland', 'outbound', tuesdayAt(7.5));
  const outPm = congestionMultiplier('third_mainland', 'outbound', tuesdayAt(18));
  const night = congestionMultiplier('third_mainland', 'inbound', tuesdayAt(2));
  assert.ok(inAm > 3, `expected heavy inbound AM, got ${inAm}`);
  assert.ok(inAm > outAm);
  assert.ok(outPm > 3);
  assert.ok(night < 1.1);
});

test('Sunday morning is lighter than a weekday morning', () => {
  assert.ok(congestionMultiplier('lekki_epe', 'inbound', sundayAt(8)) < congestionMultiplier('lekki_epe', 'inbound', tuesdayAt(8)));
});

test('bikes feel less congestion than vans; rain makes everything slower', () => {
  const at = tuesdayAt(18);
  const bike = congestionMultiplier('ikorodu_road', 'outbound', at, { vehicle: 'bike' });
  const van = congestionMultiplier('ikorodu_road', 'outbound', at, { vehicle: 'van' });
  const rain = congestionMultiplier('ikorodu_road', 'outbound', at, { vehicle: 'van', rain: true });
  assert.ok(bike < van);
  assert.ok(rain > van);
});

test('Ikeja to Victoria Island takes much longer at 7:30 a.m. than at 11 p.m.', () => {
  const rush = findRoute('ikeja', 'victoria_island', { departAt: tuesdayAt(7.5), vehicle: 'van' });
  const night = findRoute('ikeja', 'victoria_island', { departAt: tuesdayAt(23), vehicle: 'van' });
  assert.ok(rush.minutes > night.minutes * 1.8, `rush ${rush.minutes} vs night ${night.minutes}`);
  assert.equal(rush.legs[0].from, 'ikeja');
  assert.equal(rush.legs.at(-1).to, 'victoria_island');
});

test('heading towards Marina/VI counts as inbound', () => {
  assert.equal(directionOf(getNode('ikeja'), getNode('maryland')), 'inbound');
  assert.equal(directionOf(getNode('lekki'), getNode('ajah')), 'outbound');
});

test('remaining time shrinks as the rider moves along the route', () => {
  const at = tuesdayAt(12);
  const route = findRoute('yaba', 'lekki', { departAt: at });
  const start = remainingMinutes(route, { lat: getNode('yaba').lat, lng: getNode('yaba').lng }, at);
  const halfway = advanceAlongRoute(route, { legIndex: 0, fraction: 0 }, route.distanceKm / 2);
  const mid = remainingMinutes(route, halfway, at);
  const end = advanceAlongRoute(route, halfway, route.distanceKm);
  assert.ok(mid < start && mid > 0);
  assert.equal(end.finished, true);
  assert.ok(remainingMinutes(route, end, at) < 0.5);
});

test('status workflow only allows forward steps', () => {
  assert.ok(canTransition('pending', 'picked_up'));
  assert.ok(canTransition('picked_up', 'in_transit'));
  assert.ok(canTransition('in_transit', 'delivered'));
  assert.ok(!canTransition('pending', 'delivered'));
  assert.ok(!canTransition('delivered', 'in_transit'));
  assert.ok(!canTransition('in_transit', 'cancelled'));
  assert.equal(nextRiderStatus('in_transit'), 'delivered');
  assert.equal(nextRiderStatus('delivered'), null);
});
