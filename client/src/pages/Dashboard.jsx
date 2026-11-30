import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import useSummitWeather, { useBaseWeather } from '../hooks/useSummitWeather.js';
import { SUMMIT, BASE } from '../services/weather.js';
import WeatherSource from '../components/WeatherSource.jsx';

// How long each location is shown before switching (milliseconds).
const ROTATE_MS = 8000;

export default function Dashboard() {
  const summit = useSummitWeather();
  const base = useBaseWeather();
  // The first item is shown first, so the base is the default (then it rotates to the summit).
  const places = [
    { location: BASE, ...base },
    { location: SUMMIT, ...summit },
  ];

  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [reducedMotion] = useState(
    () => window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );

  // Switch between summit and base on a timer.
  // Stops while the visitor hovers or focuses the card, and for people who prefer reduced motion.
  // `index` is a dependency so the timer restarts after someone picks a location by hand.
  useEffect(() => {
    if (paused || reducedMotion) return;
    const timer = setInterval(() => setIndex(i => (i + 1) % 2), ROTATE_MS);
    return () => clearInterval(timer);
  }, [paused, reducedMotion, index]);

  const { location, weather, error, loading } = places[index];

  return (
    <div>
      <main>
        <section className="hero">
          <div className="hero-shade"></div>

          <div className="hero-content">
            <span className="eyebrow">KILIMANJARO TREKKER SYSTEM</span>

            <h1>
              Plan your trek.
              <br />
              Know the mountain.
            </h1>

            <p>
              Trail conditions, weather, alerts and park information
              for a safer Kilimanjaro experience.
            </p>

            <Link className="primary-button" to="/hike-registrations">
              Plan a Trip <span>→</span>
            </Link>
          </div>

          <div
            className="summit-card"
            onMouseEnter={() => setPaused(true)}
            onMouseLeave={() => setPaused(false)}
            onFocus={() => setPaused(true)}
            onBlur={() => setPaused(false)}
          >
            <div className="summit-top">
              <span>{location.name.toUpperCase()} CONDITIONS</span>
              <span className={`status-dot${weather ? "" : " unavailable"}`}></span>
            </div>

            <div className="summit-body" key={location.key}>
              <div className="temperature">{weather?.temperature || "—"}</div>
              <div className="weather-label">
                {weather?.description || (loading ? "Loading weather…" : "Weather unavailable")}
              </div>

              <div className="weather-details">
                <span>{weather ? `Wind ${weather.wind}` : "Wind —"}</span>
                <span>{location.place} · {location.elevation.toLocaleString("en-US")} m</span>
              </div>
            </div>

            <div className="summit-tabs" role="group" aria-label="Weather location">
              {places.map((place, i) => (
                <button
                  key={place.location.key}
                  type="button"
                  className={i === index ? "active" : ""}
                  aria-pressed={i === index}
                  onClick={() => setIndex(i)}
                >
                  {place.location.name}
                </button>
              ))}
            </div>

            <Link to="/weather">View detailed weather →</Link>
          </div>
        </section>

        <section className="conditions" id="weather">
          <div className="section-title">
            <div>
              <span className="section-eyebrow">WEATHER & SAMPLE PARK DATA</span>
              <h2>Current Conditions</h2>
            </div>

            <span className="updated">
              {weather ? `Weather: ${weather.time}` : loading ? "Loading weather…" : error}
            </span>
          </div>

          <div className="condition-grid">
            <StatusCard
              label="Weather"
              to="/weather"
              value={weather?.temperature || "—"}
              status={weather?.description || (loading ? "Loading…" : "Weather unavailable")}
              detail={weather ? `${location.name} · Wind ${weather.wind}` : `Kilimanjaro ${location.name.toLowerCase()}`}
              icon="°"
              type="normal"
            />

            <StatusCard
              label="Trail Status - TODO"
              to="/trails"
              value="10 Open"
              status="2 Restricted"
              detail="1 Closed"
              icon="▲"
              type="trail"
            />

            <StatusCard
              label="Active Alerts - TODO"
              to="/broadcasts"
              value="Storm Warning"
              status="High winds expected"
              detail="Above 4,500 m"
              icon="!"
              type="warning"
            />

            <StatusCard
              label="Facilities - TODO"
              to="/facilities"
              value="8 Open"
              status="1 Limited"
              detail="Ranger stations online"
              icon="⌂"
              type="normal"
            />
          </div>
          <WeatherSource />
        </section>

        <section className="camera-section" id="camera">
          <div className="camera-content">
            <span className="section-eyebrow">LIVE VIEW</span>
            <h2>Summit Camera</h2>

            <p>
              Check the current view from Mount Kilimanjaro before
              heading up the mountain.
            </p>

            <Link className="secondary-button" to="/camera">
              View Summit Camera →
            </Link>
          </div>

          <div className="live-badge">
            <span></span>
            LIVE
          </div>
        </section>
      </main>

      <footer>
        <div>
          <strong>KTS</strong>
          <span>Kilimanjaro Trekker System</span>
        </div>

        <span>CS 532 • TeeBeeDee</span>
      </footer>
    </div>
  );
}

function StatusCard({ label, value, status, detail, icon, type, to }) {
  return (
    <Link className={`status-card ${type}`} to={to}>
      <div className="status-card-header">
        <span>{label}</span>
        <div className="status-icon">{icon}</div>
      </div>

      <h3>{value}</h3>
      <p>{status}</p>
      <small>{detail}</small>
    </Link>
  );
}