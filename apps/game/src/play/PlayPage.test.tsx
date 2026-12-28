import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { strings } from '../strings.ts';
import { fakeAudio } from './audio/fakeAudio.ts';
import { AUDIO_KEY, loadSettings } from './audio/settings.ts';
import { christmasTune, defenderTune, valentineTune } from './audio/sounds.ts';
import { PlayPage } from './PlayPage.tsx';
import { cleanName, PLAYER_KEY } from './results.ts';
import { createTabRunService, resetSaves, RETRY_MS, RUNS_KEY } from './saves.ts';
import { resetSeen, SEEN_KEY } from './seen.ts';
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

/** A touch device gets the notice instead of the page. */
function setHandheld(handheld: boolean) {
  window.matchMedia = vi.fn((query: string) => ({
    matches: handheld && query.includes('coarse'),
  })) as unknown as typeof window.matchMedia;
}

/** Closes "How to play", when the holiday still shows it. */
function dismissHowTo() {
  const start = screen.queryByRole('button', { name: text.howTo.start });
  if (start) fireEvent.click(start);
}

/** From the menu into a Run. */
function begin(label: string = text.startChristmas) {
  fireEvent.click(button(label));
  dismissHowTo();
}

/** The countdown after a resume. */
const countDown = () => play(3.05);

/** Lets the answer to a submission arrive. */
const settle = () => act(async () => {});

/** Menu, then a Run past the first interstitial. */
function startRun(level?: string) {
  window.sessionStorage.setItem(PLAYER_KEY, '{"name":"Ann"}');
  render(<PlayPage />);
  if (level !== undefined) {
    fireEvent.change(screen.getByLabelText(text.startLevel), { target: { value: level } });
  }
  begin();
  play(BANNER_SECONDS + 0.1);
}

