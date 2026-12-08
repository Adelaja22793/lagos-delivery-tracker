// Live congestion on each corridor, refreshed every minute.
import { useEffect, useState } from 'react';
import { api } from '../lib/api.js';
import { TRAFFIC_COLOR, fmtTime } from '../lib/format.js';

export default function TrafficPanel() {
  const [data, setData] = useState(null);
  useEffect(() => {
    const load = () => api.get('/traffic').then(setData).catch(() => {});
    load();
    const t = setInterval(load, 60_000);
    return () => clearInterval(t);
  }, []);
  if (!data) return null;
  const pill = (d) => (
    <span className="pill" style={{ background: TRAFFIC_COLOR[d.level] }}>{d.level} · {d.multiplier}×</span>
  );
  return (
    <div className="card">
      <h3>Lagos traffic now <span className="muted small">({fmtTime(data.at)})</span></h3>
      <table className="traffic">
        <thead><tr><th>Corridor</th><th>To Island</th><th>From Island</th></tr></thead>
        <tbody>
          {data.corridors.map((c) => (
            <tr key={c.id}><td>{c.name}</td><td>{pill(c.inbound)}</td><td>{pill(c.outbound)}</td></tr>
          ))}
        </tbody>
      </table>
      <p className="small muted">Multiplier = how many times longer than free-flowing traffic. Bikes feel about half of it.</p>
    </div>
  );
}
