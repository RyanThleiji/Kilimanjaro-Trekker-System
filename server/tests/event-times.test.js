import assert from 'node:assert/strict';
import { test } from 'node:test';
import { eventDayKey, eventEndTime, isActiveWarning } from '../../client/src/services/parkDates.js';

test('timed events use EAT dates and expire at the exact end even when it is midnight UTC', () => {
  const event = { type: 'warning', allDay: false, startDate: '2026-12-11T21:30:00Z', endDate: '2026-12-12T00:00:00Z' };
  assert.equal(eventDayKey(event.startDate), '2026-12-12');
  assert.equal(isActiveWarning(event, Date.parse('2026-12-11T23:59:59Z')), true);
  assert.equal(isActiveWarning(event, Date.parse(event.endDate)), false);
  assert.equal(eventEndTime(event), Date.parse(event.endDate));
});

test('whole-day events still include their end day and weather warnings retain exact expiry', () => {
  const endDate = '2026-12-12T00:00:00Z';
  assert.equal(eventEndTime({ endDate, allDay: true }), Date.parse(endDate) + 86400000);
  assert.equal(eventEndTime({ endDate, source: 'weather' }), Date.parse(endDate));
});
