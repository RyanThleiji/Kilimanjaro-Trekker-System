// Dates in KTS are whole days. They are written YYYY-MM-DD, stored at midnight UTC,
// and shown in UTC, so a day never shifts depending on where the person is sitting.
const PARK_UTC_OFFSET_HOURS = 3; // East Africa Time

// Today in the park, as YYYY-MM-DD.
export const todayInPark = (now = Date.now()) =>
  new Date(now + PARK_UTC_OFFSET_HOURS * 3600 * 1000).toISOString().slice(0, 10);

// "2026-12-24" or "2026-12-24T00:00:00.000Z" -> "2026-12-24"
export const dayKey = value => (value ? String(value).slice(0, 10) : '');

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

// "2030-06-10" -> "Mon 10 Jun 2030". Built by hand (not Intl) so it reads the same in every browser.
export function formatDay(value) {
  const date = new Date(`${dayKey(value)}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime())) return '';
  return `${WEEKDAYS[date.getUTCDay()]} ${date.getUTCDate()} ${MONTHS[date.getUTCMonth()]} ${date.getUTCFullYear()}`;
}

export function isActiveWarning(event, now = Date.now()) {
  if (!event || event.type !== 'warning') return false;
  if (event.startDate && new Date(event.startDate).getTime() > now) return false;
  if (!event.endDate) return true;
  return eventEndTime(event) > now;
}

export function isAllDayEvent(event) {
  return event.allDay !== false && event.source !== 'weather'
    && [event.startDate, event.endDate].filter(Boolean).every(value => new Date(value).toISOString().endsWith('T00:00:00.000Z'));
}

export function eventEndTime(event) {
  return new Date(event.endDate).getTime() + (isAllDayEvent(event) ? 86400000 : 0);
}

export function eventDayKey(value, allDay = false) {
  return value ? dayKey(allDay ? value : new Date(new Date(value).getTime() + 3 * 3600000).toISOString()) : '';
}

export function eventTime(value) {
  return value ? new Date(new Date(value).getTime() + 3 * 3600000).toISOString().slice(11, 16) : '';
}
