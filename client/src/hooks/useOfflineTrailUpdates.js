import { useCallback, useEffect, useRef, useState } from 'react';
import { getMe, updateTrail } from '../services/api.js';

function readQueue(key) {
  const items = JSON.parse(localStorage.getItem(key) || '[]');
  if (!Array.isArray(items)) throw new Error('Unable to read saved trail updates.');
  return items;
}

export default function useOfflineTrailUpdates(user, onSaved) {
  const key = user ? `kts:trail-updates:${user.id}` : null;
  const owner = useRef(key);
  owner.current = key;
  const running = useRef(false);
  const [pending, setPending] = useState([]);
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState('');

  const store = useCallback((storageKey, items) => {
    localStorage.setItem(storageKey, JSON.stringify(items));
    if (owner.current === storageKey) setPending(items);
  }, []);

  const sync = useCallback(async () => {
    if (!key || !navigator.onLine || running.current) return;
    running.current = true;
    setSyncing(true);
    try {
      if (!readQueue(key).length) return;
      const account = await getMe();
      if (account?.id !== user.id) throw new Error('Log in with the account that saved these updates to sync them.');
      for (const item of readQueue(key)) {
        if (owner.current !== key) break;
        const saved = await updateTrail(item.trailId, item.fields);
        store(key, readQueue(key).filter(entry => entry.queueId !== item.queueId));
        if (owner.current === key) onSaved(saved);
      }
      if (owner.current === key) setError('');
    } catch (error) {
      if (owner.current === key) setError(error instanceof TypeError ? 'Saved updates are waiting for a connection.' : error.message);
    } finally {
      running.current = false;
      setSyncing(false);
    }
  }, [key, user?.id, onSaved, store]);

  useEffect(() => {
    setError('');
    try { setPending(key ? readQueue(key) : []); }
    catch { setError('Unable to read saved trail updates. Browser storage must be available.'); }
    if (!key) return;
    sync();
    window.addEventListener('online', sync);
    const interval = setInterval(sync, 5000);
    return () => { window.removeEventListener('online', sync); clearInterval(interval); };
  }, [key, sync]);

  function queueUpdate(trail, fields) {
    if (!key) throw new Error('Log in to save an offline update.');
    try {
      const items = readQueue(key);
      const previous = items.find(item => item.trailId === trail._id);
      const item = { queueId: `${Date.now()}_${Math.random().toString(36).slice(2)}`, trailId: trail._id, name: trail.name, fields: { ...previous?.fields, ...fields } };
      store(key, [...items.filter(item => item.trailId !== trail._id), item]);
      setError('');
    } catch {
      throw new Error('Unable to save this update offline. Enable browser storage and try again.');
    }
  }

  function discard(item) {
    if (window.confirm(`Discard the saved update for ${item.name}?`)) store(key, readQueue(key).filter(entry => entry.queueId !== item.queueId));
  }

  return { pending: key ? pending : [], syncing, error, queueUpdate, sync, discard };
}
