import type { Player } from '@holiday-invaders/shared';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from './api.ts';

export type Session =
  | { status: 'checking' }
  | { status: 'unreachable' }
  | { status: 'anonymous' }
  | { status: 'player'; player: Player };

/** Who is logged in, as the API says: checked on load, on navigation and on page restore. */
export function useSession(address: string) {
  const [session, setSession] = useState<Session>({ status: 'checking' });
  // An answer that arrives after a newer check, a login or a logout is out of date.
  const latest = useRef(0);

  const check = useCallback(async () => {
    const id = ++latest.current;
    const result = await api.me();
    if (id !== latest.current) return;
    if (result.ok) setSession({ status: 'player', player: result.data });
    else if (result.reason === 'rejected' && result.status === 401) {
      setSession({ status: 'anonymous' });
    } else {
      // What is known stays on screen, so that a form keeps its input.
      setSession((known) => (known.status === 'checking' ? { status: 'unreachable' } : known));
    }
  }, []);

  const retry = useCallback(() => {
    setSession({ status: 'checking' });
    void check();
  }, [check]);

  useEffect(() => {
    void check();
  }, [address, check]);

  useEffect(() => {
    // A page restored from the browser's cache may show a Player who has since logged out.
    const onPageShow = (event: PageTransitionEvent) => {
      if (!event.persisted) return;
      // Hide Mode Select until the answer; a form stays, so that it keeps its input.
      setSession((known) => (known.status === 'player' ? { status: 'checking' } : known));
      void check();
    };
    window.addEventListener('pageshow', onPageShow);
    return () => window.removeEventListener('pageshow', onPageShow);
  }, [check]);

  const set = useCallback((next: Player | null) => {
    latest.current++;
    setSession(next ? { status: 'player', player: next } : { status: 'anonymous' });
  }, []);

  return { session, set, retry, refresh: check };
}
