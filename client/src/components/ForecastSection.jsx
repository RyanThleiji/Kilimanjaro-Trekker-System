import { useState } from 'react';

const average = (numbers) => Math.round(numbers.reduce((sum, n) => sum + n, 0) / numbers.length);

function rainText(day) {
  if (day.isPast) return day.rain >= 0.01 ? `${day.rain.toFixed(2)} in` : '';
  return day.rainChance !== null && day.rainChance >= 20 ? `${day.rainChance}%` : '';
}

function ForecastGroup({ title, summary, days, scaleMin, scaleSpan }) {
  if (days.length === 0) return null;
  return (
    <div className="fc-group">
      <div className="fc-group-head">
        <h3>{title}</h3>
        <span>{summary}</span>
      </div>
      <ul className="fc-list">
        {days.map(day => {
          const left = ((day.low - scaleMin) / scaleSpan) * 100;
          const width = Math.max(((day.high - day.low) / scaleSpan) * 100, 6);
          return (
            <li key={day.date} className={`fc-row${day.isToday ? ' today' : ''}${day.isPast ? ' past' : ''}`}>
              <span className="fc-day">
                <strong>{day.label}</strong>
                <small>{day.dateLabel}</small>
              </span>
              <span className="fc-icon" role="img" aria-label={day.description} title={day.description}>
                {day.icon}
              </span>
              <span className="fc-rain">{rainText(day)}</span>
              <span className="fc-low">{day.low}°</span>
              <span className="fc-bar" aria-hidden="true">
                <span style={{ left: `${left}%`, width: `${Math.min(width, 100 - left)}%` }} />
              </span>
              <span className="fc-high">{day.high}°</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

// options: [{ location, days, error, loading }, ...]
export default function ForecastSection({ options }) {
  const [selected, setSelected] = useState(0);
  const { location, days, error, loading } = options[selected];

  let content;
  if (days) {
    const past = days.filter(day => day.isPast);
    const upcoming = days.filter(day => !day.isPast);
    // Every row's bar is drawn on the same scale so the days can be compared.
    const scaleMin = Math.min(...days.map(day => day.low));
    const scaleSpan = Math.max(...days.map(day => day.high)) - scaleMin || 1;
    const rainTotal = past.reduce((sum, day) => sum + day.rain, 0);
    const rainyDays = upcoming.filter(day => (day.rainChance ?? 0) >= 50).length;

    content = (
      <>
        <ForecastGroup
          title="Next 7 days"
          summary={`Avg high ${average(upcoming.map(d => d.high))}°F · ${rainyDays === 0 ? 'No rain likely' : `Rain likely on ${rainyDays} ${rainyDays === 1 ? 'day' : 'days'}`}`}
          days={upcoming}
          scaleMin={scaleMin}
          scaleSpan={scaleSpan}
        />
        <ForecastGroup
          title="Past 7 days"
          summary={past.length ? `Avg high ${average(past.map(d => d.high))}°F · Rainfall ${rainTotal.toFixed(2)} in` : ''}
          days={past}
          scaleMin={scaleMin}
          scaleSpan={scaleSpan}
        />
      </>
    );
  } else {
    content = <p className="wx-empty" aria-live="polite">{loading ? 'Loading forecast…' : error}</p>;
  }

  return (
    <section className="fc-section" aria-label="Weekly forecast">
      <div className="fc-head">
        <div>
          <span className="section-eyebrow">WEEKLY FORECAST</span>
          <h2>{location.place}</h2>
        </div>
        <div className="fc-tabs" role="group" aria-label="Forecast location">
          {options.map((option, i) => (
            <button
              key={option.location.key}
              type="button"
              className={i === selected ? 'active' : ''}
              aria-pressed={i === selected}
              onClick={() => setSelected(i)}
            >
              {option.location.name}
            </button>
          ))}
        </div>
      </div>
      {content}
      <p className="fc-note">
        Past days and projections are model estimates from Open-Meteo, not on-site readings.
        Rain amounts are in inches; percentages show the chance of rain.
      </p>
    </section>
  );
}