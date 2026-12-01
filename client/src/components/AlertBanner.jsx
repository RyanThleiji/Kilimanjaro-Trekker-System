import { useEffect } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useBroadcasts } from '../context/BroadcastContext.jsx';

export default function AlertBanner() {
  const { unread, dismiss, received, error } = useBroadcasts();
  const { pathname } = useLocation();
  const alert = unread[0];
  useEffect(() => {
    if (alert) received(alert);
  }, [alert, received]);
  if (pathname === '/broadcasts') return null;
  if (!alert) return error ? <p className="alert-banner" role="status">{error} <Link to="/broadcasts">Check alerts</Link></p> : null;
  return (
    <aside className="alert-banner" role="alert">
      <div><strong>{alert.message}</strong><br /><Link to="/broadcasts">View alerts{unread.length > 1 ? ` (${unread.length})` : ''}</Link></div>
      <button className="secondary-button" onClick={() => dismiss(alert._id)} aria-label="Dismiss warning">Dismiss</button>
    </aside>
  );
}
