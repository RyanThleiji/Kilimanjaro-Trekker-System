import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { getBroadcasts, receiveBroadcast } from '../services/api.js';
import { useAuth } from './AuthContext.jsx';
import { isActiveWarning } from '../services/parkDates.js';

const BroadcastContext = createContext(null);

export function isActiveBroadcast(item, now = Date.now()) {
  return isActiveWarning(item.eventId, now);
}

export function BroadcastProvider({ children }) {
  const { user } = useAuth();
  const userId = user?.id || user?._id;
  const [snapshot, setSnapshot] = useState({ owner: null, items: [], error: '', loading: true });
  const [revision, setRevision] = useState(0);
  const [dismissed, setDismissed] = useState({});
  const pending = useRef(new Set());

  useEffect(() => {
    if (!userId) return;
    let active = true;
    let controller;
    async function load() {
      controller?.abort();
      controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 10000);
      try {
        const items = await getBroadcasts(controller.signal);
        if (active) setSnapshot({ owner: userId, items, error: '', loading: false });
      } catch {
        if (active) setSnapshot(current => ({
          owner: userId, items: current.owner === userId ? current.items : [],
          error: 'Unable to refresh alerts. Displayed alerts may be out of date.', loading: false,
        }));
      } finally { clearTimeout(timeout); }
    }
    load();
    const timer = setInterval(load, 2000);
    return () => { active = false; clearInterval(timer); controller?.abort(); };
  }, [userId, revision]);

  const received = useCallback(async item => {
    if (item.status === 'sent' || pending.current.has(item._id)) return;
    pending.current.add(item._id);
    try {
      const updated = await receiveBroadcast(item._id);
      setSnapshot(current => current.owner !== userId ? current : {
        ...current, items: current.items.map(entry => entry._id === item._id
          ? { ...entry, status: updated.status, sentAt: updated.sentAt } : entry),
      });
    } catch {
    } finally { pending.current.delete(item._id); }
  }, [userId]);

  const items = userId && snapshot.owner === userId ? snapshot.items : [];
  const active = items.filter(item => isActiveBroadcast(item));
  const unread = active.filter(item => !(dismissed[userId] || []).includes(item._id));
  const dismiss = id => setDismissed(current => ({ ...current, [userId]: [...(current[userId] || []), id] }));
  return (
    <BroadcastContext.Provider value={{
      items, active, unread, dismiss, received,
      loading: Boolean(userId) && (snapshot.owner !== userId || snapshot.loading),
      error: snapshot.owner === userId ? snapshot.error : '',
      refresh: () => setRevision(value => value + 1),
    }}>
      {children}
    </BroadcastContext.Provider>
  );
}

export const useBroadcasts = () => useContext(BroadcastContext);
