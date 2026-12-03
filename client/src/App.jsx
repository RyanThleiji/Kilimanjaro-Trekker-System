import { useLayoutEffect, useRef } from 'react';
import { Routes, Route, useLocation } from 'react-router-dom';
import Header from './components/Header.jsx';
import AlertBanner from './components/AlertBanner.jsx';
import Dashboard from './pages/Dashboard.jsx';
import Login from './pages/Login.jsx';
import Users from './pages/Users.jsx';
import ActiveUsers from './pages/ActiveUsers.jsx';
import PlanTrip from './pages/PlanTrip.jsx';
import Trails from './pages/Trails.jsx';
import HikeRegistrations from './pages/HikeRegistrations.jsx';
import Events from './pages/Events.jsx';
import Weather from './pages/Weather.jsx';
import Facilities from './pages/Facilities.jsx';
import Broadcasts from './pages/Broadcasts.jsx';
import Camera from './pages/Camera.jsx';
import NotFound from './pages/NotFound.jsx';

const pageOrder = ['/', '/trails', '/plan', '/weather', '/events', '/facilities', '/camera', '/login', '/users', '/hike-registrations', '/broadcasts'];

export default function App() {
  const { pathname } = useLocation();
  const previousPath = useRef(pathname);
  const content = useRef(null);

  useLayoutEffect(() => {
    if (previousPath.current === pathname) return;
    const direction = pageOrder.indexOf(pathname) >= pageOrder.indexOf(previousPath.current) ? 1 : -1;
    previousPath.current = pathname;
    window.scrollTo({ top: 0, behavior: 'instant' });
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const animation = content.current.animate([
      { opacity: 0, transform: `translateX(${direction * 40}px)` },
      { opacity: 1, transform: 'translateX(0)' },
    ], { duration: 240, easing: 'ease-out' });
    return () => animation.cancel();
  }, [pathname]);
  return (
    <div className="app">
      <Header />
      <AlertBanner />
      <div className="page-content" ref={content}>
        <Routes>
          <Route path="/" element={<Dashboard />} />
          <Route path="/login" element={<Login />} />
          <Route path="/users" element={<Users />} />
          <Route path="/active-users" element={<ActiveUsers />} />
          <Route path="/plan" element={<PlanTrip />} />
          <Route path="/trails" element={<Trails />} />
          <Route path="/hike-registrations" element={<HikeRegistrations />} />
          <Route path="/events" element={<Events />} />
          <Route path="/weather" element={<Weather />} />
          <Route path="/facilities" element={<Facilities />} />
          <Route path="/broadcasts" element={<Broadcasts />} />
          <Route path="/camera" element={<Camera />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </div>
    </div>
  );
}
