import { useEffect, useState } from 'react';

export default function useStatusCounts(fetchRecords) {
  const [records, setRecords] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  useEffect(() => {
    let active = true;
    let controller;
    async function load() {
      controller?.abort();
      controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 10000);
      try {
        const data = await fetchRecords(controller.signal);
        if (active) {
          setRecords(data);
          setError(false);
        }
      } catch {
        if (active) setError(true);
      } finally {
        clearTimeout(timeout);
        if (active) setLoading(false);
      }
    }
    load();
    const interval = setInterval(load, 30000);
    return () => { active = false; clearInterval(interval); controller?.abort(); };
  }, [fetchRecords]);

  const counts = records.reduce((result, record) => {
    const status = record.status || 'unspecified';
    result[status] = (result[status] || 0) + 1;
    return result;
  }, {});
  return { counts, loading, error };
}
