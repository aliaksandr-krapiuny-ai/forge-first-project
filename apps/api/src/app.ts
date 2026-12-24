import fastifyStatic from '@fastify/static';
import type { HealthResponse } from '@holiday-invaders/shared';
import { sql } from 'drizzle-orm';
import Fastify, { type FastifyServerOptions } from 'fastify';
import { registerAuth } from './auth/index.ts';
import type { Database } from './db/client.ts';
import type { Mailer } from './mail/index.ts';

export interface AppOptions {
  database: Database;
  mailer: Mailer;
  /** Base address of the links in emails. */
  appUrl: string;
  /** Folder of the built game. Left out in tests that only call the API. */
  staticDir?: string;
  logger?: FastifyServerOptions['logger'];
}

export async function buildApp({
  database,
  mailer,
  appUrl,
  staticDir,
  logger = false,
}: AppOptions) {
  const app = Fastify({ logger });

  // First, so that every route added after it is protected unless it says otherwise.
  await registerAuth(app, database, { mailer, appUrl });

  app.get('/api/health', { config: { public: true } }, async (): Promise<HealthResponse> => {
    await database.db.execute(sql`select 1`);
    return { status: 'ok' };
  });

  if (staticDir) await app.register(fastifyStatic, { root: staticDir });

  // Page addresses are routed by the web app, so they all get index.html.
  app.setNotFoundHandler((request, reply) => {
    const path = request.url.split('?')[0]!;
    const isPage =
      staticDir !== undefined &&
      request.method === 'GET' &&
      path !== '/api' &&
      !path.startsWith('/api/') &&
      !/\.[^/]+$/.test(path);
    if (isPage) return reply.sendFile('index.html');
    return reply.code(404).send({ error: 'not_found' });
  });

  return app;
}
