import { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext.jsx';
import { getActiveUsers } from '../services/api.js';

const roleLabels = { public: 'Trekker', ranger: 'Ranger', staff: 'Park staff', guide: 'Guide lead', admin: 'Administrator' };

export default function ActiveUsers() {
  const { canEdit, loading } = useAuth();
  const [users, setUsers] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!canEdit) return;
    const controller = new AbortController();
    async function refresh() {
      try {
        const data = await getActiveUsers(controller.signal);
        if (!controller.signal.aborted) { setUsers(data); setError(''); }
      } catch {
        if (!controller.signal.aborted) setError('Unable to refresh active users. Please try again.');
      }
    }
    refresh();
    const interval = setInterval(refresh, 5000);
    return () => { controller.abort(); clearInterval(interval); };
  }, [canEdit]);

  return (
    <main className="auth-page wide">
      <h1>Active users</h1>
      {loading ? <p role="status">Checking your login…</p> : !canEdit ? <p role="alert">Log in with a ranger, staff, guide or administrator account to view active users.</p> : (
        <>
          <p className="form-hint">Signed-in accounts. Refreshes every 5 seconds; sessions end on logout or expiry.</p>
          {error && <p role="alert" className="form-error">{error}</p>}
          {!users && !error && <p role="status">Loading active users…</p>}
          {users && <div className="users-table-wrap"><table className="users-table">
            <thead><tr><th>Name</th><th>Username</th><th>Role</th></tr></thead>
            <tbody>{users.map(user => <tr key={user.id}><td>{user.name}</td><td>@{user.username}</td><td>{roleLabels[user.role] || user.role}</td></tr>)}</tbody>
          </table></div>}
        </>
      )}
    </main>
  );
}
