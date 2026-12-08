// Creates the tables and fills them with Lagos locations, riders and a few
// example deliveries in different states. Safe to re-run: it starts fresh.
import fs from 'node:fs/promises';
import { query } from './db.js';
import { AREAS, SEED_RIDERS } from './data/lagos.js';
import { createDelivery, changeStatus, recordLocation, getRow } from './services/deliveries.js';
import { advanceAlongRoute } from './eta/router.js';

const minutesAgo = (m) => new Date(Date.now() - m * 60_000);

/** Drop everything, recreate the tables and seed Lagos data + demo deliveries. */
export async function setupDatabase() {
  const schema = await fs.readFile(new URL('../db/schema.sql', import.meta.url), 'utf8');
  await query(schema);
  console.log('Schema created');

  for (const a of AREAS) {
    await query('INSERT INTO locations (id, name, side, description, lat, lng) VALUES ($1, $2, $3, $4, $5, $6)',
      [a.id, a.name, a.side, a.description, a.lat, a.lng]);
  }
  console.log(`Seeded ${AREAS.length} Lagos locations`);

  const riderIds = [];
  for (const r of SEED_RIDERS) {
    const { rows } = await query('INSERT INTO riders (name, phone, vehicle, plate) VALUES ($1, $2, $3, $4) RETURNING id',
      [r.name, r.phone, r.vehicle, r.plate]);
    riderIds.push(rows[0].id);
  }
  console.log(`Seeded ${riderIds.length} riders`);

  // 1. Waiting for pickup in Ikeja
  await createDelivery({
    customerName: 'Adaeze Nwosu', customerPhone: '+2348051112233', packageDescription: 'Laptop charger from Computer Village',
    originId: 'ikeja', destinationId: 'victoria_island', riderId: riderIds[0],
  }, { now: minutesAgo(5) });

  // 2. On the way from Yaba to Lekki, about 40% of the trip done. Fixed code for the README demo.
  const inTransit = await createDelivery({
    customerName: 'Kelechi Eze', customerPhone: '+2348062223344', packageDescription: 'Jollof rice party pack (2 coolers)',
    originId: 'yaba', destinationId: 'lekki', riderId: riderIds[1],
  }, { trackingCode: 'LAG-DEMO42', now: minutesAgo(35) });
  await changeStatus(inTransit.id, { status: 'picked_up', now: minutesAgo(25) });
  await changeStatus(inTransit.id, { status: 'in_transit', now: minutesAgo(24) });
  const row = await getRow(inTransit.id);
  const totalKm = row.route.legs.reduce((s, l) => s + l.distanceKm, 0);
  const pos = advanceAlongRoute(row.route, { legIndex: 0, fraction: 0 }, totalKm * 0.4);
  await recordLocation(inTransit.id, { lat: pos.lat, lng: pos.lng, now: minutesAgo(12) });

  // 3. Van just picked up at Apapa port
  const vanJob = await createDelivery({
    customerName: 'Bola Hassan', customerPhone: '+2348073334455', packageDescription: 'Carton of spare parts (cleared at port)',
    originId: 'apapa', destinationId: 'festac', riderId: riderIds[2],
  }, { now: minutesAgo(15) });
  await changeStatus(vanJob.id, { status: 'picked_up', now: minutesAgo(2) });

  // 4. Delivered yesterday
  const done = await createDelivery({
    customerName: 'Ngozi Okafor', customerPhone: '+2348084445566', packageDescription: 'Ankara fabric, 6 yards',
    originId: 'surulere', destinationId: 'ikoyi', riderId: riderIds[3],
  }, { now: minutesAgo(26 * 60) });
  await changeStatus(done.id, { status: 'picked_up', now: minutesAgo(25.5 * 60) });
  await changeStatus(done.id, { status: 'in_transit', now: minutesAgo(25.4 * 60) });
  await changeStatus(done.id, { status: 'delivered', now: minutesAgo(24.6 * 60) });

  console.log('Seeded 4 example deliveries. Try the tracking link /track/LAG-DEMO42');
}

/** True when the tables exist already (so we don't wipe real data on restart). */
export async function isDatabaseReady() {
  const { rows } = await query("SELECT to_regclass('public.deliveries') AS t");
  return rows[0].t !== null;
}
