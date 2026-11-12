import { Link, NavLink } from 'react-router-dom';

export default function Header() {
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
        <NavLink to="/trails">Trails</NavLink>
        <NavLink to="/weather">Weather</NavLink>
        <NavLink to="/events">Events</NavLink>
        <NavLink to="/facilities">Facilities</NavLink>
        <NavLink to="/camera">Camera</NavLink>
      </nav>
      <NavLink className="login-button" to="/login">Login</NavLink>
    </header>
  );
}