beforeEach(() => {
  resetSaves();
  resetSeen();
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
  vi.useRealTimers();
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
    begin();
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
    begin();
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

describe('bonus and Boss Levels', () => {
  const bar = () => screen.queryByRole('meter', { name: text.bossHealth });
  /** A new interstitial over: the next Level is being played. */
  const banner = () => play(BANNER_SECONDS + 0.1);

  it('shows the bonus time first in the chip row, and says the hint before the Level', () => {
    window.sessionStorage.setItem(PLAYER_KEY, '{"name":"Ann"}');
    render(<PlayPage />);
    fireEvent.change(screen.getByLabelText(text.startLevel), { target: { value: '5' } });
    begin();
    play(0.1);
    expect(screen.getByText(text.bonusHint)).toBeTruthy();
    expect(screen.queryByText(text.timeUp)).toBeNull();
    banner();
    expect(screen.queryByText(text.bonusHint)).toBeNull();
    window.__holidayInvaders!.placeDrop('rapid');
    play(0.1);
    const chips = [...document.querySelectorAll('.play-chip')].map((chip) => chip.textContent);
    expect(chips).toEqual([text.bonusTime(15), 'Rapid fire 8 s']);
    play(1);
    expect(screen.getByText(text.bonusTime(14))).toBeTruthy();
    key('KeyP');
    play(3);
    expect(screen.getByText(text.bonusTime(14))).toBeTruthy();
  });

  it('says the time is up, with no bonus, and the chip is gone', () => {
    startRun('5');
    window.__holidayInvaders!.expireBonus();
    play(0.1);
    expect(state()).toMatchObject({ level: 6, score: 0, bonusTime: 0 });
    expect(screen.getByText(text.timeUp)).toBeTruthy();
    expect(screen.queryByText(/Bonus time/)).toBeNull();
  });

  it('says the bonus for a cleared bonus Level', () => {
    startRun('15');
    window.__holidayInvaders!.clearLevel();
    play(0.1);
    expect(state()).toMatchObject({ level: 16, score: 1000 });
    expect(screen.getByText('Bonus level cleared +1,000')).toBeTruthy();
    banner();
    expect(screen.queryByText('Bonus level cleared +1,000')).toBeNull();
  });

  it('announces the Boss after the Level before it', () => {
    startRun('9');
    window.__holidayInvaders!.clearLevel();
    play(0.1);
    expect(screen.getByText(text.bossIncoming)).toBeTruthy();
  });

  it('shows the Boss health, and the Boss bonus when it is destroyed', () => {
    startRun('10');
    const meter = bar()!;
    expect(meter.getAttribute('aria-valuenow')).toBe('35');
    expect(meter.getAttribute('aria-valuemax')).toBe('35');
    // A shot that does not destroy the Boss shortens the bar.
    window.__holidayInvaders!.hitBoss();
    play(0.1);
    expect(meter.getAttribute('aria-valuenow')).toBe('34');
    expect((meter.firstElementChild as HTMLElement).style.width).not.toBe('100%');
    window.__holidayInvaders!.defeatBoss();
    play(0.1);
    expect(state()).toMatchObject({ level: 11, score: 2000, boss: null });
    expect(screen.getByText('Boss bonus +2,000')).toBeTruthy();
    expect(screen.getByText(text.shouts.christmas)).toBeTruthy();
    expect(bar()).toBeNull();
  });

  it('completes the Run on the Level 30 Boss, with the Run Score and no bar', () => {
    startRun('30');
    window.__holidayInvaders!.defeatBoss();
    play(0.1);
    expect(screen.getByRole('dialog', { name: text.moreLevels })).toBeTruthy();
    // The Run Score, and the result in the table.
    expect(within(screen.getByRole('dialog')).getAllByText('6,000')[0]).toBeTruthy();
    expect(bar()).toBeNull();
    expect(screen.queryByText(text.shouts.christmas)).toBeNull();
    fireEvent.click(button(strings.retry));
    play(0.1);
    expect(state()).toMatchObject({ level: 30, score: 0, boss: { hp: 65, maxHp: 65 } });
  });
});

describe('Power-ups and Bonus Target', () => {
  const chip = (value: string) => screen.queryByText(value);
  const drop = (kind: 'rapid' | 'shield' | 'strong') => {
    window.__holidayInvaders!.placeDrop(kind);
    play(0.1);
  };

  it('counts a chip down in whole seconds, stands still in a pause and hides it at 0', () => {
    startRun();
    expect(document.querySelector('.play-chip')).toBeNull();
    drop('rapid');
    expect(chip('Rapid fire 8 s')).toBeTruthy();
    play(1);
    expect(chip('Rapid fire 7 s')).toBeTruthy();
    key('KeyP');
    play(3);
    key('KeyP');
    countDown();
    expect(chip('Rapid fire 7 s')).toBeTruthy();
    play(7);
    expect(document.querySelector('.play-chip')).toBeNull();
  });

  it('shouts for the strong weapon and names it, for about 2 s', () => {
    startRun();
    drop('strong');
    expect(screen.getByText(text.shouts.christmas)).toBeTruthy();
    expect(screen.getByText(text.strongHint('Snow Comet'))).toBeTruthy();
    expect(chip('Snow Comet 7 s')).toBeTruthy();
    expect(document.querySelector('.play-chip-strong')).not.toBeNull();
    play(2);
    expect(screen.queryByText(text.shouts.christmas)).toBeNull();
  });

  it('adds 300 to the Score in the HUD for the Bonus Target', () => {
    startRun();
    window.__holidayInvaders!.placeBonus();
    play(0.1);
    expect(state().score).toBe(300);
    expect(screen.getByText(`${text.level} 1 · ${text.score} 300`)).toBeTruthy();
  });

  it('starts a Retry with no chip and no shout', () => {
    startRun();
    drop('strong');
    window.__holidayInvaders!.gameOver();
    play(0.1);
    expect(document.querySelector('.play-chip')).toBeNull();
    expect(screen.queryByText(text.shouts.christmas)).toBeNull();
    fireEvent.click(button(strings.retry));
    play(0.1);
    expect(document.querySelector('.play-chip')).toBeNull();
    expect(screen.queryByText(text.shouts.christmas)).toBeNull();
  });
});

describe('effects in a Run', () => {
  /** A canvas that only remembers what was written and how far the field was moved. */
  function record(calm: boolean) {
    window.matchMedia = vi.fn((query: string) => ({
      matches: calm && query.includes('reduced-motion'),
    })) as unknown as typeof window.matchMedia;
    const written: string[] = [];
    const moves: number[] = [];
    const gradient = { addColorStop: () => {} };
    const ctx = new Proxy({} as Record<string, unknown>, {
      get: (target, name: string) =>
        name in target
          ? target[name]
          : (...args: unknown[]) => {
              if (name === 'fillText') written.push(args[0] as string);
              if (name === 'translate') moves.push(Math.abs(args[0] as number));
              return gradient;
            },
    });
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctx as never);
    return { written, moves };
  }

  it.each([
    [false, 4],
    [true, 1],
  ])('writes the labels and shakes; reduced motion %s moves at most %i', (calm, reach) => {
    const { written, moves } = record(calm);
    vi.spyOn(Math, 'random').mockReturnValue(0.999);
    startRun();
    window.__holidayInvaders!.placeBonus();
    play(0.1);
    expect(written).toContain('+300');
    moves.length = 0;
    window.__holidayInvaders!.gameOver();
    play(0.1);
    // The skins translate by whole places; the shake is the only small move.
    const shaken = moves.filter((move) => move > 0 && move <= 4);
    expect(Math.max(...shaken)).toBeGreaterThan(reach / 2);
    expect(Math.max(...shaken)).toBeLessThanOrEqual(reach);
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
    begin();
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
    countDown();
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

  it('comes by itself under the device notice, and the Run is intact when it goes', () => {
    startRun('4');
    const before = state();
    setHandheld(true);
    play(1);
    expect(screen.getByText(text.awayHint)).toBeTruthy();
    button(text.resume).blur();
    setHandheld(false);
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
    setHandheld(true);
    key('Escape');
    setHandheld(false);
    play(0.1);
    expect(over()).not.toBeNull();
  });

  it('says when the invaders landed', () => {
    // The source always picks the first column, whose shots never reach the middle.
    vi.spyOn(Math, 'random').mockReturnValue(0);
    // A Level with no diver, which would cost a Life first.
    startRun('11');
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

describe('holidays', () => {
  const radio = (name: string) => screen.getByRole('radio', { name });

  const menu = () => {
    window.sessionStorage.setItem(PLAYER_KEY, '{"name":"Ann"}');
    render(<PlayPage />);
  };

  it('offers the three, with Christmas chosen', () => {
    menu();
    expect(screen.getByRole('group', { name: text.holiday })).toBeTruthy();
    expect(screen.getAllByRole('radio')).toHaveLength(3);
    expect(radio(text.christmas)).toHaveProperty('checked', true);
  });

  it.each([
    [text.valentine, text.startValentine],
    [text.defender, text.startDefender],
  ])('plays %s by the same rules', (name, start) => {
    menu();
    fireEvent.click(radio(name));
    begin(start);
    play(BANNER_SECONDS + 0.1);
    expect(screen.getByText(name)).toBeTruthy();
    expect(state()).toMatchObject({ level: 1, lives: 3, score: 0 });
    window.__holidayInvaders!.gameOver();
    play(0.1);
    fireEvent.click(button(text.menu));
    expect(radio(name)).toHaveProperty('checked', true);
  });
});

describe('sound', () => {
  let fake: ReturnType<typeof fakeAudio>;
  /** The frequency of every note and effect started, to tell which tune plays. */
  let heard: number[];

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    fake = fakeAudio();
    heard = [];
    const oscillator = fake.context.createOscillator;
    fake.context.createOscillator = () => {
      const made = oscillator();
      made.frequency.setValueAtTime = vi.fn((value: number) => void heard.push(value));
      return made;
    };
    vi.stubGlobal('AudioContext', function AudioContext() {
      return fake.make();
    });
  });
  afterEach(() => void vi.useRealTimers());

  /** A tune is playing exactly while its loop timer runs. */
  const music = () => vi.getTimerCount() === 1;
  const hide = (hidden: boolean) => {
    vi.spyOn(document, 'hidden', 'get').mockReturnValue(hidden);
    act(() => void document.dispatchEvent(new Event('visibilitychange')));
  };
  const first = (track: typeof christmasTune) => 440 * 2 ** ((track.melody[0]! - 69) / 12);
  const hud = (name: string) => screen.queryByRole('button', { name });

  it('starts on the first key press or click, not before', () => {
    render(<PlayPage />);
    expect(fake.make).not.toHaveBeenCalled();
    fireEvent.pointerUp(document.body);
    expect(fake.make).toHaveBeenCalledTimes(1);
    expect(music()).toBe(true);
    expect(heard).toContain(first(christmasTune));
  });

  it('leaves the letters typed into the fields alone', () => {
    render(<PlayPage />);
    const field = screen.getByLabelText(text.nickname);
    for (const code of ['KeyM', 'KeyS', 'KeyN']) expect(fireEvent.keyDown(field, { code })).toBe(true);
    expect(window.sessionStorage.getItem(AUDIO_KEY)).toBeNull();
    fireEvent.change(field, { target: { value: 'msn' } });
    fireEvent.click(button(strings.continue));
    fireEvent.keyDown(screen.getByLabelText(text.startLevel), { code: 'KeyM' });
    expect(window.sessionStorage.getItem(AUDIO_KEY)).toBeNull();
    expect(button(text.audio.soundOn)).toBeTruthy();
  });

  it.each([{ repeat: true }, { ctrlKey: true }, { altKey: true }, { metaKey: true }])(
    'ignores M with %o',
    (options) => {
      render(<PlayPage />);
      fireEvent.keyDown(document.body, { code: 'KeyM', ...options });
      expect(loadSettings().muted).toBe(false);
    },
  );

  it('toggles with the keys and the switches, and keeps the choice over a reload', () => {
    window.sessionStorage.setItem(PLAYER_KEY, '{"name":"Ann"}');
    const page = render(<PlayPage />);
    key('KeyS');
    expect(button(text.audio.effectsOff).getAttribute('data-off')).toBe('true');
    fireEvent.click(button(text.audio.musicOn));
    expect(button(text.audio.musicOff)).toBeTruthy();
    expect(music()).toBe(false);
    key('KeyM');
    expect(button(text.audio.muted)).toBeTruthy();
    page.unmount();
    render(<PlayPage />);
    expect(loadSettings()).toMatchObject({ muted: true, effects: false, music: false });
    expect(button(text.audio.muted)).toBeTruthy();
    expect(button(text.audio.effectsOff)).toBeTruthy();
    expect(button(text.audio.musicOff)).toBeTruthy();
  });

  it('plays the tune of the chosen holiday in the menu and in the Run', () => {
    window.sessionStorage.setItem(PLAYER_KEY, '{"name":"Ann"}');
    render(<PlayPage />);
    fireEvent.click(screen.getByRole('radio', { name: text.valentine }));
    fireEvent.pointerUp(document.body);
    expect(heard).toContain(first(valentineTune));
    heard.length = 0;
    fireEvent.click(screen.getByRole('radio', { name: text.defender }));
    expect(heard).toContain(first(defenderTune));
    begin(text.startDefender);
    play(0.1);
    expect(music()).toBe(true);
    // Paused and resumed in the Run, the tune starts again: still the holiday's own.
    key('KeyP');
    heard.length = 0;
    key('KeyP');
    countDown();
    expect(heard).toContain(first(defenderTune));
    expect(heard).not.toContain(first(christmasTune));
  });

  it('mutes all with M, says so in the HUD and restores the switches', () => {
    startRun();
    fireEvent.pointerUp(document.body);
    play(0.1);
    expect(music()).toBe(true);
    key('KeyM');
    expect(hud(text.audio.state.muted)!.getAttribute('data-off')).toBe('true');
    expect(music()).toBe(false);
    expect(fake.effects().gain.value).toBe(0);
    play(0.1);
    expect(music()).toBe(false);
    key('KeyM');
    expect(hud(text.audio.state.soundOn)!.getAttribute('data-off')).toBe('false');
    expect(music()).toBe(true);
    key('KeyS');
    expect(hud(text.audio.state.effectsOff)).not.toBeNull();
    key('KeyN');
    expect(hud(text.audio.state.soundOff)).not.toBeNull();
    key('KeyS');
    expect(hud(text.audio.state.musicOff)).not.toBeNull();
    const state = hud(text.audio.state.musicOff)!;
    expect(state.tabIndex).toBe(-1);
    fireEvent.click(state);
    expect(hud(text.audio.state.muted)).not.toBeNull();
    fireEvent.click(hud(text.audio.state.muted)!);
    expect(hud(text.audio.state.musicOff)).not.toBeNull();
  });

  it('sounds a cue for an event', () => {
    startRun();
    fireEvent.pointerUp(document.body);
    play(0.1);
    heard.length = 0;
    key('Space');
    play(1 / 60);
    expect(heard).toEqual([880]);
  });

  it('keeps the tune silent while paused or hidden, and restarts it on Resume', () => {
    startRun();
    key('KeyP');
    expect(music()).toBe(false);
    play(0.1);
    expect(music()).toBe(false);
    key('KeyP');
    countDown();
    expect(music()).toBe(true);
    hide(true);
    expect(music()).toBe(false);
    hide(false);
    expect(music()).toBe(false);
    fireEvent.click(button(text.resume));
    countDown();
    expect(music()).toBe(true);
  });

  it('stops the menu tune in a hidden tab or under the notice, and brings it back', () => {
    render(<PlayPage />);
    fireEvent.pointerUp(document.body);
    hide(true);
    expect(music()).toBe(false);
    hide(false);
    expect(music()).toBe(true);
    setHandheld(true);
    act(() => void window.dispatchEvent(new Event('resize')));
    expect(music()).toBe(false);
    key('KeyM');
    expect(loadSettings().muted).toBe(false);
    setHandheld(false);
    act(() => void window.dispatchEvent(new Event('resize')));
    expect(music()).toBe(true);
  });

  it('plays the game-over cue once, with the tune silent', () => {
    startRun();
    fireEvent.pointerUp(document.body);
    play(0.1);
    window.__holidayInvaders!.gameOver();
    heard.length = 0;
    play(2);
    // The first note of the jingle: MIDI 67.
    const jingle = 440 * 2 ** ((67 - 69) / 12);
    expect(heard.filter((value) => value === jingle)).toHaveLength(1);
    expect(music()).toBe(false);
    fireEvent.click(button(strings.retry));
    play(0.1);
    expect(music()).toBe(true);
  });

  it('speaks the shout for the strong weapon and a Level clear, and cuts it on pause', () => {
    const synth = { speak: vi.fn(), cancel: vi.fn() };
    vi.stubGlobal('speechSynthesis', synth);
    vi.stubGlobal('SpeechSynthesisUtterance', function Utterance(this: object, words: string) {
      Object.assign(this, { text: words });
    });
    startRun();
    fireEvent.pointerUp(document.body);
    window.__holidayInvaders!.placeDrop('strong');
    play(0.1);
    window.__holidayInvaders!.clearLevel();
    play(0.1);
    expect(synth.speak.mock.calls.map(([spoken]) => spoken.text)).toEqual([
      text.shouts.christmas,
      text.shouts.christmas,
    ]);
    // The hint belongs to the pickup, not to the Level clear.
    expect(screen.queryByText(text.strongHint('Snow Comet'))).toBeNull();
    synth.cancel.mockClear();
    key('KeyP');
    expect(synth.cancel).toHaveBeenCalled();
  });

  it.each([
    ['10', 1],
    ['30', 0],
  ])('speaks the shout for the Level %s Boss %i times', (level, times) => {
    const synth = { speak: vi.fn(), cancel: vi.fn() };
    vi.stubGlobal('speechSynthesis', synth);
    vi.stubGlobal('SpeechSynthesisUtterance', function Utterance() {});
    startRun(level);
    fireEvent.pointerUp(document.body);
    window.__holidayInvaders!.defeatBoss();
    play(0.1);
    expect(synth.speak).toHaveBeenCalledTimes(times);
  });

  it('clears the music timer and closes the context when the page goes', () => {
    const page = render(<PlayPage />);
    fireEvent.pointerUp(document.body);
    page.unmount();
    expect(vi.getTimerCount()).toBe(0);
    expect(fake.context.close).toHaveBeenCalled();
  });
});

/** A Run at Level 1 with "How to play" still open. */
function openRun() {
  window.sessionStorage.setItem(PLAYER_KEY, '{"name":"Ann"}');
  render(<PlayPage />);
  fireEvent.click(button(text.startChristmas));
}
const howTo = () => screen.queryByRole('dialog', { name: text.howTo.title });
const confirmPanel = () => screen.queryByRole('dialog', { name: text.quitQuestion });
const digit = () => document.querySelector('.play-countdown')?.textContent;
const endPanel = () => within(screen.getByRole('dialog'));
const announced = () => document.querySelector('.play-announce')!.textContent;
/** Ends the Run by Game Over, after `bonuses` hits of the Bonus Target. */
async function finish(bonuses = 0) {
  for (let i = 0; i < bonuses; i++) {
    window.__holidayInvaders!.placeBonus();
    play(0.1);
  }
  window.__holidayInvaders!.gameOver();
  play(0.1);
  await settle();
}
/** `true` when leaving the page would warn first. */
const warns = () => !window.dispatchEvent(new Event('beforeunload', { cancelable: true }));

describe('How to play', () => {
  it('comes before the first Run of a holiday, holds the Run and lists the keys', () => {
    openRun();
    const panel = within(howTo()!);
    for (const line of [...text.howTo.controls, ...text.howTo.powerUps('Snow Comet', 5)]) {
      expect(panel.getByText(line)).toBeTruthy();
    }
    expect(document.activeElement).toBe(button(text.howTo.start));
    play(5);
    expect(state().banner).toBe(BANNER_SECONDS);
    expect(screen.queryByText(text.levelTitle(1))).toBeNull();
    fireEvent.click(button(text.howTo.start));
    play(0.1);
    expect(screen.getByText(text.levelTitle(1))).toBeTruthy();
    expect(state().banner).toBeLessThan(BANNER_SECONDS);
  });

  it.each(['Enter', 'Space', 'Escape'])('is dismissed by %s, not by a held key', (code) => {
    openRun();
    key(code, true);
    expect(howTo()).not.toBeNull();
    key(code);
    expect(howTo()).toBeNull();
    expect(paused()).toBeNull();
  });

  it('is shown once for each holiday, and also with storage blocked', () => {
    openRun();
    dismissHowTo();
    expect(window.sessionStorage.getItem(SEEN_KEY)).toBe('["christmas"]');
    cleanup();
    openRun();
    expect(howTo()).toBeNull();
    cleanup();
    window.sessionStorage.setItem(PLAYER_KEY, '{"name":"Ann"}');
    render(<PlayPage />);
    fireEvent.click(screen.getByRole('radio', { name: text.valentine }));
    fireEvent.click(button(text.startValentine));
    expect(howTo()).not.toBeNull();
    cleanup();
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('blocked', 'QuotaExceededError');
    });
    window.sessionStorage.removeItem(SEEN_KEY);
    for (const shown of [true, false]) {
      render(<PlayPage />);
      fireEvent.click(screen.getByRole('radio', { name: text.defender }));
      fireEvent.click(button(text.startDefender));
      expect(howTo() !== null).toBe(shown);
      dismissHowTo();
      cleanup();
    }
  });

  it('keeps the tune silent until it is dismissed', () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    const fake = fakeAudio();
    vi.stubGlobal('AudioContext', function AudioContext() {
      return fake.make();
    });
    openRun();
    fireEvent.pointerUp(document.body);
    play(0.1);
    expect(vi.getTimerCount()).toBe(0);
    fireEvent.click(button(text.howTo.start));
    play(0.1);
    expect(vi.getTimerCount()).toBe(1);
  });
});

describe('countdown', () => {
  it('counts 3, 2, 1 after a resume, with everything frozen', () => {
    startRun();
    key('KeyP');
    const before = state();
    key('KeyP');
    expect(digit()).toBe('3');
    play(1.05);
    expect(digit()).toBe('2');
    play(1);
    expect(digit()).toBe('1');
    expect(state()).toEqual(before);
    play(1);
    expect(digit()).toBeUndefined();
  });

  it('ignores a tapped key, and takes one still held at its end', () => {
    startRun();
    key('KeyP');
    key('KeyP');
    key('ArrowLeft');
    release('ArrowLeft');
    key('Space');
    release('Space');
    countDown();
    expect(state()).toMatchObject({ heroX: WIDTH / 2, shots: 0 });
    key('KeyP');
    key('KeyP');
    key('ArrowRight');
    countDown();
    expect(state().heroX).toBeGreaterThan(WIDTH / 2);
  });

  it.each([
    ['KeyP', () => key('KeyP'), text.resumeHint],
    ['Escape', () => key('Escape'), text.resumeHint],
    ['a tab switch', () => act(() => void window.dispatchEvent(new Event('blur'))), text.awayHint],
  ])('is paused again by %s', (_, stop, hint) => {
    startRun();
    key('KeyP');
    key('KeyP');
    play(1.5);
    stop();
    expect(screen.getByText(hint)).toBeTruthy();
    play(5);
    expect(paused()).not.toBeNull();
    key('KeyP');
    expect(digit()).toBe('3');
  });
});

describe('volume', () => {
  it('has two sliders that keep their value for the tab', () => {
    startRun();
    key('KeyP');
    const music = screen.getByRole('slider', { name: text.audio.music });
    const effects = screen.getByRole('slider', { name: text.audio.soundEffects });
    expect([music, effects].map((s) => (s as HTMLInputElement).value)).toEqual(['70', '70']);
    expect(music.getAttribute('step')).toBe('5');
    fireEvent.change(music, { target: { value: '40' } });
    expect(screen.getByText('40%')).toBeTruthy();
    expect(loadSettings()).toMatchObject({ musicVolume: 40, effectsVolume: 70 });
    // Arrows are left to the slider, and the mouse may drag it.
    expect(fireEvent.keyDown(music, { code: 'ArrowRight' })).toBe(true);
    expect(fireEvent.mouseDown(music)).toBe(true);
    fireEvent.keyDown(music, { code: 'KeyM' });
    expect(loadSettings().muted).toBe(true);
    fireEvent.keyDown(music, { code: 'KeyP' });
    expect(digit()).toBe('3');
  });
});

describe('Quit', () => {
  const ask = () => {
    key('KeyP');
    fireEvent.click(button(text.quit));
  };

  it('asks first, and Cancel or Esc returns to the Pause overlay', () => {
    startRun();
    ask();
    expect(paused()).toBeNull();
    expect(document.activeElement).toBe(button(text.cancel));
    // A held key cannot press a button, and P does nothing here.
    expect(fireEvent.keyDown(button(text.quit), { code: 'Enter', repeat: true })).toBe(false);
    key('KeyP');
    expect(confirmPanel()).not.toBeNull();
    key('Escape');
    expect(paused()).not.toBeNull();
    expect(document.activeElement).toBe(button(text.quit));
    fireEvent.click(button(text.quit));
    fireEvent.click(button(text.cancel));
    expect(paused()).not.toBeNull();
    expect(state().cause).toBeUndefined();
  });

  it('ends the Run as "You quit" and submits it', async () => {
    startRun();
    window.__holidayInvaders!.placeBonus();
    play(0.1);
    ask();
    fireEvent.click(button(text.quit));
    await settle();
    expect(endPanel().getByText(text.causes.quit)).toBeTruthy();
    expect(screen.getByRole('dialog', { name: text.gameOver })).toBeTruthy();
    expect(endPanel().getByText(text.save.saved)).toBeTruthy();
    expect(document.activeElement).toBe(button(strings.retry));
    expect(createTabRunService().results('Ann')).toEqual([
      { player: 'Ann', holiday: 'christmas', level: 1, score: 300 },
    ]);
  });
});

describe('end screen and saving', () => {
  it('says "New Best!" only above the Best at the start of the Run, once saved', async () => {
    startRun();
    window.__holidayInvaders!.placeBonus();
    play(0.1);
    window.__holidayInvaders!.gameOver();
    play(0.1);
    // Not answered yet.
    expect(endPanel().getAllByText(text.save.saving)).toHaveLength(2);
    expect(screen.queryByText(text.newBest)).toBeNull();
    await settle();
    expect(endPanel().getByText(text.newBest)).toBeTruthy();
    expect(endPanel().getByText(text.levelReached)).toBeTruthy();
    expect(announced()).toContain(`${text.gameOver}. ${text.causes.lives}. Run Score 300.`);
    expect(announced()).toContain(`${text.save.saved} ${text.newBest}`);
    // An equal Score.
    fireEvent.click(button(strings.retry));
    await finish(1);
    expect(endPanel().queryByText(text.newBest)).toBeNull();
    expect(endPanel().getByRole('table', { name: text.results }).textContent).toContain(
      'Christmas1300',
    );
  });

  it('has no flag for a Score of 0', async () => {
    startRun();
    await finish();
    expect(endPanel().getByText(text.save.saved)).toBeTruthy();
    expect(screen.queryByText(text.newBest)).toBeNull();
  });

  it('retries a failed save, warns before leaving and goes on after Menu', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true);
    startRun();
    expect(warns()).toBe(false);
    online.mockReturnValue(false);
    await finish(1);
    expect(endPanel().getByText(text.save.retrying)).toBeTruthy();
    expect(endPanel().getByText(text.save.saving)).toBeTruthy();
    expect(warns()).toBe(true);
    expect(window.sessionStorage.getItem(RUNS_KEY)).toBeNull();
    fireEvent.click(button(text.menu));
    expect(screen.queryByRole('table')).toBeNull();
    expect(warns()).toBe(true);
    online.mockReturnValue(true);
    await act(async () => void (await vi.advanceTimersByTimeAsync(RETRY_MS)));
    expect(warns()).toBe(false);
    expect(screen.getByRole('table', { name: text.results })).toBeTruthy();
  });

  it('saves at once when the browser is online again, and shows "Offline" meanwhile', async () => {
    const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true);
    startRun();
    expect(screen.queryByText(text.offline)).toBeNull();
    online.mockReturnValue(false);
    act(() => void window.dispatchEvent(new Event('offline')));
    expect(screen.getByText(text.offline)).toBeTruthy();
    await finish(1);
    online.mockReturnValue(true);
    act(() => void window.dispatchEvent(new Event('online')));
    await settle();
    expect(screen.queryByText(text.offline)).toBeNull();
    expect(endPanel().getByText(text.newBest)).toBeTruthy();
    expect(warns()).toBe(false);
  });

  it.each([
    ['rejected', text.save.rejected],
    ['lost', `${text.save.lost}. ${text.save.expired}`],
  ] as const)('keeps the previous Best when a Run is %s', async (status, line) => {
    const service = createTabRunService();
    const submit = vi.fn(() => Promise.resolve({ status }));
    resetSaves({ ...service, best: () => 9000, submit });
    startRun();
    await finish(1);
    expect(endPanel().getByText(line)).toBeTruthy();
    expect(endPanel().getByText('9,000')).toBeTruthy();
    expect(screen.queryByText(text.newBest)).toBeNull();
    expect(warns()).toBe(false);
    act(() => void window.dispatchEvent(new Event('online')));
    expect(submit).toHaveBeenCalledTimes(1);
  });

  it('submits nothing for a Run left mid-play', () => {
    const service = createTabRunService();
    const submit = vi.fn(service.submit);
    resetSaves({ ...service, submit });
    startRun();
    cleanup();
    expect(submit).not.toHaveBeenCalled();
    render(<PlayPage />);
    expect(screen.queryByRole('table')).toBeNull();
  });
});

