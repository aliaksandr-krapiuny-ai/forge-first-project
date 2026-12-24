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

export function navigate(to: string, { replace = false } = {}): void {
  window.history[replace ? 'replaceState' : 'pushState'](null, '', to);
  window.dispatchEvent(new Event(CHANGE));
}

export const LOGIN_PATH = '/login';
export const REGISTER_PATH = '/register';
export const VERIFY_EMAIL_PATH = '/verify-email';
export const LINK_EXPIRED_PATH = '/link-expired';

/** Pages of email links: open with or without a session. */
export const isLinkPath = (path: string) => path === VERIFY_EMAIL_PATH || path === LINK_EXPIRED_PATH;

/** Pages for visitors; apart from these and the link pages, every address needs a session. */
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
  if (isPublicPath(url.pathname) || isLinkPath(url.pathname)) return '/';
  return url.pathname + url.search + url.hash;
}

/** The Login address that leads back to the given page. */
export const loginAddress = (from: string) =>
  from === '/' ? LOGIN_PATH : `${LOGIN_PATH}?next=${encodeURIComponent(from)}`;
