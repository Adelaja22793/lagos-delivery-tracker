// Dispatcher dashboard: book a delivery, see every delivery update live,
// and read the outbox of (simulated) SMS notifications.
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../lib/api.js';
import { useRoom } from '../lib/socket.js';
import { applyLocation, fmtMinutes, fmtTime, fmtDateTime, VEHICLE_ICON } from '../lib/format.js';
import DeliveryMap from '../components/DeliveryMap.jsx';
import StatusBadge from '../components/StatusBadge.jsx';
import EtaByHour from '../components/EtaByHour.jsx';
import TrafficPanel from '../components/TrafficPanel.jsx';
import StatusTimeline from '../components/StatusTimeline.jsx';
import RidersPanel from '../components/RidersPanel.jsx';
import { useToast } from '../components/Toasts.jsx';

const EMPTY_FORM = { customerName: '', customerPhone: '', packageDescription: '', originId: '', destinationId: '', riderId: '' };

export default function Dispatch() {
  const toast = useToast();
  const [locations, setLocations] = useState([]);
  const [riders, setRiders] = useState([]);
  const [deliveries, setDeliveries] = useState([]);
  const [outbox, setOutbox] = useState([]);
  const [form, setForm] = useState(EMPTY_FORM);
  const [rain, setRain] = useState(false);
  const [quote, setQuote] = useState(null);
  const [selectedId, setSelectedId] = useState(null);
  const [selected, setSelected] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api.get('/locations').then(setLocations);
    api.get('/riders').then(setRiders);
    api.get('/deliveries').then(setDeliveries);
    api.get('/notifications').then(setOutbox);
  }, []);

  // Live updates for everything
  useRoom('dispatch', {
    'delivery:update': (d) => {
      setDeliveries((list) => [d, ...list.filter((x) => x.id !== d.id)].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)));
      setSelected((s) => (s?.id === d.id ? d : s));
      api.get('/riders').then(setRiders);
    },
    'delivery:location': (p) => {
      setDeliveries((list) => list.map((d) => (d.id === p.id ? applyLocation(d, p) : d)));
      setSelected((s) => (s?.id === p.id ? applyLocation(s, p) : s));
    },
    notification: (n) => {
      if (n.channel === 'sms') setOutbox((o) => [n, ...o].slice(0, 50));
    },
    'riders:changed': () => loadRiders(),
  });

  const loadRiders = () => api.get('/riders').then(setRiders);

  useEffect(() => {
    if (!selectedId) return setSelected(null);
    api.get(`/deliveries/${selectedId}`).then(setSelected);
  }, [selectedId]);

  const rider = riders.find((r) => String(r.id) === String(form.riderId));

  // Price the trip as soon as origin and destination are chosen.
  useEffect(() => {
    const { originId, destinationId } = form;
    if (!originId || !destinationId || originId === destinationId) return setQuote(null);
    const qs = new URLSearchParams({ origin: originId, destination: destinationId, vehicle: rider?.vehicle ?? 'bike', rain });
    api.get(`/eta?${qs}`).then(setQuote).catch((e) => toast(e.message, 'error'));
  }, [form.originId, form.destinationId, rider?.vehicle, rain]); // eslint-disable-line react-hooks/exhaustive-deps

  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    try {
      const d = await api.post('/deliveries', { ...form, riderId: form.riderId ? Number(form.riderId) : null });
      toast(`Booked ${d.trackingCode}. SMS sent to ${d.customer.name}.`, 'success');
      setForm(EMPTY_FORM);
      setQuote(null);
      setSelectedId(d.id);
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  }

  async function cancel(id) {
    try {
      await api.post(`/deliveries/${id}/status`, { status: 'cancelled' });
    } catch (err) {
      toast(err.message, 'error');
    }
  }

  const active = useMemo(() => deliveries.filter((d) => ['pending', 'picked_up', 'in_transit'].includes(d.status)), [deliveries]);
  const lagosHour = Number(new Date().toLocaleString('en-GB', { timeZone: 'Africa/Lagos', hour: '2-digit', hour12: false }));

  return (
    <div className="dispatch">
      <section className="col">
        <form className="card" onSubmit={submit}>
          <h2>Book a delivery</h2>
          <div className="row2">
            <label>Pickup from
              <select required value={form.originId} onChange={set('originId')}>
                <option value="">Choose area…</option>
                {locations.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
              </select>
            </label>
            <label>Deliver to
              <select required value={form.destinationId} onChange={set('destinationId')}>
                <option value="">Choose area…</option>
                {locations.filter((l) => l.id !== form.originId).map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
              </select>
            </label>
          </div>
          <label>Package
            <input required value={form.packageDescription} onChange={set('packageDescription')} placeholder="e.g. 2 pairs of shoes from Balogun" />
          </label>
          <div className="row2">
            <label>Customer name
              <input required value={form.customerName} onChange={set('customerName')} placeholder="Amaka Okoro" />
            </label>
            <label>Customer phone
              <input required value={form.customerPhone} onChange={set('customerPhone')} placeholder="+234 803 000 0000" />
            </label>
          </div>
          <label>Rider
            <select required value={form.riderId} onChange={set('riderId')}>
              <option value="">Assign a rider…</option>
              {riders.filter((r) => r.active !== false).map((r) => (
                <option key={r.id} value={r.id}>{VEHICLE_ICON[r.vehicle]} {r.name} ({r.active_jobs} active)</option>
              ))}
            </select>
          </label>

          {quote && (
            <div className="quote">
              <div className="quote-head">
                <div>
                  <div className="eta-minutes">{fmtMinutes(quote.minutes)}</div>
                  <div className="small muted">{quote.distanceKm} km via {quote.via} · arrives ~{fmtTime(quote.arriveAt)}</div>
                </div>
                <label className="check"><input type="checkbox" checked={rain} onChange={(e) => setRain(e.target.checked)} /> Raining 🌧️</label>
              </div>
              <EtaByHour byHour={quote.byHour} currentHour={lagosHour} />
            </div>
          )}
          <button className="primary" disabled={busy}>{busy ? 'Booking…' : 'Book and notify customer'}</button>
        </form>

        <RidersPanel riders={riders} onChanged={loadRiders} />

        <div className="card">
          <h2>Deliveries <span className="muted small">{active.length} active</span></h2>
          <ul className="delivery-list">
            {deliveries.map((d) => (
              <li key={d.id} className={selectedId === d.id ? 'selected' : ''} onClick={() => setSelectedId(d.id)}>
                <div className="dl-top">
                  <code>{d.trackingCode}</code>
                  <StatusBadge status={d.status} />
                </div>
                <div>{d.origin.name} → {d.destination.name}</div>
                <div className="small muted">
                  {d.rider ? `${VEHICLE_ICON[d.rider.vehicle]} ${d.rider.name}` : 'No rider'} ·{' '}
                  {d.status === 'delivered' ? `delivered ${fmtDateTime(d.deliveredAt)}` : d.etaMinutes != null ? `ETA ${fmtMinutes(d.etaMinutes)}` : ''}
                </div>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="col wide">
        <div className="card">
          {selected ? (
            <>
              <div className="detail-head">
                <div>
                  <h2>{selected.trackingCode} <StatusBadge status={selected.status} /></h2>
                  <div className="muted">{selected.packageDescription} · for {selected.customer.name} ({selected.customer.phone})</div>
                </div>
                <div className="actions">
                  <Link className="button" to={`/track/${selected.trackingCode}`} target="_blank">Open tracking link ↗</Link>
                  {selected.status === 'pending' && <button onClick={() => cancel(selected.id)}>Cancel</button>}
                  <button onClick={() => setSelectedId(null)}>Close</button>
                </div>
              </div>
              <DeliveryMap delivery={selected} />
              <div className="row2">
                <StatusTimeline status={selected.status} events={selected.events} />
                <div>
                  <div className="eta-minutes">{selected.status === 'delivered' ? 'Delivered' : fmtMinutes(selected.etaMinutes)}</div>
                  <div className="small muted">{selected.distanceKm} km via {selected.route.via}{selected.etaAt && selected.status !== 'delivered' ? ` · ETA ${fmtTime(selected.etaAt)}` : ''}</div>
                </div>
              </div>
            </>
          ) : (
            <>
              <h2>{quote ? 'Route preview' : 'Lagos'}</h2>
              <DeliveryMap route={quote} areas={locations} />
              {!quote && <p className="muted small">Choose a pickup and drop-off to see the fastest route right now, coloured by traffic. Click a delivery to follow it.</p>}
            </>
          )}
        </div>

        <div className="row2 top">
          <TrafficPanel />
          <div className="card">
            <h3>SMS outbox <span className="muted small">(simulated)</span></h3>
            <ul className="outbox">
              {outbox.map((n) => (
                <li key={n.id}>
                  <div className="small muted">{fmtTime(n.createdAt)} · {n.recipient} · {n.trackingCode}</div>
                  <div>{n.message}</div>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>
    </div>
  );
}
