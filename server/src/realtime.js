// Socket.IO wiring. Browsers join "rooms" and we broadcast to rooms:
//   dispatch        -> the dispatcher dashboard (sees everything)
//   rider:<id>      -> one rider's app
//   track:<code>    -> customers watching one tracking link
import { Server } from 'socket.io';
import { config } from './config.js';

let io = null;

export function initRealtime(httpServer) {
  io = new Server(httpServer, { cors: { origin: config.clientUrl } });

  io.on('connection', (socket) => {
    socket.on('join', (room) => {
      if (typeof room !== 'string') return;
      if (room === 'dispatch' || /^rider:\d+$/.test(room) || /^track:[A-Z0-9-]{4,20}$/.test(room)) {
        socket.join(room);
      }
    });
    socket.on('leave', (room) => socket.leave(room));
  });
  return io;
}

function emit(rooms, event, payload) {
  if (!io) return; // e.g. during seeding or tests
  io.to(rooms).emit(event, payload);
}

/** Full update after a status change (or new delivery). */
export function broadcastDelivery(internalView, publicView) {
  const rooms = ['dispatch'];
  if (internalView.rider) rooms.push(`rider:${internalView.rider.id}`);
  emit(rooms, 'delivery:update', internalView);
  emit(`track:${publicView.trackingCode}`, 'delivery:update', publicView);
}

/** Lightweight position + ETA ping, sent many times per trip. */
export function broadcastLocation(d) {
  const payload = {
    id: d.id,
    trackingCode: d.tracking_code,
    lat: d.current_lat,
    lng: d.current_lng,
    etaMinutes: d.eta_minutes,
    etaAt: d.eta_at,
    lastLocationAt: d.last_location_at,
  };
  const rooms = ['dispatch', `track:${d.tracking_code}`];
  if (d.rider_id) rooms.push(`rider:${d.rider_id}`);
  emit(rooms, 'delivery:location', payload);
}

export function broadcastNotification(n, trackingCode) {
  const payload = { ...n, trackingCode };
  emit('dispatch', 'notification', payload);
  if (n.channel === 'in_app') emit(`track:${trackingCode}`, 'notification', payload);
}

/** Tell dispatch and rider screens to reload the rider list. */
export function broadcastRidersChanged() {
  if (!io) return;
  io.emit('riders:changed');
}
