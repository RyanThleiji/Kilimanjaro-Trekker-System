import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import Modal from '../components/Modal.jsx';
import ReadOnlyNotice from '../components/ReadOnlyNotice.jsx';
import TrailsSubNav from '../components/TrailsSubNav.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import useOfflineTrailUpdates from '../hooks/useOfflineTrailUpdates.js';
import { createTrail, getTrails, updateTrail, deleteTrail, reorderTrails } from '../services/api.js';

// Trails with a saved position come first (in that order), then the rest A to Z.
const orderOf = trail => trail.order ?? 1e9;
const byOrder = (a, b) => orderOf(a) - orderOf(b) || a.name.localeCompare(b.name);

// While a card is being dragged, how far (in pixels) to scroll the page this frame.
// Near the top or bottom edge of the window the page scrolls, faster the closer the pointer gets.
const EDGE_ZONE = 140;
const MAX_SCROLL_SPEED = 28;
function scrollStep(pointerY, windowHeight) {
  if (pointerY < EDGE_ZONE) {
    return -Math.ceil(MAX_SCROLL_SPEED * Math.min(1, (EDGE_ZONE - pointerY) / EDGE_ZONE));
  }
  if (pointerY > windowHeight - EDGE_ZONE) {
    return Math.ceil(MAX_SCROLL_SPEED * Math.min(1, (pointerY - (windowHeight - EDGE_ZONE)) / EDGE_ZONE));
  }
  return 0;
}

const isWebLink = value => /^https?:\/\//i.test(value || '');

// The route photo. Nothing is shown if there is no link, the link is not a web address,
// or the picture fails to load, so a bad link never leaves a broken-image icon.
function TrailImage({ trail }) {
  const [failed, setFailed] = useState(false);
  if (failed || !isWebLink(trail.imageUrl)) return null;
  return (
    <figure className="trail-image">
      <img
        src={trail.imageUrl}
        alt={`View of the ${trail.name}`}
        loading="lazy"
        decoding="async"
        draggable="false"
        // Sized here as well as in styles.css, so a photo always fits inside its card
        // (full card width, 16:9, cropped to fill) even if the stylesheet change is missing.
        style={{ display: 'block', width: '100%', maxWidth: '100%', height: 'auto', aspectRatio: '16 / 9', objectFit: 'cover' }}
        onError={() => setFailed(true)}
      />
      {trail.imageCredit && <figcaption>{trail.imageCredit}</figcaption>}
    </figure>
  );
}

function formatUpdated(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Africa/Dar_es_Salaam', day: 'numeric', month: 'short',
    hour: '2-digit', minute: '2-digit',
  }).format(date) + ' EAT';
}

