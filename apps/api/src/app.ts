import fastifyStatic from '@fastify/static';
import type { HealthResponse } from '@holiday-invaders/shared';
import { sql } from 'drizzle-orm';
import Fastify from 'fastify';
import type { Database } from './db/client.ts';

export interface AppOptions {
  database: Database;
  /** Folder of the built game. Left out in tests that only call the API. */
  staticDir?: string;
  logger?: boolean;
}

export async function buildApp({ database, staticDir, logger = false }: AppOptions) {
  const app = Fastify({ logger });

  app.get('/api/health', async (): Promise<HealthResponse> => {
    await database.db.execute(sql`select 1`);
    return { status: 'ok' };
  });

  if (staticDir) {
    await app.register(fastifyStatic, { root: staticDir });

    // Page addresses are routed by the web app, so they all get index.html.
    app.setNotFoundHandler((request, reply) => {
      const path = request.url.split('?')[0]!;
      const isPage =
        request.method === 'GET' &&
        path !== '/api' &&
        !path.startsWith('/api/') &&
        !/\.[^/]+$/.test(path);
      if (isPage) return reply.sendFile('index.html');
      return reply.code(404).send({ error: 'Not Found' });
    });
  }

  return app;
}
