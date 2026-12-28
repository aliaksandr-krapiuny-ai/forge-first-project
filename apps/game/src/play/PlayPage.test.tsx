import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { strings } from '../strings.ts';
import { PlayPage } from './PlayPage.tsx';
import { cleanName, PLAYER_KEY } from './results.ts';
import { BANNER_SECONDS, HERO_Y, STEP, WIDTH } from './rules.ts';
import { createTiming, planSteps } from './timing.ts';

const text = strings.play;
let frames: FrameRequestCallback[] = [];
let now = 0;

/** Runs the frame loop, at 60 frames a second. */
function play(seconds: number) {
  for (let i = 0; i < Math.round(seconds * 60); i++) {
    now += 1000 / 60;
    act(() => frames.splice(0).forEach((callback) => callback(now)));
  }
}

const state = () => window.__holidayInvaders!.read();
const key = (code: string, repeat = false) =>
  act(() => void fireEvent.keyDown(document.activeElement ?? document.body, { code, repeat }));
const release = (code: string) =>
  fireEvent.keyUp(document.activeElement ?? document.body, { code });
const button = (name: string) => screen.getByRole('button', { name });
const paused = () => screen.queryByRole('dialog', { name: text.paused });
const over = () => screen.queryByRole('dialog', { name: text.gameOver });

function setViewport(width: number, height: number) {
  Object.assign(window, { innerWidth: width, innerHeight: height });
}

/** Menu, then a Run past the first interstitial. */
function startRun(level?: string) {
  window.sessionStorage.setItem(PLAYER_KEY, '{"name":"Ann"}');
  render(<PlayPage />);
  if (level !== undefined) {
    fireEvent.change(screen.getByLabelText(text.startLevel), { target: { value: level } });
  }
  fireEvent.click(button(text.startChristmas));
  play(BANNER_SECONDS + 0.1);
}

beforeEach(() => {
  frames = [];
  now = 0;
  setViewport(1280, 720);
  window.matchMedia = vi.fn(() => ({ matches: false })) as unknown as typeof window.matchMedia;
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => frames.push(callback));
  vi.stubGlobal('cancelAnimationFrame', () => (frames = []));
  // jsdom has no canvas.
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  window.sessionStorage.clear();
});

describe('entry', () => {
  it('takes a nickname without its surrounding spaces and keeps it for the tab', () => {
    render(<PlayPage />);
    const field = screen.getByLabelText(text.nickname);
    expect(document.activeElement).toBe(field);
    expect(button(strings.continue)).toHaveProperty('disabled', true);
    fireEvent.change(field, { target: { value: '   ' } });
    expect(button(strings.continue)).toHaveProperty('disabled', true);
    fireEvent.change(field, { target: { value: '  Ann  ' } });
    fireEvent.click(button(strings.continue));
    expect(screen.getByText('Ann')).toBeTruthy();
    expect(window.sessionStorage.getItem(PLAYER_KEY)).toBe('{"name":"Ann"}');
    expect(document.activeElement).toBe(button(text.startChristmas));
    fireEvent.click(button(text.change));
    expect(screen.getByLabelText(text.nickname)).toHaveProperty('value', 'Ann');
  });

  it('trims a nickname before cutting it to 16 characters', () => {
    expect(cleanName('  abcdefghijklmnopqrst  ')).toBe('abcdefghijklmnop');
    render(<PlayPage />);
    const field = screen.getByLabelText(text.nickname);
    expect(field.getAttribute('maxlength')).toBeNull();
    fireEvent.change(field, { target: { value: '    abcdefghijklmnopqrst' } });
    fireEvent.click(button(strings.continue));
    expect(screen.getByText('abcdefghijklmnop')).toBeTruthy();
  });

  it('cancels a held Enter or Space on both forms, but not spaces typed in the field', () => {
    window.sessionStorage.setItem(PLAYER_KEY, '{"name":"Ann"}');
    render(<PlayPage />);
    // `false`: cancelled, so the browser presses and submits nothing.
    const held = (target: Element, name: string) =>
      fireEvent.keyDown(target, { key: name, repeat: true });
    const start = button(text.startChristmas);
    expect(held(start, 'Enter')).toBe(false);
    expect(held(start, ' ')).toBe(false);
    expect(fireEvent.keyDown(start, { key: ' ' })).toBe(true);
    fireEvent.click(button(text.change));
    const field = screen.getByLabelText(text.nickname);
    expect(held(field, 'Enter')).toBe(false);
    expect(held(field, ' ')).toBe(true);
    expect(held(button(strings.continue), ' ')).toBe(false);
  });

  it('works when storage is blocked', () => {
    const blocked = () => {
      throw new DOMException('blocked', 'SecurityError');
    };
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(blocked);
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(blocked);
    render(<PlayPage />);
    fireEvent.change(screen.getByLabelText(text.nickname), { target: { value: 'Ann' } });
    fireEvent.click(button(strings.continue));
    fireEvent.click(button(text.startChristmas));
    expect(screen.getByLabelText(text.gameArea)).toBeTruthy();
  });
});

