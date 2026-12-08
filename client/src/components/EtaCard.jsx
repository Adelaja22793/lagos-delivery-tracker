import { fmtMinutes, fmtTime } from '../lib/format.js';

export default function EtaCard({ delivery }) {
  const { status, etaMinutes, etaAt, deliveredAt, route } = delivery;
  if (status === 'delivered') {
    return <div className="eta big done">Delivered at {fmtTime(deliveredAt)} ✅</div>;
  }
  if (status === 'cancelled') return <div className="eta big">Cancelled</div>;
  return (
    <div className="eta big">
      <div className="small muted">{status === 'pending' ? 'If picked up now, arrives in' : 'Arriving in'}</div>
      <div className="eta-minutes">{fmtMinutes(etaMinutes)}</div>
      <div className="small">around <strong>{fmtTime(etaAt)}</strong>{route?.via ? ` · via ${route.via}` : ''}</div>
    </div>
  );
}
