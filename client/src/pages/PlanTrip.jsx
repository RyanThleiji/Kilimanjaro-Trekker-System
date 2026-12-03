import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { HourlyPanel } from '../components/ForecastSection.jsx';
import TrailsSubNav from '../components/TrailsSubNav.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { useBaseForecast, useSummitForecast } from '../hooks/useForecast.js';
import { createHikeRegistration, getEvents, getTrails } from '../services/api.js';
import { dayKey, eventDayKey, formatDay, isAllDayEvent, todayInPark } from '../services/parkDates.js';

const MAX_GROUP_SIZE = 20;
const isWebLink = value => /^https?:\/\//i.test(value || '');

// An event matters for a hike if it is on that day and is either park-wide or about that trail.
function eventsFor(events, trail, day) {
  if (!trail || !day) return [];
  return events.filter(event => {
    const start = eventDayKey(event.startDate, isAllDayEvent(event));
    const end = eventDayKey(event.endDate, isAllDayEvent(event));
    if (start && day < start) return false;
    if (end && day > end) return false;
    const related = event.relatedTrailId?._id ?? event.relatedTrailId;
    return !related || related === trail._id;
  });
}

function TrailPhoto({ trail }) {
  const [failed, setFailed] = useState(false);
  if (failed || !isWebLink(trail.imageUrl)) return null;
  return (
    <figure className="trail-image">
      <img
        src={trail.imageUrl}
        alt={`View of the ${trail.name}`}
        loading="lazy"
        style={{ display: 'block', width: '100%', maxWidth: '100%', height: 'auto', aspectRatio: '16 / 9', objectFit: 'cover' }}
        onError={() => setFailed(true)}
      />
      {trail.imageCredit && <figcaption>{trail.imageCredit}</figcaption>}
    </figure>
  );
}

// The hour-by-hour weather for the chosen day, with the same From/To hours as the Weather page.
function PlanHourly({ baseForecast, summitForecast, day }) {
  const [place, setPlace] = useState('base');
  const [startHour, setStartHour] = useState(7);
  const [endHour, setEndHour] = useState(16);
  const forecast = place === 'base' ? baseForecast : summitForecast;
  const match = forecast.days?.find(item => item.date === day);
  const placeName = place === 'base' ? 'Marangu Gate' : 'Uhuru Peak';
  if (!baseForecast.days && !summitForecast.days) return null;

  return (
    <div className="plan-hourly">
      <h5>Hour by hour</h5>
      <div className="plan-hourly-tabs" role="group" aria-label="Where on the mountain">
        <button type="button" className={place === 'base' ? 'active' : ''} aria-pressed={place === 'base'} onClick={() => setPlace('base')}>Base</button>
        <button type="button" className={place === 'summit' ? 'active' : ''} aria-pressed={place === 'summit'} onClick={() => setPlace('summit')}>Summit</button>
      </div>
      {match ? (
        <HourlyPanel
          id="plan-hourly-panel" day={match} place={placeName}
          startHour={startHour} endHour={endHour} setStartHour={setStartHour} setEndHour={setEndHour}
        />
      ) : (
        <p className="form-hint">No hourly forecast for this date yet.</p>
      )}
    </div>
  );
}

function ForecastRow({ label, forecast, day }) {
  if (forecast.error) return <li><strong>{label}:</strong> Forecast unavailable right now.</li>;
  if (!forecast.days) return <li><strong>{label}:</strong> Loading forecast…</li>;
  const match = forecast.days.find(item => item.date === day);
  if (!match) return <li><strong>{label}:</strong> No forecast yet for this date.</li>;
  return (
    <li>
      <strong>{label}:</strong> {match.icon} {match.description}, high {match.high}°F / low {match.low}°F
      {match.rainChance !== null && `, ${match.rainChance}% chance of rain`}
    </li>
  );
}

