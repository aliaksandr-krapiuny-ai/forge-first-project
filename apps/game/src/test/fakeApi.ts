import { vi } from 'vitest';

/** Stands in for the API behind `fetch`: one Player, logged in or not. */
export function fakeApi() {
  let loggedIn = false;
  const player = { id: 'p1', displayName: 'Dana', verified: true };

  const server = {
    down: false,
    player,
    takenNames: new Set<string>(),
    /** Fixed answers by "METHOD /path", instead of the normal ones. */
    answers: new Map<string, [number, unknown]>(),
    calls: [] as string[],
    /** The parsed body of the latest request of each call. */
    bodies: new Map<string, unknown>(),
    /** Answers of these calls wait until the returned function is called. */
    held: new Map<string, Promise<void>>(),
    hold(call: string) {
      let release!: () => void;
      server.held.set(call, new Promise<void>((resolve) => (release = resolve)));
      return () => {
        server.held.delete(call);
        release();
      };
    },
    answer: (call: string, status: number, body: unknown) =>
      void server.answers.set(call, [status, body]),
    logIn: () => void (loggedIn = true),
    logOut: () => void (loggedIn = false),
  };

  function respond(call: string, url: URL): [number, unknown] {
    const fixed = server.answers.get(call);
    if (fixed) return fixed;
    switch (call) {
      case 'POST /api/auth/register':
        loggedIn = true;
        player.verified = false;
        return [201, { player, verificationEmailSent: true }];
      case 'POST /api/auth/login':
        loggedIn = true;
        return [200, { player }];
      case 'POST /api/auth/verify-email':
        player.verified = true;
        return [204, null];
      case 'POST /api/auth/forgot-password':
      case 'POST /api/auth/check-reset-link':
        return [204, null];
      case 'POST /api/auth/reset-password':
        loggedIn = true;
        player.verified = true;
        return [200, { player }];
      case 'POST /api/auth/resend-verification':
        return [200, { verified: false, retryAfterSeconds: 60 }];
      case 'POST /api/auth/logout':
      case 'GET /api/auth/me': {
        if (!loggedIn) return [401, { error: 'unauthorized' }];
        if (call === 'GET /api/auth/me') return [200, { player }];
        loggedIn = false;
        return [204, null];
      }
      case 'GET /api/auth/display-name-availability': {
        const name = url.searchParams.get('name')!.toLowerCase();
        return [200, { available: !server.takenNames.has(name) }];
      }
      default:
        throw new Error(`Unexpected request: ${call}`);
    }
  }

  vi.stubGlobal('fetch', async (path: string, init?: RequestInit) => {
    const url = new URL(path, 'http://localhost');
    const call = `${init?.method ?? 'GET'} ${url.pathname}`;
    server.calls.push(call);
    if (typeof init?.body === 'string') server.bodies.set(call, JSON.parse(init.body));
    if (server.down) throw new TypeError('Failed to fetch');
    const [status, body] = respond(call, url);
    await server.held.get(call);
    return new Response(body === null ? null : JSON.stringify(body), { status });
  });

  return server;
}

export type FakeApi = ReturnType<typeof fakeApi>;
