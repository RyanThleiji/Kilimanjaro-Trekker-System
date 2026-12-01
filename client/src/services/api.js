const API_BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:5001/api';

export async function checkHealth() {
  const response = await fetch(`${API_BASE_URL}/health`);
  if (!response.ok) {
    throw new Error('Backend health check failed');
  }
  return response.json();
}

export async function getTrails(signal) {
  const response = await fetch(`${API_BASE_URL}/trails`, { signal });
  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    throw new Error(data.message
      ? `Unable to load trails. ${data.message}`
      : 'Unable to load trails. Please try again.');
  }
  return response.json();
}

export async function createTrail(trail) {
  const response = await fetch(`${API_BASE_URL}/trails`, {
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
  const response = await fetch(`${API_BASE_URL}/trails/${id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(trail),
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.message || 'Unable to update the trail.');
  return data;
}

export async function deleteTrail(id) {
  const response = await fetch(`${API_BASE_URL}/trails/${id}`, { method: 'DELETE' });
  const data = await response.json();
  if (!response.ok) throw new Error(data.message || 'Unable to delete the trail.');
  return data;
}

// ---------- Events ----------
async function sendJson(method, path, body, fallbackMessage) {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.message || fallbackMessage);
  return data;
}

export async function getEvents(signal) {
  const response = await fetch(`${API_BASE_URL}/events`, { signal });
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
  const response = await fetch(`${API_BASE_URL}/facilities`, { signal });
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

export default API_BASE_URL;