describe('temporary menu', () => {
  it('starts a Run at the chosen Level with 3 Lives and Score 0', () => {
    startRun('7');
    expect(state()).toMatchObject({ level: 7, lives: 3, score: 0 });
    expect(screen.getByText(text.christmas)).toBeTruthy();
    expect(screen.getByLabelText(text.gameArea)).toBeTruthy();
  });

  it.each([
    ['', 1],
    ['0', 1],
    ['99', 30],
    ['abc', 1],
  ])('takes the Level "%s" as %i', (typed, level) => {
    startRun(typed);
    expect(state().level).toBe(level);
  });

  it('has quick picks', () => {
    window.sessionStorage.setItem(PLAYER_KEY, '{"name":"Ann"}');
    render(<PlayPage />);
    fireEvent.click(button(text.quickLevel(20)));
    expect(button(text.quickLevel(20)).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByLabelText(text.startLevel)).toHaveProperty('value', '20');
  });
});

describe('a Run', () => {
  it('shows the interstitial first, with the rules frozen', () => {
    window.sessionStorage.setItem(PLAYER_KEY, '{"name":"Ann"}');
    render(<PlayPage />);
    fireEvent.click(button(text.startChristmas));
    key('ArrowLeft');
    play(1);
    expect(screen.getByText(text.levelTitle(1))).toBeTruthy();
    expect(state().heroX).toBe(WIDTH / 2);
    play(1.1);
    expect(screen.queryByText(text.levelTitle(1))).toBeNull();
    expect(state().heroX).toBeLessThan(WIDTH / 2);
  });

  it('applies a tap shorter than a frame', () => {
    startRun();
    key('ArrowRight');
    release('ArrowRight');
    key('Space');
    release('Space');
    play(1 / 60);
    expect(state().heroX).toBeGreaterThan(WIDTH / 2);
    expect(state().shots).toBe(1);
  });

  it('goes to the next Level with the interstitial', () => {
    startRun();
    window.__holidayInvaders!.clearLevel();
    play(0.1);
    expect(screen.getByText(text.levelTitle(2))).toBeTruthy();
    expect(state()).toMatchObject({ level: 2, lives: 3 });
  });

  it('ends after Level 30', () => {
    startRun('30');
    window.__holidayInvaders!.clearLevel();
    play(0.1);
    expect(screen.getByRole('dialog', { name: text.moreLevels })).toBeTruthy();
    expect(document.activeElement).toBe(button(strings.retry));
  });
});

describe('keys and timing', () => {
  it.each([
    ['KeyA', -1],
    ['KeyD', 1],
  ])('moves the Hero with %s', (code, direction) => {
    startRun();
    key(code);
    play(0.2);
    expect(Math.sign(state().heroX - WIDTH / 2)).toBe(direction);
  });

  it('does not log a key pressed during the interstitial', () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    window.history.replaceState(null, '', '/play?timing=1');
    window.sessionStorage.setItem(PLAYER_KEY, '{"name":"Ann"}');
    render(<PlayPage />);
    fireEvent.click(button(text.startChristmas));
    key('ArrowLeft');
    play(BANNER_SECONDS + 0.1);
    key('ArrowRight');
    play(0.1);
    window.history.replaceState(null, '', '/');
    const lines = log.mock.calls.flat().join('\n');
    expect(lines).not.toContain('ArrowLeft');
    expect(lines).toContain('ArrowRight');
  });

  it('keeps the focus on the panel button when the playfield is clicked', () => {
    startRun();
    key('KeyP');
    expect(fireEvent.mouseDown(screen.getByRole('img', { name: text.gameArea }))).toBe(false);
    expect(fireEvent.mouseDown(paused()!)).toBe(false);
  });
});

