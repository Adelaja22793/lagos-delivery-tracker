# Lagos Delivery Tracker

A delivery tracking system for Lagos. A dispatcher books a package, a dispatch rider picks it up and moves it through **picked up → in transit → delivered**, and the customer follows it live on a public tracking link, with an ETA that knows what Third Mainland Bridge looks like at 7:30 a.m.

**Stack:** React (Vite) · Node.js (Express) · PostgreSQL · Socket.IO · Leaflet + OpenStreetMap (free, no API key)

**Live:**
- Full app (Node + PostgreSQL + Socket.IO on Render): https://lagos-delivery-tracker.onrender.com · try the tracking link [/track/LAG-DEMO42](https://lagos-delivery-tracker.onrender.com/track/LAG-DEMO42). Free tier, so the first visit after a quiet spell takes about a minute to wake up.
- Browser-only demo (GitHub Pages): https://adelaja22793.github.io/lagos-delivery-tracker/

**What it teaches:** real-time data updates, map integration, status-management workflows, notification systems, and a simple time-dependent routing algorithm.

---

## Quick start

You need **Node.js 22+** and **PostgreSQL 14+** (or Docker).

```bash
# 1. Start PostgreSQL. Either use Docker:
docker compose up -d
#    ...or create the database on a local Postgres:
#    psql -U postgres -c "CREATE USER lagos WITH PASSWORD 'lagos' CREATEDB;"
#    psql -U postgres -c "CREATE DATABASE lagos_tracker OWNER lagos;"

# 2. Install everything (root, server and client)
npm run install:all

# 3. Configure the server (the defaults match the Docker setup)
cp server/.env.example server/.env

# 4. Create tables and seed Lagos locations, riders and example deliveries
npm run db:setup

# 5. Run the API (port 4000) and the React app (port 5173) together
npm run dev
```

Open **http://localhost:5173**.

### A 2-minute demo

1. Open three browser windows side by side: **Dispatch**, **Rider app**, and the demo tracking link **http://localhost:5173/track/LAG-DEMO42**.
2. In **Dispatch**, pick *Ikeja → Lekki Phase 1*. You'll see the ETA, the route coloured by traffic, and a bar chart of how long the same trip takes if you leave at each hour of the day. Tick *Raining* and watch it get worse. Book it with any rider.
3. In **Rider app**, choose that rider. Press **Confirm pickup**, then **▶ Simulate drive**.
4. Watch the bike move on every screen at once, the ETA count down, the "rider is 5 min away" alert pop up, and the SMS outbox in Dispatch fill up. The simulator marks it delivered when the bike arrives.

Run `npm test` for the unit tests (traffic model, router, workflow; no database needed).

---

## Two ways it's published

