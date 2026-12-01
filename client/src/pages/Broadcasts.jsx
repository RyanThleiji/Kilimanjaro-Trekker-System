import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { isActiveBroadcast, useBroadcasts } from '../context/BroadcastContext.jsx';

const formatTime = value => new Date(value).toLocaleString('en-GB', { timeZone: 'Africa/Dar_es_Salaam' }) + ' EAT';

export default function Broadcasts() {
  const { user, loading: authLoading } = useAuth();
  const { items, active, received, loading, error, refresh } = useBroadcasts();
  useEffect(() => {
    if (user) items.forEach(received);
  }, [items, received, user]);
  if (authLoading) return <main className="page-shell"><p role="status">Checking your login…</p></main>;
  if (!user) return (
    <main className="page-shell"><h1>Park Alerts</h1><p>Log in to receive warnings and view broadcast history.</p>
      <Link className="primary-button" to="/login" state={{ from: '/broadcasts' }}>Log in</Link>
    </main>
  );
  return (
    <main className="page-shell trails-page">
      <span className="section-eyebrow">PARK WARNINGS</span>
      <h1>Alerts & Broadcasts</h1>
      <p>Checks for new warnings every 2 seconds. All times are East Africa Time.</p>
      <button className="secondary-button" onClick={refresh}>Refresh alerts</button>
      {loading && <p role="status">Loading alerts…</p>}
      {error && <p className="form-error" role="alert">{error}</p>}
      {!loading && !error && <p role="status">{active.length} active {active.length === 1 ? 'warning' : 'warnings'}</p>}
      {!loading && items.length === 0 && !error && <p>No broadcasts yet.</p>}
      <div className="broadcast-list">
        {items.map(item => (
          <article className="trail-card" key={item._id}>
            <div className="status-card-header"><span>{isActiveBroadcast(item) ? 'Active warning' : 'History'}</span>
              <span>{item.status === 'sent' ? 'Delivered' : item.status === 'failed' ? 'Delivery failed' : 'Queued'}</span>
            </div>
            <h2>{item.message}</h2>
            {item.eventId?.description && <p>{item.eventId.description}</p>}
            <p>Created: {formatTime(item.createdAt)}</p>
            {item.sentAt && <p>First delivered: {formatTime(item.sentAt)}</p>}
            {item.eventId && <Link to="/events">View park events</Link>}
          </article>
        ))}
      </div>
      <p>Delivered means received by at least one signed-in session, not read by every user. Automatic weather warnings use Open-Meteo model estimates and do not confirm on-site flooding.</p>
    </main>
  );
}
