import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { defineConfig } from '@playwright/test';

const port = Number(process.env.E2E_PORT) || 3199;
const baseURL = `http://localhost:${port}`;

// The workers load this file again and take the folder of the first load from the environment.
if (!process.env.E2E_DIR) {
  const dir = mkdtempSync(join(tmpdir(), 'ff-e2e-'));
  process.env.E2E_DIR = dir;
  mkdirSync(join(dir, 'db'));
  // By now the server has stopped and released its files.
  process.on('exit', () => rmSync(dir, { recursive: true, force: true, maxRetries: 5 }));
}
const dir = process.env.E2E_DIR;

export default defineConfig({
  testDir: 'e2e',
  outputDir: join(dir, 'results'),
  timeout: 60_000,
  // The installed Chrome; no browser is downloaded.
  use: { baseURL, channel: 'chrome', viewport: { width: 1280, height: 720 } },
  webServer: {
    command: 'npm run build -w @holiday-invaders/game && node apps/api/src/server.ts',
    url: `${baseURL}/api/health`,
    timeout: 120_000,
    reuseExistingServer: false,
    // These win over .env, so the game's own data is never touched.
    env: {
      HOST: 'localhost',
      PORT: String(port),
      DATABASE_DIR: join(dir, 'db'),
      MAIL_DELIVERY: 'folder',
      MAIL_DIR: join(dir, 'mail'),
      APP_URL: baseURL,
    },
  },
});
