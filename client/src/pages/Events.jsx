import { useEffect, useState } from 'react';
import Modal from '../components/Modal.jsx';
import ReadOnlyNotice from '../components/ReadOnlyNotice.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { createEvent, getEvents, updateEvent, deleteEvent } from '../services/api.js';
import { eventDayKey, eventEndTime, eventTime, isAllDayEvent } from '../services/parkDates.js';

const CATEGORIES = [
  ['weather', 'Weather'],
  ['construction', 'Construction'],
  ['local_event', 'Local event'],
  ['emergency', 'Emergency'],
  ['trail', 'Trail'],
];
const categoryLabel = value => CATEGORIES.find(([key]) => key === value)?.[1] || value;

const dateFormat = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric' });

function formatDate(value) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : dateFormat.format(date);
}

function dateRange(event) {
  if (!isAllDayEvent(event)) {
    const stamp = value => value ? `${formatDate(eventDayKey(value))} ${eventTime(value)}` : '';
    return [stamp(event.startDate), stamp(event.endDate)].filter(Boolean).join(' – ') + ' EAT';
  }
  const start = event.startDate ? formatDate(event.startDate) : '';
  const end = event.endDate ? formatDate(event.endDate) : '';
  if (start && end) return start === end ? start : `${start} – ${end}`;
  if (start) return `From ${start}`;
  return end ? `Until ${end}` : '';
}

const toIsoDate = (date, time, timed) => date ? new Date(`${date}T${timed ? `${time}:00+03:00` : '00:00:00.000Z'}`).toISOString() : null;
const hasEnded = event => Boolean(event.endDate) && eventEndTime(event) <= Date.now();
const sortTime = event => new Date(event.startDate || event.createdAt || 0).getTime() || 0;