export default function Trails() {
  const { user, canEdit, isAdmin } = useAuth();
  // Everyone can edit trails if they are staff, but only administrators can reorder them.
  const CAN_REORDER = isAdmin;
  const [trails, setTrails] = useState([]);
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
  const [statusFilter, setStatusFilter] = useState('all');
  const [dragId, setDragId] = useState(null);
  const [overId, setOverId] = useState(null);
  const [orderSaving, setOrderSaving] = useState(false);
  const [orderError, setOrderError] = useState('');
  const pointerY = useRef(null);
  const applySynced = useCallback(saved => {
    setTrails(current => current.map(item => item._id === saved._id ? saved : item));
    setSuccess(`${saved.name}: saved offline update synced.`);
  }, []);
  const offline = useOfflineTrailUpdates(canEdit ? user : null, applySynced);

  // Browsers do not scroll the page reliably while you drag (and the mouse wheel is ignored),
  // so scroll it ourselves whenever the pointer is near the top or bottom of the window.
  useEffect(() => {
    if (!dragId) return undefined;
    const trackPointer = event => { pointerY.current = event.clientY; };
    window.addEventListener('dragover', trackPointer);
    // The mouse wheel also scrolls the page while a card is held. preventDefault stops the browser
    // from scrolling a second time if it does deliver the wheel during a drag.
    const onWheel = event => {
      event.preventDefault();
      window.scrollBy({ top: event.deltaY, left: 0, behavior: 'instant' });
    };
    window.addEventListener('wheel', onWheel, { passive: false });
    let frame;
    const tick = () => {
      if (pointerY.current !== null) {
        const step = scrollStep(pointerY.current, window.innerHeight);
        // "instant" matters: the stylesheet sets scroll-behavior: smooth, which would
        // otherwise restart a slow animation on every frame and barely move the page.
        if (step !== 0) window.scrollBy({ top: step, left: 0, behavior: 'instant' });
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => {
      window.removeEventListener('dragover', trackPointer);
      window.removeEventListener('wheel', onWheel);
      cancelAnimationFrame(frame);
      pointerY.current = null;
    };
  }, [dragId]);

  useEffect(() => {
    const controller = new AbortController();
    async function loadTrails() {
      setLoading(true);
      setLoadError('');
      try {
        const data = await getTrails(controller.signal);
        if (!controller.signal.aborted) setTrails(data);
      } catch (error) {
        if (!controller.signal.aborted) {
          // TypeError means the browser could not reach the server at all.
          setLoadError(error instanceof TypeError
            ? 'Unable to load trails. Check that the backend is running and try again.'
            : error.message);
        }
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    loadTrails();
    return () => controller.abort();
  }, [reload]);

  async function handleSubmit(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    const trail = {
      name: fields.get('name').trim(),
      description: fields.get('description').trim(),
      difficulty: fields.get('difficulty').trim(),
      duration: fields.get('duration').trim(),
      startPoint: fields.get('startPoint').trim(),
      infoUrl: fields.get('infoUrl').trim(),
      imageUrl: fields.get('imageUrl').trim(),
      imageCredit: fields.get('imageCredit').trim(),
      status: fields.get('status'),
      condition: fields.get('condition').trim(),
    };
    // Lets the server refresh "condition updated" only when the condition text really changed.
    if (editing && trail.condition !== (editing.condition || '')) trail.conditionChanged = true;
    trail.distance = fields.get('distance') === '' ? null : Number(fields.get('distance'));
    setSaving(true);
    setSaveError('');
    setSuccess('');
    try {
      let savedTrail;
      let queued = false;
      const queue = () => {
        const changed = Object.fromEntries(Object.entries(trail).filter(([key, value]) => value !== editing[key]));
        offline.queueUpdate(editing, changed);
        savedTrail = { ...editing, ...trail };
        queued = true;
      };
      if (editing && (!navigator.onLine || offline.pending.some(item => item.trailId === editing._id))) queue();
      else {
        try { savedTrail = editing ? await updateTrail(editing._id, trail) : await createTrail(trail); }
        catch (error) {
          if (editing && error instanceof TypeError) queue();
          else throw error;
        }
      }
      setTrails(current => editing
        ? current.map(item => item._id === savedTrail._id ? savedTrail : item)
        : [...current, savedTrail]);
      form.reset();
      setSuccess(queued ? `${savedTrail.name} saved offline. Waiting to sync when connected.` : `${savedTrail.name} was ${editing ? "updated" : "added"}.`);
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

  function editTrail(trail) {
    setEditing(trail);
    setSaveError('');
    setSuccess('');
    setFormOpen(true);
  }

  async function handleDelete(trail) {
    if (!window.confirm(`Delete "${trail.name}"? This cannot be undone.`)) return;
    setDeleting(true);
    setDeleteError('');
    setSuccess('');
    try {
      await deleteTrail(trail._id);
      setTrails(current => current.filter(item => item._id !== trail._id));
      if (editing?._id === trail._id) setEditing(null);
      setSuccess(`${trail.name} was deleted.`);
    } catch {
      setDeleteError('Unable to delete the trail. Please try again.');
    } finally {
      setDeleting(false);
    }
  }

  // Moves the trail `fromId` to where `toId` is, then saves the new order.
  async function moveTrail(fromId, toId) {
    if (!reorderEnabled || !fromId || fromId === toId) return;
    const ordered = [...trails].sort(byOrder);
    const from = ordered.findIndex(trail => trail._id === fromId);
    const to = ordered.findIndex(trail => trail._id === toId);
    if (from === -1 || to === -1) return;
    const [moved] = ordered.splice(from, 1);
    ordered.splice(to, 0, moved);

    const previous = trails;
    setTrails(ordered.map((trail, index) => ({ ...trail, order: index })));
    setOrderError('');
    setSuccess('');
    setOrderSaving(true);
    try {
      await reorderTrails(ordered.map(trail => trail._id));
      setSuccess(`${moved.name} moved to position ${to + 1} of ${ordered.length}.`);
    } catch (error) {
      setTrails(previous); // put the list back the way it was
      setOrderError(error instanceof TypeError
        ? 'Unable to reach the backend. The trail order was not saved.'
        : error.message);
    } finally {
      setOrderSaving(false);
    }
  }

  const orderedIds = [...trails].sort(byOrder).map(trail => trail._id);
  function moveBy(trail, step) {
    const target = orderedIds[orderedIds.indexOf(trail._id) + step];
    if (target) moveTrail(trail._id, target);
  }

  function handleGripKey(event, trail) {
    const step = { ArrowUp: -1, ArrowLeft: -1, ArrowDown: 1, ArrowRight: 1 }[event.key];
    if (!step) return;
    event.preventDefault(); // stops the page from scrolling
    if (!reorderEnabled) return;
    moveBy(trail, step);
    // The card changes position, so put keyboard focus back on its dots.
    setTimeout(() => document.querySelector(`[data-grip="${trail._id}"]`)?.focus(), 0);
  }

  const filtersActive = query.trim() !== '' || statusFilter !== 'all';
  const busy = saving || deleting || orderSaving;
  // Reordering only makes sense on the full list, so it pauses while a search or filter is on.
  const reorderEnabled = CAN_REORDER && !filtersActive && !busy;
  const showGrip = CAN_REORDER && trails.length > 1;

  const visibleTrails = trails.map(trail => ({ ...trail, ...offline.pending.find(item => item.trailId === trail._id)?.fields }))
    .filter(trail => statusFilter === 'all' || trail.status === statusFilter)
    .filter(trail => trail.name.toLowerCase().includes(query.trim().toLowerCase()))
    .sort(byOrder);

  return (
    <main className="trails-page trails-index">
      <section className="hero trail-hero">
        <div className="hero-shade"></div>
        <div className="hero-content">
          <span className="eyebrow">EXPLORE KILIMANJARO</span>
          <h1>Find your trail.</h1>
          <p>Explore routes and check the latest reported trail conditions.</p>
        </div>
      </section>

      <section className="trail-content" aria-labelledby="trail-list-heading" aria-busy={loading}>
        <TrailsSubNav />
        <div className="trail-list-header">
          <h2 id="trail-list-heading">Trail Routes</h2>
          {canEdit && <button className="primary-button" disabled={loading || Boolean(loadError) || deleting || orderSaving} onClick={() => editTrail(null)}>Add Trail</button>}
        </div>
        <ReadOnlyNotice what="trails" />
        <p className="form-success" role="status">{success}</p>
        {offline.pending.length > 0 && <div className="offline-updates" role="status" aria-label="Saved trail updates">
          <p>{offline.pending.length} saved {offline.pending.length === 1 ? 'update' : 'updates'} waiting to sync. Reconnect to upload automatically.</p>
          <button className="secondary-button" disabled={offline.syncing} onClick={offline.sync}>{offline.syncing ? 'Syncing…' : 'Retry sync'}</button>
          {offline.pending.map(item => <div key={item.queueId}>{item.name} <button className="secondary-button" onClick={() => offline.discard(item)}>Discard saved update</button></div>)}
        </div>}
        {offline.error && <p className="form-error" role="alert">{offline.error}</p>}
        {deleteError && <p className="form-error" role="alert">{deleteError}</p>}
        {orderError && <p className="form-error" role="alert">{orderError}</p>}
        {loading && <p role="status">Loading trails…</p>}
        {loadError && (
          <div role="alert">
            <p className="form-error">{loadError}</p>
            <button className="secondary-button" onClick={() => setReload(current => current + 1)}>
              Try Again
            </button>
          </div>
        )}
        {!loading && !loadError && trails.length > 0 && (
          <div className="trail-filters">
            <label>
              Search trails
              <input type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="e.g. Machame" />
            </label>
            <label>
              Show
              <select name="statusFilter" value={statusFilter} onChange={event => setStatusFilter(event.target.value)}>
                <option value="all">All trails</option>
                <option value="open">Open</option>
                <option value="restricted">Restricted</option>
                <option value="closed">Closed</option>
              </select>
            </label>
            <span className="trail-count">Showing {visibleTrails.length} of {trails.length}</span>
          </div>
        )}
        {CAN_REORDER && filtersActive && trails.length > 1 && (
          <p className="trail-reorder-note">Clear the search and filter to reorder trails.</p>
        )}
        {!loading && !loadError && (
          trails.length === 0 ? <p>{canEdit ? 'No trails yet. Select Add Trail to create the first one.' : 'No trails have been added yet.'}</p> : (
            <div className="trail-grid">
              {visibleTrails.length === 0 && <p>No trails match your search.</p>}
              {visibleTrails.map(trail => (
                <article
                  className={`trail-card${showGrip ? ' has-grip' : ''}${dragId === trail._id ? ' dragging' : ''}${dragId && overId === trail._id && dragId !== trail._id ? ' drag-over' : ''}`}
                  key={trail._id}
                  onDragStart={event => {
                    event.dataTransfer.effectAllowed = 'move';
                    event.dataTransfer.setData('text/plain', trail._id); // Firefox needs some data to start a drag
                    setDragId(trail._id);
                  }}
                  onDragOver={event => {
                    if (!dragId) return;
                    event.preventDefault(); // tells the browser this card accepts a drop
                    if (overId !== trail._id) setOverId(trail._id);
                  }}
                  onDrop={event => {
                    event.preventDefault();
                    const from = dragId;
                    setDragId(null);
                    setOverId(null);
                    moveTrail(from, trail._id);
                  }}
                  onDragEnd={event => {
                    event.currentTarget.removeAttribute('draggable');
                    setDragId(null);
                    setOverId(null);
                  }}
                >
                  {showGrip && (
                    // The card can only be dragged by these dots, so text on the card can still be selected.
                    // Arrow keys move the card too, for people who cannot drag.
                    <span
                      role="button"
                      tabIndex={0}
                      className={`trail-grip${reorderEnabled ? '' : ' disabled'}`}
                      data-grip={trail._id}
                      aria-label={`Reorder ${trail.name}. Drag to move it, or use the arrow keys.`}
                      aria-disabled={!reorderEnabled}
                      onMouseDown={event => {
                        if (!reorderEnabled) return;
                        const card = event.currentTarget.closest('article');
                        card.setAttribute('draggable', 'true');
                        // If the button is let go without a drag (even somewhere else on the page), the card stops being draggable.
                        window.addEventListener('mouseup', () => card.removeAttribute('draggable'), { once: true });
                      }}
                      onKeyDown={event => handleGripKey(event, trail)}
                    >
                      <svg width="12" height="16" viewBox="0 0 12 16" aria-hidden="true" focusable="false">
                        {[2.5, 8, 13.5].flatMap(y => [2.5, 9.5].map(x => (
                          <circle key={`${x}-${y}`} cx={x} cy={y} r="1.6" fill="currentColor" />
                        )))}
                      </svg>
                    </span>
                  )}
                  <TrailImage key={trail.imageUrl} trail={trail} />
                  <div className="status-card-header">
                    <span>Trail Route</span>
                    <span className={`trail-status ${trail.status}`}>{trail.status}</span>
                  </div>
                  <h3>{trail.name}</h3>
                  <p>{trail.description || 'No description provided.'}</p>
                  {(trail.duration || trail.startPoint) && (
                    <div className="trail-meta">
                      {trail.duration && <span>⏱ Estimated time: {trail.duration}</span>}
                      {trail.startPoint && <span>📍 Starts at {trail.startPoint}</span>}
                    </div>
                  )}
                  <dl className="trail-details">
                    <div><dt>Difficulty</dt><dd>{trail.difficulty || 'Not specified'}</dd></div>
                    <div><dt>Distance</dt><dd>{trail.distance == null ? 'Not specified' : `${trail.distance} km`}</dd></div>
                    <div><dt>Condition</dt><dd>
                      {trail.condition || 'No conditions reported'}
                      {trail.conditionUpdatedAt && (
                        <small className="trail-updated">Updated {formatUpdated(trail.conditionUpdatedAt)}</small>
                      )}
                    </dd></div>
                  </dl>
                  {isWebLink(trail.infoUrl) && (
                    <a className="trail-link" href={trail.infoUrl} target="_blank" rel="noopener noreferrer">
                      Route information ↗
                    </a>
                  )}
                  <div className="trail-plan-action">
                    {trail.status === 'closed' ? (
                      <span className="trail-plan-closed">Closed, so it can't be added to a trip</span>
                    ) : (
                      <Link className="primary-button" to={`/plan?trail=${trail._id}`} aria-label={`Add ${trail.name} to your trip`}>
                        Add to trip
                      </Link>
                    )}
                  </div>
                  {canEdit && (
                    <div className="trail-actions">
                      <button className="secondary-button" disabled={busy} onClick={() => editTrail(trail)}>Edit</button>
                      <button className="secondary-button delete-button" disabled={busy} onClick={() => handleDelete(trail)}>Delete</button>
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
        title={editing ? 'Edit Trail' : 'Add a Trail'}
        onClose={() => setFormOpen(false)}
        dismissible={!saving}
        className="trails-page"
      >
        <form key={editing?._id || "new"} onSubmit={handleSubmit}>
          <fieldset className="trail-form-fields" disabled={saving || deleting || loading || Boolean(loadError)}>
            <div className="trail-form-grid">
              <label>
                Trail name (required)
                <input name="name" autoFocus defaultValue={editing?.name || ""} required pattern=".*\S.*" />
              </label>
              <label>
                Status
                <select name="status" defaultValue={editing?.status || "open"}>
                  <option value="open">Open</option>
                  <option value="restricted">Restricted</option>
                  <option value="closed">Closed</option>
                </select>
              </label>
              <label>
                Difficulty
                <input name="difficulty" defaultValue={editing?.difficulty || ""} />
              </label>
              <label>
                Distance (km)
                <input name="distance" defaultValue={editing?.distance ?? ""} type="number" min="0" step="any" />
              </label>
              <label>
                Estimated time to complete
                <input name="duration" defaultValue={editing?.duration || ""} placeholder="e.g. 6-7 days" />
              </label>
              <label>
                Starting point
                <input name="startPoint" defaultValue={editing?.startPoint || ""} placeholder="e.g. Machame Gate" />
              </label>
            </div>
            <label>
              Description
              <textarea name="description" defaultValue={editing?.description || ""} rows="3" />
            </label>
            <label>
              Current condition
              <textarea name="condition" defaultValue={editing?.condition || ""} rows="2" />
            </label>
            <label>
              Information link (optional)
              <input name="infoUrl" defaultValue={editing?.infoUrl || ""} type="url" placeholder="https://…" />
            </label>
            <label>
              Photo link (optional)
              <input name="imageUrl" defaultValue={editing?.imageUrl || ""} type="url" placeholder="https://… (a direct link to the image)" />
            </label>
            <label>
              Photo credit (optional)
              <input name="imageCredit" defaultValue={editing?.imageCredit || ""} placeholder="e.g. Photo: Name, CC BY-SA 4.0, via Wikimedia Commons" />
            </label>
            <div className="trail-actions">
              <button className="primary-button" type="submit">
                {saving ? 'Saving…' : editing ? 'Save Changes' : 'Add Trail'}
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
