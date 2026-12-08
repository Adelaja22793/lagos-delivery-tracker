// The delivery status workflow as a small state machine.
// Keeping it in one place means the API, the rider app and the tests all
// agree on what is allowed.

export const STATUSES = ['pending', 'picked_up', 'in_transit', 'delivered', 'cancelled'];

export const TRANSITIONS = {
  pending: ['picked_up', 'cancelled'],
  picked_up: ['in_transit'],
  in_transit: ['delivered'],
  delivered: [],
  cancelled: [],
};

export const STATUS_LABELS = {
  pending: 'Awaiting pickup',
  picked_up: 'Picked up',
  in_transit: 'In transit',
  delivered: 'Delivered',
  cancelled: 'Cancelled',
};

export function canTransition(from, to) {
  return (TRANSITIONS[from] ?? []).includes(to);
}

export function isActive(status) {
  return status === 'pending' || status === 'picked_up' || status === 'in_transit';
}

/** The next step a rider would normally take, or null when finished. */
export function nextRiderStatus(status) {
  return { pending: 'picked_up', picked_up: 'in_transit', in_transit: 'delivered' }[status] ?? null;
}
