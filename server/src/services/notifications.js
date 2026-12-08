// Notifications: turn delivery events into messages for the customer.
//
// Two channels:
//   sms    -> simulated. We store it and print it to the server console.
//             Swap `smsProvider` for a real one (Termii, Africa's Talking,
//             Twilio) to send real texts. See README.
//   in_app -> pushed over Socket.IO to anyone viewing the tracking page,
//             who also see a browser notification if they allowed it.

import { config } from '../config.js';

export const smsProvider = {
  async send(to, text) {
    const masked = to.replace(/(\+?\d{6})\d+(\d{2})/, '$1****$2');
    console.log(`[SMS -> ${masked}] ${text}`);
  },
};

const formatTime = (date) =>
  new Date(date).toLocaleTimeString('en-NG', { timeZone: 'Africa/Lagos', hour: 'numeric', minute: '2-digit', hour12: true });

const firstName = (name) => name.trim().split(/\s+/)[0];

export function trackingUrl(code) {
  return `${config.clientUrl}/track/${code}`;
}

/**
 * Build the customer message for an event.
 * @param {string} kind created | picked_up | in_transit | nearby | delayed | delivered | cancelled
 * @param {object} d  delivery row joined with origin/destination/rider names
 * @param {{trackingUrl?: string}} [opts] override the link (the browser demo uses its own)
 */
export function composeMessage(kind, d, opts = {}) {
  const eta = d.eta_at ? `${formatTime(d.eta_at)} (about ${d.eta_minutes} min)` : 'soon';
  switch (kind) {
    case 'created':
      return `Hi ${firstName(d.customer_name)}, your package "${d.package_description}" from ${d.origin_name} to ${d.destination_name} is booked. Track it live: ${opts.trackingUrl ?? trackingUrl(d.tracking_code)}`;
    case 'picked_up':
      return `${firstName(d.rider_name ?? 'Your rider')} has picked up your package at ${d.origin_name}. Estimated arrival: ${eta}.`;
    case 'in_transit':
      return `Your package is on the way to ${d.destination_name}. ETA ${eta}${d.via ? `, via ${d.via}` : ''}.`;
    case 'nearby':
      return `Your rider is about ${Math.max(1, d.eta_minutes)} min away. Please be ready to receive your package at ${d.destination_name}.`;
    case 'delayed':
      return `Heads up: Lagos traffic is slowing your delivery. New ETA ${eta}. Sorry for the wait!`;
    case 'delivered':
      return `Delivered! Your package arrived at ${d.destination_name} at ${formatTime(d.delivered_at ?? new Date())}. Thank you for using Lagos Logistics.`;
    case 'cancelled':
      return `Your delivery ${d.tracking_code} has been cancelled. Contact support if this is unexpected.`;
    default:
      throw new Error(`Unknown notification kind: ${kind}`);
  }
}

/**
 * Store SMS + in-app notifications for an event inside the caller's
 * transaction. Returns the rows; the caller broadcasts them after COMMIT so
 * nobody is told about something that then gets rolled back.
 */
export async function recordNotifications(client, kind, d) {
  const message = composeMessage(kind, d);
  const { rows } = await client.query(
    `INSERT INTO notifications (delivery_id, channel, recipient, message)
     VALUES ($1, 'sms', $2, $3), ($1, 'in_app', $4, $3)
     RETURNING id, delivery_id AS "deliveryId", channel, recipient, message, created_at AS "createdAt"`,
    [d.id, d.customer_phone, message, `track:${d.tracking_code}`],
  );
  return rows.map((r) => ({ ...r, kind }));
}

/** Actually deliver stored notifications (after the transaction commits). */
export async function dispatchNotifications(rows) {
  for (const n of rows) {
    if (n.channel === 'sms') await smsProvider.send(n.recipient, n.message);
  }
}
