const API_BASE_URL = import.meta.env.VITE_API_URL || (import.meta.env.DEV ? '/api' : 'http://localhost:5001/api');

// Every request carries the login cookie, so the server knows who is asking.
const apiFetch = (url, options = {}) => fetch(url, { credentials: 'include', ...options });

export async function checkHealth() {
  const response = await apiFetch(`${API_BASE_URL}/health`);
  if (!response.ok) {
    throw new Error('Backend health check failed');
  }
  return response.json();
}

export async function getTrails(signal) {
  const response = await apiFetch(`${API_BASE_URL}/trails`, { signal });
  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    throw new Error(data.message
      ? `Unable to load trails. ${data.message}`
      : 'Unable to load trails. Please try again.');
  }
  return response.json();
}

export async function createTrail(trail) {
  const response = await apiFetch(`${API_BASE_URL}/trails`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(trail),
  });
  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.message || 'Unable to save the trail. Please try again.');
  }
  return data;
}

export async function updateTrail(id, trail) {
  const response = await apiFetch(`${API_BASE_URL}/trails/${id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(trail),
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.message || 'Unable to update the trail.');
  return data;
}

export async function deleteTrail(id) {
  const response = await apiFetch(`${API_BASE_URL}/trails/${id}`, { method: 'DELETE' });
  const data = await response.json();
  if (!response.ok) throw new Error(data.message || 'Unable to delete the trail.');
  return data;
}

// ---------- Events ----------
async function sendJson(method, path, body, fallbackMessage) {
  const response = await apiFetch(`${API_BASE_URL}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.message || fallbackMessage);
  return data;
}

export async function getEvents(signal) {
  const response = await apiFetch(`${API_BASE_URL}/events`, { signal });
  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    throw new Error(data.message
      ? `Unable to load events. ${data.message}`
      : 'Unable to load events. Please try again.');
  }
  return response.json();
}

export const createEvent = (event) => sendJson('POST', '/events', event, 'Unable to save the event. Please try again.');
export const updateEvent = (id, event) => sendJson('PUT', `/events/${id}`, event, 'Unable to update the event.');
export const deleteEvent = (id) => sendJson('DELETE', `/events/${id}`, undefined, 'Unable to delete the event.');

// ---------- Facilities ----------
export async function getFacilities(signal) {
  const response = await apiFetch(`${API_BASE_URL}/facilities`, { signal });
  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    throw new Error(data.message
      ? `Unable to load facilities. ${data.message}`
      : 'Unable to load facilities. Please try again.');
  }
  return response.json();
}

export const createFacility = (facility) => sendJson('POST', '/facilities', facility, 'Unable to save the facility. Please try again.');
export const updateFacility = (id, facility) => sendJson('PUT', `/facilities/${id}`, facility, 'Unable to update the facility.');
export const deleteFacility = (id) => sendJson('DELETE', `/facilities/${id}`, undefined, 'Unable to delete the facility.');

// Saves the order of the trails. `ids` is every trail id, in the order they should appear.
export const reorderTrails = (ids) => sendJson('PUT', '/trails/reorder', { ids }, 'Unable to save the new order.');

// ---------- Accounts ----------
// The server answers { user } (or { user: null } when nobody is logged in).
export async function getMe(signal) {
  const response = await apiFetch(`${API_BASE_URL}/auth/me`, { signal });
  if (!response.ok) throw new Error('Unable to check your login.');
  const data = await response.json();
  return data.user;
}

export const login = async (identifier, password) =>
  (await sendJson('POST', '/auth/login', { identifier, password }, 'Unable to log in. Please try again.')).user;
export const register = async details =>
  (await sendJson('POST', '/auth/register', details, 'Unable to create the account. Please try again.')).user;
export const logout = () => sendJson('POST', '/auth/logout', undefined, 'Unable to log out.');

// ---------- Users (administrators only) ----------
export async function getUsers(signal) {
  const response = await apiFetch(`${API_BASE_URL}/users`, { signal });
  const data = await response.json().catch(() => (response.ok ? [] : {}));
  if (!response.ok) throw new Error(data.message ? `Unable to load users. ${data.message}` : 'Unable to load users. Please try again.');
  return data;
}
export const createUser = user => sendJson('POST', '/users', user, 'Unable to create the user.');
export const updateUser = (id, fields) => sendJson('PUT', `/users/${id}`, fields, 'Unable to update the user.');
export const deleteUser = id => sendJson('DELETE', `/users/${id}`, undefined, 'Unable to delete the user.');

// ---------- Hike registrations (any logged-in account) ----------
export async function getHikeRegistrations(signal) {
  const response = await apiFetch(`${API_BASE_URL}/hike-registrations`, { signal });
  const data = await response.json().catch(() => (response.ok ? [] : {}));
  if (!response.ok) throw new Error(data.message ? `Unable to load hikes. ${data.message}` : 'Unable to load hikes. Please try again.');
  return data;
}
export const createHikeRegistration = hike => sendJson('POST', '/hike-registrations', hike, 'Unable to register the hike. Please try again.');
export const cancelHikeRegistration = id => sendJson('DELETE', `/hike-registrations/${id}`, undefined, 'Unable to cancel the registration.');
export const getHikeRegistration = id => sendJson('GET', `/hike-registrations/${id}`, undefined, 'Unable to load the registration.');
export const updateHikeRegistration = (id, fields) => sendJson('PUT', `/hike-registrations/${id}`, fields, 'Unable to update the registration.');
export async function getActiveUsers(signal) {
  const response = await apiFetch(`${API_BASE_URL}/auth/active-users`, { signal });
  if (!response.ok) throw new Error('Unable to load active users.');
  return response.json();
}

export default API_BASE_URL;

export async function getBroadcasts(signal) {
  const response = await apiFetch(`${API_BASE_URL}/broadcasts`, { signal });
  if (!response.ok) throw new Error('Unable to load alerts. Please try again.');
  return response.json();
}

export const receiveBroadcast = id => sendJson('POST', `/broadcasts/${id}/received`, undefined, 'Unable to confirm delivery.');
