export const KILIMANJARO = { latitude: -3.07583, longitude: 37.35333, elevation: 5895 };
export const SUMMIT = { key: 'summit', name: 'Summit', place: 'Uhuru Peak', ...KILIMANJARO };
export const BASE = {
  key: 'base', name: 'Base', place: 'Marangu Gate',
  latitude: -3.2333, longitude: 37.5167, elevation: 1860,
};

const icons = (code) => {
  if (code === 0) return '☀️';
  if (code === 1) return '🌤️';
  if (code === 2) return '⛅';
  if (code === 3) return '☁️';
  if (code === 45 || code === 48) return '🌫️';
  if (code >= 51 && code <= 57) return '🌦️';
  if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82)) return '🌧️';
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return '❄️';
  if (code >= 95) return '⛈️';
  return '🌡️';
};

const descriptions = {
  0: 'Clear sky', 1: 'Mainly clear', 2: 'Partly cloudy', 3: 'Overcast',
  45: 'Fog', 48: 'Rime fog',
  51: 'Light drizzle', 53: 'Moderate drizzle', 55: 'Dense drizzle',
  56: 'Light freezing drizzle', 57: 'Dense freezing drizzle',
  61: 'Light rain', 63: 'Moderate rain', 65: 'Heavy rain',
  66: 'Light freezing rain', 67: 'Heavy freezing rain',
  71: 'Light snow', 73: 'Moderate snow', 75: 'Heavy snow', 77: 'Snow grains',
  80: 'Light rain showers', 81: 'Moderate rain showers', 82: 'Heavy rain showers',
  85: 'Light snow showers', 86: 'Heavy snow showers',
  95: 'Thunderstorm', 96: 'Thunderstorm with hail', 99: 'Thunderstorm with heavy hail',
};

export async function getWeather(place, signal) {
  const params = new URLSearchParams({
    latitude: place.latitude,
    longitude: place.longitude,
    elevation: place.elevation,
    current: 'temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m,wind_direction_10m',
    temperature_unit: 'fahrenheit',
    wind_speed_unit: 'mph',
    timeformat: 'unixtime',
  });
  const response = await fetch(`https://api.open-meteo.com/v1/forecast?${params}`, { signal });
  if (!response.ok) throw new Error('Weather request failed');
  const { current } = await response.json();
  const fields = ['temperature_2m', 'apparent_temperature', 'relative_humidity_2m',
    'weather_code', 'wind_speed_10m', 'wind_direction_10m', 'time'];
  if (!current || !fields.every(field => Number.isFinite(current[field]))) {
    throw new Error('Weather data is incomplete');
  }
  const directions = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  return {
    temperature: `${Math.round(current.temperature_2m)}°F`,
    temperatureValue: Math.round(current.temperature_2m),
    icon: icons(current.weather_code),
    feelsLike: `${Math.round(current.apparent_temperature)}°F`,
    humidity: `${Math.round(current.relative_humidity_2m)}%`,
    description: descriptions[current.weather_code] || 'Unknown conditions',
    wind: `${Math.round(current.wind_speed_10m)} mph ${directions[Math.round(current.wind_direction_10m / 45) % 8]}`,
    time: new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Africa/Dar_es_Salaam', month: 'short', day: 'numeric',
      hour: '2-digit', minute: '2-digit',
    }).format(new Date(current.time * 1000)) + ' EAT',
  };
}

export const getSummitWeather = (signal) => getWeather(SUMMIT, signal);
export const getBaseWeather = (signal) => getWeather(BASE, signal);

export const PAST_DAYS = 7;
export const FUTURE_DAYS = 7;

export async function getForecast(place, signal) {
  const params = new URLSearchParams({
    latitude: place.latitude,
    longitude: place.longitude,
    elevation: place.elevation,
    daily: 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,precipitation_probability_max,wind_speed_10m_max',
    temperature_unit: 'fahrenheit',
    wind_speed_unit: 'mph',
    precipitation_unit: 'inch',
    timezone: 'Africa/Nairobi',
    past_days: PAST_DAYS,
    forecast_days: FUTURE_DAYS + 1,
  });
  const response = await fetch(`https://api.open-meteo.com/v1/forecast?${params}`, { signal });
  if (!response.ok) throw new Error('Forecast request failed');
  const { daily } = await response.json();
  if (!daily || !Array.isArray(daily.time) || daily.time.length === 0) {
    throw new Error('Forecast data is incomplete');
  }

  const weekday = new Intl.DateTimeFormat('en-US', { weekday: 'short', timeZone: 'UTC' });
  const shortDate = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });

  const days = daily.time.map((date, i) => {
    const high = daily.temperature_2m_max?.[i];
    const low = daily.temperature_2m_min?.[i];
    if (!Number.isFinite(high) || !Number.isFinite(low)) return null; // skip days with missing data
    const day = new Date(`${date}T00:00:00Z`);
    const code = daily.weather_code?.[i];
    const chance = daily.precipitation_probability_max?.[i];
    const rain = daily.precipitation_sum?.[i];
    return {
      date,
      label: i === PAST_DAYS ? 'Today' : weekday.format(day),
      dateLabel: shortDate.format(day),
      isPast: i < PAST_DAYS,
      isToday: i === PAST_DAYS,
      icon: icons(code),
      description: descriptions[code] || 'Unknown conditions',
      high: Math.round(high),
      low: Math.round(low),
      rainChance: Number.isFinite(chance) ? Math.round(chance) : null, // not available for past days
      rain: Number.isFinite(rain) ? rain : 0, // inches
    };
  }).filter(Boolean);

  if (days.length === 0) throw new Error('Forecast data is incomplete');
  return days;
}

export const getSummitForecast = (signal) => getForecast(SUMMIT, signal);
export const getBaseForecast = (signal) => getForecast(BASE, signal);