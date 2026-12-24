import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { loadConfig, readEnv } from '../api/src/config.ts';

export default defineConfig(({ command }) => {
  if (command !== 'serve') return { plugins: [react()] };

  // Development: the API address comes from .env, and /api is proxied to keep one origin.
  const env = readEnv();
  const api = loadConfig(env);
  return {
    plugins: [react()],
    server: {
      host: api.host,
      port: Number(env.DEV_PORT) || 5173,
      // Links in emails name this port, so another one must not be taken silently.
      strictPort: true,
      // The browser's Host is kept: the API rejects a request whose Origin does not match it.
      proxy: { '/api': { target: `http://${api.host}:${api.port}`, changeOrigin: false } },
    },
  };
});
