import { useEffect, useState } from 'react';
import { getSummitWeather, getBaseWeather } from '../services/weather.js';

// we can adjust how often we want the weather to update here.
// not sure if different trailes are going to have different weather impacts but we can figure that out later
// Shared logic: call `fetcher` now and every 15 minutes.
function useWeather(fetcher) {
  const [weather, setWeather] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let controller;
    let active = true;
    async function load() {
      controller?.abort();
      controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 15000);
      try {
        const data = await fetcher(controller.signal);
        if (active) {
          setWeather(data);
          setError('');
        }
      } catch {
        if (active) {
          setWeather(null);
          setError('Weather unavailable. Please try again later.');
        }
      } finally {
        clearTimeout(timeout);
      }
    }
    load();
    const interval = setInterval(load, 15 * 60 * 1000);
    return () => {
      active = false;
      controller?.abort();
      clearInterval(interval);
    };
  }, [fetcher]);

  return { weather, error, loading: !weather && !error };
}

export function useBaseWeather() {
  return useWeather(getBaseWeather);
}

// Default export stays the same so the Dashboard keeps working.
export default function useSummitWeather() {
  return useWeather(getSummitWeather);
}