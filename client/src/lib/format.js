const LAGOS = { timeZone: 'Africa/Lagos' };

export const fmtTime = (d) =>
  d ? new Date(d).toLocaleTimeString('en-NG', { ...LAGOS, hour: 'numeric', minute: '2-digit', hour12: true }) : '—';

export const fmtDateTime = (d) =>
  d ? new Date(d).toLocaleString('en-NG', { ...LAGOS, day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true }) : '—';

export const fmtMinutes = (m) => {
  if (m == null) return '—';
  if (m < 60) return `${m} min`;
  return `${Math.floor(m / 60)} h ${m % 60} min`;
};

export const fmtHour = (h) => `${h % 12 === 0 ? 12 : h % 12}${h < 12 ? 'am' : 'pm'}`;

export const STATUS_STEPS = ['pending', 'picked_up', 'in_transit', 'delivered'];

export const STATUS_LABEL = {
  pending: 'Awaiting pickup',
  picked_up: 'Picked up',
  in_transit: 'In transit',
  delivered: 'Delivered',
  cancelled: 'Cancelled',
};

export const NEXT_ACTION = {
  pending: { status: 'picked_up', label: 'Confirm pickup' },
  picked_up: { status: 'in_transit', label: 'Start trip' },
  in_transit: { status: 'delivered', label: 'Mark delivered' },
};

export const TRAFFIC_COLOR = {
  light: '#1a9850',
  moderate: '#f2b705',
  heavy: '#e8590c',
  standstill: '#c92a2a',
};

export const VEHICLE_ICON = { bike: '🏍️', van: '🚐', car: '🚗' };

/** Merge a delivery:location ping into a delivery object. */
export function applyLocation(delivery, ping) {
  return {
    ...delivery,
    current: ping.lat != null ? { lat: ping.lat, lng: ping.lng, at: ping.lastLocationAt } : delivery.current,
    etaMinutes: ping.etaMinutes,
    etaAt: ping.etaAt,
  };
}
