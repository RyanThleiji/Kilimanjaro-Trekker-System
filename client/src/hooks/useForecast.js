import { useEffect, useState } from 'react';
import { getBaseForecast, getSummitForecast } from '../services/weather.js';

// Loads a forecast now and refreshes it every hour (the forecast changes slowly).
function useForecast(fetcher) {
  const [days, setDays] = useState(null);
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
          setDays(data);
          setError('');
        }
      } catch {
        if (active) {
          setDays(null);
          setError('Forecast unavailable. Please try again later.');
        }
      } finally {
        clearTimeout(timeout);
      }
    }
    load();
    const interval = setInterval(load, 60 * 60 * 1000);
    return () => {
      active = false;
      controller?.abort();
      clearInterval(interval);
    };
  }, [fetcher]);

  return { days, error, loading: !days && !error };
}

export const useBaseForecast = () => useForecast(getBaseForecast);
export const useSummitForecast = () => useForecast(getSummitForecast);