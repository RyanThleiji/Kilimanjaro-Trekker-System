import BackToHome from '../components/BackToHome.jsx';
import WeatherCard from '../components/WeatherCard.jsx';
import ForecastSection from '../components/ForecastSection.jsx';
import WeatherSource from '../components/WeatherSource.jsx';
import useSummitWeather, { useBaseWeather } from '../hooks/useSummitWeather.js';
import { useBaseForecast, useSummitForecast } from '../hooks/useForecast.js';
import { SUMMIT, BASE } from '../services/weather.js';

export default function Weather() {
  const summit = useSummitWeather();
  const base = useBaseWeather();
  const baseForecast = useBaseForecast();
  const summitForecast = useSummitForecast();

  let comparison = '';
  if (summit.weather && base.weather) {
    const diff = base.weather.temperatureValue - summit.weather.temperatureValue;
    comparison = diff === 0
      ? 'The summit and base are the same temperature right now.'
      : `The summit is ${Math.abs(diff)}°F ${diff > 0 ? 'colder' : 'warmer'} than the base right now.`;
  }

  return (
    <main className="trails-page weather-page">
      <section className="hero trail-hero">
        <div className="hero-shade"></div>
        <div className="hero-content">
          <span className="eyebrow">KILIMANJARO NATIONAL PARK</span>
          <h1>Weather</h1>
          <p>Current conditions at the base and summit, plus the past week and the week ahead.</p>
        </div>
      </section>

      <section className="trail-content weather-content" aria-label="Weather conditions and forecast">
        <div className="wx-grid">
          <WeatherCard location={BASE} {...base} />
          <WeatherCard location={SUMMIT} {...summit} />
        </div>

        {comparison && <p className="wx-compare">{comparison}</p>}

        <ForecastSection
          options={[
            { location: BASE, ...baseForecast },
            { location: SUMMIT, ...summitForecast },
          ]}
        />

        <WeatherSource />
        <BackToHome />
      </section>
    </main>
  );
}
