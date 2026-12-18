import { defineConfig, devices } from '@playwright/test';

/**
 * End-to-end tests: the real app in a real browser, against the real API on a throwaway
 * in-memory database (backend/scripts/e2e-server.ts). Both servers are started here.
 *
 *   npm run e2e            headless
 *   npm run e2e -- --ui    watch it run
 *
 * While writing tests, start both servers once (see webServer below) and run with E2E_REUSE=1.
 * Each server start is a fresh database: tests make their own patients and never rely on order.
 *
 * Uses the installed Google Chrome; PW_CHANNEL=msedge for Edge, or PW_CHANNEL=chromium after
 * `npx playwright install chromium` (e.g. on CI).
 */
const API_PORT = Number(process.env.E2E_API_PORT ?? 5055);
const WEB_PORT = Number(process.env.E2E_WEB_PORT ?? 5174);
const channel = process.env.PW_CHANNEL ?? 'chrome';
/** E2E_REUSE=1: use servers already running on these ports (faster while writing tests). */
const reuse = process.env.E2E_REUSE === '1';

export default defineConfig({
  testDir: './e2e',
  // One shared database: specs run one after the other, each with its own patient.
  workers: 1,
  fullyParallel: false,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  retries: process.env.CI ? 1 : 0,
  forbidOnly: Boolean(process.env.CI),
  reporter: [['list'], ['html', { open: 'never' }]],
  globalSetup: './e2e/global-setup.ts',
  use: {
    baseURL: `http://localhost:${WEB_PORT}`,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    // Same time zone as the hospital, so "tomorrow" is the same day for the page and the test.
    timezoneId: 'Asia/Kolkata',
    locale: 'en-IN',
  },
  projects: [
    {
      name: 'desktop',
      use: { ...devices['Desktop Chrome'], ...(channel !== 'chromium' && { channel }) },
    },
    {
      name: 'mobile',
      use: { ...devices['Pixel 7'], ...(channel !== 'chromium' && { channel }) },
      // The patient's journey on a phone. The admin specs run once, above: admin-*phone/menu set their own phone size.
      testIgnore: /(admin[\w-]*|front-desk|video-room|lab-desk|home-staff)\.spec\.ts/,
    },
  ],
  webServer: [
    {
      command: 'npm --prefix ../backend run e2e:server',
      url: `http://127.0.0.1:${API_PORT}/health`,
      env: { E2E_API_PORT: String(API_PORT) },
      reuseExistingServer: reuse,
      timeout: 180_000,
      stdout: 'pipe',
    },
    {
      // Beside a developer's own `npm run dev`: its own port and cache, so the two never clash.
      command: `npx vite --port ${WEB_PORT} --strictPort --bypass-lock`,
      url: `http://localhost:${WEB_PORT}`,
      env: { VITE_API_PROXY: `http://127.0.0.1:${API_PORT}`, VITE_CACHE_DIR: 'node_modules/.vite-e2e' },
      reuseExistingServer: reuse,
      timeout: 120_000,
    },
  ],
});
