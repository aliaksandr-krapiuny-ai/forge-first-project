import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { StrictMode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../App.tsx';
import { navigate } from '../router.ts';
import { strings, verifiedMessage } from '../strings.ts';
import { fakeApi, type FakeApi } from '../test/fakeApi.ts';

const RESEND = 'POST /api/auth/resend-verification';
const VERIFY = 'POST /api/auth/verify-email';

let server: FakeApi;

beforeEach(() => {
  Object.assign(window, { innerWidth: 1280, innerHeight: 720 });
  window.matchMedia = vi.fn(() => ({
    matches: false,
    addEventListener: () => {},
    removeEventListener: () => {},
  })) as unknown as typeof window.matchMedia;
  server = fakeApi();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function open(address: string) {
  window.history.replaceState(null, '', address);
  render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}

const address = () => window.location.pathname + window.location.search;
const button = (name: string) => screen.getByRole('button', { name }) as HTMLButtonElement;
const resendButton = () => button(strings.resendEmail);
const banner = () => screen.queryByText(strings.verifyBanner);
const status = () => screen.getByRole('status').textContent;
const calls = (call: string) => server.calls.filter((made) => made === call).length;

async function openModeSelect() {
  server.logIn();
  server.player.verified = false;
  open('/');
  await screen.findByRole('heading', { name: 'Dana' });
}

/** Ticks the age and Terms boxes of the Registration form. */
function confirm() {
  fireEvent.click(screen.getByLabelText(strings.confirmAge));
  fireEvent.click(screen.getByLabelText(strings.acceptTerms));
}

async function registerDana() {
  open('/register');
  await screen.findByLabelText(strings.displayName);
  const type = (label: string, value: string) =>
    fireEvent.change(screen.getByLabelText(label), { target: { value } });
  type(strings.email, 'dana@example.com');
  type(strings.password, 'tinsel-reindeer-42');
  type(strings.displayName, 'Dana');
  confirm();
  fireEvent.click(button(strings.register));
  await screen.findByRole('heading', { name: 'Dana' });
}

describe('verify-email banner', () => {
  it('says after registration where the email is', async () => {
    await registerDana();
    expect(banner()).not.toBeNull();
    await waitFor(() => expect(status()).toBe(strings.emailSentToInbox));
    expect(resendButton().disabled).toBe(false);
  });

  it('has no note when the registration email was not written', async () => {
    server.answer('POST /api/auth/register', 201, {
      player: { id: 'p1', displayName: 'Dana', verified: false },
      verificationEmailSent: false,
    });
    server.player.verified = false;
    server.hold('GET /api/auth/me')();
    open('/register');
    await screen.findByLabelText(strings.displayName);
    server.logIn();
    fireEvent.change(screen.getByLabelText(strings.email), { target: { value: 'a@b.co' } });
    fireEvent.change(screen.getByLabelText(strings.password), {
      target: { value: 'tinsel-reindeer-42' },
    });
    fireEvent.change(screen.getByLabelText(strings.displayName), { target: { value: 'Dana' } });
    confirm();
    fireEvent.click(button(strings.register));
    await screen.findByText(strings.verifyBanner);
    expect(status()).toBe('');
  });

  it('is not shown to a verified Player', async () => {
    server.logIn();
    open('/');
    await screen.findByRole('heading', { name: 'Dana' });
    expect(banner()).toBeNull();
  });

  it('blocks resending for 60 seconds, counting down', async () => {
    await openModeSelect();
    vi.useFakeTimers();
    await act(async () => void fireEvent.click(resendButton()));
    expect(status()).toBe(strings.emailSent);
    expect(screen.getByText('You can resend in 60s.')).toBeDefined();
    expect(resendButton().disabled).toBe(true);

    await act(() => vi.advanceTimersByTimeAsync(1000));
    expect(screen.getByText('You can resend in 59s.')).toBeDefined();
    await act(() => vi.advanceTimersByTimeAsync(59_000));
    expect(screen.queryByText(/You can resend/)).toBeNull();
    expect(resendButton().disabled).toBe(false);
  });

  it('counts down from what a 429 says', async () => {
    server.answer(RESEND, 429, { error: 'resend_cooldown', retryAfterSeconds: 25 });
    await openModeSelect();
    fireEvent.click(resendButton());
    await screen.findByText('You can resend in 25s.');
    expect(resendButton().disabled).toBe(true);
    expect(status()).toBe('');
  });

  it('shows a failure and leaves the button usable', async () => {
    server.answer(RESEND, 500, { error: 'internal' });
    await openModeSelect();
    fireEvent.click(resendButton());
    expect((await screen.findByRole('alert')).textContent).toBe(strings.requestFailed);
    expect(resendButton().disabled).toBe(false);
  });

  it('leads to Login when the session has ended', async () => {
    server.answer(RESEND, 401, { error: 'unauthorized' });
    await openModeSelect();
    server.logOut();
    fireEvent.click(resendButton());
    await screen.findByRole('button', { name: strings.logIn });
    expect(address()).toBe('/login');
  });

  it('counts from the clock, not from the ticks of its timer', async () => {
    await openModeSelect();
    vi.useFakeTimers();
    await act(async () => void fireEvent.click(resendButton()));
    // A hidden tab: time passes and the timer fires once.
    vi.setSystemTime(Date.now() + 59_000);
    await act(() => vi.advanceTimersByTimeAsync(1000));
    expect(resendButton().disabled).toBe(false);
  });

  it('forgets the registration note at logout', async () => {
    await registerDana();
    await waitFor(() => expect(status()).toBe(strings.emailSentToInbox));
    fireEvent.click(button(strings.account));
    fireEvent.click(button(strings.logOut));
    fireEvent.change(await screen.findByLabelText(strings.email), {
      target: { value: 'dana@example.com' },
    });
    fireEvent.change(screen.getByLabelText(strings.password), {
      target: { value: 'tinsel-reindeer-42' },
    });
    fireEvent.click(button(strings.logIn));
    await screen.findByText(strings.verifyBanner);
    expect(status()).toBe('');
  });

  it('goes away when the Account turns out to be verified', async () => {
    server.answer(RESEND, 200, { verified: true, retryAfterSeconds: 0 });
    await openModeSelect();
    server.player.verified = true;
    fireEvent.click(resendButton());
    await waitFor(() => expect(banner()).toBeNull());
    expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Dana' }));
  });
});

describe('verification landing', () => {
  it('sends the token once and continues to Mode Select without a banner', async () => {
    server.logIn();
    server.player.verified = false;
    const release = server.hold(VERIFY);
    // The first session check may be answered before the link is verified.
    server.answer('GET /api/auth/me', 200, { player: { ...server.player } });
    open('/verify-email?token=abc');
    await screen.findByText(strings.checkingLink);
    server.answers.delete('GET /api/auth/me');
    const checks = calls('GET /api/auth/me');
    await act(async () => release());
    await waitFor(() => expect(calls('GET /api/auth/me')).toBe(checks + 1));

    const message = await screen.findByRole('heading', {
      name: 'Email verified — play a mode to join the Leaderboard.',
    });
    // Focus comes in an effect, which may run after the heading is already found.
    await waitFor(() => expect(document.activeElement).toBe(message));
    expect(calls(VERIFY)).toBe(1);

    fireEvent.click(screen.getByRole('link', { name: strings.continue }));
    await screen.findByRole('heading', { name: 'Dana' });
    expect(address()).toBe('/');
    expect(banner()).toBeNull();
  });

  it('offers Log in without a session', async () => {
    open('/verify-email?token=abc');
    const link = await screen.findByRole('link', { name: strings.logIn });
    expect(link.getAttribute('href')).toBe('/login');
    expect(address()).toBe('/verify-email?token=abc');
  });

  it('keeps the result when the page is restored', async () => {
    server.logIn();
    open('/verify-email?token=abc');
    await screen.findByRole('link', { name: strings.continue });
    await act(async () => {
      window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
    });
    expect(screen.getByRole('link', { name: strings.continue })).toBeDefined();
    expect(calls(VERIFY)).toBe(1);
  });

  it('offers a retry when the request fails', async () => {
    server.answer(VERIFY, 500, { error: 'internal' });
    open('/verify-email?token=abc');
    await screen.findByText(strings.requestFailed);
    server.answers.clear();
    fireEvent.click(button(strings.retry));
    await screen.findByRole('link', { name: strings.logIn });
  });

  it('does not move a visitor who has left the page', async () => {
    server.logIn();
    server.answer(VERIFY, 400, { error: 'link_invalid' });
    const release = server.hold(VERIFY);
    open('/verify-email?token=used');
    await screen.findByText(strings.checkingLink);
    act(() => navigate('/'));
    await screen.findByRole('heading', { name: 'Dana' });
    await act(async () => release());
    expect(address()).toBe('/');
  });

  it.each(['/verify-email?token=used', '/verify-email'])('shows Link expired at %s', async (at) => {
    server.answer(VERIFY, 400, { error: 'link_invalid' });
    open(at);
    await screen.findByRole('heading', { name: strings.linkExpired });
    expect(address()).toBe('/link-expired');
  });
});

describe('Link expired', () => {
  it('leads a visitor to Login', async () => {
    open('/link-expired');
    const link = await screen.findByRole('link', { name: strings.logInToResend });
    expect(link.getAttribute('href')).toBe('/login');
    expect(screen.queryByText(strings.resendHint)).toBeNull();
  });

  it('gives a verified Player no resend hint', async () => {
    server.logIn();
    open('/link-expired');
    await screen.findByRole('link', { name: strings.continue });
    expect(screen.queryByText(strings.resendHint)).toBeNull();
  });

  it('leads a Player to Mode Select and says where to resend', async () => {
    server.logIn();
    server.player.verified = false;
    open('/link-expired');
    const link = await screen.findByRole('link', { name: strings.continue });
    expect(link.getAttribute('href')).toBe('/');
    expect(screen.getByText(strings.resendHint)).toBeDefined();
    expect(address()).toBe('/link-expired');
  });
});

describe('verified message', () => {
  it.each([
    [{ hasScore: true, hidden: false }, "Email verified — you're on the Leaderboard."],
    [{ hasScore: false, hidden: false }, 'Email verified — play a mode to join the Leaderboard.'],
    [{ hasScore: true, hidden: true }, 'Email verified.'],
  ])('for %j', (state, message) => {
    expect(verifiedMessage(state)).toBe(message);
  });
});
