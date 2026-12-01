import { useEffect, useState } from 'react';
import Modal from '../components/Modal.jsx';
import ReadOnlyNotice from '../components/ReadOnlyNotice.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { createFacility, getFacilities, updateFacility, deleteFacility } from '../services/api.js';

const TYPES = [
  ['main_entrance', 'Main entrance'],
  ['ranger_station', 'Ranger station'],
  ['other', 'Other facility'],
];
const STATUSES = [
  ['open', 'Open'],
  ['limited', 'Limited'],
  ['closed', 'Closed'],
  ['under_maintenance', 'Under maintenance'],
];
const labelFor = (list, value) => list.find(([key]) => key === value)?.[1] || value;
const typeOrder = value => {
  const index = TYPES.findIndex(([key]) => key === value);
  return index === -1 ? TYPES.length : index;
};

export default function Facilities() {
  const { canEdit } = useAuth();
  const [facilities, setFacilities] = useState([]);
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
  const [statusFilter, setStatusFilter] = useState('all');
  const [workstationOnly, setWorkstationOnly] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    async function loadFacilities() {
      setLoading(true);
      setLoadError('');
      try {
        const data = await getFacilities(controller.signal);
        if (!controller.signal.aborted) setFacilities(data);
      } catch (error) {
        if (!controller.signal.aborted) {
          // TypeError means the browser could not reach the server at all.
          setLoadError(error instanceof TypeError
            ? 'Unable to load facilities. Check that the backend is running and try again.'
            : error.message);
        }
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    loadFacilities();
    return () => controller.abort();
  }, [reload]);

  async function handleSubmit(submitEvent) {
    submitEvent.preventDefault();
    const form = submitEvent.currentTarget;
    const fields = new FormData(form);
    const facility = {
      name: fields.get('name').trim(),
      type: fields.get('type'),
      location: fields.get('location').trim(),
      status: fields.get('status'),
      // An unchecked checkbox is simply missing from the form data.
      hasWorkstation: fields.get('hasWorkstation') === 'on',
      contactInfo: fields.get('contactInfo').trim(),
      description: fields.get('description').trim(),
    };
    setSaving(true);
    setSaveError('');
    setSuccess('');
    try {
      const saved = editing ? await updateFacility(editing._id, facility) : await createFacility(facility);
      setFacilities(current => editing
        ? current.map(item => item._id === saved._id ? saved : item)
        : [...current, saved]);
      form.reset();
      setSuccess(`${saved.name} was ${editing ? 'updated' : 'added'}.`);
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

  function openForm(facility) {
    setEditing(facility);
    setSaveError('');
    setSuccess('');
    setFormOpen(true);
  }

  async function handleDelete(facility) {
    if (!window.confirm(`Delete "${facility.name}"? This cannot be undone.`)) return;
    setDeleting(true);
    setDeleteError('');
    setSuccess('');
    try {
      await deleteFacility(facility._id);
      setFacilities(current => current.filter(item => item._id !== facility._id));
      if (editing?._id === facility._id) setEditing(null);
      setSuccess(`${facility.name} was deleted.`);
    } catch {
      setDeleteError('Unable to delete the facility. Please try again.');
    } finally {
      setDeleting(false);
    }
  }

  const search = query.trim().toLowerCase();
  // The main entrance first, then ranger stations, then everything else, each A to Z.
  const visibleFacilities = facilities
    .filter(facility => typeFilter === 'all' || facility.type === typeFilter)
    .filter(facility => statusFilter === 'all' || facility.status === statusFilter)
    .filter(facility => !workstationOnly || facility.hasWorkstation)
    .filter(facility => `${facility.name} ${facility.location || ''}`.toLowerCase().includes(search))
    .sort((a, b) => typeOrder(a.type) - typeOrder(b.type) || a.name.localeCompare(b.name));

  return (
    <main className="trails-page facilities-page">
      <section className="hero trail-hero">
        <div className="hero-shade"></div>
        <div className="hero-content">
          <span className="eyebrow">PARK FACILITIES</span>
          <h1>Find help on the mountain.</h1>
          <p>The main entrance, ranger stations, and other park facilities, with their current status.</p>
        </div>
      </section>

      <section className="trail-content" aria-labelledby="facility-list-heading" aria-busy={loading}>
        <div className="trail-list-header">
          <h2 id="facility-list-heading">Park Facilities</h2>
          {canEdit && <button className="primary-button" disabled={loading || Boolean(loadError) || deleting} onClick={() => openForm(null)}>Add Facility</button>}
        </div>
        <ReadOnlyNotice what="facilities" />
        <p className="form-success" role="status">{success}</p>
        {deleteError && <p className="form-error" role="alert">{deleteError}</p>}
        {loading && <p role="status">Loading facilities…</p>}
        {loadError && (
          <div role="alert">
            <p className="form-error">{loadError}</p>
            <button className="secondary-button" onClick={() => setReload(current => current + 1)}>
              Try Again
            </button>
          </div>
        )}
        {!loading && !loadError && facilities.length > 0 && (
          <div className="trail-filters">
            <label>
              Search facilities
              <input type="search" value={query} onChange={e => setQuery(e.target.value)} placeholder="e.g. Marangu" />
            </label>
            <label>
              Type
              <select name="typeFilter" value={typeFilter} onChange={e => setTypeFilter(e.target.value)}>
                <option value="all">All types</option>
                {TYPES.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
              </select>
            </label>
            <label>
              Status
              <select name="statusFilter" value={statusFilter} onChange={e => setStatusFilter(e.target.value)}>
                <option value="all">Any status</option>
                {STATUSES.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
              </select>
            </label>
            <label className="check-row">
              <input type="checkbox" checked={workstationOnly} onChange={e => setWorkstationOnly(e.target.checked)} />
              Workstation only
            </label>
            <span className="trail-count">Showing {visibleFacilities.length} of {facilities.length}</span>
          </div>
        )}
        {!loading && !loadError && (
          facilities.length === 0 ? <p>{canEdit ? 'No facilities yet. Select Add Facility to create the first one.' : 'No facilities have been added yet.'}</p> : (
            <div className="trail-grid">
              {visibleFacilities.length === 0 && <p>No facilities match your filters.</p>}
              {visibleFacilities.map(facility => (
                <article className="trail-card" key={facility._id}>
                  <div className="status-card-header">
                    <span>{labelFor(TYPES, facility.type)}</span>
                    <span className={`trail-status ${facility.status}`}>{labelFor(STATUSES, facility.status)}</span>
                  </div>
                  <h3>{facility.name}</h3>
                  <p>{facility.description || 'No description provided.'}</p>
                  <div className="trail-meta">
                    <span>📍 {facility.location}</span>
                    {facility.hasWorkstation && <span>🖥 Ranger workstation</span>}
                    {facility.contactInfo && <span>📞 {facility.contactInfo}</span>}
                  </div>
                  {canEdit && (
                    <div className="trail-actions">
                      <button className="secondary-button" disabled={saving || deleting} onClick={() => openForm(facility)}>Edit</button>
                      <button className="secondary-button delete-button" disabled={saving || deleting} onClick={() => handleDelete(facility)}>Delete</button>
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
        title={editing ? 'Edit Facility' : 'Add a Facility'}
        onClose={() => setFormOpen(false)}
        dismissible={!saving}
        className="trails-page"
      >
        <form key={editing?._id || 'new'} onSubmit={handleSubmit}>
          <fieldset className="trail-form-fields" disabled={saving || deleting || loading || Boolean(loadError)}>
            <div className="trail-form-grid">
              <label>
                Facility name (required)
                <input name="name" autoFocus defaultValue={editing?.name || ''} required pattern=".*\S.*" />
              </label>
              <label>
                Type
                <select name="type" defaultValue={editing?.type || 'ranger_station'}>
                  {TYPES.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
                </select>
              </label>
              <label>
                Location (required)
                <input name="location" defaultValue={editing?.location || ''} required pattern=".*\S.*" placeholder="e.g. Marangu Gate" />
              </label>
              <label>
                Status
                <select name="status" defaultValue={editing?.status || 'open'}>
                  {STATUSES.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
                </select>
              </label>
              <label>
                Contact information
                <input name="contactInfo" defaultValue={editing?.contactInfo || ''} placeholder="e.g. phone or radio channel" />
              </label>
              <label className="check-row">
                <input name="hasWorkstation" type="checkbox" defaultChecked={editing?.hasWorkstation || false} />
                Has a ranger workstation
              </label>
            </div>
            <label>
              Description
              <textarea name="description" defaultValue={editing?.description || ''} rows="3" />
            </label>
            <div className="trail-actions">
              <button className="primary-button" type="submit">
                {saving ? 'Saving…' : editing ? 'Save Changes' : 'Add Facility'}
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