describe('pause', () => {
  it('comes by itself when the tab is hidden', () => {
    startRun();
    vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
    act(() => void document.dispatchEvent(new Event('visibilitychange')));
    expect(screen.getByText(text.awayHint)).toBeTruthy();
  });

  it.each(['KeyP', 'Escape'])('stops everything on %s until resumed', (code) => {
    startRun();
    key('ArrowLeft');
    play(0.1);
    key(code);
    expect(paused()).not.toBeNull();
    expect(screen.getByText(text.resumeHint)).toBeTruthy();
    expect(document.activeElement).toBe(button(text.resume));
    const before = state();
    play(3);
    expect(state()).toEqual(before);
    key(code);
    expect(paused()).toBeNull();
    // The held arrow was released by the pause.
    play(0.1);
    expect(state().heroX).toBe(before.heroX);
  });

  it('comes by itself when the tab loses the focus', () => {
    startRun();
    act(() => void window.dispatchEvent(new Event('blur')));
    expect(screen.getByText(text.awayHint)).toBeTruthy();
    fireEvent.click(button(text.resume));
    expect(paused()).toBeNull();
  });

  it('comes by itself in a small window, and the Run is intact when it grows again', () => {
    startRun('4');
    const before = state();
    setViewport(1279, 720);
    play(1);
    expect(screen.getByText(text.awayHint)).toBeTruthy();
    button(text.resume).blur();
    setViewport(1280, 720);
    play(1);
    expect(document.activeElement).toBe(button(text.resume));
    expect(state()).toEqual(before);
  });

  it('keeps a held Space from pressing Resume', () => {
    startRun();
    key('Space');
    key('KeyP');
    // The browser presses a button only when these are not cancelled.
    expect(fireEvent.keyDown(button(text.resume), { code: 'Space', repeat: true })).toBe(false);
    expect(release('Space')).toBe(false);
    expect(paused()).not.toBeNull();
    expect(fireEvent.keyDown(button(text.resume), { code: 'Space' })).toBe(true);
    expect(release('Space')).toBe(true);
  });
});

describe('Game Over', () => {
  const lose = () => {
    window.__holidayInvaders!.gameOver();
    play(0.1);
  };

  it('shows the cause and the Score; Retry starts afresh and a held key cannot press it', () => {
    startRun('3');
    key('Space');
    lose();
    expect(over()).not.toBeNull();
    expect(screen.getByText(text.causes.lives)).toBeTruthy();
    expect(screen.getByText(text.runScore)).toBeTruthy();
    const retry = button(strings.retry);
    expect(document.activeElement).toBe(retry);
    expect(fireEvent.keyDown(retry, { code: 'Space', repeat: true })).toBe(false);
    expect(fireEvent.keyDown(retry, { code: 'Enter', repeat: true })).toBe(false);
    expect(release('Space')).toBe(false);
    fireEvent.click(retry);
    expect(over()).toBeNull();
    expect(state()).toMatchObject({ level: 3, lives: 3, score: 0, cause: undefined });
  });

  it('takes no key while the notice hides the page', () => {
    startRun();
    lose();
    setViewport(1279, 720);
    key('Escape');
    setViewport(1280, 720);
    play(0.1);
    expect(over()).not.toBeNull();
  });

  it('says when the invaders landed', () => {
    // The source always picks the first column, whose shots never reach the middle.
    vi.spyOn(Math, 'random').mockReturnValue(0);
    startRun('30');
    for (let i = 0; i < 120 && !state().cause; i++) play(1);
    expect(screen.getByText(text.causes.invaded)).toBeTruthy();
    expect(state()).toMatchObject({ cause: 'invaded', lives: 3 });
  });

  it.each([
    ['the Menu button', () => fireEvent.click(button(text.menu))],
    ['Esc', () => key('Escape')],
  ])('goes back to the menu with %s', (_, leave) => {
    startRun('5');
    lose();
    leave();
    expect(screen.getByLabelText(text.startLevel)).toHaveProperty('value', '5');
    expect(window.__holidayInvaders).toBeUndefined();
  });
});

describe('timing', () => {
  it('runs one step a frame at 60 Hz, also when frames come a little early or late', () => {
    let pending = 0;
    for (const ms of [16.6, 16.8, 16.5, 16.7, 16.9, 16.4]) {
      const plan = planSteps(pending, ms / 1000, false);
      expect(plan.steps).toBe(1);
      pending = plan.pending;
    }
  });

  it('runs a step for a new key press on a frame with none due', () => {
    expect(planSteps(0, STEP / 2, false).steps).toBe(0);
    const plan = planSteps(0, STEP / 2, true);
    expect(plan.steps).toBe(1);
    expect(plan.pending).toBeCloseTo(-STEP / 2);
    // Already ahead of the clock: no further step.
    expect(planSteps(plan.pending, STEP / 4, true).steps).toBe(0);
  });

  it('does not catch up a long gap', () => {
    expect(planSteps(0, 5, false).steps).toBe(Math.floor(0.1 / STEP));
  });

  it('logs only with ?timing=1', () => {
    const log = vi.fn();
    const off = createTiming('', log);
    off.press('Space', 0);
    off.frame(10, true);
    expect(log).not.toHaveBeenCalled();
    const on = createTiming('?timing=1', log);
    on.press('Space', 4);
    for (let i = 0; i <= 61; i++) on.frame(10 + i * (1000 / 60), i === 0);
    expect(log.mock.calls.flat()).toEqual(['[timing] Space: 6.0 ms, frame 1', '[timing] 60.0 FPS']);
  });
});
