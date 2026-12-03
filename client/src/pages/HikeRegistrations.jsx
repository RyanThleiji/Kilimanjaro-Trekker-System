import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import TrailsSubNav from '../components/TrailsSubNav.jsx';
import Modal from '../components/Modal.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { cancelHikeRegistration, getHikeRegistration, getHikeRegistrations, getTrails, updateHikeRegistration } from '../services/api.js';
import { dayKey, formatDay, todayInPark } from '../services/parkDates.js';

const STATUS_LABELS = { planned: 'Planned', active: 'On the mountain', completed: 'Completed', cancelled: 'Cancelled' };

export default function HikeRegistrations() {
  const { user, loading: authLoading, canEdit } = useAuth();
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [actionError, setActionError] = useState('');
  const [success, setSuccess] = useState('');
  const [busyId, setBusyId] = useState(null);
  const [dateFilter, setDateFilter] = useState('');
  const [showCancelled, setShowCancelled] = useState(false);
  const [reload, setReload] = useState(0);
  const [formOpen, setFormOpen] = useState(false);
  const [selected, setSelected] = useState(null);
  const [trails, setTrails] = useState([]);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');

  async function openRegistration(item) {
    setSelected(null);
    setSaveError('');
    setBusyId(item._id);
    setFormOpen(true);
    try {
      const [registration, routes] = await Promise.all([getHikeRegistration(item._id), getTrails()]);
      setSelected(registration);
      setTrails(routes);
    } catch (error) { setSaveError(error.message); }
    setBusyId(null);
  }

  async function saveRegistration(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setSaving(true);
    setSaveError('');
    try {
      const updated = await updateHikeRegistration(selected._id, {
        trailId: form.get('trailId'), hikeDate: form.get('hikeDate'),
        groupSize: Number(form.get('groupSize')), notes: form.get('notes').trim(),
      });
      setItems(current => current.map(item => item._id === updated._id ? updated : item));
      setSuccess('Registration updated.');
      setFormOpen(false);
    } catch (error) { setSaveError(error.message); }
    setSaving(false);
  }

  useEffect(() => {
    if (!user) return;
    const controller = new AbortController();
    setLoading(true);
    setLoadError('');
    getHikeRegistrations(controller.signal)
      .then(setItems)
      .catch(error => { if (!controller.signal.aborted) setLoadError(error.message); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [user, reload]);

  const visible = useMemo(() => items
    .filter(item => showCancelled || item.status !== 'cancelled')
    .filter(item => !dateFilter || dayKey(item.hikeDate) === dateFilter), [items, showCancelled, dateFilter]);

  // Group by day, as the requirements ask for trekkers "by day".
  const days = useMemo(() => {
    const groups = new Map();
    for (const item of visible) {
      const key = dayKey(item.hikeDate);
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(item);
    }
    return [...groups.entries()].sort(([a], [b]) => a.localeCompare(b));
  }, [visible]);

  async function cancel(item) {
    if (!window.confirm(`Cancel the hike on ${item.trail?.name || 'this trail'} on ${formatDay(item.hikeDate)}?`)) return;
    setBusyId(item._id);
    setActionError('');
    setSuccess('');
    try {
      await cancelHikeRegistration(item._id);
      setItems(current => current.map(entry => (entry._id === item._id ? { ...entry, status: 'cancelled' } : entry)));
      setSuccess('Registration cancelled.');
    } catch (error) {
      setActionError(error.message);
    }
    setBusyId(null);
  }

  if (authLoading) return <main className="auth-page"><p role="status">Checking your login…</p></main>;
  if (!user) {
    return (
      <main className="auth-page">
        <TrailsSubNav />
        <section className="auth-card">
          <h1>Hike registrations</h1>
          <p>Log in to see your registered hikes, or plan a new trip first.</p>
          <div className="trail-actions">
            <Link className="primary-button" to="/login" state={{ from: '/hike-registrations' }}>Log in</Link>
            <Link className="secondary-button" to="/plan">Plan a trip</Link>
          </div>
        </section>
      </main>
    );
  }

  return (
    <main className="auth-page wide trails-page">
      <TrailsSubNav />
      <section aria-labelledby="hikes-heading" aria-busy={loading}>
        <div className="trail-list-header">
          <h1 id="hikes-heading">{canEdit ? 'Hike registrations' : 'My hikes'}</h1>
          <Link className="primary-button" to="/plan">Plan a trip</Link>
        </div>
        <p className="form-hint">
          {canEdit
            ? 'Every trekker registered to hike, grouped by day.'
            : 'The hikes you have registered. Rangers can see these so they know who is on the mountain.'}
        </p>

        <div className="trail-filters">
          <label>
            Show one day
            <input type="date" value={dateFilter} onChange={event => setDateFilter(event.target.value)} />
          </label>
          {dateFilter && <button className="secondary-button" onClick={() => setDateFilter('')}>Show all days</button>}
          <label className="inline-check">
            <input type="checkbox" checked={showCancelled} onChange={event => setShowCancelled(event.target.checked)} />
            Show cancelled
          </label>
        </div>

        <p className="form-success" role="status">{success}</p>
        {actionError && <p className="form-error" role="alert">{actionError}</p>}
        {loading && <p role="status">Loading hikes…</p>}
        {loadError && (
          <div>
            <p className="form-error" role="alert">{loadError}</p>
            <button className="secondary-button" onClick={() => setReload(current => current + 1)}>Try again</button>
          </div>
        )}

        {!loading && !loadError && days.length === 0 && (
          <p>{items.length === 0
            ? <>No hikes are registered yet. <Link to="/plan">Plan a trip</Link> to add one.</>
            : 'No hikes match these filters.'}</p>
        )}

        {!loading && !loadError && days.map(([key, group]) => {
          const active = group.filter(item => item.status !== 'cancelled');
          const trekkers = active.reduce((sum, item) => sum + (item.groupSize || 1), 0);
          return (
            <section className="hike-day" key={key} aria-label={formatDay(key)}>
              <h2>{formatDay(key)}</h2>
              <p className="hike-day-total">
                {active.length} {active.length === 1 ? 'registration' : 'registrations'} · {trekkers} {trekkers === 1 ? 'trekker' : 'trekkers'}
              </p>
              <div className="users-table-wrap">
                <table className="users-table">
                  <thead>
                    <tr>
                      <th>Trail</th>
                      {canEdit && <th>Trekker</th>}
                      <th>Hikers</th>
                      <th>Status</th>
                      <th>Notes</th>
                      <th><span className="visually-hidden">Actions</span></th>
                    </tr>
                  </thead>
                  <tbody>
                    {group.map(item => (
                      <tr key={item._id} className={item.status === 'cancelled' ? 'cancelled-row' : ''}>
                        <td>{item.trail?.name || 'Deleted trail'}</td>
                        {canEdit && (
                          <td>
                            {item.trekker ? <>{item.trekker.name}<small className="trail-updated">@{item.trekker.username}{item.trekker.email ? ` · ${item.trekker.email}` : ''}</small></> : 'Deleted account'}
                          </td>
                        )}
                        <td>{item.groupSize}</td>
                        <td>{STATUS_LABELS[item.status] || item.status}</td>
                        <td>{item.notes || '—'}</td>
                        <td>
                          <button className="secondary-button" disabled={Boolean(busyId)} onClick={() => openRegistration(item)}>{item.status === 'planned' ? 'View / edit' : 'View'}</button>
                          {(item.status === 'planned' || item.status === 'active') && (
                            <button className="secondary-button delete-button" disabled={busyId === item._id} onClick={() => cancel(item)}>Cancel</button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          );
        })}
      </section>
      <Modal open={formOpen} title={selected?.status === 'planned' ? 'Edit hike' : 'Hike details'} onClose={() => setFormOpen(false)} dismissible={!saving && !busyId} className="trails-page">
        {!selected && !saveError && <p role="status">Loading registration…</p>}
        {saveError && <p className="form-error" role="alert">{saveError}</p>}
        {selected && <form onSubmit={saveRegistration}>
          <fieldset className="trail-form-fields" disabled={saving || selected.status !== 'planned'}>
            <div className="trail-form-grid">
              <label>Trail<select name="trailId" defaultValue={selected.trail?._id} required>
                <option value="">Choose a trail</option>
                {trails.map(trail => <option key={trail._id} value={trail._id} disabled={trail.status === 'closed'}>{trail.name}{trail.status === 'closed' ? ' (closed)' : ''}</option>)}
              </select></label>
              <label>Hike date<input name="hikeDate" type="date" min={todayInPark()} defaultValue={dayKey(selected.hikeDate)} required /></label>
              <label>Number of hikers<input name="groupSize" type="number" min="1" max="20" defaultValue={selected.groupSize} required /></label>
            </div>
            <label>Notes for the rangers<textarea name="notes" maxLength={500} defaultValue={selected.notes} rows="3" /></label>
            {selected.status === 'planned' && <button className="primary-button" type="submit">{saving ? 'Saving…' : 'Save Changes'}</button>}
          </fieldset>
        </form>}
      </Modal>
    </main>
  );
}
