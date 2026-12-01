import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import Modal from '../components/Modal.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { createUser, deleteUser, getUsers, updateUser } from '../services/api.js';

const ROLES = [
  ['public', 'Read-only'],
  ['ranger', 'Ranger'],
  ['staff', 'Park staff'],
  ['guide', 'Guide lead'],
  ['admin', 'Administrator'],
];

export default function Users() {
  const { user: me, loading: authLoading, isAdmin } = useAuth();
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [actionError, setActionError] = useState('');
  const [success, setSuccess] = useState('');
  const [busyId, setBusyId] = useState(null);
  const [formOpen, setFormOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [reload, setReload] = useState(0);

  useEffect(() => {
    if (!isAdmin) return;
    const controller = new AbortController();
    setLoading(true);
    setLoadError('');
    getUsers(controller.signal)
      .then(setUsers)
      .catch(err => { if (!controller.signal.aborted) setLoadError(err.message); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [isAdmin, reload]);

  if (authLoading) return <main className="auth-page"><p role="status">Checking your login…</p></main>;
  if (!isAdmin) {
    return (
      <main className="auth-page">
        <section className="auth-card">
          <h1>Administrators only</h1>
          <p>{me ? 'Your account does not have permission to manage users.' : 'Please log in with an administrator account to manage users.'}</p>
          <Link className="primary-button" to={me ? '/' : '/login'}>{me ? 'Back to home' : 'Log in'}</Link>
        </section>
      </main>
    );
  }

  async function change(account, fields, message) {
    setBusyId(account.id);
    setActionError('');
    setSuccess('');
    try {
      const updated = await updateUser(account.id, fields);
      setUsers(current => current.map(item => (item.id === account.id ? updated : item)));
      setSuccess(message);
    } catch (err) {
      setActionError(err.message);
    }
    setBusyId(null);
  }

  async function remove(account) {
    if (!window.confirm(`Delete the account "${account.username}"? This cannot be undone.`)) return;
    setBusyId(account.id);
    setActionError('');
    setSuccess('');
    try {
      await deleteUser(account.id);
      setUsers(current => current.filter(item => item.id !== account.id));
      setSuccess(`Deleted ${account.username}.`);
    } catch (err) {
      setActionError(err.message);
    }
    setBusyId(null);
  }

  async function handleCreate(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setSaving(true);
    setSaveError('');
    try {
      const created = await createUser({
        name: String(form.get('name')).trim(),
        username: String(form.get('username')).trim(),
        email: String(form.get('email')).trim(),
        password: String(form.get('password')),
        role: String(form.get('role')),
      });
      setUsers(current => [...current, created]);
      setSuccess(`Created ${created.username}.`);
      setFormOpen(false);
    } catch (err) {
      setSaveError(err.message);
    }
    setSaving(false);
  }

  return (
    <main className="auth-page wide">
      <section aria-labelledby="users-heading" aria-busy={loading}>
        <div className="trail-list-header">
          <h1 id="users-heading">User accounts</h1>
          <button className="primary-button" disabled={loading || Boolean(loadError)} onClick={() => { setSaveError(''); setFormOpen(true); }}>Add User</button>
        </div>
        <p className="form-hint">New sign-ups start as read-only. Give someone the ranger, staff or guide role so they can add, edit and delete. Only administrators can reorder trails and manage users.</p>
        <p className="form-success" role="status">{success}</p>
        {actionError && <p className="form-error" role="alert">{actionError}</p>}
        {loading && <p role="status">Loading users…</p>}
        {loadError && (
          <div>
            <p className="form-error" role="alert">{loadError}</p>
            <button className="secondary-button" onClick={() => setReload(current => current + 1)}>Try again</button>
          </div>
        )}
        {!loading && !loadError && (
          <div className="users-table-wrap">
            <table className="users-table">
              <thead>
                <tr><th>Name</th><th>Username</th><th>Email</th><th>Role</th><th>Active</th><th><span className="visually-hidden">Actions</span></th></tr>
              </thead>
              <tbody>
                {users.map(account => {
                  const isSelf = account.id === me.id;
                  const busy = busyId === account.id;
                  return (
                    <tr key={account.id}>
                      <td>{account.name}{isSelf && <small className="trail-updated">This is you</small>}</td>
                      <td>@{account.username}</td>
                      <td>{account.email || '—'}</td>
                      <td>
                        <select
                          aria-label={`Role for ${account.username}`}
                          value={account.role}
                          disabled={isSelf || busy}
                          onChange={event => change(account, { role: event.target.value }, `${account.username} is now ${ROLES.find(([value]) => value === event.target.value)[1]}.`)}
                        >
                          {ROLES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                        </select>
                      </td>
                      <td>
                        <input
                          type="checkbox"
                          aria-label={`${account.username} is active`}
                          checked={account.isActive !== false}
                          disabled={isSelf || busy}
                          onChange={event => change(account, { isActive: event.target.checked }, `${account.username} was ${event.target.checked ? 'turned on' : 'turned off'}.`)}
                        />
                      </td>
                      <td>
                        {!isSelf && (
                          <button className="secondary-button delete-button" disabled={busy} onClick={() => remove(account)}>Delete</button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <Modal open={formOpen} title="Add a User" onClose={() => setFormOpen(false)} dismissible={!saving} className="trails-page">
        <form onSubmit={handleCreate}>
          <fieldset className="trail-form-fields" disabled={saving}>
            <div className="trail-form-grid">
              <label>Full name<input name="name" required maxLength={100} /></label>
              <label>Username<input name="username" autoCapitalize="none" required minLength={3} maxLength={30} pattern="[A-Za-z0-9._\-]{3,30}" /></label>
              <label>Email<input name="email" type="email" required /></label>
              <label>Temporary password (8+ characters)<input name="password" type="password" autoComplete="new-password" required minLength={8} maxLength={128} /></label>
              <label>
                Role
                <select name="role" defaultValue="public">
                  {ROLES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </select>
              </label>
            </div>
            <div className="trail-actions">
              <button className="primary-button" type="submit">{saving ? 'Saving…' : 'Add User'}</button>
              <button className="secondary-button" type="button" onClick={() => setFormOpen(false)}>Cancel</button>
            </div>
          </fieldset>
          {saveError && <p className="form-error" role="alert">{saveError}</p>}
        </form>
      </Modal>
    </main>
  );
}
