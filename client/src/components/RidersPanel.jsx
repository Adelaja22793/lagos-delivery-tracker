// Riders section of the Dispatch page: add, edit, deactivate and reactivate
// riders. Riders are never deleted, because past deliveries refer to them.
import { useState } from 'react';
import { api } from '../lib/api.js';
import { VEHICLE_ICON } from '../lib/format.js';
import { useToast } from './Toasts.jsx';

const EMPTY = { name: '', phone: '', vehicle: 'bike', plate: '' };

function RiderForm({ initial, onSave, onCancel, saving }) {
  const [f, setF] = useState(initial);
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));
  return (
    <form className="rider-form" onSubmit={(e) => { e.preventDefault(); onSave(f); }}>
      <div className="row2">
        <label>Full name
          <input required autoFocus value={f.name} onChange={set('name')} placeholder="Emeka Obi" />
        </label>
        <label>Phone
          <input required value={f.phone} onChange={set('phone')} placeholder="0803 123 4567" />
        </label>
      </div>
      <div className="row2">
        <label>Vehicle
          <select value={f.vehicle} onChange={set('vehicle')}>
            <option value="bike">🏍️ Bike</option>
            <option value="van">🚐 Van</option>
            <option value="car">🚗 Car</option>
          </select>
        </label>
        <label>Plate number
          <input value={f.plate ?? ''} onChange={set('plate')} placeholder="LND-482-QA" />
        </label>
      </div>
      <div className="job-actions">
        <button className="primary" disabled={saving}>{saving ? 'Saving…' : 'Save rider'}</button>
        <button type="button" onClick={onCancel}>Cancel</button>
      </div>
    </form>
  );
}

export default function RidersPanel({ riders, onChanged }) {
  const toast = useToast();
  const [editing, setEditing] = useState(null); // 'new' | rider id | null
  const [saving, setSaving] = useState(false);
  const [showInactive, setShowInactive] = useState(false);

  async function save(form, id) {
    setSaving(true);
    try {
      const r = id ? await api.patch(`/riders/${id}`, form) : await api.post('/riders', form);
      toast(id ? `Saved ${r.name}` : `${r.name} added. They can now pick their name in the Rider app.`, 'success');
      setEditing(null);
      onChanged();
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setSaving(false);
    }
  }

  async function setActive(r, active) {
    try {
      await api.patch(`/riders/${r.id}`, { active });
      toast(active ? `${r.name} is active again` : `${r.name} deactivated. They won't get new deliveries.`, 'success');
      onChanged();
    } catch (err) {
      toast(err.message, 'error');
    }
  }

  const active = riders.filter((r) => r.active !== false);
  const inactive = riders.filter((r) => r.active === false);
  const shown = showInactive ? [...active, ...inactive] : active;

  return (
    <div className="card">
      <div className="dl-top">
        <h2>Riders <span className="muted small">{active.length} active</span></h2>
        {editing !== 'new' && <button onClick={() => setEditing('new')}>+ Add rider</button>}
      </div>

      {editing === 'new' && <RiderForm initial={EMPTY} saving={saving} onSave={(f) => save(f)} onCancel={() => setEditing(null)} />}

      <ul className="rider-list">
        {shown.map((r) => (
          <li key={r.id} className={r.active === false ? 'inactive' : ''}>
            {editing === r.id ? (
              <RiderForm
                initial={{ name: r.name, phone: r.phone, vehicle: r.vehicle, plate: r.plate ?? '' }}
                saving={saving}
                onSave={(f) => save(f, r.id)}
                onCancel={() => setEditing(null)}
              />
            ) : (
              <>
                <div className="dl-top">
                  <strong>{VEHICLE_ICON[r.vehicle]} {r.name}</strong>
                  {r.active === false
                    ? <span className="badge status-cancelled">Inactive</span>
                    : <span className={`badge ${r.active_jobs ? 'status-in_transit' : 'status-delivered'}`}>{r.active_jobs ? `${r.active_jobs} active job${r.active_jobs > 1 ? 's' : ''}` : 'Available'}</span>}
                </div>
                <div className="small muted">
                  {r.phone}{r.plate ? ` · ${r.plate}` : ''} · {r.completed_jobs ?? 0} delivered
                </div>
                <div className="rider-row-actions">
                  <button onClick={() => setEditing(r.id)}>Edit</button>
                  {r.active === false
                    ? <button onClick={() => setActive(r, true)}>Reactivate</button>
                    : <button onClick={() => setActive(r, false)} disabled={r.active_jobs > 0} title={r.active_jobs > 0 ? 'Finish or cancel their active deliveries first' : ''}>Deactivate</button>}
                </div>
              </>
            )}
          </li>
        ))}
      </ul>
      {inactive.length > 0 && (
        <button className="link" onClick={() => setShowInactive((s) => !s)}>
          {showInactive ? 'Hide' : 'Show'} {inactive.length} inactive rider{inactive.length > 1 ? 's' : ''}
        </button>
      )}
    </div>
  );
}
