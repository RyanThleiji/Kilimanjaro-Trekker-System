import BackToHome from '../components/BackToHome.jsx';
import WeatherCard from '../components/WeatherCard.jsx';
import WeatherSource from '../components/WeatherSource.jsx';
import useSummitWeather, { useBaseWeather } from '../hooks/useSummitWeather.js';
import { SUMMIT, BASE } from '../services/weather.js';

export default function Weather() {
  const summit = useSummitWeather();
  const base = useBaseWeather();

  let comparison = '';
  if (summit.weather && base.weather) {
    const diff = base.weather.temperatureValue - summit.weather.temperatureValue;
    comparison = diff === 0
      ? 'The summit and base are the same temperature right now.'
      : `The summit is ${Math.abs(diff)}°F ${diff > 0 ? 'colder' : 'warmer'} than the base right now.`;
  }

  return (
    <main className="page-shell">
      <span className="section-eyebrow">KILIMANJARO NATIONAL PARK</span>
      <h1>Current Weather</h1>
      <p>Conditions at the summit and at the base of the mountain.</p>

      <div className="wx-grid">
        <WeatherCard location={BASE} {...base} />
        <WeatherCard location={SUMMIT} {...summit} />
      </div>

      {comparison && <p className="wx-compare">{comparison}</p>}

      <WeatherSource />
      <BackToHome />
    </main>
  );
}