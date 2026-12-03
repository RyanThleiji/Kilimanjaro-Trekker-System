import { Link, NavLink, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';

const ROLE_LABELS = { public: 'Read-only', ranger: 'Ranger', staff: 'Park staff', guide: 'Guide lead', admin: 'Admin' };

export default function Header() {
  const { user, loading, isAdmin, canEdit, logout } = useAuth();
  const { pathname } = useLocation();
  // Plan a Trip and My Hikes live under Trails, so Trails stays lit while you are on them.
  const inTrailsSection = pathname === '/plan' || pathname === '/hike-registrations';
  return (
    <header className="navbar">
      <Link className="brand" to="/" aria-label="Kilimanjaro Trekker System home">
        <div className="brand-mark">KTS</div>
        <div className="brand-text">
          <strong>Kilimanjaro</strong>
          <span>Trekker System</span>
        </div>
      </Link>
      <nav className="nav-links" aria-label="Main navigation">
        <NavLink to="/" end>Home</NavLink>
        <NavLink to="/trails" className={({ isActive }) => (isActive || inTrailsSection ? 'active' : '')}>Trails</NavLink>
        <NavLink to="/weather">Weather</NavLink>
        <NavLink to="/events">Events</NavLink>
        <NavLink to="/facilities">Facilities</NavLink>
        <NavLink to="/camera">Camera</NavLink>
        {user && <NavLink to="/broadcasts">Alerts</NavLink>}
        {isAdmin && <NavLink to="/users">Users</NavLink>}
        {canEdit && <NavLink to="/active-users">Active users</NavLink>}
      </nav>
      {user ? (
        <div className="user-chip">
          <Link to="/login" className="user-chip-name" title="Your account">
            <strong>{user.name}</strong>
            <span>{ROLE_LABELS[user.role] || user.role}</span>
          </Link>
          <button className="login-button" onClick={logout}>Log out</button>
        </div>
      ) : (
        !loading && <NavLink className="login-button" to="/login">Login</NavLink>
      )}
    </header>
  );
}
