import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizePhone, validateRider } from '../src/services/riderRules.js';

test('Nigerian phone numbers are normalised to +234', () => {
  assert.equal(normalizePhone('0803 123 4567'), '+2348031234567');
  assert.equal(normalizePhone('234-803-123-4567'), '+2348031234567');
  assert.equal(normalizePhone('+2348031234567'), '+2348031234567');
});

test('a new rider needs a name, a phone and a known vehicle', () => {
  const r = validateRider({ name: '  Emeka   Obi ', phone: '08091112222', vehicle: 'bike', plate: 'lnd-1-aa' });
  assert.deepEqual(r, { name: 'Emeka Obi', phone: '+2348091112222', vehicle: 'bike', plate: 'LND-1-AA' });
  assert.throws(() => validateRider({ name: '', phone: '08091112222', vehicle: 'bike' }), /name/);
  assert.throws(() => validateRider({ name: 'Emeka', phone: '12', vehicle: 'bike' }), /phone/);
  assert.throws(() => validateRider({ name: 'Emeka', phone: '08091112222', vehicle: 'keke' }), /Vehicle/);
});

test('edits only check the fields that were sent', () => {
  assert.deepEqual(validateRider({ active: false }, { partial: true }), { active: false });
  assert.deepEqual(validateRider({ vehicle: 'van' }, { partial: true }), { vehicle: 'van' });
  assert.throws(() => validateRider({ active: 'no' }, { partial: true }), /active/);
});