describe('Lives', () => {
  it('is emphasised on each Life lost', () => {
    startRun();
    const lives = () => document.querySelector('.play-hud strong')!;
    expect(lives().className).toBe('');
    window.__holidayInvaders!.gameOver();
    play(0.1);
    expect(lives().className).toBe('play-life-lost');
    fireEvent.click(button(strings.retry));
    play(0.1);
    expect(lives().className).toBe('');
  });
});

describe('dialogs and focus', () => {
  const leaveTab = () => act(() => void window.dispatchEvent(new Event('blur')));
  const ask = () => {
    key('KeyP');
    fireEvent.click(button(text.quit));
  };

  it('keeps "How to play" and the Quit question open when the tab loses the focus', () => {
    openRun();
    leaveTab();
    expect(howTo()).not.toBeNull();
    expect(paused()).toBeNull();
    fireEvent.click(button(text.howTo.start));
    ask();
    leaveTab();
    expect(confirmPanel()).not.toBeNull();
    expect(paused()).toBeNull();
  });

  it.each([
    ['How to play', () => openRun(), () => text.howTo.start],
    [
      'the Quit question',
      () => {
        startRun();
        ask();
      },
      () => text.cancel,
    ],
    [
      'the end panel',
      () => {
        startRun();
        window.__holidayInvaders!.gameOver();
        play(0.1);
      },
      () => strings.retry,
    ],
  ])('gives the focus back on %s after the device notice', (_, open, label) => {
    open();
    button(label()).blur();
    setHandheld(true);
    play(0.1);
    setHandheld(false);
    play(0.1);
    expect(document.activeElement).toBe(button(label()));
  });

  it('puts the focus on Resume in the next pause after Cancel', () => {
    startRun();
    ask();
    fireEvent.click(button(text.cancel));
    key('KeyP');
    countDown();
    key('KeyP');
    expect(document.activeElement).toBe(button(text.resume));
  });
});
