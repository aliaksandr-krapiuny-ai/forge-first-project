import type { Player } from '@holiday-invaders/shared';
import type { FastifyRequest } from 'fastify';

declare module 'fastify' {
  interface FastifyRequest {
    player: Player | null;
  }
  interface FastifyContextConfig {
    /** An /api route needs a session unless it says it is public. */
    public?: boolean;
  }
}

/** The only way for other modules to learn who is logged in. */
export function currentPlayer(request: FastifyRequest): Player {
  if (!request.player) {
    throw new Error('currentPlayer() was called on a route that does not require a session.');
  }
  return request.player;
}
