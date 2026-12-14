// The rider's phone app: see assigned jobs and move each one through
// pickup -> in transit -> delivered. Location comes from the phone's GPS
// or from the server-side drive simulator.
import { useEffect, useRef, useState } from 'react';
import { api } from '../lib/api.js';
import { useRoom } from '../lib/socket.js';
import { applyLocation, fmtMinutes, fmtTime, NEXT_ACTION, VEHICLE_ICON } from '../lib/format.js';
import DeliveryMap from '../components/DeliveryMap.jsx';
import StatusBadge from '../components/StatusBadge.jsx';
import { useToast } from '../components/Toasts.jsx';

export default function Rider() {
  const toast = useToast();
  const [riders, setRiders] = useState([]);
  const [riderId, setRiderId] = useState(() => localStorage.getItem('riderId') ?? '');
  const [jobs, setJobs] = useState([]);
  const [openId, setOpenId] = useState(null);
  const [simulating, setSimulating] = useState({});
  const [speedup, setSpeedup] = useState(30);
  const [gpsFor, setGpsFor] = useState(null);
  const watchRef = useRef(null);

  useEffect(() => { api.get('/riders').then(setRiders); }, []);

  useEffect(() => {
    localStorage.setItem('riderId', riderId);
    if (!riderId) return setJobs([]);
    api.get(`/deliveries?riderId=${riderId}`).then((list) => {
      setJobs(list);
      setOpenId((id) => id ?? list.find((d) => d.status !== 'delivered' && d.status !== 'cancelled')?.id ?? null);
    });
  }, [riderId]);

  useRoom(riderId ? `rider:${riderId}` : null, {
    'delivery:update': (d) => {
      setJobs((list) => (list.some((x) => x.id === d.id) ? list.map((x) => (x.id === d.id ? d : x)) : [d, ...list]));
      if (d.status === 'delivered' || d.status === 'cancelled') setSimulating((s) => ({ ...s, [d.id]: false }));
    },
    'delivery:location': (p) => setJobs((list) => list.map((d) => (d.id === p.id ? applyLocation(d, p) : d))),
  });
  useRoom('riders', { 'riders:changed': () => api.get('/riders').then(setRiders) });

  // Stop GPS sharing when leaving the page
  useEffect(() => () => watchRef.current != null && navigator.geolocation.clearWatch(watchRef.current), []);

  async function advance(d) {
    const next = NEXT_ACTION[d.status];
    try {
      await api.post(`/deliveries/${d.id}/status`, { status: next.status, riderId: Number(riderId), ...(d.current ?? {}) });
      toast(`${d.trackingCode}: ${next.label.toLowerCase()} ✓ Customer notified.`, 'success');
    } catch (err) {
      toast(err.message, 'error');
    }
  }

  async function toggleSimulation(d) {
    try {
      if (simulating[d.id]) {
        await api.del(`/deliveries/${d.id}/simulate`);
        setSimulating((s) => ({ ...s, [d.id]: false }));
      } else {
        await api.post(`/deliveries/${d.id}/simulate`, { speedup });
        setSimulating((s) => ({ ...s, [d.id]: true }));
        toast(`Simulating the drive at ${speedup}× speed`, 'info');
      }
    } catch (err) {
      toast(err.message, 'error');
    }
  }

  function toggleGps(d) {
    if (gpsFor === d.id) {
      navigator.geolocation.clearWatch(watchRef.current);
      watchRef.current = null;
      return setGpsFor(null);
    }
    if (!navigator.geolocation) return toast('This browser has no GPS access', 'error');
    if (watchRef.current != null) navigator.geolocation.clearWatch(watchRef.current);
    watchRef.current = navigator.geolocation.watchPosition(
      (pos) => api.post(`/deliveries/${d.id}/location`, { lat: pos.coords.latitude, lng: pos.coords.longitude, riderId: Number(riderId) })
        .catch((err) => toast(err.message, 'error')),
      (err) => toast(`GPS: ${err.message}`, 'error'),
      { enableHighAccuracy: true, maximumAge: 10_000 },
    );
    setGpsFor(d.id);
    toast('Sharing your live location. (Outside Lagos? Your ETA will look odd. Use “Simulate drive” instead.)', 'info');
  }

  const me = riders.find((r) => String(r.id) === String(riderId));
  const activeJobs = jobs.filter((d) => ['pending', 'picked_up', 'in_transit'].includes(d.status));
  const doneJobs = jobs.filter((d) => !['pending', 'picked_up', 'in_transit'].includes(d.status));
  const open = jobs.find((d) => d.id === openId);

  return (
    <div className="rider">
      <div className="card rider-head">
        <label>I am
          <select value={riderId} onChange={(e) => { setRiderId(e.target.value); setOpenId(null); }}>
            <option value="">Choose rider…</option>
            {riders.filter((r) => r.active !== false || String(r.id) === String(riderId)).map((r) => <option key={r.id} value={r.id}>{VEHICLE_ICON[r.vehicle]} {r.name}{r.active === false ? ' (inactive)' : ''}</option>)}
          </select>
        </label>
        {me && <span className="muted small">{me.plate} · {activeJobs.length} active job(s)</span>}
        <label className="small">Simulation speed
          <select value={speedup} onChange={(e) => setSpeedup(Number(e.target.value))}>
            {[10, 30, 60, 120].map((s) => <option key={s} value={s}>{s}×</option>)}
          </select>
        </label>
      </div>

      {!riderId && <p className="muted">Pick a rider to see their jobs. (No login in this learning version; see README.)</p>}

      {riderId && (
        <div className="rider-grid">
          <div>
            {activeJobs.length === 0 && <p className="muted">No active jobs. Book one from Dispatch.</p>}
            {activeJobs.map((d) => {
              const next = NEXT_ACTION[d.status];
              return (
                <div key={d.id} className={`card job ${openId === d.id ? 'selected' : ''}`} onClick={() => setOpenId(d.id)}>
                  <div className="dl-top"><code>{d.trackingCode}</code><StatusBadge status={d.status} /></div>
                  <div className="job-route"><strong>{d.origin.name}</strong> → <strong>{d.destination.name}</strong></div>
                  <div className="small">{d.packageDescription}</div>
                  <div className="small muted">Customer: {d.customer.name} · <a href={`tel:${d.customer.phone}`}>{d.customer.phone}</a></div>
                  <div className="small">ETA {fmtMinutes(d.etaMinutes)} (≈{fmtTime(d.etaAt)}) via {d.route.via}</div>
                  <div className="job-actions" onClick={(e) => e.stopPropagation()}>
                    {next && <button className="primary" onClick={() => advance(d)}>{next.label}</button>}
                    <button onClick={() => toggleSimulation(d)}>{simulating[d.id] ? '⏸ Stop simulation' : '▶ Simulate drive'}</button>
                    {d.status !== 'pending' && (
                      <button onClick={() => toggleGps(d)}>{gpsFor === d.id ? '📡 Stop GPS' : '📡 Share my GPS'}</button>
                    )}
                  </div>
                </div>
              );
            })}
            {doneJobs.length > 0 && (
              <details className="card">
                <summary>Completed ({doneJobs.length})</summary>
                <ul className="plain">
                  {doneJobs.map((d) => <li key={d.id}><code>{d.trackingCode}</code> {d.origin.name} → {d.destination.name} <StatusBadge status={d.status} /></li>)}
                </ul>
              </details>
            )}
          </div>
          <div className="card">
            {open ? <DeliveryMap delivery={open} followRider={simulating[open.id] || gpsFor === open.id} height={480} /> : <p className="muted">Select a job to see the route.</p>}
          </div>
        </div>
      )}
    </div>
  );
}
