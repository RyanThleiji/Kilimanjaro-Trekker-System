import { NavLink } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';

// The trails section has three pages. They are linked here, under the main menu's "Trails" link,
// so the top menu stays short.
export default function TrailsSubNav() {
  const { user, canEdit } = useAuth();
  return (
    <nav className="trails-subnav" aria-label="Trails section">
      <NavLink to="/trails" end>Trail routes</NavLink>
      <NavLink to="/plan">Plan a Trip</NavLink>
      {user && <NavLink to="/hike-registrations">{canEdit ? 'Registrations' : 'My Hikes'}</NavLink>}
    </nav>
  );
}
