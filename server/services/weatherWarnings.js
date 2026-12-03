import mongoose from 'mongoose';
import WeatherReading from '../models/WeatherReading.js';
import Event from '../models/Event.js';
import Broadcast from '../models/Broadcast.js';
import { sendWarningBroadcast } from './broadcastService.js';

export const WEATHER_LOCATIONS = [
  { location: 'Uhuru Peak', latitude: -3.07583, longitude: 37.35333, elevation: 5895 },
  { location: 'Marangu Gate', latitude: -3.2333, longitude: 37.5167, elevation: 1860 },
];
const MINUTE = 60 * 1000;

export function warningReasons(reading, previous) {
  const reasons = [];
  const changed = previous.some(item => {
    const elapsed = new Date(reading.timestamp) - new Date(item.timestamp);
    return elapsed > 0 && elapsed <= 15 * MINUTE && Math.abs(reading.temperature - item.temperature) >= 15;
  });
  if (changed) reasons.push({ title: 'Rapid temperature change', description: 'Temperature changed by at least 15°F within 15 minutes.' });
  if ([95, 96, 97, 99].includes(reading.weatherCode)) {
    reasons.push({ title: 'Thunderstorm conditions', description: 'The weather model indicates a thunderstorm.' });
  }
  if ([65, 82].includes(reading.weatherCode)) {
    reasons.push({ title: 'Heavy rain / possible flooding', description: 'The weather model indicates heavy rain. Flooding is possible but has not been confirmed.' });
  }
  return reasons;
}

export async function recordWeather(reading) {
  const timestamp = new Date(reading.timestamp);
  const previous = await WeatherReading.find({
    location: reading.location,
    timestamp: { $gte: new Date(timestamp - 15 * MINUTE), $lt: timestamp },
  });
  const reasons = warningReasons(reading, previous);
  for (const reason of reasons) {
    const filter = { title: reason.title, location: reading.location, category: 'weather', type: 'warning', source: 'weather', endDate: { $gt: timestamp } };
    let event = await Event.findOne(filter);
    if (!event) {
      event = await Event.create({
        ...reason, description: `${reason.description} ${Number.isFinite(reading.weatherCode) ? 'Source: Open-Meteo model estimates, not an on-site station.' : 'Source: staff-submitted weather readings.'}`,
        location: reading.location, category: 'weather', type: 'warning', source: 'weather',
        startDate: timestamp, endDate: new Date(timestamp.getTime() + 30 * MINUTE),
      });
    } else {
      event.endDate = new Date(timestamp.getTime() + 30 * MINUTE);
      await event.save();
    }
    if (!await Broadcast.exists({ eventId: event._id })) await sendWarningBroadcast(event);
  }
  if (!await WeatherReading.exists({ location: reading.location, timestamp })) {
    await WeatherReading.create({
      location: reading.location, temperature: reading.temperature,
      timestamp, conditions: `Open-Meteo weather code ${reading.weatherCode}`,
    });
  }
}

export async function fetchWeatherReading(place, signal) {
  const params = new URLSearchParams({
    latitude: place.latitude, longitude: place.longitude, elevation: place.elevation,
    current: 'temperature_2m,weather_code', temperature_unit: 'fahrenheit', timeformat: 'unixtime',
  });
  const response = await fetch(`https://api.open-meteo.com/v1/forecast?${params}`, { signal });
  if (!response.ok) throw new Error('Weather provider request failed');
  const { current } = await response.json();
  if (![current?.temperature_2m, current?.weather_code, current?.time].every(Number.isFinite)) {
    throw new Error('Weather provider returned incomplete data');
  }
  const timestamp = new Date(current.time * 1000);
  const age = Date.now() - timestamp.getTime();
  if (age > 30 * MINUTE || age < -5 * MINUTE) throw new Error('Weather provider reading is not current');
  return { location: place.location, temperature: current.temperature_2m, weatherCode: current.weather_code, timestamp };
}

export async function queuePendingWarnings() {
  const now = Date.now();
  const events = await Event.find({
    type: 'warning',
    $or: [{ endDate: null }, { endDate: { $gte: new Date(now - 24 * 60 * MINUTE) } }],
  });
  for (const event of events) {
    if (event.endDate) {
      const end = new Date(event.endDate);
      if (event.allDay !== false && event.source !== 'weather' && end.getUTCHours() === 0 && end.getUTCMinutes() === 0) end.setUTCDate(end.getUTCDate() + 1);
      if (end.getTime() <= now) continue;
    }
    if (!await Broadcast.exists({ eventId: event._id })) await sendWarningBroadcast(event);
  }
}

export function startWeatherMonitor() {
  let running = false;
  let stopped = false;
  let controller;
  async function poll() {
    if (running || stopped || mongoose.connection.readyState !== 1) return;
    running = true;
    try {
      for (const place of WEATHER_LOCATIONS) {
        if (stopped) break;
        controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 15000);
        try {
          const reading = await fetchWeatherReading(place, controller.signal);
          if (!stopped) await recordWeather(reading);
        } catch {
          if (!stopped) console.error(`Automatic weather check failed for ${place.location}; retrying in five minutes.`);
        } finally {
          clearTimeout(timeout);
        }
      }
      if (!stopped) {
        try {
          await queuePendingWarnings();
        } catch {
          console.error('Could not retry pending warning broadcasts; retrying in five minutes.');
        }
      }
    } finally {
      running = false;
    }
  }
  const interval = setInterval(poll, 5 * MINUTE);
  interval.unref();
  poll();
  return () => { stopped = true; clearInterval(interval); controller?.abort(); };
}
