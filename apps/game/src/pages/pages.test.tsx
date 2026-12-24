import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ADMIN_CONTACT, LEGAL_VERSION } from '@holiday-invaders/shared';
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
  fireEvent.click(field(strings.confirmAge));
  fireEvent.click(field(strings.acceptTerms));
}

function logOut() {
  submit(strings.account);
  submit(strings.logOut);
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
  it('ends on Mode Select with the Display Name and Account', async () => {
    await openRegister();
    fillRegistration();
    submit(strings.register);
    expect(button(`${strings.register}${strings.busy}`).disabled).toBe(true);

    await heading('Dana');
    expect(button(strings.account)).toBeDefined();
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

const AGE_ERROR = 'Confirm that you are 16 or older.';
const TERMS_ERROR = 'Accept the Terms of Use and Privacy Notice to register.';

const describedText = (element: HTMLElement) =>
  document.getElementById(element.getAttribute('aria-describedby')!)!.textContent;

function expectLegalLinks() {
  for (const [name, path] of [
    [strings.privacyNotice, '/privacy'],
    [strings.termsOfUse, '/terms'],
  ]) {
    const link = screen.getByRole('link', { name });
    expect(link.getAttribute('href')).toBe(path);
    expect(link.getAttribute('target')).toBe('_blank');
  }
}

describe('consent', () => {
  it('keeps the boxes ticked while the form is being sent', async () => {
    await openRegister();
    const release = server.hold('POST /api/auth/register');
    fillRegistration();
    submit(strings.register);
    for (const label of [strings.confirmAge, strings.acceptTerms]) {
      fireEvent.click(field(label));
      expect(field(label).checked).toBe(true);
    }
    release();
    await heading('Dana');
  });

  it('moves the focus to a box that is clicked', async () => {
    await openRegister();
    field(strings.password).focus();
    fireEvent.click(field(strings.confirmAge));
    expect(document.activeElement).toBe(field(strings.confirmAge));
  });

  it('has both boxes unchecked, and sends true for each once ticked', async () => {
    await openRegister();
    expect(field(strings.confirmAge).checked).toBe(false);
    expect(field(strings.acceptTerms).checked).toBe(false);
    fillRegistration();
    submit(strings.register);
    await heading('Dana');
    expect(server.bodies.get('POST /api/auth/register')).toMatchObject({
      confirmAge: true,
      acceptTerms: true,
    });
  });

  it.each([
    ['the age', [strings.acceptTerms], [[strings.confirmAge, AGE_ERROR]]],
    ['the Terms', [strings.confirmAge], [[strings.acceptTerms, TERMS_ERROR]]],
    [
      'both',
      [],
      [
        [strings.confirmAge, AGE_ERROR],
        [strings.acceptTerms, TERMS_ERROR],
      ],
    ],
  ])('marks the boxes when %s is missing', async (_missing, ticked, errors) => {
    await openRegister();
    type(strings.email, 'dana@example.com');
    type(strings.password, 'tinsel-reindeer-42');
    type(strings.displayName, 'Dana');
    for (const label of ticked) fireEvent.click(field(label));
    submit(strings.register);

    await waitFor(() => expect(document.activeElement).toBe(field(errors[0]![0]!)));
    for (const [label, message] of errors) {
      expect(field(label!).getAttribute('aria-invalid')).toBe('true');
      expect(describedText(field(label!))).toBe(message);
    }
    expect(screen.getAllByRole('alert')).toHaveLength(errors.length);
    expect(server.calls).not.toContain('POST /api/auth/register');

    fireEvent.click(field(errors[0]![0]!));
    expect(field(errors[0]![0]!).getAttribute('aria-invalid')).toBeNull();
    expect(screen.queryByText(errors[0]![1]!)).toBeNull();
  });

  it('shows the field errors of the API on the boxes', async () => {
    server.answer('POST /api/auth/register', 400, {
      error: 'invalid_input',
      fields: { confirmAge: 'age_required', acceptTerms: 'terms_required' },
    });
    await openRegister();
    fillRegistration();
    submit(strings.register);
    await screen.findByText(AGE_ERROR);
    expect(screen.getByText(TERMS_ERROR)).toBeDefined();
    await waitFor(() => expect(document.activeElement).toBe(field(strings.confirmAge)));
  });

  it('does not take focus from a field when a box or a legal link is pressed', async () => {
    await openRegister();
    expect(fireEvent.mouseDown(screen.getByText(strings.confirmAge))).toBe(false);
    expect(fireEvent.mouseDown(screen.getByRole('link', { name: strings.termsOfUse }))).toBe(false);
  });

  it('offers the legal links in a new tab on Registration', async () => {
    await openRegister();
    expectLegalLinks();
  });

  it('offers the legal links in a new tab on Login', async () => {
    await openLogin();
    expectLegalLinks();
  });
});

describe('legal pages', () => {
  const pages = [
    ['/privacy', strings.privacyNotice],
    ['/terms', strings.termsOfUse],
  ];

  it.each(pages)('shows %s without a session, as a draft', async (path, name) => {
    open(path!);
    const title = await heading(name!);
    await waitFor(() => expect(document.activeElement).toBe(title));
    expect(screen.getByText(strings.legalDraftNote(LEGAL_VERSION))).toBeDefined();
    expect(address()).toBe(path);
  });

  it.each(pages)('shows %s with a session, without a redirect', async (path, name) => {
    server.logIn();
    open(path!);
    await heading(name!);
    await waitFor(() => expect(server.calls).toContain('GET /api/auth/me'));
    await act(async () => {});
    expect(address()).toBe(path);
    expect(screen.queryByRole('heading', { name: 'Dana' })).toBeNull();
  });

  it.each(pages)('shows %s when the API cannot be reached', (path, name) => {
    server.down = true;
    open(path!);
    expect(screen.getByRole('heading', { name })).toBeDefined();
  });

  it('lists what the Privacy Notice must say', async () => {
    open('/privacy');
    await heading(strings.privacyNotice);
    const text = document.body.textContent!;
    for (const part of [
      'email',
      'Display Name',
      'Google account identifier',
      'hash of your password',
      'age confirmation',
      'acceptance of the Terms',
      'Checkpoints and scores',
      'Run records',
      'rejected score submissions',
      'Moderation flags',
      'Admin audit log',
      'IP addresses',
      'Usage events',
      '90 days',
      'at most 24 hours',
      '24 months, pseudonymised',
      '24 months without activity',
      'deleted when the MVP ends',
      'Legal basis',
      ADMIN_CONTACT,
    ]) {
      expect(text).toContain(part);
    }
  });
});

describe('account menu', () => {
  async function openMenu() {
    server.logIn();
    open('/');
    await heading('Dana');
    button(strings.account).focus();
    // Enter and Space press a button: the browser turns both into a click.
    fireEvent.click(button(strings.account));
  }

  const menu = () => screen.queryByRole('group', { name: strings.account });

  it('is closed at first and says so', async () => {
    server.logIn();
    open('/');
    await heading('Dana');
    expect(button(strings.account).getAttribute('aria-expanded')).toBe('false');
    expect(menu()).toBeNull();
    expect(screen.queryByRole('button', { name: strings.logOut })).toBeNull();
  });

  it('shows the name, the contact, the legal links and Log out', async () => {
    await openMenu();
    expect(button(strings.account).getAttribute('aria-expanded')).toBe('true');
    expect(menu()!.id).toBe(button(strings.account).getAttribute('aria-controls'));
    expect(menu()!.textContent).toContain('Dana');
    expect(menu()!.textContent).toContain(strings.requestDataCopy);
    const mail = screen.getByRole('link', { name: ADMIN_CONTACT });
    expect(mail.getAttribute('href')).toBe(`mailto:${ADMIN_CONTACT}`);
    expectLegalLinks();
    expect(button(strings.logOut).disabled).toBe(false);
  });

  it('closes on Esc and focuses Account', async () => {
    await openMenu();
    screen.getByRole('link', { name: strings.termsOfUse }).focus();
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    expect(menu()).toBeNull();
    expect(document.activeElement).toBe(button(strings.account));
    expect(button(strings.account).getAttribute('aria-expanded')).toBe('false');
  });

  it('closes when Account is pressed again', async () => {
    await openMenu();
    fireEvent.click(button(strings.account));
    expect(menu()).toBeNull();
  });

  it('moves through its items with the arrow keys', async () => {
    await openMenu();
    const items = [
      screen.getByRole('link', { name: ADMIN_CONTACT }),
      screen.getByRole('link', { name: strings.privacyNotice }),
      screen.getByRole('link', { name: strings.termsOfUse }),
      button(strings.logOut),
    ];
    items[0]!.focus();
    for (const item of [...items.slice(1), items[0]!]) {
      fireEvent.keyDown(document.activeElement!, { key: 'ArrowDown' });
      expect(document.activeElement).toBe(item);
    }
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowUp' });
    expect(document.activeElement).toBe(button(strings.logOut));
  });

  it('disables Log out while it runs and shows a failure inside the menu', async () => {
    await openMenu();
    server.answer('POST /api/auth/logout', 500, { error: 'internal' });
    const release = server.hold('POST /api/auth/logout');
    submit(strings.logOut);
    expect(button(strings.logOut).disabled).toBe(true);
    // Closed while the request runs: the failure still has to be seen.
    fireEvent.keyDown(window, { key: 'Escape' });
    await act(async () => release());
    expect(menu()!.contains(await screen.findByRole('alert'))).toBe(true);
    expect(button(strings.logOut).disabled).toBe(false);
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
    '/privacy',
    '/terms',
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
    logOut();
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
    logOut();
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
    logOut();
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
