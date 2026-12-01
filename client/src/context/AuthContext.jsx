import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { getMe, login as apiLogin, logout as apiLogout, register as apiRegister } from '../services/api.js';

// Roles that may add, edit and delete. Everyone else (visitors and new accounts) is read-only.
export const STAFF_ROLES = ['ranger', 'staff', 'guide', 'admin'];

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  // Ask the server who is logged in (the browser sends the session cookie by itself).
  useEffect(() => {
    const controller = new AbortController();
    getMe(controller.signal)
      .then(setUser)
      .catch(() => setUser(null))
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, []);

  const login = useCallback(async (identifier, password) => {
    const loggedIn = await apiLogin(identifier, password);
    setUser(loggedIn);
    return loggedIn;
  }, []);

  const register = useCallback(async details => {
    const created = await apiRegister(details);
    setUser(created);
    return created;
  }, []);

  const logout = useCallback(async () => {
    try {
      await apiLogout();
    } finally {
      setUser(null);
    }
  }, []);

  const value = useMemo(() => ({
    user,
    loading,
    canEdit: Boolean(user) && STAFF_ROLES.includes(user.role),
    isAdmin: user?.role === 'admin',
    login,
    register,
    logout,
  }), [user, loading, login, register, logout]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const value = useContext(AuthContext);
  if (!value) throw new Error('useAuth must be used inside <AuthProvider>');
  return value;
}
