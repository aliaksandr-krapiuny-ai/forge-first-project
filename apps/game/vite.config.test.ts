// @vitest-environment node
import { describe, expect, it } from 'vitest';
import config from './vite.config.ts';

describe('dev proxy', () => {
  it('keeps the browser Host, which the API compares with Origin', async () => {
    process.env.HOST ??= 'localhost';
    process.env.PORT ??= '3000';
    process.env.DATABASE_DIR ??= 'data/db';
    const resolved = await (config as (env: { command: string; mode: string }) => any)({
      command: 'serve',
      mode: 'development',
    });
    expect(resolved.server.proxy['/api']).toMatchObject({ changeOrigin: false });
  });
});
