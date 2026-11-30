export default function WeatherCard({ location, weather, error, loading }) {
  return (
    <section className={`wx-card wx-${location.key}`} aria-label={`${location.name} weather`}>
      <header className="wx-head">
        <div>
          <span className="wx-eyebrow">{location.name}</span>
          <h2>{location.place}</h2>
        </div>
        <span className="wx-elevation">{location.elevation.toLocaleString('en-US')} m</span>
      </header>

      {weather ? (
        <>
          <div className="wx-main">
            <span className="wx-icon" aria-hidden="true">{weather.icon}</span>
            <div>
              <div className="wx-temp">{weather.temperature}</div>
              <div className="wx-desc">{weather.description}</div>
            </div>
          </div>
          <dl className="wx-stats">
            <div><dt>Feels like</dt><dd>{weather.feelsLike}</dd></div>
            <div><dt>Wind</dt><dd>{weather.wind}</dd></div>
            <div><dt>Humidity</dt><dd>{weather.humidity}</dd></div>
          </dl>
          <p className="wx-time">Updated {weather.time}</p>
        </>
      ) : (
        <p className="wx-empty" aria-live="polite">
          {loading ? 'Loading weather…' : error}
        </p>
      )}
    </section>
  );
}