import { useSyncExternalStore } from 'react';

const CHANGE = 'app:navigate';

function subscribe(onChange: () => void): () => void {
  window.addEventListener('popstate', onChange);
  window.addEventListener(CHANGE, onChange);
  return () => {
    window.removeEventListener('popstate', onChange);
    window.removeEventListener(CHANGE, onChange);
  };
}

const address = () => window.location.pathname + window.location.search + window.location.hash;

/** The current address inside the app. */
export const useAddress = () => useSyncExternalStore(subscribe, address);

/** What a page hands to the next one without putting it in the address. */
export interface PageState {
  /** Link expired: the link was a reset link. */
  reset?: boolean;
  /** Filled in on Forgot password. */
  email?: string;
}

export const pageState = (): PageState => (window.history.state as PageState | null) ?? {};

export function navigate(
  to: string,
  { replace = false, state }: { replace?: boolean; state?: PageState } = {},
): void {
  window.history[replace ? 'replaceState' : 'pushState'](state ?? null, '', to);
  window.dispatchEvent(new Event(CHANGE));
}

export const LOGIN_PATH = '/login';
export const REGISTER_PATH = '/register';
export const VERIFY_EMAIL_PATH = '/verify-email';
export const LINK_EXPIRED_PATH = '/link-expired';
export const FORGOT_PASSWORD_PATH = '/forgot-password';
export const RESET_PASSWORD_PATH = '/reset-password';
export const PRIVACY_PATH = '/privacy';
export const TERMS_PATH = '/terms';
/** The game: open with or without a session. */
export const PLAY_PATH = '/play';
export const isPlayPath = (path: string) => path === PLAY_PATH || path === `${PLAY_PATH}/`;

const linkPaths = [VERIFY_EMAIL_PATH, LINK_EXPIRED_PATH, FORGOT_PASSWORD_PATH, RESET_PASSWORD_PATH];

/** Pages of email links and of password reset: open with or without a session. */
export const isLinkPath = (path: string) => linkPaths.includes(path);

/** The Privacy Notice and the Terms of Use: the same with or without a session. */
export const isLegalPath = (path: string) => path === PRIVACY_PATH || path === TERMS_PATH;

/** Pages for visitors; apart from these, the link and legal pages and the game, all need a session. */
export const isPublicPath = (path: string) => path === LOGIN_PATH || path === REGISTER_PATH;

/** The page to open after login: the `next` value if it is a protected page of this app, else `/`. */
export function safeNext(search: string): string {
  const next = new URLSearchParams(search).get('next');
  if (!next?.startsWith('/')) return '/';
  let url: URL;
  try {
    url = new URL(next, window.location.origin);
  } catch {
    return '/'; // for example "//", which names no host
  }
  // "//host" and "/\host" lead to another site.
  if (url.origin !== window.location.origin || url.pathname.startsWith('//')) return '/';
  const { pathname } = url;
  if (isPublicPath(pathname) || isLinkPath(pathname) || isLegalPath(pathname)) return '/';
  if (isPlayPath(pathname)) return '/';
  return url.pathname + url.search + url.hash;
}

/** The Login address that leads back to the given page. */
export const loginAddress = (from: string) =>
  from === '/' ? LOGIN_PATH : `${LOGIN_PATH}?next=${encodeURIComponent(from)}`;
