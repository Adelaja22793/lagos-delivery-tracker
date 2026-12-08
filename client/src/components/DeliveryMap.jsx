// Leaflet map with OpenStreetMap tiles (free, no API key).
// Draws the route coloured by traffic, the pickup and drop-off points and
// the rider's live position.
import { useEffect } from 'react';
import { MapContainer, TileLayer, Marker, Polyline, Tooltip, useMap } from 'react-leaflet';
import L from 'leaflet';
import { TRAFFIC_COLOR, VEHICLE_ICON } from '../lib/format.js';

const LAGOS_CENTER = [6.5, 3.39];

// divIcons are plain HTML, which avoids Leaflet's default-marker image
// path problem with bundlers and lets us use emoji.
const icon = (emoji, cls = '') =>
  L.divIcon({ className: `map-pin ${cls}`, html: `<span>${emoji}</span>`, iconSize: [34, 34], iconAnchor: [17, 17] });

const pickupIcon = icon('📦', 'pickup');
const dropoffIcon = icon('🏁', 'dropoff');
const areaIcon = icon('•', 'area');

function FitBounds({ points, follow }) {
  const map = useMap();
  const key = JSON.stringify(points);
  useEffect(() => {
    if (points.length > 1) map.fitBounds(points, { padding: [40, 40], maxZoom: 14 });
    else if (points.length === 1) map.setView(points[0], 13);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  useEffect(() => {
    if (follow) map.panTo(follow, { animate: true });
  }, [follow?.[0], follow?.[1]]); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}

/**
 * @param {object} props
 * @param {object} [props.delivery]  delivery view from the API
 * @param {Array}  [props.route]     route from /api/eta (preview before booking)
 * @param {Array}  [props.areas]     locations to show as dots when nothing is selected
 * @param {boolean}[props.followRider]
 */
export default function DeliveryMap({ delivery, route, areas = [], followRider = false, height = 420 }) {
  const legs = delivery?.route?.legs ?? route?.legs ?? [];
  const origin = delivery?.origin ?? (route && { lat: route.path[0][0], lng: route.path[0][1], name: route.legs[0].fromName });
  const destination = delivery?.destination ?? (route && { lat: route.path.at(-1)[0], lng: route.path.at(-1)[1], name: route.legs.at(-1).toName });
  const rider = delivery?.current && delivery.status !== 'delivered' ? delivery.current : null;
  const riderIcon = icon(VEHICLE_ICON[delivery?.rider?.vehicle] ?? '🏍️', 'rider');

  const boundsPoints = legs.length ? [legs[0].coords[0], ...legs.map((l) => l.coords[1])] : areas.map((a) => [a.lat, a.lng]);

  return (
    <div className="map-wrap" style={{ height }}>
      <MapContainer center={LAGOS_CENTER} zoom={11} scrollWheelZoom style={{ height: '100%', width: '100%' }}>
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />
        <FitBounds points={boundsPoints} follow={followRider && rider ? [rider.lat, rider.lng] : null} />

        {!legs.length && areas.map((a) => (
          <Marker key={a.id} position={[a.lat, a.lng]} icon={areaIcon}>
            <Tooltip>{a.name}</Tooltip>
          </Marker>
        ))}

        {legs.map((leg, i) => (
          <Polyline key={i} positions={leg.coords} pathOptions={{ color: TRAFFIC_COLOR[leg.level] ?? '#555', weight: 6, opacity: 0.85 }}>
            <Tooltip sticky>
              {leg.fromName} → {leg.toName}<br />
              {leg.corridorName}: {leg.level} traffic ({leg.multiplier}× normal)
            </Tooltip>
          </Polyline>
        ))}

        {origin && (
          <Marker position={[origin.lat, origin.lng]} icon={pickupIcon}>
            <Tooltip>Pickup: {origin.name}</Tooltip>
          </Marker>
        )}
        {destination && (
          <Marker position={[destination.lat, destination.lng]} icon={dropoffIcon}>
            <Tooltip>Drop-off: {destination.name}</Tooltip>
          </Marker>
        )}
        {rider && (
          <Marker position={[rider.lat, rider.lng]} icon={riderIcon} zIndexOffset={1000}>
            <Tooltip>Rider is here</Tooltip>
          </Marker>
        )}
      </MapContainer>
    </div>
  );
}
