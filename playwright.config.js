import fs from 'node:fs';
import { defineConfig, devices } from '@playwright/test';

const macChrome = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH
  || (process.platform === 'darwin' && fs.existsSync(macChrome) ? macChrome : undefined);

export default defineConfig({
  testDir: './test/e2e',
  timeout: 30_000,
  expect: { timeout: 8_000 },
  fullyParallel: false,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  workers: process.env.CI ? 1 : undefined,
  reporter: process.env.CI
    ? [['line'], ['html', { outputFolder: 'playwright-report', open: 'never' }]]
    : 'line',
  use: {
    baseURL: process.env.PLAYWRIGHT_BASE_URL || 'http://localhost:5173',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: process.env.CI ? 'retain-on-failure' : 'off',
    reducedMotion: 'reduce',
    serviceWorkers: 'block',
    launchOptions: executablePath ? { executablePath } : undefined
  },
  webServer: process.env.PLAYWRIGHT_BASE_URL ? undefined : {
    command: 'npx vite --host localhost --port 5173',
    cwd: './client',
    url: 'http://localhost:5173',
    reuseExistingServer: !process.env.CI,
    timeout: 30_000
  },
  projects: [
    {
      name: 'desktop-chromium',
      testIgnore: /mobile-performance\.profile\.spec\.js/,
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 1440, height: 900 }
      }
    },
    {
      name: 'mobile-chromium',
      testIgnore: /mobile-performance\.profile\.spec\.js/,
      use: {
        ...devices['Pixel 5']
      }
    },
    {
      name: 'short-landscape',
      testIgnore: [/accessibility\.spec\.js/, /mobile-performance\.profile\.spec\.js/],
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 1024, height: 500 }
      }
    },
    {
      name: 'mobile-profile',
      testMatch: /mobile-performance\.profile\.spec\.js/,
      use: {
        ...devices['Pixel 5'],
        trace: 'on'
      }
    }
  ]
});
