// A small in-memory limiter, used to slow down password guessing.
// It resets when the server restarts, which is fine for one server.
export function createLimiter({ max, windowMs, now = Date.now }) {
  const entries = new Map();

  function live(key) {
    const entry = entries.get(key);
    if (entry && entry.resetAt <= now()) {
      entries.delete(key);
      return null;
    }
    return entry || null;
  }

  return {
    isBlocked: key => (live(key)?.count ?? 0) >= max,
    // Counts one failed attempt.
    fail(key) {
      const entry = live(key);
      if (entry) {
        entry.count += 1;
        return;
      }
      if (entries.size > 5000) {
        for (const stored of [...entries.keys()]) live(stored); // drop expired entries
      }
      entries.set(key, { count: 1, resetAt: now() + windowMs });
    },
    reset: key => entries.delete(key),
  };
}

// 8 wrong passwords in 15 minutes for one username from one address locks that pair for the rest of the window.
export const loginLimiter = createLimiter({ max: 8, windowMs: 15 * 60 * 1000 });
// 20 sign-ups per hour from one address.
export const registerLimiter = createLimiter({ max: 20, windowMs: 60 * 60 * 1000 });
