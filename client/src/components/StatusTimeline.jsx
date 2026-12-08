// Pickup -> in transit -> delivered progress, with times from the event log.
import { STATUS_STEPS, STATUS_LABEL, fmtTime } from '../lib/format.js';

export default function StatusTimeline({ status, events = [] }) {
  if (status === 'cancelled') return <p className="muted">This delivery was cancelled.</p>;
  const reached = STATUS_STEPS.indexOf(status);
  const eventFor = (s) => [...events].reverse().find((e) => e.status === s);
  return (
    <ol className="timeline">
      {STATUS_STEPS.map((s, i) => {
        const ev = eventFor(s);
        const state = i < reached || status === 'delivered' ? 'done' : i === reached ? 'current' : 'todo';
        return (
          <li key={s} className={state}>
            <span className="dot" />
            <div>
              <strong>{s === 'pending' ? 'Order booked' : STATUS_LABEL[s]}</strong>
              {ev && <span className="muted"> · {fmtTime(ev.createdAt)}</span>}
              {ev?.note && <div className="muted small">{ev.note}</div>}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
