import { test as base, expect } from '@playwright/test';
import { mockSession } from './helpers.js';

// A day in the park (East Africa Time, UTC+3) n days from today, as YYYY-MM-DD.
const inDays = n => new Date(Date.now() + 3 * 3600 * 1000 + n * 86400000).toISOString().slice(0, 10);
const two = n => String(n).padStart(2, '0');

// Fake Open-Meteo. The base is 40°F at midnight and gains 1°F every hour (7 AM = 47°F);
// the summit is 30°F colder. Chance of rain is hour x 2 for today and later, and not given for the past.
function forecast(latitude, { withHours = true } = {}) {
  const offset = Number(latitude) > -3.1 ? 10 : 40; // summit : base
  const time = Array.from({ length: 15 }, (_, i) => inDays(i - 7));
  const fill = value => time.map(() => value);
  const daily = {
    time, weather_code: fill(3), temperature_2m_max: fill(offset + 23), temperature_2m_min: fill(offset),
    precipitation_sum: fill(0), precipitation_probability_max: fill(30), wind_speed_10m_max: fill(20),
  };
  if (!withHours) return { daily };
  const hourly = { time: [], temperature_2m: [], apparent_temperature: [], relative_humidity_2m: [], precipitation_probability: [], precipitation: [], weather_code: [], wind_speed_10m: [] };
  for (const date of time) {
    const past = date < inDays(0);
    for (let hour = 0; hour < 24; hour += 1) {
      hourly.time.push(`${date}T${two(hour)}:00`);
      hourly.temperature_2m.push(offset + hour);
      hourly.apparent_temperature.push(offset + hour - 3);
      hourly.relative_humidity_2m.push(60);
      hourly.precipitation_probability.push(past ? null : hour * 2);
      hourly.precipitation.push(past && hour === 9 ? 0.05 : 0);
      hourly.weather_code.push(hour === 9 ? 61 : 3);
      hourly.wind_speed_10m.push(5 + hour);
    }
  }
  return { daily, hourly };
}

const test = base.extend({
  weather: async ({ page }, use) => {
    const state = { withHours: true };
    await mockSession(page, 'visitor');
    await page.route('https://api.open-meteo.com/**', route => {
      const url = new URL(route.request().url());
      if (url.searchParams.has('daily')) {
        return route.fulfill({ json: forecast(url.searchParams.get('latitude'), state) });
      }
      return route.fulfill({ json: { current: {
        temperature_2m: 60, apparent_temperature: 58, relative_humidity_2m: 50, weather_code: 3,
        wind_speed_10m: 5, wind_direction_10m: 90, time: Math.floor(Date.now() / 1000),
      } } });
    });
    await use(state);
  },
});

const todayRow = page => page.getByRole('button', { name: /^Today/ });
const hourlyRegion = page => page.getByRole('region', { name: /^Hourly weather for/ });
const hourRows = page => hourlyRegion(page).locator('tbody tr');
const fromHour = page => page.getByRole('combobox', { name: /^From/ });
const toHour = page => page.getByRole('combobox', { name: /^To/ });
const location = (page, name) => page.getByRole('group', { name: 'Forecast location' }).getByRole('button', { name });

test('clicking a day opens it hour by hour, 7 AM to 4 PM to start with', async ({ page, weather }) => {
  await page.goto('/weather');
  await expect(todayRow(page)).toHaveAttribute('aria-expanded', 'false');
  await expect(hourlyRegion(page)).toHaveCount(0);

  await todayRow(page).click();
  await expect(todayRow(page)).toHaveAttribute('aria-expanded', 'true');
  const region = hourlyRegion(page);
  await expect(region).toContainText('Marangu Gate');
  await expect(hourRows(page)).toHaveCount(10);
  await expect(hourRows(page).first()).toContainText('7 AM');
  await expect(hourRows(page).first()).toContainText('47°F');
  await expect(hourRows(page).last()).toContainText('4 PM');
  await expect(hourRows(page).last()).toContainText('56°F');
  await expect(region).toContainText('7 AM to 4 PM: 47–56°F · feels like 44–53°F · rain chance up to 32% · no rain · wind up to 21 mph');
  await expect(region).toContainText('East Africa Time');

  await todayRow(page).click();
  await expect(hourlyRegion(page)).toHaveCount(0);
});

test('the hours can be changed, and the summary follows', async ({ page, weather }) => {
  await page.goto('/weather');
  await todayRow(page).click();
  await fromHour(page).selectOption({ label: '9 AM' });
  await expect(hourRows(page)).toHaveCount(8);
  await expect(hourRows(page).first()).toContainText('9 AM');

  await toHour(page).selectOption({ label: '12 PM' });
  await expect(hourRows(page)).toHaveCount(4);
  await expect(hourlyRegion(page)).toContainText('9 AM to 12 PM: 49–52°F');

  // The end time cannot be before the start time
  await expect(toHour(page).getByRole('option', { name: '8 AM' })).toHaveCount(0);
  await fromHour(page).selectOption({ label: '3 PM' });
  await expect(toHour(page)).toHaveValue('15');
  await expect(hourRows(page)).toHaveCount(1);

  await page.getByRole('button', { name: 'Whole day' }).click();
  await expect(hourRows(page)).toHaveCount(24);
  await expect(hourRows(page).first()).toContainText('12 AM');
});

test('only one day is open at a time, and past days show rain that fell instead of a chance', async ({ page, weather }) => {
  await page.goto('/weather');
  await todayRow(page).click();
  const yesterday = page.locator('.fc-group').first().getByRole('button').last();
  await yesterday.click();
  await expect(hourlyRegion(page)).toHaveCount(1);
  await expect(todayRow(page)).toHaveAttribute('aria-expanded', 'false');

  await fromHour(page).selectOption({ label: '8 AM' });
  await toHour(page).selectOption({ label: '10 AM' });
  await expect(hourlyRegion(page)).toContainText('0.05 in of rain');
  await expect(hourlyRegion(page)).not.toContainText('rain chance');
  await expect(hourRows(page).nth(1)).toContainText('Light rain');
  await expect(hourRows(page).nth(1).locator('td').nth(3)).toHaveText('0.05 in'); // the Rain column: an amount, no percentage
});

test('switching between the base and the summit keeps the same day and hours open', async ({ page, weather }) => {
  await page.goto('/weather');
  await todayRow(page).click();
  await expect(hourRows(page).first()).toContainText('47°F');
  await location(page, 'Summit').click();
  await expect(hourlyRegion(page)).toContainText('Uhuru Peak');
  await expect(hourRows(page)).toHaveCount(10);
  await expect(hourRows(page).first()).toContainText('17°F'); // 30°F colder than the base
  await expect(todayRow(page)).toHaveAttribute('aria-expanded', 'true');
});

test('a day opens by keyboard', async ({ page, weather }) => {
  await page.goto('/weather');
  await todayRow(page).focus();
  await page.keyboard.press('Enter');
  await expect(hourRows(page)).toHaveCount(10);
  await page.keyboard.press('Space');
  await expect(hourlyRegion(page)).toHaveCount(0);
});

test('a day without hourly data says so instead of breaking', async ({ page, weather }) => {
  weather.withHours = false;
  await page.goto('/weather');
  await todayRow(page).click();
  await expect(hourlyRegion(page)).toContainText('Hourly weather is not available for this day.');
  await expect(page.getByRole('button', { name: 'Whole day' })).toBeVisible();
});
