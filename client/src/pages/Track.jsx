// PUBLIC tracking page: what the customer opens from the SMS link.
// Loads once over HTTP, then stays live over Socket.IO.
import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { api } from '../lib/api.js';
import { useRoom } from '../lib/socket.js';
import { applyLocation, fmtTime, VEHICLE_ICON } from '../lib/format.js';
import DeliveryMap from '../components/DeliveryMap.jsx';
import StatusBadge from '../components/StatusBadge.jsx';
import StatusTimeline from '../components/StatusTimeline.jsx';
import EtaCard from '../components/EtaCard.jsx';
import { useToast } from '../components/Toasts.jsx';

function showBrowserNotification(text) {
  if ('Notification' in window && Notification.permission === 'granted' && document.hidden) {
    new Notification('Lagos Logistics', { body: text });
  }
}

export default function Track() {
  const { code } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const [input, setInput] = useState(code ?? '');
  const [delivery, setDelivery] = useState(null);
  const [error, setError] = useState(null);
  const [messages, setMessages] = useState([]);
  const [notifyPermission, setNotifyPermission] = useState(() => ('Notification' in window ? Notification.permission : 'unsupported'));

  useEffect(() => {
    setDelivery(null);
    setError(null);
    setMessages([]);
    if (!code) return;
    api.get(`/track/${code}`).then(setDelivery).catch((e) => setError(e.message));
  }, [code]);

  const trackingCode = delivery?.trackingCode;
  useRoom(trackingCode ? `track:${trackingCode}` : null, {
    'delivery:update': setDelivery,
    'delivery:location': (p) => setDelivery((d) => (d ? applyLocation(d, p) : d)),
    notification: (n) => {
      setMessages((m) => [n, ...m]);
      toast(n.message, 'info');
      showBrowserNotification(n.message);
    },
  });

  function lookup(e) {
    e.preventDefault();
    if (input.trim()) navigate(`/track/${input.trim().toUpperCase()}`);
  }

  async function enableNotifications() {
    setNotifyPermission(await Notification.requestPermission());
  }

  return (
    <div className="track">
      <form className="track-search" onSubmit={lookup}>
        <input value={input} onChange={(e) => setInput(e.target.value)} placeholder="Tracking code, e.g. LAG-DEMO42" />
        <button className="primary">Track</button>
      </form>

      {error && <div className="card error">{error}</div>}
      {code && !delivery && !error && <p className="muted">Loading…</p>}

      {delivery && (
        <div className="track-grid">
          <div className="col">
            <div className="card">
              <div className="dl-top">
                <code>{delivery.trackingCode}</code>
                <StatusBadge status={delivery.status} />
              </div>
              <h2>Hi {delivery.customerFirstName} 👋</h2>
              <p>{delivery.packageDescription}</p>
              <p className="small muted">{delivery.origin.name} → {delivery.destination.name} · {delivery.distanceKm} km</p>
              <EtaCard delivery={delivery} />
              {delivery.rider && (
                <p className="small">{VEHICLE_ICON[delivery.rider.vehicle]} Your rider: <strong>{delivery.rider.firstName}</strong></p>
              )}
              {delivery.current?.at && delivery.status !== 'delivered' && (
                <p className="small muted">Last location update {fmtTime(delivery.current.at)}</p>
              )}
              {notifyPermission === 'default' && (
                <button onClick={enableNotifications}>🔔 Notify me when the status changes</button>
              )}
            </div>
            <div className="card">
              <h3>Progress</h3>
              <StatusTimeline status={delivery.status} events={delivery.events} />
            </div>
            {messages.length > 0 && (
              <div className="card">
                <h3>Updates</h3>
                <ul className="outbox">{messages.map((m) => <li key={m.id}><span className="small muted">{fmtTime(m.createdAt)}</span> {m.message}</li>)}</ul>
              </div>
            )}
          </div>
          <div className="card wide">
            <DeliveryMap delivery={delivery} followRider={delivery.status === 'in_transit'} height={520} />
            <p className="small muted legend">
              Route colour shows traffic when the trip was booked: <span style={{ color: '#1a9850' }}>■</span> light{' '}
              <span style={{ color: '#f2b705' }}>■</span> moderate <span style={{ color: '#e8590c' }}>■</span> heavy{' '}
              <span style={{ color: '#c92a2a' }}>■</span> standstill
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