| | GitHub Pages demo | Full app on Render |
|---|---|---|
| URL | [adelaja22793.github.io/lagos-delivery-tracker](https://adelaja22793.github.io/lagos-delivery-tracker/) | [lagos-delivery-tracker.onrender.com](https://lagos-delivery-tracker.onrender.com) |
| Backend | none: an in-browser stand-in (`client/src/demo/backend.js`) | Node.js + Socket.IO |
| Data | `localStorage`, per browser | PostgreSQL, shared by everyone |
| Real time | across tabs of one browser (`BroadcastChannel`) | across all devices (WebSockets) |
| Deploys | automatically on every push to `main` (`.github/workflows/pages.yml`) | Render Blueprint (`render.yaml`) |

GitHub Pages only hosts static files, so it can't run the Node server or the database. The demo build (`npm run build:pages --prefix client`, i.e. `vite build --mode pages` with `VITE_DEMO=true`) swaps `api.js` and the socket for the in-browser stand-in, which imports the **same** routing, traffic and workflow modules from `server/src`, so ETAs match the real app. Open Dispatch, Rider and a tracking link in tabs of the same browser to watch updates flow.

## Deploy online (free: Render + Neon)

The app runs on **Render** (free web service) and keeps its data in **Neon** (free PostgreSQL that doesn't expire; Render's own free database is deleted after 30 days).

1. **Database:** sign up at [neon.com](https://neon.com) (no card needed) and create a project; pick the AWS Frankfurt region, the closest to Lagos. On the project dashboard click **Connect** and copy the connection string (`postgresql://…neon.tech/neondb?sslmode=require…`).
2. **App:** click the button below, sign in to Render with GitHub, paste the Neon string when it asks for `DATABASE_URL`, and click **Deploy Blueprint**.

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/Adelaja22793/lagos-delivery-tracker)

On first boot the server sees the empty database and creates the tables and seed data itself.

**Switching an existing Render deploy to Neon:** in the Render dashboard open the `lagos-delivery-tracker` service → **Environment** → edit `DATABASE_URL` → paste the Neon string → **Save, rebuild and deploy**. Once the site works, you can delete the old Render database.

How production differs from development:

- `npm run build` installs both halves and builds the React app into `client/dist`; `npm start` runs the server, which serves `client/dist` too (see `server/src/app.js`). One origin means no CORS and no proxy.
- `CLIENT_URL` falls back to `RENDER_EXTERNAL_URL`, which Render sets, so SMS tracking links point at the live site.
- `server/src/db.js` handles hosted-database URLs: `sslmode=require` means an encrypted, certificate-checked connection, and the pool is kept small because free tiers allow few connections.
- Free-tier limits: the Render service sleeps after 15 minutes without traffic and takes about a minute to wake. Neon's free plan gives 1 GB of storage per project; its compute pauses when idle and wakes on the next query (a second or so), and your data stays.

---

## Architecture

```
┌──────────────────────────── Browser (React) ────────────────────────────┐
│  /dispatch          /rider                    /track/:code (public)     │
│  book, monitor      pickup → transit →        map, ETA, timeline,       │
│  SMS outbox         delivered, GPS/simulate   live alerts               │
└───────┬──────────────────────┬──────────────────────────┬───────────────┘
        │ REST (fetch /api/…)  │                          │ Socket.IO (WebSocket)
        ▼                      ▼                          ▼  rooms: dispatch,
┌─────────────────────────── Node.js server ──────────────────  rider:<id>, track:<code>
│  routes/api.js         thin HTTP layer, validation                       │
│  services/deliveries   business logic, transactions, views              │
│  services/workflow     the status state machine                         │
│  services/notifications  compose + store + "send" SMS/in-app messages   │
│  services/simulator    moves a rider along the route                    │
│  eta/router.js         Dijkstra on a Lagos road graph, live ETA         │
│  eta/traffic.js        rush-hour model per corridor                     │
│  realtime.js           Socket.IO rooms + broadcast helpers              │
└───────────────────────────────┬──────────────────────────────────────────┘
                                ▼
                    PostgreSQL: locations, riders, deliveries,
                                delivery_events, notifications
```

### Folder layout

```
server/
  db/schema.sql             tables, constraints, indexes (read this first)
  scripts/setup-db.js       creates tables + seeds Lagos data and demo deliveries
  src/data/lagos.js         areas, junctions, roads, traffic corridors, riders
  src/eta/traffic.js        time-of-day congestion model
  src/eta/router.js         route finding, remaining-time, moving along a route
  src/services/*.js         workflow, deliveries, notifications, simulator
  src/routes/api.js         REST endpoints
  src/realtime.js           Socket.IO
  test/eta.test.js          unit tests
client/
  src/pages/                Home, Dispatch, Rider, Track
  src/components/           DeliveryMap (Leaflet), StatusTimeline, EtaByHour, TrafficPanel, Toasts…
  src/lib/                  api.js (fetch), socket.js (Socket.IO hooks), format.js
```

---

## The four big ideas

### 1. Status management: a state machine

`server/src/services/workflow.js` is the single source of truth for what can happen:

```
pending ──► picked_up ──► in_transit ──► delivered
   └──────► cancelled
```

`changeStatus()` in `services/deliveries.js` enforces it on the server, so a buggy or malicious client can't jump from *pending* to *delivered*. It also:

- runs inside a **transaction** with `SELECT … FOR UPDATE`, so two taps on "Mark delivered" (or a rider and the simulator at the same time) can't both win;
- checks the rider making the change is the one assigned (`403` otherwise);
- writes a row to `delivery_events` (the audit trail the customer timeline is built from);
- records the customer notifications **in the same transaction**, and only sends/broadcasts them **after COMMIT**, so nobody gets told about a change that was rolled back.

The database backs this up with a `CHECK` constraint on `status`.

### 2. Real-time updates: Socket.IO rooms

Each screen joins a room (`client/src/lib/socket.js → useRoom`):

| Room | Who | Receives |
|---|---|---|
| `dispatch` | Dispatcher | every delivery, every SMS |
| `rider:<id>` | One rider | their deliveries |
| `track:<code>` | Anyone with the link | one delivery, **public view only** |

Two event types keep traffic small:

- `delivery:update`: the full delivery after a status change (rare, a few per trip).
- `delivery:location`: just `{lat, lng, etaMinutes, etaAt}` (frequent, every GPS ping).

The public view (`publicView()` in `services/deliveries.js`) leaves out phone numbers and surnames, because a tracking link gets forwarded around. Pages load once over REST, then stay current via sockets. If the connection drops, Socket.IO reconnects and `useRoom` re-joins the room automatically.

### 3. Map integration: Leaflet + OpenStreetMap

`client/src/components/DeliveryMap.jsx` uses `react-leaflet`. It draws:

- the route as one polyline per road segment, **coloured by traffic** (green → red);
- pickup 📦, drop-off 🏁 and the rider (🏍️ or 🚐) as emoji `divIcon`s;
- it fits the map to the route and, while a trip is live, follows the rider.

OpenStreetMap tiles need no key. For a production app with real traffic you'd switch to Google Maps / Mapbox and their Directions APIs (see "Going further").

### 4. Traffic-aware ETAs for Lagos

This is the Nigerian-specific part and the most interesting code.

**The road graph** (`src/data/lagos.js`). 14 areas (Victoria Island, Ikoyi, Lekki Phase 1, Ajah, Lagos Island, Yaba, Surulere, Ikeja, Maryland, Gbagada, Oshodi, Apapa, Festac, Ikorodu) plus junctions such as Oworonshoki, Adeniji Adele, Lekki Toll Gate, Ojota and Mile 2. Roads connect them, and each road belongs to a **corridor**: Third Mainland Bridge, Lekki-Epe Expressway, Lekki-Ikoyi Link Bridge, Ikorodu Road, Carter & Eko Bridges, Oshodi-Apapa Expressway, Apapa port roads, and local streets.

**The traffic model** (`src/eta/traffic.js`). Each corridor has a free-flow speed and a congestion multiplier through the day:

```
multiplier = base + am·bump(7:30) + midday·bump(13:00) + pm·bump(18:00)
travel time = distance / free-flow speed × multiplier
```

`bump()` is a bell curve, so traffic builds and eases smoothly. The `am`/`pm` amounts depend on **direction**: heading *towards* Marina/VI (inbound) is the bad direction in the morning, heading back to the Mainland is bad in the evening. That's why Ikeja → VI and VI → Ikeja get different ETAs at the same hour. On top of that:

- **Weekends** are lighter (Saturday midday still busy: markets and owambes).
- **Bikes** feel about 55% of the congestion because they filter through traffic; vans feel all of it.
- **Rain** multiplies everything by 1.35.
- **Apapa** has a high base all day because of port trucks.

**Routing** (`src/eta/router.js`). A time-dependent Dijkstra: the cost of a road is its travel time *at the moment you'd reach it*. So the fastest route can change with the hour: at 7:30 a.m. the router may avoid the bridge if another way is quicker.

**Live ETA.** Each GPS ping is projected onto the stored route (`locateOnRoute`), and `remainingMinutes` adds up the remaining legs at current traffic. A background job (`refreshActiveEtas`, every 60 s) re-prices active deliveries, because traffic changes even when the rider is stuck still.

**The "what if" chart.** `GET /api/eta` also returns ETAs for each departure hour, which Dispatch shows as a bar chart. It's the clearest way to *see* the Lagos rush hour.

> The numbers are hand-tuned estimates for learning, not measured data. Tweak `CORRIDORS` in `lagos.js` and watch the ETAs change.

### Notifications

`src/services/notifications.js` turns events into messages: *booked* (with the tracking link), *picked up*, *in transit*, *rider ~5 min away*, *delayed* (ETA slipped 10+ minutes), *delivered*, *cancelled*. Each is stored in the `notifications` table on two channels:

- **sms**: simulated. It's printed in the server console and shown in Dispatch's *SMS outbox*. To send real texts, replace `smsProvider.send()` with a call to a Nigerian SMS gateway such as Termii or Africa's Talking (or Twilio).
- **in_app**: pushed over Socket.IO to the tracking page as a toast, and as a browser notification if the customer clicked *Notify me*.

---

## API reference

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/locations` | Seeded Lagos areas |
| GET | `/api/riders` | Riders with active/completed job counts |
| POST | `/api/riders` | Add a rider `{name, phone, vehicle, plate}` |
| PATCH | `/api/riders/:id` | Edit any of those fields, or `{active: false}` / `{active: true}` to deactivate / reactivate |
| GET | `/api/traffic?at=&rain=` | Congestion on every corridor, both directions |
| GET | `/api/eta?origin=&destination=&vehicle=&rain=&departAt=` | Route, ETA and ETA for each hour |
| GET | `/api/deliveries?riderId=&status=` | List (dispatcher/rider) |
| POST | `/api/deliveries` | Book `{customerName, customerPhone, packageDescription, originId, destinationId, riderId}` |
| GET | `/api/deliveries/:id` | One delivery with events |
| POST | `/api/deliveries/:id/status` | `{status, riderId?, lat?, lng?, note?}` |
| POST | `/api/deliveries/:id/location` | GPS ping `{lat, lng, riderId?}` |
| POST / DELETE | `/api/deliveries/:id/simulate` | Start/stop the drive simulator `{speedup}` |
| GET | `/api/notifications` | Recent SMS outbox |
| GET | `/api/track/:code` | **Public** tracking view |

Try it with curl:

```bash
curl "localhost:4000/api/eta?origin=ikeja&destination=victoria_island&vehicle=van" | jq '.minutes, .via'
curl localhost:4000/api/track/LAG-DEMO42 | jq '.status, .etaMinutes'
```

---

## Things to know

- **Managing riders:** Dispatch → *Riders* lets you add, edit, deactivate and reactivate riders. Riders are never deleted, because past deliveries refer to them; a deactivated rider just stops appearing for new jobs. A rider with active deliveries can't be deactivated until those are finished or cancelled. Phone numbers like `0803 123 4567` are stored as `+2348031234567` (`server/src/services/riderRules.js`).
- **Database upgrades:** `server/src/migrate.js` runs small, safe `ALTER TABLE … IF NOT EXISTS` statements on every start, so an existing live database picks up new columns without being wiped.
- **No login yet.** The rider app lets you pick any rider, and dispatch is open. The server already checks `riderId` on rider actions; adding real auth (e.g. JWT, or phone number + OTP, which is common in Nigeria) is the obvious next step.
- **"Share my GPS"** uses the browser's location. Outside Lagos the rider will be far from the route and the ETA will look odd. Use *Simulate drive* instead.
- **Simulator speed:** at 30×, one real second is 30 seconds of riding. The displayed ETA is still in real-world minutes, so it counts down faster than the clock.
- **Routes are drawn as straight lines between junctions.** It's a simplified graph, not every street.
- `npm run db:setup` **wipes and re-seeds** the database.

## Going further

- **Real roads and live traffic:** use Google Maps Directions (`departure_time` gives traffic-aware durations) or Mapbox/OSRM for road geometry. Keep your own corridor model as a fallback.
- **Learn from history:** store actual trip times per corridor and hour in `delivery_events`, then replace the hand-tuned numbers with averages.
- **Auth and roles:** customers, riders and dispatchers with different permissions.
- **Proof of delivery:** photo upload or a delivery OTP the customer reads to the rider.
- **Payments:** pay-on-delivery vs. card via Paystack or Flutterwave.
- **Scaling sockets:** with several server instances, add the Socket.IO Redis adapter so rooms work across them.
- **Rider assignment:** auto-assign the nearest free rider using `riders.current_lat/lng`.
