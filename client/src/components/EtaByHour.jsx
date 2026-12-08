// Bar chart: how long the same trip takes if you leave at each hour today.
// This is where the Lagos rush hour becomes visible.
import { fmtHour, fmtMinutes } from '../lib/format.js';

export default function EtaByHour({ byHour, currentHour }) {
  if (!byHour?.length) return null;
  const max = Math.max(...byHour.map((h) => h.minutes));
  const min = Math.min(...byHour.map((h) => h.minutes));
  const best = byHour.filter((h) => h.hour >= 6 && h.hour <= 21).sort((a, b) => a.minutes - b.minutes)[0];
  return (
    <div className="eta-chart">
      <div className="eta-bars" role="img" aria-label="Trip time by departure hour">
        {byHour.map((h) => {
          const level = (h.minutes - min) / Math.max(1, max - min);
          const color = level > 0.66 ? '#c92a2a' : level > 0.33 ? '#e8590c' : '#1a9850';
          return (
            <div key={h.hour} className={`eta-bar ${h.hour === currentHour ? 'now' : ''}`} title={`Leave ${fmtHour(h.hour)}: ${fmtMinutes(h.minutes)} via ${h.via}`}>
              <div style={{ height: `${(h.minutes / max) * 100}%`, background: color }} />
            </div>
          );
        })}
      </div>
      <div className="eta-axis">
        <span>12am</span><span>6am</span><span>12pm</span><span>6pm</span><span>11pm</span>
      </div>
      <p className="small muted">
        Fastest daytime departure: <strong>{fmtHour(best.hour)}</strong> ({fmtMinutes(best.minutes)}). Worst: {fmtMinutes(max)}.
      </p>
    </div>
  );
}
