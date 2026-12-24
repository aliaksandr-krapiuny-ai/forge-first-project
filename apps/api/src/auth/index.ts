import fastifyCookie from '@fastify/cookie';
import type { ErrorResponse } from '@holiday-invaders/shared';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { Database } from '../db/client.ts';
import { registerAuthRoutes } from './routes.ts';
import { findSessionPlayer } from './sessions.ts';
import type { MailSettings } from './verification.ts';

export { currentPlayer } from './current-player.ts';

const isApiPath = (path: string) => path === '/api' || path.startsWith('/api/');

// The matched route, not only the typed address, which may be percent-encoded.
const isApiRequest = (request: FastifyRequest) =>
  isApiPath(request.routeOptions.url ?? '') || isApiPath(request.url.split('?')[0]!);

/** A browser sends Origin with every request that could change something across sites. */
const isForeignOrigin = (request: FastifyRequest) => {
  const { origin } = request.headers;
  return origin !== undefined && origin !== `${request.protocol}://${request.host}`;
};

/**
 * Adds Accounts and sessions to the app. It must run before any other route is added,
 * and is not an encapsulated plugin, so that its hooks cover the whole app.
 */
export async function registerAuth(app: FastifyInstance, database: Database, mail: MailSettings) {
  await app.register(fastifyCookie);
  app.decorateRequest('player', null);

  app.addHook('onRequest', async (request, reply) => {
    if (!isApiRequest(request)) return;
    reply.header('cache-control', 'no-store');

    if (isForeignOrigin(request)) {
      return reply.code(403).send({ error: 'forbidden_origin' } satisfies ErrorResponse);
    }

    // Unknown addresses have no route to protect and are answered with 404.
    const route = request.routeOptions;
    if (!isApiPath(route.url ?? '') || route.config.public) return;
    request.player = (await findSessionPlayer(database, request)) ?? null;
    if (!request.player) {
      return reply.code(401).send({ error: 'unauthorized' } satisfies ErrorResponse);
    }
  });

  app.setErrorHandler((error: { statusCode?: number }, request, reply) => {
    const status = error.statusCode && error.statusCode < 500 ? error.statusCode : 500;
    if (status === 500) request.log.error(error);
    const code = status === 500 ? 'internal' : 'invalid_input';
    return reply.code(status).send({ error: code } satisfies ErrorResponse);
  });

  registerAuthRoutes(app, database, mail);
}
