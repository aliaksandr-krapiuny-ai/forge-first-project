import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { StrictMode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../App.tsx';
import { navigate } from '../router.ts';
import { strings } from '../strings.ts';
import { fakeApi, type FakeApi } from '../test/fakeApi.ts';

const FORGOT = 'POST /api/auth/forgot-password';
const CHECK = 'POST /api/auth/check-reset-link';
const RESET = 'POST /api/auth/reset-password';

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

const address = () => window.location.pathname + window.location.search + window.location.hash;
const button = (name: string) => screen.getByRole('button', { name }) as HTMLButtonElement;
const heading = (name: string) => screen.findByRole('heading', { name });
const calls = (call: string) => server.calls.filter((made) => made === call).length;
const email = () => screen.getByLabelText(strings.email) as HTMLInputElement;
const password = () => screen.getByLabelText(strings.password) as HTMLInputElement;
const type = (input: HTMLInputElement, value: string) =>
  fireEvent.change(input, { target: { value } });

async function openForm() {
  open('/reset-password#token=abc');
  await heading(strings.setNewPasswordHeading);
}

function save(value = 'sleigh-bells-77') {
  type(password(), value);
  fireEvent.click(button(strings.saveNewPassword));
}

describe('Forgot password', () => {
  it('opens from Login and confirms the request', async () => {
    open('/login');
    fireEvent.click(await screen.findByRole('link', { name: strings.forgotPasswordLink }));
    await heading(strings.forgotPasswordHeading);
    expect(document.activeElement).toBe(email());
    type(email(), 'nobody@example.com');
    fireEvent.click(button(strings.sendResetLink));

    const confirmation = await heading(
      "If an account exists for this email, we've sent a reset link.",
    );
    // Focus comes in an effect, which may run after the heading is already found.
    await waitFor(() => expect(document.activeElement).toBe(confirmation));
    expect(screen.getByText('Email sent to the test inbox on this computer.')).toBeDefined();
    expect(server.bodies.get(FORGOT)).toEqual({ email: 'nobody@example.com' });
    expect(address()).toBe('/forgot-password');
    expect(screen.getByRole('link', { name: strings.logIn }).getAttribute('href')).toBe('/login');
  });

  it.each([
    ['', 'Enter your email.'],
    ['dana', 'Enter a valid email address.'],
  ])('shows a field error for "%s" and sends nothing', async (value, message) => {
    open('/forgot-password');
    await heading(strings.forgotPasswordHeading);
    type(email(), value);
    fireEvent.click(button(strings.sendResetLink));
    expect((await screen.findByRole('alert')).textContent).toBe(message);
    expect(calls(FORGOT)).toBe(0);
  });

  it('retries a failed request with the input kept', async () => {
    server.answer(FORGOT, 500, { error: 'internal' });
    open('/forgot-password');
    await heading(strings.forgotPasswordHeading);
    type(email(), 'dana@example.com');
    fireEvent.click(button(strings.sendResetLink));
    await screen.findByText(strings.requestFailed);
    expect(email().value).toBe('dana@example.com');
    server.answers.clear();
    fireEvent.click(button(strings.retry));
    await heading(strings.resetLinkSent);
  });

  it('opens with a session, and leads back to Mode Select', async () => {
    server.logIn();
    open('/forgot-password');
    const back = await screen.findByRole('link', { name: strings.continue });
    expect(back.getAttribute('href')).toBe('/');
    expect(address()).toBe('/forgot-password');
  });
});

describe('leaving and returning', () => {
  const bad = { error: 'link_invalid', email: 'dana@example.com' };

  async function leave(release: () => void) {
    act(() => navigate('/forgot-password'));
    await heading(strings.forgotPasswordHeading);
    await act(async () => release());
    expect(address()).toBe('/forgot-password');
  }

  it('is not moved by a late answer of the check', async () => {
    server.answer(CHECK, 400, bad);
    const release = server.hold(CHECK);
    open('/reset-password#token=abc');
    await screen.findByText(strings.checkingLink);
    await leave(release);
  });

  it.each([
    ['success', undefined],
    ['a used link', bad],
  ])('is not moved by a late answer of the save: %s', async (_, answer) => {
    if (answer) server.answer(RESET, 400, answer);
    await openForm();
    const release = server.hold(RESET);
    save();
    await leave(release);
  });

  it('keeps ?next= from Login through Forgot password and back', async () => {
    open('/login?next=%2Fboard');
    fireEvent.click(await screen.findByRole('link', { name: strings.forgotPasswordLink }));
    await heading(strings.forgotPasswordHeading);
    expect(address()).toBe('/forgot-password?next=%2Fboard');
    fireEvent.click(screen.getByRole('link', { name: strings.logIn }));
    await screen.findByRole('button', { name: strings.logIn });
    expect(address()).toBe('/login?next=%2Fboard');
  });

  it('keeps the input when the page is restored while the session is checked', async () => {
    server.logIn();
    await openForm();
    type(password(), 'sleigh-bells-77');
    const release = server.hold('GET /api/auth/me');
    await act(async () => {
      window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
    });
    expect(password().value).toBe('sleigh-bells-77');
    await act(async () => release());
    expect(password().value).toBe('sleigh-bells-77');
  });
});

describe('Set new password', () => {
  it('checks the link once and saves the password', async () => {
    await openForm();
    expect(calls(CHECK)).toBe(1);
    expect(screen.getByText(strings.passwordHint)).toBeDefined();
    fireEvent.click(button(strings.showPassword));
    expect(password().type).toBe('text');
    save();
    await heading('Dana');
    expect(address()).toBe('/');
    expect(server.bodies.get(RESET)).toEqual({ token: 'abc', password: 'sleigh-bells-77' });
    expect(screen.queryByText(strings.verifyBanner)).toBeNull();
  });

  it('shows that the link is being checked', async () => {
    const release = server.hold(CHECK);
    open('/reset-password#token=abc');
    await screen.findByText(strings.checkingLink);
    await act(async () => release());
    await heading(strings.setNewPasswordHeading);
  });

  it('opens with a session', async () => {
    server.logIn();
    await openForm();
    expect(address()).toBe('/reset-password#token=abc');
  });

  it('retries a failed check', async () => {
    server.answer(CHECK, 500, { error: 'internal' });
    open('/reset-password#token=abc');
    await screen.findByText(strings.requestFailed);
    server.answers.clear();
    fireEvent.click(button(strings.retry));
    await heading(strings.setNewPasswordHeading);
  });

  it('retries a failed save with the input kept', async () => {
    server.answer(RESET, 500, { error: 'internal' });
    await openForm();
    save();
    await screen.findByText(strings.requestFailed);
    expect(password().value).toBe('sleigh-bells-77');
    server.answers.clear();
    fireEvent.click(button(strings.retry));
    await heading('Dana');
  });

  it('shows a short password under the field and sends nothing', async () => {
    await openForm();
    save('short');
    expect((await screen.findByRole('alert')).textContent).toBe('Use at least 8 characters.');
    expect(calls(RESET)).toBe(0);
  });

  it('shows a common password under the field', async () => {
    server.answer(RESET, 400, {
      error: 'invalid_input',
      fields: { password: 'password_common' },
    });
    await openForm();
    save('password123');
    expect((await screen.findByRole('alert')).textContent).toBe('That password is too common.');
    await waitFor(() => expect(document.activeElement).toBe(password()));
  });
});

describe('Link expired for a reset link', () => {
  const bad = { error: 'link_invalid', email: 'dana@example.com' };

  async function expectExpired() {
    await heading('This link has expired or was already used.');
    expect(address()).toBe('/link-expired');
    return screen.getByRole('link', { name: strings.sendNewLink });
  }

  it('is shown for a used link and fills in the email', async () => {
    server.answer(CHECK, 400, bad);
    open('/reset-password#token=used');
    fireEvent.click(await expectExpired());
    await heading(strings.forgotPasswordHeading);
    expect(email().value).toBe('dana@example.com');
    expect(address()).toBe('/forgot-password');
  });

  it('is shown when the save finds the link used', async () => {
    server.answer(RESET, 400, bad);
    await openForm();
    save();
    await expectExpired();
  });

  it('is shown for a link without a token, with no request', async () => {
    open('/reset-password');
    fireEvent.click(await expectExpired());
    await heading(strings.forgotPasswordHeading);
    expect(email().value).toBe('');
    expect(calls(CHECK)).toBe(0);
  });
});
