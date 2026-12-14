-- Lagos Delivery Tracker schema.
-- Run with: npm run db:setup  (drops and recreates everything, then seeds)

DROP TABLE IF EXISTS notifications;
DROP TABLE IF EXISTS delivery_events;
DROP TABLE IF EXISTS deliveries;
DROP TABLE IF EXISTS riders;
DROP TABLE IF EXISTS locations;

-- Places customers can send from / to (Victoria Island, Ikeja, ...)
CREATE TABLE locations (
  id          TEXT PRIMARY KEY,            -- e.g. 'victoria_island'
  name        TEXT NOT NULL,
  side        TEXT NOT NULL CHECK (side IN ('island', 'mainland')),
  description TEXT,
  lat         DOUBLE PRECISION NOT NULL,
  lng         DOUBLE PRECISION NOT NULL
);

-- Dispatch riders
CREATE TABLE riders (
  id          SERIAL PRIMARY KEY,
  name        TEXT NOT NULL,
  phone       TEXT NOT NULL,
  vehicle     TEXT NOT NULL CHECK (vehicle IN ('bike', 'van', 'car')),
  plate       TEXT,
  active      BOOLEAN NOT NULL DEFAULT true,  -- inactive riders get no new jobs
  current_lat DOUBLE PRECISION,
  current_lng DOUBLE PRECISION,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- One row per package. `status` follows a strict workflow:
--   pending -> picked_up -> in_transit -> delivered
--   pending -> cancelled
CREATE TABLE deliveries (
  id                  SERIAL PRIMARY KEY,
  tracking_code       TEXT NOT NULL UNIQUE,  -- public, e.g. LAG-7KQ2MX
  customer_name       TEXT NOT NULL,
  customer_phone      TEXT NOT NULL,
  package_description TEXT NOT NULL,
  origin_id           TEXT NOT NULL REFERENCES locations(id),
  destination_id      TEXT NOT NULL REFERENCES locations(id),
  rider_id            INTEGER REFERENCES riders(id),
  status              TEXT NOT NULL DEFAULT 'pending'
                      CHECK (status IN ('pending', 'picked_up', 'in_transit', 'delivered', 'cancelled')),
  route               JSONB NOT NULL,         -- legs + path from the router
  distance_km         NUMERIC(6, 2) NOT NULL,
  eta_minutes         INTEGER,                -- minutes left, updated live
  eta_at              TIMESTAMPTZ,            -- estimated arrival time
  current_lat         DOUBLE PRECISION,
  current_lng         DOUBLE PRECISION,
  last_location_at    TIMESTAMPTZ,
  near_notified       BOOLEAN NOT NULL DEFAULT false,  -- "rider is 5 min away" sent?
  notified_eta_at     TIMESTAMPTZ,            -- ETA we last told the customer (for delay alerts)
  picked_up_at        TIMESTAMPTZ,
  delivered_at        TIMESTAMPTZ,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX deliveries_rider_idx ON deliveries (rider_id, status);

-- Audit trail: every status change, in order. Drives the customer timeline.
CREATE TABLE delivery_events (
  id          SERIAL PRIMARY KEY,
  delivery_id INTEGER NOT NULL REFERENCES deliveries(id) ON DELETE CASCADE,
  status      TEXT NOT NULL,
  note        TEXT,
  lat         DOUBLE PRECISION,
  lng         DOUBLE PRECISION,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX delivery_events_delivery_idx ON delivery_events (delivery_id, created_at);

-- Outbox of messages we "sent". SMS is simulated: we store and log it.
CREATE TABLE notifications (
  id          SERIAL PRIMARY KEY,
  delivery_id INTEGER NOT NULL REFERENCES deliveries(id) ON DELETE CASCADE,
  channel     TEXT NOT NULL CHECK (channel IN ('sms', 'in_app')),
  recipient   TEXT NOT NULL,
  message     TEXT NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX notifications_delivery_idx ON notifications (delivery_id, created_at);
