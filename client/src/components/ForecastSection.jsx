import { useState } from 'react';
import { hourLabel, FUTURE_DAYS } from '../services/weather.js';

const average = (numbers) => Math.round(numbers.reduce((sum, n) => sum + n, 0) / numbers.length);

function rainText(day) {
  if (day.isPast) return day.rain >= 0.01 ? `${day.rain.toFixed(2)} in` : '';
  return day.rainChance !== null && day.rainChance >= 20 ? `${day.rainChance}%` : '';
}

const range = (low, high, unit = '') => (low === high ? `${low}${unit}` : `${low}–${high}${unit}`);

// One line that describes a stretch of hours, for example 7 AM to 4 PM.
function summarize(hours) {
  const temps = hours.map(hour => hour.temp);
  const feels = hours.map(hour => hour.feelsLike).filter(value => value !== null);
  const chances = hours.map(hour => hour.rainChance).filter(value => value !== null);
  const winds = hours.map(hour => hour.wind).filter(value => value !== null);
  const rain = hours.reduce((sum, hour) => sum + hour.rain, 0);
  const parts = [`${range(Math.min(...temps), Math.max(...temps), '°F')}`];
  if (feels.length) parts.push(`feels like ${range(Math.min(...feels), Math.max(...feels), '°F')}`);
  if (chances.length) parts.push(`rain chance up to ${Math.max(...chances)}%`);
  parts.push(rain >= 0.01 ? `${rain.toFixed(2)} in of rain` : 'no rain');
  if (winds.length) parts.push(`wind up to ${Math.max(...winds)} mph`);
  return parts.join(' · ');
}

function rainCell(hour) {
  const amount = hour.rain >= 0.01 ? `${hour.rain.toFixed(2)} in` : '';
  if (hour.rainChance === null) return amount || '—'; // past hours only have the amount
  return [hour.rainChance >= 5 ? `${hour.rainChance}%` : '', amount].filter(Boolean).join(' · ') || '—';
}

// The hour-by-hour view for one day. The start and end hour are chosen by the person,
// for example 7 AM to 4 PM for a day hike, and are kept when they open another day.
export function HourlyPanel({ id, day, place, startHour, endHour, setStartHour, setEndHour }) {
  const heading = `${day.label === 'Today' ? 'Today' : day.label}, ${day.dateLabel}`;
  const shown = day.hours.filter(hour => hour.hour >= startHour && hour.hour <= endHour);
  const hourOptions = Array.from({ length: 24 }, (_, hour) => hour);

  return (
    <div className="fc-hourly" id={id} role="region" aria-label={`Hourly weather for ${heading}, ${place}`}>
      <div className="fc-hourly-head">
        <h4>{heading} · {place}</h4>
        <div className="fc-hours-pick">
          <label>
            From
            <select
              value={startHour}
              onChange={event => {
                const value = Number(event.target.value);
                setStartHour(value);
                if (value > endHour) setEndHour(value);
              }}
            >
              {hourOptions.map(hour => <option key={hour} value={hour}>{hourLabel(hour)}</option>)}
            </select>
          </label>
          <label>
            To
            <select value={endHour} onChange={event => setEndHour(Number(event.target.value))}>
              {hourOptions.filter(hour => hour >= startHour).map(hour => <option key={hour} value={hour}>{hourLabel(hour)}</option>)}
            </select>
          </label>
          <button type="button" className="fc-link-button" onClick={() => { setStartHour(0); setEndHour(23); }}>Whole day</button>
        </div>
      </div>

      {day.hours.length === 0 ? (
        <p className="wx-empty">Hourly weather is not available for this day.</p>
      ) : shown.length === 0 ? (
        <p className="wx-empty">No hourly data between {hourLabel(startHour)} and {hourLabel(endHour)}.</p>
      ) : (
        <>
          <p className="fc-hourly-summary">
            <strong>{hourLabel(startHour)} to {hourLabel(endHour)}:</strong> {summarize(shown)}
          </p>
          <div className="fc-hourly-scroll">
            <table className="fc-hourly-table">
              <thead>
                <tr><th>Time</th><th>Conditions</th><th>Temp</th><th>Feels like</th><th>Rain</th><th>Wind</th><th>Humidity</th></tr>
              </thead>
              <tbody>
                {shown.map(hour => (
                  <tr key={hour.hour}>
                    <th scope="row">{hour.label}</th>
                    <td><span aria-hidden="true">{hour.icon}</span> {hour.description}</td>
                    <td>{hour.temp}°F</td>
                    <td>{hour.feelsLike === null ? '—' : `${hour.feelsLike}°F`}</td>
                    <td>{rainCell(hour)}</td>
                    <td>{hour.wind === null ? '—' : `${hour.wind} mph`}</td>
                    <td>{hour.humidity === null ? '—' : `${hour.humidity}%`}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
      <p className="fc-hourly-note">Times are East Africa Time (EAT). Hours are model estimates, not on-site readings.</p>
    </div>
  );
}

function ForecastGroup({ title, summary, days, scaleMin, scaleSpan, openDate, onToggle, panelProps }) {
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
            <li key={day.date} className="fc-item">
              <button
                type="button"
                className={`fc-row${day.isToday ? ' today' : ''}${day.isPast ? ' past' : ''}`}
                aria-expanded={openDate === day.date}
                aria-controls={`fc-hourly-${day.date}`}
                title="Show this day hour by hour"
                onClick={() => onToggle(day.date)}
              >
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
                <span className="fc-chevron" aria-hidden="true">{openDate === day.date ? '▴' : '▾'}</span>
              </button>
              {openDate === day.date && (
                <HourlyPanel id={`fc-hourly-${day.date}`} day={day} {...panelProps} />
              )}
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
  // The day that is opened hour by hour, and the hours to look at (7 AM to 4 PM suits a day hike).
  // They stay the same when switching between the base and the summit, so the two can be compared.
  const [openDate, setOpenDate] = useState(null);
  const [startHour, setStartHour] = useState(7);
  const [endHour, setEndHour] = useState(16);
  const { location, days, error, loading } = options[selected];
  const toggle = date => setOpenDate(current => (current === date ? null : date));
  const panelProps = { place: location.place, startHour, endHour, setStartHour, setEndHour };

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
          title="Past 7 days"
          summary={past.length ? `Avg high ${average(past.map(d => d.high))}°F · Rainfall ${rainTotal.toFixed(2)} in` : ''}
          days={past}
          scaleMin={scaleMin}
          scaleSpan={scaleSpan}
          openDate={openDate}
          onToggle={toggle}
          panelProps={panelProps}
        />
        <ForecastGroup
          title={`Today + ${FUTURE_DAYS} days`}
          summary={`Avg high ${average(upcoming.map(d => d.high))}°F · ${rainyDays === 0 ? 'No rain likely' : `Rain likely on ${rainyDays} ${rainyDays === 1 ? 'day' : 'days'}`}`}
          days={upcoming}
          scaleMin={scaleMin}
          scaleSpan={scaleSpan}
          openDate={openDate}
          onToggle={toggle}
          panelProps={panelProps}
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
      <p className="fc-hint">Select a day to see it hour by hour.</p>
      {content}
      <p className="fc-note">
        Past days and projections are model estimates from Open-Meteo, not on-site readings.
        Rain amounts are in inches; percentages show the chance of rain.
      </p>
    </section>
  );
}
