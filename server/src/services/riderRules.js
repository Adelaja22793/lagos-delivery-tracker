// Validation for rider details. Pure functions (no database), so the
// server and the browser-only demo share exactly the same rules.

export const VEHICLES = ['bike', 'van', 'car'];

/**
 * Normalise a Nigerian phone number to international format.
 *   0803 123 4567  -> +2348031234567
 *   2348031234567  -> +2348031234567
 * Other numbers are kept (digits and a leading +), so foreign numbers still work.
 */
export function normalizePhone(raw) {
  const digits = String(raw ?? '').replace(/[^\d+]/g, '');
  if (/^0\d{10}$/.test(digits)) return '+234' + digits.slice(1);
  if (/^234\d{10}$/.test(digits)) return '+' + digits;
  return digits;
}

/**
 * Check rider input and return a clean object, or throw an Error whose
 * message is safe to show the dispatcher.
 * @param {object} input  { name, phone, vehicle, plate, active }
 * @param {{partial?: boolean}} opts  partial = only check fields that are present (edits)
 */
export function validateRider(input = {}, { partial = false } = {}) {
  const out = {};
  const has = (k) => input[k] !== undefined;

  if (!partial || has('name')) {
    const name = String(input.name ?? '').trim().replace(/\s+/g, ' ');
    if (name.length < 2) throw new Error('Rider name is required');
    if (name.length > 80) throw new Error('Rider name is too long');
    out.name = name;
  }
  if (!partial || has('phone')) {
    const phone = normalizePhone(input.phone);
    if (!/^\+?\d{8,15}$/.test(phone)) throw new Error('Enter a valid phone number, e.g. 0803 123 4567');
    out.phone = phone;
  }
  if (!partial || has('vehicle')) {
    if (!VEHICLES.includes(input.vehicle)) throw new Error(`Vehicle must be one of: ${VEHICLES.join(', ')}`);
    out.vehicle = input.vehicle;
  }
  if (!partial || has('plate')) {
    const plate = String(input.plate ?? '').trim().toUpperCase();
    if (plate.length > 15) throw new Error('Plate number is too long');
    out.plate = plate || null;
  }
  if (has('active')) {
    if (typeof input.active !== 'boolean') throw new Error('active must be true or false');
    out.active = input.active;
  }
  return out;
}
