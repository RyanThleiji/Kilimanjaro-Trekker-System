// Mount Kilimanjaro (Uhuru Peak). Elevation adjusts the model to the summit.
export const KILIMANJARO = { latitude: -3.07583, longitude: 37.35333, elevation: 5895 };

// The two places we show weather for. Edit the numbers here to change a location.
export const SUMMIT = { key: 'summit', name: 'Summit', place: 'Uhuru Peak', ...KILIMANJARO };
// Approximate coordinates of Marangu Gate (main park entrance). Update if the team picks a different gate.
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

// "7 AM", "12 PM", "4 PM"
export function hourLabel(hour) {
  const suffix = hour < 12 ? 'AM' : 'PM';
  return `${hour % 12 === 0 ? 12 : hour % 12} ${suffix}`;
}

// Open-Meteo gives the hours as parallel lists ("2026-12-01T07:00", ...). This turns them into one
// small object per hour, grouped by day. Hours with no temperature are left out.
function groupHours(hourly) {
  const byDate = new Map();
  if (!hourly || !Array.isArray(hourly.time)) return byDate;
  const number = (list, i) => (Number.isFinite(list?.[i]) ? list[i] : null);
  hourly.time.forEach((stamp, i) => {
    const [date, clock] = String(stamp).split('T');
    const hour = Number.parseInt(String(clock).slice(0, 2), 10);
    const temp = number(hourly.temperature_2m, i);
    if (!date || !Number.isInteger(hour) || hour < 0 || hour > 23 || temp === null) return;
    const code = hourly.weather_code?.[i];
    const feels = number(hourly.apparent_temperature, i);
    const humidity = number(hourly.relative_humidity_2m, i);
    const chance = number(hourly.precipitation_probability, i);
    const rain = number(hourly.precipitation, i);
    const wind = number(hourly.wind_speed_10m, i);
    const entry = {
      hour,
      label: hourLabel(hour),
      icon: icons(code),
      description: descriptions[code] || 'Unknown conditions',
      temp: Math.round(temp),
      feelsLike: feels === null ? null : Math.round(feels),
      humidity: humidity === null ? null : Math.round(humidity),
      rainChance: chance === null ? null : Math.round(chance), // not available for past hours
      rain: rain ?? 0, // inches
      wind: wind === null ? null : Math.round(wind), // mph
    };
    if (!byDate.has(date)) byDate.set(date, []);
    byDate.get(date).push(entry);
  });
  for (const list of byDate.values()) list.sort((a, b) => a.hour - b.hour);
  return byDate;
}

// ---------- Past week + week ahead ----------
export const PAST_DAYS = 7;
export const FUTURE_DAYS = 15;

// Open-Meteo's forecast endpoint can also return past days (past_days),
// so one request gives us last week's weather and next week's projection.
export async function getForecast(place, signal) {
  const params = new URLSearchParams({
    latitude: place.latitude,
    longitude: place.longitude,
    elevation: place.elevation,
    daily: 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,precipitation_probability_max,wind_speed_10m_max',
    // The same request also returns every hour of those days, so a day can be opened up hour by hour.
    hourly: 'temperature_2m,apparent_temperature,relative_humidity_2m,precipitation_probability,precipitation,weather_code,wind_speed_10m',
    temperature_unit: 'fahrenheit',
    wind_speed_unit: 'mph',
    precipitation_unit: 'inch',
    timezone: 'Africa/Nairobi',
    past_days: PAST_DAYS,
    forecast_days: FUTURE_DAYS + 1, // today + the next 7 days
  });
  const response = await fetch(`https://api.open-meteo.com/v1/forecast?${params}`, { signal });
  if (!response.ok) throw new Error('Forecast request failed');
  const { daily, hourly } = await response.json();
  if (!daily || !Array.isArray(daily.time) || daily.time.length === 0) {
    throw new Error('Forecast data is incomplete');
  }

  const weekday = new Intl.DateTimeFormat('en-US', { weekday: 'short', timeZone: 'UTC' });
  const shortDate = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });

  const hoursByDate = groupHours(hourly);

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
      hours: hoursByDate.get(date) ?? [],
    };
  }).filter(Boolean);

  if (days.length === 0) throw new Error('Forecast data is incomplete');
  return days;
}

export const getSummitForecast = (signal) => getForecast(SUMMIT, signal);
export const getBaseForecast = (signal) => getForecast(BASE, signal);
