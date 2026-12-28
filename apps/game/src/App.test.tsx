import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from './App.tsx';
import { safeNext } from './router.ts';
import { strings } from './strings.ts';
import { fakeApi } from './test/fakeApi.ts';

const CURRENT_CHROME =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/160.0.0.0 Safari/537.36';
const OLD_CHROME = CURRENT_CHROME.replace('Chrome/160', 'Chrome/120');

function setViewport(width: number, height: number) {
  Object.assign(window, { innerWidth: width, innerHeight: height });
  act(() => void window.dispatchEvent(new Event('resize')));
}

// Written out, not imported, so that a wrong query in the app fails the tests.
const HANDHELD = '(pointer: coarse) and (hover: none)';

let isHandheld = false;
const mediaListeners = new Set<() => void>();

/** handheld = the primary pointer is coarse and there is no hover. */
function setInput(handheld: boolean) {
  isHandheld = handheld;
  window.matchMedia = vi.fn((query: string) => ({
    matches: isHandheld && query === HANDHELD,
    media: query,
    addEventListener: (_type: string, listener: () => void) => mediaListeners.add(listener),
    removeEventListener: (_type: string, listener: () => void) => mediaListeners.delete(listener),
  })) as unknown as typeof window.matchMedia;
}

function setUserAgent(userAgent: string) {
  vi.spyOn(window.navigator, 'userAgent', 'get').mockReturnValue(userAgent);
}

const title = () => screen.queryByRole('heading', { name: strings.gameTitle });
const deviceNotice = () => screen.queryByRole('heading', { name: strings.unsupportedDevice });
const banner = () => screen.queryByText(strings.unsupportedBrowser);

beforeEach(() => {
  setInput(false);
  setUserAgent(CURRENT_CHROME);
  setViewport(1280, 720);
  fakeApi();
  window.history.replaceState(null, '', '/login');
});

/** The page appears once the session has been checked. */
async function openApp() {
  render(<App />);
  await screen.findByRole('button', { name: strings.logIn, hidden: true });
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  window.sessionStorage.clear();
});

describe('device rule', () => {
  it('shows the normal page at 1280×720', async () => {
    await openApp();
    expect(title()).not.toBeNull();
    expect(deviceNotice()).toBeNull();
    expect(banner()).toBeNull();
  });

  it.each([
    [1279, 720],
    [1280, 719],
  ])('shows only the notice at %i×%i and restores the page on resize', async (width, height) => {
    setUserAgent(OLD_CHROME);
    setViewport(width, height);
    await openApp();
    expect(deviceNotice()).not.toBeNull();
    expect(title()).toBeNull();
    expect(screen.queryByRole('button', { name: strings.dismiss })).toBeNull();

    setViewport(1920, 1080);
    expect(deviceNotice()).toBeNull();
    expect(title()).not.toBeNull();
  });

  it('shows only the notice on a phone or tablet, even with a large viewport', async () => {
    setInput(true);
    setViewport(1366, 1024);
    await openApp();
    expect(deviceNotice()).not.toBeNull();
    expect(title()).toBeNull();
  });

  it('shows the notice when the primary input changes', async () => {
    await openApp();
    expect(deviceNotice()).toBeNull();

    isHandheld = true;
    act(() => mediaListeners.forEach((listener) => listener()));
    expect(deviceNotice()).not.toBeNull();
    expect(title()).toBeNull();
  });

  it('shows the normal page on a touch laptop with a fine pointer', async () => {
    setViewport(1920, 1080);
    await openApp();
    expect(title()).not.toBeNull();
    expect(deviceNotice()).toBeNull();
  });
});

describe('browser banner', () => {
  it('shows with the page and stays dismissed for the session', async () => {
    setUserAgent(OLD_CHROME);
    await openApp();
    expect(banner()).not.toBeNull();
    expect(title()).not.toBeNull();

    fireEvent.click(screen.getByRole('button', { name: strings.dismiss }));
    expect(banner()).toBeNull();

    cleanup();
    await openApp();
    expect(banner()).toBeNull();
  });

  it('shows on Mode Select too', async () => {
    setUserAgent(OLD_CHROME);
    fakeApi().logIn();
    window.history.replaceState(null, '', '/');
    render(<App />);
    await screen.findByRole('button', { name: strings.account });
    expect(banner()).not.toBeNull();
  });

  it('can be dismissed when storage is blocked', async () => {
    setUserAgent(OLD_CHROME);
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    await openApp();
    fireEvent.click(screen.getByRole('button', { name: strings.dismiss }));
    expect(banner()).toBeNull();

    // Storage cannot remember it, so it stays closed only if the page stays mounted.
    setViewport(800, 600);
    expect(deviceNotice()).not.toBeNull();
    setViewport(1280, 720);
    expect(title()).not.toBeNull();
    expect(banner()).toBeNull();
  });
});

describe('the game page', () => {
  const nickname = () => screen.findByLabelText(strings.play.nickname);

  beforeEach(() => window.history.replaceState(null, '', '/play'));

  it('opens without a session', async () => {
    const server = fakeApi();
    render(<App />);
    expect(await nickname()).toBeTruthy();
    await act(async () => {});
    expect(window.location.pathname).toBe('/play');
    expect(server.calls).toEqual(['GET /api/auth/me']);
  });

  it('opens with a session, without a redirect', async () => {
    fakeApi().logIn();
    render(<App />);
    expect(await nickname()).toBeTruthy();
    await act(async () => {});
    expect(window.location.pathname).toBe('/play');
    expect(await nickname()).toBeTruthy();
  });

  it('opens when the session check fails', async () => {
    fakeApi().down = true;
    render(<App />);
    expect(await nickname()).toBeTruthy();
    await act(async () => {});
    expect(screen.queryByRole('button', { name: strings.retry })).toBeNull();
    expect(await nickname()).toBeTruthy();
  });

  it('opens with a trailing slash too', async () => {
    window.history.replaceState(null, '', '/play/');
    fakeApi();
    render(<App />);
    expect(await nickname()).toBeTruthy();
    await act(async () => {});
    expect(window.location.pathname).toBe('/play/');
  });

  it('is not a page to return to after login', () => {
    expect(safeNext('?next=%2Fplay')).toBe('/');
    expect(safeNext('?next=%2Fplay%2F')).toBe('/');
  });

  it('is linked from Login', async () => {
    window.history.replaceState(null, '', '/login');
    await openApp();
    fireEvent.click(screen.getByRole('link', { name: strings.play.playNow }));
    expect(await nickname()).toBeTruthy();
    expect(window.location.pathname).toBe('/play');
  });
});
