import { defineConfig } from '@playwright/test';

if (!process.env.KTS_SYSTEM_API || !/^kts_systest_[a-z0-9_]+$/.test(process.env.KTS_SYSTEM_DB || '')) {
  throw new Error('Run browser system tests through npm run test:system --prefix server -- --browser.');
}

export default defineConfig({
  testDir: './system-tests',
  workers: 1,
  timeout: 45000,
  reporter: [['list'], ['json', { outputFile: `../test-results/system/${process.env.KTS_SYSTEM_RUN}/browser.json` }]],
  use: { baseURL: 'http://127.0.0.1:5176', trace: 'off', screenshot: 'only-on-failure' },
  projects: [
    { name: 'Chrome', use: { browserName: 'chromium', channel: 'chrome' } },
    { name: 'Firefox', use: { browserName: 'firefox' } },
  ],
  webServer: {
    command: 'npm run dev -- --host 127.0.0.1 --port 5176 --strictPort',
    url: 'http://127.0.0.1:5176',
    env: { VITE_API_URL: process.env.KTS_SYSTEM_API },
    reuseExistingServer: false,
  },
});
