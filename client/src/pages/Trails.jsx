import { useEffect, useState } from 'react';
import Modal from '../components/Modal.jsx';
import { createTrail, getTrails, updateTrail, deleteTrail } from '../services/api.js';

export default function Trails() {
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

  useEffect(() => {
    const controller = new AbortController();
    async function loadTrails() {
      setLoading(true);
      setLoadError('');
      try {
        const data = await getTrails(controller.signal);
        if (!controller.signal.aborted) setTrails(data);
      } catch {
        if (!controller.signal.aborted) {
          setLoadError('Unable to load trails. Check that the backend is running and try again.');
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
      status: fields.get('status'),
      condition: fields.get('condition').trim(),
    };
    trail.distance = fields.get('distance') === '' ? null : Number(fields.get('distance'));
    setSaving(true);
    setSaveError('');
    setSuccess('');
    try {
      const savedTrail = editing ? await updateTrail(editing._id, trail) : await createTrail(trail);
      setTrails(current => editing
        ? current.map(item => item._id === savedTrail._id ? savedTrail : item)
        : [...current, savedTrail]);
      form.reset();
      setSuccess(`${savedTrail.name} was ${editing ? "updated" : "added"}.`);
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

  return (
    <main className="trails-page">
      <section className="hero trail-hero">
        <div className="hero-shade"></div>
        <div className="hero-content">
          <span className="eyebrow">EXPLORE KILIMANJARO</span>
          <h1>Find your trail.</h1>
          <p>Explore routes and check the latest reported trail conditions.</p>
        </div>
      </section>

      <section className="trail-content" aria-labelledby="trail-list-heading" aria-busy={loading}>
        <div className="trail-list-header">
          <h2 id="trail-list-heading">Trail Routes</h2>
          <button className="primary-button" disabled={loading || Boolean(loadError) || deleting} onClick={() => editTrail(null)}>Add Trail</button>
        </div>
        <p className="form-success" role="status">{success}</p>
        {deleteError && <p className="form-error" role="alert">{deleteError}</p>}
        {loading && <p role="status">Loading trails…</p>}
        {loadError && (
          <div role="alert">
            <p className="form-error">{loadError}</p>
            <button className="secondary-button" onClick={() => setReload(current => current + 1)}>
              Try Again
            </button>
          </div>
        )}
        {!loading && !loadError && (
          trails.length === 0 ? <p>No trails yet. Select Add Trail to create the first one.</p> : (
            <div className="trail-grid">
              {trails.map(trail => (
                <article className="trail-card" key={trail._id}>
                  <div className="status-card-header">
                    <span>Trail Route</span>
                    <span className={`trail-status ${trail.status}`}>{trail.status}</span>
                  </div>
                  <h3>{trail.name}</h3>
                  <p>{trail.description || 'No description provided.'}</p>
                  <dl className="trail-details">
                    <div><dt>Difficulty</dt><dd>{trail.difficulty || 'Not specified'}</dd></div>
                    <div><dt>Distance</dt><dd>{trail.distance == null ? 'Not specified' : `${trail.distance} km`}</dd></div>
                    <div><dt>Condition</dt><dd>{trail.condition || 'No conditions reported'}</dd></div>
                  </dl>
                  <div className="trail-actions">
                    <button className="secondary-button" disabled={saving || deleting} onClick={() => editTrail(trail)}>Edit</button>
                    <button className="secondary-button delete-button" disabled={saving || deleting} onClick={() => handleDelete(trail)}>Delete</button>
                  </div>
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
            </div>
            <label>
              Description
              <textarea name="description" defaultValue={editing?.description || ""} rows="3" />
            </label>
            <label>
              Current condition
              <textarea name="condition" defaultValue={editing?.condition || ""} rows="2" />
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
