import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../App.tsx';
import { safeNext } from '../router.ts';
import { strings } from '../strings.ts';
import { fakeApi, type FakeApi } from '../test/fakeApi.ts';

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
  render(<App />);
}

const address = () => window.location.pathname + window.location.search;
const field = (label: string) => screen.getByLabelText(label) as HTMLInputElement;
const button = (name: string) => screen.getByRole('button', { name }) as HTMLButtonElement;
const type = (label: string, value: string) =>
  fireEvent.change(field(label), { target: { value } });
const submit = (name: string) => fireEvent.click(button(name));
const heading = (name: string) => screen.findByRole('heading', { name });

const taken = 'An account with this email already exists — log in or reset your password.';

async function openRegister() {
  open('/register');
  await screen.findByLabelText(strings.displayName);
}

function fillRegistration(displayName = 'Dana') {
  type(strings.email, 'dana@example.com');
  type(strings.password, 'tinsel-reindeer-42');
  type(strings.displayName, displayName);
}

async function openLogin(at = '/login') {
  open(at);
  await screen.findByRole('button', { name: strings.logIn });
}

function logIn() {
  type(strings.email, 'dana@example.com');
  type(strings.password, 'tinsel-reindeer-42');
  submit(strings.logIn);
}

describe('registration', () => {
  it('ends on Mode Select with the Display Name and Log out', async () => {
    await openRegister();
    fillRegistration();
    submit(strings.register);
    expect(button(`${strings.register}${strings.busy}`).disabled).toBe(true);

    await heading('Dana');
    expect(button(strings.logOut)).toBeDefined();
    expect(address()).toBe('/');
  });

  it('reports the fields on submit and focuses the first invalid one', async () => {
    await openRegister();
    type(strings.password, 'short');
    submit(strings.register);

    expect(screen.getByText('Enter your email.')).toBeDefined();
    expect(screen.getByText('Use at least 8 characters.')).toBeDefined();
    expect(screen.getByText('Use 3–20 characters.')).toBeDefined();
    await waitFor(() => expect(document.activeElement).toBe(field(strings.email)));
    const email = field(strings.email);
    expect(email.getAttribute('aria-invalid')).toBe('true');
    const described = document.getElementById(email.getAttribute('aria-describedby')!);
    expect(described!.textContent).toBe('Enter your email.');
    expect(server.calls).not.toContain('POST /api/auth/register');
  });

  it.each([
    [409, { email: 'email_taken' }, taken, strings.email],
    [409, { displayName: 'name_taken' }, 'That name is taken.', strings.displayName],
    [400, { password: 'password_common' }, 'That password is too common.', strings.password],
  ])('shows the %i field error %j and keeps the input', async (status, fields, message, label) => {
    server.answer('POST /api/auth/register', status, { error: 'conflict', fields });
    await openRegister();
    fillRegistration();
    submit(strings.register);

    await screen.findByText(message);
    await waitFor(() => expect(document.activeElement).toBe(field(label)));
    expect(field(strings.email).value).toBe('dana@example.com');
    expect(button(strings.register).disabled).toBe(false);
  });

  it('checks the name when its field loses focus', async () => {
    server.takenNames.add('dana');
    await openRegister();
    type(strings.displayName, 'DANA');
    fireEvent.blur(field(strings.displayName));
    await screen.findByText('That name is taken.');

    type(strings.displayName, 'ab');
    expect(screen.queryByText('That name is taken.')).toBeNull();
    fireEvent.blur(field(strings.displayName));
    expect(screen.getByText('Use 3–20 characters.')).toBeDefined();
  });

  it('does not report an empty field on leaving it', async () => {
    await openRegister();
    fireEvent.blur(field(strings.email));
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('shows and hides the password and states the hint', async () => {
    await openRegister();
    expect(field(strings.password).type).toBe('password');
    submit(strings.showPassword);
    expect(field(strings.password).type).toBe('text');
    submit(strings.hidePassword);
    expect(field(strings.password).type).toBe('password');
    expect(screen.getByText(strings.passwordHint)).toBeDefined();
  });
});

describe('login', () => {
  it('opens the page that was asked for', async () => {
    await openLogin('/leaderboard?mode=christmas');
    expect(address()).toBe('/login?next=%2Fleaderboard%3Fmode%3Dchristmas');
    logIn();
    await heading('Dana');
    expect(address()).toBe('/leaderboard?mode=christmas');
  });

  it('keeps the asked page through Registration', async () => {
    await openLogin('/leaderboard');
    fireEvent.click(screen.getByRole('link', { name: strings.register }));
    await screen.findByLabelText(strings.displayName);
    fillRegistration();
    submit(strings.register);
    await heading('Dana');
    expect(address()).toBe('/leaderboard');
  });

  it('shows the generic error and keeps the input', async () => {
    server.answer('POST /api/auth/login', 401, { error: 'bad_credentials' });
    await openLogin();
    logIn();
    await screen.findByText(strings.badCredentials);
    expect(field(strings.email).value).toBe('dana@example.com');
  });

  it('does not blame the password for another rejection', async () => {
    server.answer('POST /api/auth/login', 403, { error: 'forbidden_origin' });
    await openLogin();
    logIn();
    await screen.findByText(strings.requestFailed);
    expect(screen.queryByText(strings.badCredentials)).toBeNull();
  });

  it('asks for both fields', async () => {
    await openLogin();
    submit(strings.logIn);
    expect(screen.getByText('Enter your email.')).toBeDefined();
    expect(screen.getByText('Enter your password.')).toBeDefined();
  });

  it.each(['/login', '/register'])('sends a logged-in visitor of %s on', async (page) => {
    server.logIn();
    open(page);
    await heading('Dana');
    expect(address()).toBe('/');
  });
});

describe('next', () => {
  it.each([
    'https://evil.example',
    '//evil.example',
    '/\\evil.example',
    '/\t/evil.example',
    '/..//evil.example',
    'javascript:alert(1)',
    'leaderboard',
    '/login',
    '/register?x=1',
    '/verify-email?token=x',
    '/link-expired',
    '//',
    '/\\',
    '//[',
  ])('sends the unsafe value %j to /', (next) => {
    expect(safeNext(`?next=${encodeURIComponent(next)}`)).toBe('/');
  });

  it('keeps a page of the game', () => {
    expect(safeNext('?next=%2Fleaderboard%3Fa%3D1')).toBe('/leaderboard?a=1');
  });
});

describe('logout', () => {
  async function openModeSelect() {
    server.logIn();
    open('/');
    await heading('Dana');
  }

  it('opens the Login page, and Back shows it again', async () => {
    await openModeSelect();
    submit(strings.logOut);
    await screen.findByRole('button', { name: strings.logIn });
    expect(address()).toBe('/login');

    act(() => window.history.back());
    await waitFor(() => expect(address()).toBe('/login'));
    await screen.findByRole('button', { name: strings.logIn });
    expect(screen.queryByRole('heading', { name: 'Dana' })).toBeNull();
  });

  it('counts a session that has already ended as logged out', async () => {
    await openModeSelect();
    server.logOut();
    submit(strings.logOut);
    await screen.findByRole('button', { name: strings.logIn });
  });

  it('checks the session again when the page is restored', async () => {
    await openModeSelect();
    server.logOut();
    act(() => {
      window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
    });
    await screen.findByRole('button', { name: strings.logIn });
  });

  it('checks the session again on navigation', async () => {
    await openModeSelect();
    server.logOut();
    act(() => {
      window.history.pushState(null, '', '/leaderboard');
      window.dispatchEvent(new PopStateEvent('popstate'));
    });
    await screen.findByRole('button', { name: strings.logIn });
    expect(address()).toBe('/login?next=%2Fleaderboard');
  });
});

describe('server unreachable', () => {
  it('offers a retry on a protected page', async () => {
    server.logIn();
    server.down = true;
    open('/');
    await screen.findByText(strings.requestFailed);

    server.down = false;
    submit(strings.retry);
    await heading('Dana');
  });

  it.each(['network error', 'proxy error'])('keeps the Login input on a %s', async (kind) => {
    await openLogin();
    if (kind === 'network error') server.down = true;
    else server.answer('POST /api/auth/login', 502, 'Bad Gateway');
    logIn();
    await screen.findByText(strings.requestFailed);
    expect(field(strings.email).value).toBe('dana@example.com');
    expect(field(strings.password).value).toBe('tinsel-reindeer-42');

    server.down = false;
    server.answers.clear();
    submit(strings.retry);
    await heading('Dana');
  });

  it('keeps the Registration input and retries', async () => {
    await openRegister();
    server.down = true;
    fillRegistration();
    submit(strings.register);
    await screen.findByText(strings.requestFailed);
    expect(field(strings.displayName).value).toBe('Dana');

    server.down = false;
    submit(strings.retry);
    await heading('Dana');
  });

  it('keeps Mode Select when Log out fails, and retries', async () => {
    server.logIn();
    open('/');
    await heading('Dana');
    server.down = true;
    submit(strings.logOut);
    await screen.findByText(strings.requestFailed);

    server.down = false;
    submit(strings.retry);
    await screen.findByRole('button', { name: strings.logIn });
  });
});

describe('late answers', () => {
  it('ignores a session check that answers after the login', async () => {
    const release = server.hold('GET /api/auth/me');
    open('/login');
    // The page appears only after the first check, so hold the one made on navigation.
    release();
    await screen.findByRole('button', { name: strings.logIn });
    const late = server.hold('GET /api/auth/me');
    act(() => {
      window.history.pushState(null, '', '/login?again=1');
      window.dispatchEvent(new PopStateEvent('popstate'));
    });
    logIn();
    await heading('Dana');
    server.held.delete('GET /api/auth/me');
    await act(async () => late());
    expect(screen.getByRole('heading', { name: 'Dana' })).toBeDefined();
  });

  it('ignores a "taken" answer for a name that has changed since', async () => {
    server.takenNames.add('dana');
    await openRegister();
    const release = server.hold('GET /api/auth/display-name-availability');
    type(strings.displayName, 'Dana');
    fireEvent.blur(field(strings.displayName));
    type(strings.displayName, 'Dane');
    await act(async () => release());
    expect(screen.queryByText('That name is taken.')).toBeNull();
  });
});

describe('page details', () => {
  it('keeps Mode Select when a check made on navigation fails', async () => {
    server.logIn();
    open('/');
    await heading('Dana');
    server.down = true;
    await act(async () => {
      window.history.pushState(null, '', '/leaderboard');
      window.dispatchEvent(new PopStateEvent('popstate'));
    });
    expect(screen.getByRole('heading', { name: 'Dana' })).toBeDefined();
  });

  it('keeps the Login input when the page is restored', async () => {
    await openLogin();
    type(strings.email, 'dana@example.com');
    await act(async () => {
      window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
    });
    expect(field(strings.email).value).toBe('dana@example.com');
  });

  it('opens at an address that starts with two slashes', async () => {
    window.history.replaceState(null, '', `${window.location.origin}//[`);
    render(<App />);
    await screen.findByRole('button', { name: strings.logIn });
  });

  it('checks the email when its Login field loses focus', async () => {
    await openLogin();
    type(strings.email, 'dana');
    fireEvent.blur(field(strings.email));
    expect(screen.getByText('Enter a valid email address.')).toBeDefined();
  });

  it('focuses Email after a failed login and the heading on Mode Select', async () => {
    server.answer('POST /api/auth/login', 401, { error: 'bad_credentials' });
    await openLogin();
    field(strings.password).focus();
    logIn();
    await waitFor(() => expect(document.activeElement).toBe(field(strings.email)));
    server.answers.clear();
    logIn();
    const title = await heading('Dana');
    await waitFor(() => expect(document.activeElement).toBe(title));
  });

  it('does not take focus from a field when a button is pressed', async () => {
    await openRegister();
    expect(fireEvent.mouseDown(button(strings.register))).toBe(false);
  });

  it('keeps the asked page on the way back to Login and leaves a modified click alone', async () => {
    await openLogin('/leaderboard');
    fireEvent.click(screen.getByRole('link', { name: strings.register }));
    await screen.findByLabelText(strings.displayName);
    const back = screen.getByRole('link', { name: strings.logIn });
    expect(back.getAttribute('href')).toBe('/login?next=%2Fleaderboard');
    const before = address();
    fireEvent.click(back, { ctrlKey: true });
    fireEvent.click(back, { altKey: true });
    expect(address()).toBe(before);
  });
});
