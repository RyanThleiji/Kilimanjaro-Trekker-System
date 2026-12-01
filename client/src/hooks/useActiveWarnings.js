import { useEffect, useState } from 'react';
import { getEvents } from '../services/api.js';
import { isActiveWarning } from '../services/parkDates.js';

export default function useActiveWarnings() {
  const [events, setEvents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    let controller;
    async function load() {
      controller?.abort();
      controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 10000);
      try {
        const data = await getEvents(controller.signal);
        if (active) {
          setEvents(data);
          setError('');
        }
      } catch {
        if (active) setError('Could not load alerts');
      } finally {
        clearTimeout(timeout);
        if (active) setLoading(false);
      }
    }
    load();
    const interval = setInterval(load, 30000);
    return () => { active = false; clearInterval(interval); controller?.abort(); };
  }, []);

  const warnings = events.filter(event => isActiveWarning(event))
    .sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
  return { warnings, loading, error };
}