export default function PlanTrip() {
  const { user, loading: authLoading } = useAuth();
  const [trails, setTrails] = useState([]);
  const [events, setEvents] = useState([]);
  const [eventsError, setEventsError] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [reload, setReload] = useState(0);

  // "Add to trip" on the Trails page links here as /plan?trail=<id>.
  const wantedTrail = new URLSearchParams(useLocation().search).get('trail') || '';
  const [trailId, setTrailId] = useState(wantedTrail);
  const [day, setDay] = useState('');
  const [groupSize, setGroupSize] = useState('1');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [registered, setRegistered] = useState(null);

  const baseForecast = useBaseForecast();
  const summitForecast = useSummitForecast();
  const today = todayInPark();

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setLoadError('');
    setEventsError(false);
    // Events are a bonus here: if they fail to load the planner still works.
    Promise.all([getTrails(controller.signal), getEvents(controller.signal).catch(() => { if (!controller.signal.aborted) setEventsError(true); return []; })])
      .then(([trailList, eventList]) => {
        setTrails(trailList);
        setEvents(eventList);
      })
      .catch(error => { if (!controller.signal.aborted) setLoadError(error.message); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [reload]);

  const sortedTrails = useMemo(() => [...trails].sort((a, b) => a.name.localeCompare(b.name)), [trails]);
  const trail = trails.find(item => item._id === trailId);

  // Drop a trail from the link if it no longer exists or has since been closed.
  useEffect(() => {
    if (loading || !trailId) return;
    const found = trails.find(item => item._id === trailId);
    if (!found || found.status === 'closed') setTrailId('');
  }, [loading, trails, trailId]);
  const relevant = eventsFor(events, trail, day);
  const warnings = relevant.filter(event => event.type === 'warning');
  const information = relevant.filter(event => event.type !== 'warning');

  async function handleSubmit(event) {
    event.preventDefault();
    setSaving(true);
    setSaveError('');
    try {
      const saved = await createHikeRegistration({
        trailId, hikeDate: day, groupSize: Number(groupSize), notes: notes.trim(),
      });
      setRegistered(saved);
    } catch (error) {
      setSaveError(error.message);
    }
    setSaving(false);
  }

  function planAnother() {
    setRegistered(null);
    setTrailId('');
    setDay('');
    setGroupSize('1');
    setNotes('');
  }

  return (
    <main className="trails-page plan-page">
      <section className="hero trail-hero plan-hero">
        <div className="hero-shade"></div>
        <div className="hero-content">
          <span className="eyebrow">PLAN YOUR CLIMB</span>
          <h1>Plan a trip.</h1>
          <p>Pick a trail and a start date to see conditions, warnings and the forecast, then register your hike.</p>
        </div>
      </section>

      <section className="trail-content" aria-labelledby="plan-heading" aria-busy={loading}>
        <TrailsSubNav />
        <h2 id="plan-heading">Your hike</h2>
        {loading && <p role="status">Loading trails…</p>}
        {loadError && (
          <div>
            <p className="form-error" role="alert">{loadError}</p>
            <button className="secondary-button" onClick={() => setReload(current => current + 1)}>Try again</button>
          </div>
        )}

        {!loading && !loadError && registered && (
          <div className="plan-confirmation" role="status">
            <h3>You are registered</h3>
            <p>
              {registered.trail?.name || 'Your hike'} on {formatDay(registered.hikeDate)} for {registered.groupSize}{' '}
              {registered.groupSize === 1 ? 'hiker' : 'hikers'}.
            </p>
            <div className="trail-actions">
              <Link className="primary-button" to="/hike-registrations">View my hikes</Link>
              <button className="secondary-button" onClick={planAnother}>Plan another trip</button>
            </div>
          </div>
        )}

        {!loading && !loadError && !registered && (trails.length === 0 ? (
          <p>No trails have been added yet, so there is nothing to plan.</p>
        ) : (
          <div className="plan-grid">
            <form onSubmit={handleSubmit} className="plan-form">
              <fieldset className="trail-form-fields" disabled={saving}>
                <label>
                  Trail
                  <select value={trailId} onChange={event => setTrailId(event.target.value)} required>
                    <option value="">Choose a trail…</option>
                    {sortedTrails.map(item => (
                      <option key={item._id} value={item._id} disabled={item.status === 'closed'}>
                        {item.name}{item.status === 'closed' ? ' (closed)' : item.status === 'restricted' ? ' (restricted)' : ''}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Start date
                  <input type="date" value={day} min={today} onChange={event => setDay(event.target.value)} required />
                </label>
                <label>
                  Number of hikers
                  <input
                    type="number" min="1" max={MAX_GROUP_SIZE} step="1" value={groupSize}
                    onChange={event => setGroupSize(event.target.value)} required
                  />
                </label>
                <label>
                  Notes for the rangers (optional)
                  <textarea rows="3" maxLength="500" value={notes} onChange={event => setNotes(event.target.value)} placeholder="Dietary needs, medical conditions, guide company…" />
                </label>

                {authLoading ? null : user ? (
                  <button className="primary-button" type="submit">{saving ? 'Registering…' : 'Register for this hike'}</button>
                ) : (
                  <p className="plan-login-note">
                    <Link to="/login" state={{ from: '/plan' }}>Log in or create an account</Link> to register for this hike.
                  </p>
                )}
              </fieldset>
              {saveError && <p className="form-error" role="alert">{saveError}</p>}
            </form>

            <aside className="plan-summary" aria-label="Trip summary" aria-live="polite">
              {!trail ? (
                <p>Choose a trail to see its details, conditions and warnings.</p>
              ) : (
                <>
                  <TrailPhoto key={trail.imageUrl} trail={trail} />
                  <div className="status-card-header">
                    <span>Trail Route</span>
                    <span className={`trail-status ${trail.status}`}>{trail.status}</span>
                  </div>
                  <h3>{trail.name}</h3>
                  {trail.description && <p>{trail.description}</p>}
                  <div className="trail-meta">
                    {trail.duration && <span>⏱ Estimated time: {trail.duration}</span>}
                    {Number.isFinite(trail.distance) && <span>📏 {trail.distance} km</span>}
                    {trail.difficulty && <span>⛰ {trail.difficulty}</span>}
                    {trail.startPoint && <span>📍 Starts at {trail.startPoint}</span>}
                  </div>
                  {trail.status === 'restricted' && (
                    <p className="plan-alert warning" role="note">This trail is restricted. Check with the rangers before you go.</p>
                  )}
                  {trail.condition && <p><strong>Latest condition:</strong> {trail.condition}</p>}
                  {isWebLink(trail.infoUrl) && (
                    <a className="trail-link" href={trail.infoUrl} target="_blank" rel="noopener noreferrer">Route information ↗</a>
                  )}

                  {day && (
                    <div className="plan-day">
                      <h4>{formatDay(day)}</h4>
                      {eventsError && <p className="plan-alert warning" role="alert">Warning information is unavailable. Check with park staff before your hike.</p>}
                      {warnings.length > 0 ? warnings.map(item => (
                        <p className="plan-alert warning" role="alert" key={item._id}>⚠ <strong>{item.title}</strong>{item.description ? ` — ${item.description}` : ''}</p>
                      )) : !eventsError && <p className="plan-alert ok">No active warnings for this trail on that day.</p>}
                      {information.length > 0 && (
                        <>
                          <h5>Also happening</h5>
                          <ul>{information.map(item => <li key={item._id}>{item.title}{item.location ? ` (${item.location})` : ''}</li>)}</ul>
                        </>
                      )}
                      <h5>Forecast</h5>
                      <ul className="plan-forecast">
                        <ForecastRow label="Base (Marangu Gate)" forecast={baseForecast} day={day} />
                        <ForecastRow label="Summit (Uhuru Peak)" forecast={summitForecast} day={day} />
                      </ul>
                      <PlanHourly baseForecast={baseForecast} summitForecast={summitForecast} day={day} />
                    </div>
                  )}
                  {!day && <p className="form-hint">Pick a start date to see warnings and the forecast for that day.</p>}
                </>
              )}
            </aside>
          </div>
        ))}
      </section>
    </main>
  );
}