export default function Events() {
  const { canEdit } = useAuth();
  const [events, setEvents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [saveError, setSaveError] = useState('');
  const [saving, setSaving] = useState(false);
  const [success, setSuccess] = useState('');
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');
  const [reload, setReload] = useState(0);
  const [query, setQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState('all');
  const [categoryFilter, setCategoryFilter] = useState('all');

  useEffect(() => {
    const controller = new AbortController();
    async function loadEvents() {
      setLoading(true);
      setLoadError('');
      try {
        const data = await getEvents(controller.signal);
        if (!controller.signal.aborted) setEvents(data);
      } catch (error) {
        if (!controller.signal.aborted) {
          // TypeError means the browser could not reach the server at all.
          setLoadError(error instanceof TypeError
            ? 'Unable to load events. Check that the backend is running and try again.'
            : error.message);
        }
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    loadEvents();
    return () => controller.abort();
  }, [reload]);

  async function handleSubmit(submitEvent) {
    submitEvent.preventDefault();
    const form = submitEvent.currentTarget;
    const fields = new FormData(form);
    const startDate = fields.get('startDate');
    const endDate = fields.get('endDate');
    const startTime = fields.get('startTime');
    const endTime = fields.get('endTime');
    const timed = Boolean(startTime || endTime);
    setSuccess('');
    if ((startTime && !startDate) || (endTime && !endDate)) {
      setSaveError('Choose a date for each event time.');
      return;
    }
    const start = toIsoDate(startDate, startTime || '00:00', timed);
    const end = toIsoDate(endDate, endTime || '23:59', timed);
    if (start && end && new Date(end) < new Date(start)) {
      setSaveError('The end date cannot be before the start date.');
      return;
    }
    const event = {
      title: fields.get('title').trim(),
      type: fields.get('type'),
      category: fields.get('category'),
      location: fields.get('location').trim(),
      description: fields.get('description').trim(),
      startDate: start,
      endDate: end,
      allDay: !timed,
    };
    setSaving(true);
    setSaveError('');
    try {
      const saved = editing ? await updateEvent(editing._id, event) : await createEvent(event);
      setEvents(current => editing
        ? current.map(item => item._id === saved._id ? saved : item)
        : [...current, saved]);
      form.reset();
      setSuccess(`${saved.title} was ${editing ? 'updated' : 'added'}.`);
      setEditing(null);
      setFormOpen(false);
    } catch (error) {
      setSaveError(error instanceof TypeError
        ? 'Unable to reach the backend. Check that it is running and try again.'
        : error.message);
    } finally {
      setSaving(false);
    }
  }

  function openForm(event) {
    setEditing(event);
    setSaveError('');
    setSuccess('');
    setFormOpen(true);
  }

  async function handleDelete(event) {
    if (!window.confirm(`Delete "${event.title}"? This cannot be undone.`)) return;
    setDeleting(true);
    setDeleteError('');
    setSuccess('');
    try {
      await deleteEvent(event._id);
      setEvents(current => current.filter(item => item._id !== event._id));
      if (editing?._id === event._id) setEditing(null);
      setSuccess(`${event.title} was deleted.`);
    } catch {
      setDeleteError('Unable to delete the event. Please try again.');
    } finally {
      setDeleting(false);
    }
  }

  const search = query.trim().toLowerCase();
  // Warnings first, then events that are still current, then the newest.
  const visibleEvents = events
    .filter(event => typeFilter === 'all' || event.type === typeFilter)
    .filter(event => categoryFilter === 'all' || event.category === categoryFilter)
    .filter(event => `${event.title} ${event.location || ''}`.toLowerCase().includes(search))
    .sort((a, b) =>
      (b.type === 'warning') - (a.type === 'warning')
      || hasEnded(a) - hasEnded(b)
      || sortTime(b) - sortTime(a)
      || a.title.localeCompare(b.title));

  return (
    <main className="trails-page events-page">
      <section className="hero trail-hero">
        <div className="hero-shade"></div>
        <div className="hero-content">
          <span className="eyebrow">PARK EVENTS</span>
          <h1>What's happening on the mountain.</h1>
          <p>Warnings, construction updates, and local events across the park.</p>
        </div>
      </section>

      <section className="trail-content" aria-labelledby="event-list-heading" aria-busy={loading}>
        <div className="trail-list-header">
          <h2 id="event-list-heading">Park Events</h2>
          {canEdit && <button className="primary-button" disabled={loading || Boolean(loadError) || deleting} onClick={() => openForm(null)}>Add Event</button>}
        </div>
        <ReadOnlyNotice what="events" />
        <p className="form-success" role="status">{success}</p>
        {deleteError && <p className="form-error" role="alert">{deleteError}</p>}
        {loading && <p role="status">Loading events…</p>}
        {loadError && (
          <div role="alert">
            <p className="form-error">{loadError}</p>
            <button className="secondary-button" onClick={() => setReload(current => current + 1)}>
              Try Again
            </button>
          </div>
        )}
        {!loading && !loadError && events.length > 0 && (
          <div className="trail-filters">
            <label>
              Search events
              <input type="search" value={query} onChange={e => setQuery(e.target.value)} placeholder="e.g. flooding" />
            </label>
            <label>
              Show
              <select name="typeFilter" value={typeFilter} onChange={e => setTypeFilter(e.target.value)}>
                <option value="all">All events</option>
                <option value="warning">Warnings</option>
                <option value="information">Information</option>
              </select>
            </label>
            <label>
              Category
              <select name="categoryFilter" value={categoryFilter} onChange={e => setCategoryFilter(e.target.value)}>
                <option value="all">All categories</option>
                {CATEGORIES.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
              </select>
            </label>
            <span className="trail-count">Showing {visibleEvents.length} of {events.length}</span>
          </div>
        )}
        {!loading && !loadError && (
          events.length === 0 ? <p>{canEdit ? 'No events yet. Select Add Event to report the first one.' : 'No events have been reported yet.'}</p> : (
            <div className="trail-grid">
              {visibleEvents.length === 0 && <p>No events match your filters.</p>}
              {visibleEvents.map(event => (
                <article
                  className={`trail-card event-card ${event.type}${hasEnded(event) ? ' ended' : ''}`}
                  key={event._id}
                >
                  <div className="status-card-header">
                    <span>{categoryLabel(event.category)}</span>
                    <span className={`event-badge ${event.type}`}>
                      {event.type === 'warning' ? '⚠ Warning' : 'Information'}
                    </span>
                  </div>
                  <h3>{event.title}</h3>
                  <p>{event.description || 'No description provided.'}</p>
                  {(event.location || dateRange(event) || hasEnded(event)) && (
                    <div className="trail-meta">
                      {event.location && <span>📍 {event.location}</span>}
                      {dateRange(event) && <span>📅 {dateRange(event)}</span>}
                      {hasEnded(event) && <span>Ended</span>}
                    </div>
                  )}
                  {canEdit && (
                    <div className="trail-actions">
                      <button className="secondary-button" disabled={saving || deleting} onClick={() => openForm(event)}>Edit</button>
                      <button className="secondary-button delete-button" disabled={saving || deleting} onClick={() => handleDelete(event)}>Delete</button>
                    </div>
                  )}
                </article>
              ))}
            </div>
          )
        )}
      </section>

      <Modal
        open={formOpen}
        title={editing ? 'Edit Event' : 'Add an Event'}
        onClose={() => setFormOpen(false)}
        dismissible={!saving}
        className="trails-page"
      >
        <form key={editing?._id || 'new'} onSubmit={handleSubmit}>
          <fieldset className="trail-form-fields" disabled={saving || deleting || loading || Boolean(loadError)}>
            <div className="trail-form-grid">
              <label>
                Event title (required)
                <input name="title" autoFocus defaultValue={editing?.title || ''} required pattern=".*\S.*" />
              </label>
              <label>
                Type
                <select name="type" defaultValue={editing?.type || 'information'}>
                  <option value="information">Information</option>
                  <option value="warning">Warning</option>
                </select>
              </label>
              <label>
                Category
                <select name="category" defaultValue={editing?.category || 'local_event'}>
                  {CATEGORIES.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
                </select>
              </label>
              <label>
                Location
                <input name="location" defaultValue={editing?.location || ''} placeholder="e.g. Mweka Gate" />
              </label>
              <label>
                Start date
                <input name="startDate" type="date" defaultValue={eventDayKey(editing?.startDate, !editing || isAllDayEvent(editing))} />
              </label>
              <label>Start time (EAT)<input name="startTime" type="time" defaultValue={editing && !isAllDayEvent(editing) ? eventTime(editing.startDate) : ''} /></label>
              <label>
                End date
                <input name="endDate" type="date" defaultValue={eventDayKey(editing?.endDate, !editing || isAllDayEvent(editing))} />
              </label>
              <label>End time (EAT)<input name="endTime" type="time" defaultValue={editing && !isAllDayEvent(editing) ? eventTime(editing.endDate) : ''} /></label>
            </div>
            <p className="form-hint">Warning events also create a broadcast message for everyone using the system.</p>
            <label>
              Description
              <textarea name="description" defaultValue={editing?.description || ''} rows="3" />
            </label>
            <div className="trail-actions">
              <button className="primary-button" type="submit">
                {saving ? 'Saving…' : editing ? 'Save Changes' : 'Add Event'}
              </button>
              <button className="secondary-button" type="button" onClick={() => setFormOpen(false)}>
                Cancel
              </button>
            </div>
          </fieldset>
          {saveError && <p className="form-error" role="alert">{saveError}</p>}
        </form>
      </Modal>
    </main>
  );
}
