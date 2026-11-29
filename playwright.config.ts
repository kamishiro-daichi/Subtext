import { existsSync } from 'node:fs';
import { chromium, defineConfig } from '@playwright/test';

const port = 4187;
const executablePath = process.env.CHROME_BIN || [
  chromium.executablePath(), '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable',
  '/usr/bin/chromium', '/usr/bin/chromium-browser',
].find(existsSync);

export default defineConfig({
  testDir: './e2e',
  testMatch: '**/*.e2e.ts',
  timeout: 60_000,
  workers: 2,
  use: {
    baseURL: `http://127.0.0.1:${port}`,
    locale: 'en-US',
    timezoneId: 'UTC',
    reducedMotion: 'reduce',
    deviceScaleFactor: 1,
    trace: 'retain-on-failure',
    launchOptions: {
      executablePath,
      args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
    },
  },
  projects: [
    { name: 'desktop', use: { viewport: { width: 1280, height: 800 } } },
    // The interpreter's browser features (on-device translator, speech) are desktop only, so its tests do not run here.
    { name: 'phone', testIgnore: '**/interpreter.e2e.ts', use: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } },
  ],
  webServer: [{
    command: `npm run build && npm run preview -- --host 127.0.0.1 --port ${port} --strictPort`,
    env: { VITE_FIREBASE_CONFIG: '', VITE_RECAPTCHA_ENTERPRISE_KEY: '' },
    url: `http://127.0.0.1:${port}/`,
    reuseExistingServer: false,
  }, {
    // A separate preview exercises the production consent gates with inert test configuration.
    command: `npx vite build --outDir .playwright-cache/eligibility-test && npx vite preview --outDir .playwright-cache/eligibility-test --host 127.0.0.1 --port ${port + 1} --strictPort`,
    env: {
      VITE_FIREBASE_CONFIG: JSON.stringify({ apiKey: 'fixture', appId: 'fixture', projectId: 'fixture' }),
      VITE_RECAPTCHA_ENTERPRISE_KEY: 'fixture',
    },
    url: `http://127.0.0.1:${port + 1}/`,
    reuseExistingServer: false,
  }],
});
