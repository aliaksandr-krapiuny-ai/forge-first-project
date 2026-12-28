import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GameEvent } from '../rules.ts';
import { createEngine } from './engine.ts';
import { fakeAudio } from './fakeAudio.ts';
import type { AudioSettings } from './settings.ts';
import { christmasTune, cueOf, cues, defenderTune, valentineTune } from './sounds.ts';

const on: AudioSettings = {
  muted: false,
  effects: true,
  music: true,
  musicVolume: 70,
  effectsVolume: 70,
};

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

describe('engine', () => {
  it('makes no context before a gesture, then starts the tune already wanted', () => {
    const fake = fakeAudio('suspended');
    const engine = createEngine(on, fake.make);
    engine.music(christmasTune);
    engine.play(cues.fire);
    engine.apply(on);
    expect(fake.make).not.toHaveBeenCalled();
    engine.unlock();
    expect(fake.make).toHaveBeenCalledTimes(1);
    expect(fake.context.resume).toHaveBeenCalled();
    expect(fake.started()).toBeGreaterThan(0);
    expect(vi.getTimerCount()).toBe(1);
  });

  it('keeps one loop for the same tune and swaps it for another', () => {
    const fake = fakeAudio();
    const engine = createEngine(on, fake.make);
    engine.unlock();
    engine.music(christmasTune);
    const started = fake.started();
    engine.music(christmasTune);
    engine.unlock();
    expect(fake.started()).toBe(started);
    const firstTune = fake.gains()[2]!;
    engine.music(defenderTune);
    // Cuts the notes already scheduled.
    expect(firstTune.disconnect).toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(1);
    engine.music(null);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('sends effects and music to their own channels', () => {
    const fake = fakeAudio();
    const engine = createEngine(on, fake.make);
    engine.unlock();
    engine.play(cues.destroyed);
    // A burst of noise and a tone.
    expect(fake.started()).toBe(2);
    expect(fake.effects().output).toBe(fake.context.destination);
    expect(fake.music().output).toBe(fake.context.destination);
    for (const source of fake.sources) expect(fake.channelOf(source)).toBe(fake.effects());
    const before = fake.sources.length;
    engine.music(christmasTune);
    const notes = fake.sources.slice(before);
    expect(notes.length).toBeGreaterThan(0);
    for (const source of notes) expect(fake.channelOf(source)).toBe(fake.music());
  });

  it('keeps scheduling the tune, round and round', () => {
    const fake = fakeAudio();
    const engine = createEngine(on, fake.make);
    engine.unlock();
    engine.music(christmasTune);
    const atOnce = fake.started();
    const length = christmasTune.step * christmasTune.melody.length;
    const forSeconds = (seconds: number) => {
      for (let i = 0; i < Math.ceil(seconds * 10); i++) {
        fake.context.currentTime += 0.1;
        vi.advanceTimersByTime(100);
      }
    };
    forSeconds(length);
    const oneRound = fake.started();
    expect(oneRound).toBeGreaterThan(atOnce);
    forSeconds(length);
    expect(fake.started()).toBeGreaterThan(oneRound + atOnce);
  });

  it.each([
    ['muted', { ...on, muted: true }, false, false],
    ['effects off', { ...on, effects: false }, false, true],
    ['music off', { ...on, music: false }, true, false],
  ])('is silent at once on a channel that is %s', (_, settings, effects, music) => {
    const fake = fakeAudio();
    const engine = createEngine(on, fake.make);
    engine.unlock();
    engine.music(valentineTune);
    engine.apply(settings);
    expect(fake.effects().gain.value > 0).toBe(effects);
    expect(fake.music().gain.value > 0).toBe(music);
    expect(vi.getTimerCount()).toBe(music ? 1 : 0);
    const before = fake.started();
    engine.play(cues.fire);
    expect(fake.started() - before).toBe(effects ? 1 : 0);
    engine.apply(on);
    expect(vi.getTimerCount()).toBe(1);
    expect(fake.effects().gain.value).toBeGreaterThan(0);
  });

  it('changes the loudness of one channel only; 70 is the loudness of before', () => {
    const fake = fakeAudio();
    const engine = createEngine(on, fake.make);
    engine.unlock();
    expect(fake.effects().gain.value).toBeCloseTo(0.8);
    expect(fake.music().gain.value).toBeCloseTo(0.6);
    engine.apply({ ...on, musicVolume: 35 });
    expect(fake.music().gain.value).toBeCloseTo(0.3);
    expect(fake.effects().gain.value).toBeCloseTo(0.8);
    engine.apply({ ...on, effectsVolume: 0 });
    expect(fake.effects().gain.value).toBe(0);
    expect(fake.music().gain.value).toBeCloseTo(0.6);
  });

  it('stays silent, with no error, without Web Audio', () => {
    const engine = createEngine(on, () => {
      throw new Error('no audio');
    });
    expect(() => {
      engine.music(christmasTune);
      engine.unlock();
      engine.play(cues.fire);
      engine.dispose();
    }).not.toThrow();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('clears the music timer and closes the context when disposed', () => {
    const fake = fakeAudio();
    const engine = createEngine(on, fake.make);
    engine.unlock();
    engine.music(christmasTune);
    engine.dispose();
    expect(vi.getTimerCount()).toBe(0);
    expect(fake.context.close).toHaveBeenCalled();
  });
});

describe('sounds', () => {
  it('has a tune of its own for every holiday', () => {
    const tunes = [christmasTune, valentineTune, defenderTune].map((t) => t.melody.join());
    expect(new Set(tunes).size).toBe(3);
  });

  it.each([
    ['fire', 'fire'],
    ['enemyHit', 'hit'],
    ['enemyDestroyed', 'destroyed'],
    ['lifeLost', 'lifeLost'],
    ['levelCleared', 'levelCleared'],
    ['levelStarted', 'levelStarted'],
    ['runEnded', 'runEnded'],
    ['bonusHit', 'bonus'],
    ['bossHit', 'hit'],
    ['bossDefeated', 'bossDown'],
    ['pickup', 'pickup'],
  ] as const)('sounds the event %s with the cue %s', (type, name) => {
    expect(cueOf({ type } as GameEvent)).toBe(name);
    expect(cues[name].length).toBeGreaterThan(0);
  });

  it('has its own cue for the strong weapon, and none for an earned Life', () => {
    expect(cueOf({ type: 'pickup', kind: 'strong', x: 0, y: 0 })).toBe('strong');
    expect(cueOf({ type: 'life', lives: 4, full: false, x: 0, y: 0 })).toBeNull();
  });

  it('is silent when the time of a bonus Level runs out', () => {
    expect(cueOf({ type: 'timeUp', level: 5 })).toBeNull();
  });

  it('has no game-over cue for a completed Run', () => {
    expect(cueOf({ type: 'runEnded', cause: 'completed', score: 0 })).toBeNull();
  });
});

describe('spoken shout', () => {
  const speech = { speak: vi.fn(), cancel: vi.fn() };
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal('speechSynthesis', speech);
    vi.stubGlobal(
      'SpeechSynthesisUtterance',
      class {
        text: string;
        constructor(text: string) {
          this.text = text;
        }
      },
    );
  });
  afterEach(() => void vi.unstubAllGlobals());

  const unlocked = (settings = on) => {
    const engine = createEngine(settings, fakeAudio().make);
    engine.unlock();
    return engine;
  };

  it('is said in English at the pitch of the holiday', () => {
    unlocked().say('Ho-ho-ho!', 0.4);
    expect(speech.speak).toHaveBeenCalledWith(
      expect.objectContaining({ text: 'Ho-ho-ho!', pitch: 0.4, lang: 'en-US' }),
    );
  });

  it('is not said before a gesture, when muted or with the effects off', () => {
    createEngine(on, fakeAudio().make).say('a', 1);
    unlocked({ ...on, muted: true }).say('a', 1);
    unlocked({ ...on, effects: false }).say('a', 1);
    expect(speech.speak).not.toHaveBeenCalled();
  });

  it.each([
    [70, 1],
    [35, 0.5],
    [100, 1],
    [0, 0],
  ])('is as loud as the effects volume %i says', (effectsVolume, volume) => {
    unlocked({ ...on, effectsVolume }).say('a', 1);
    expect(speech.speak).toHaveBeenCalledWith(expect.objectContaining({ volume }));
  });

  it.each([{ muted: true }, { effects: false }])('is cut off by %o', (change) => {
    const engine = unlocked();
    engine.say('a', 1);
    speech.cancel.mockClear();
    engine.apply({ ...on, ...change });
    expect(speech.cancel).toHaveBeenCalled();
  });

  it('is cut off by hush, and a browser without speech is left alone', () => {
    const engine = unlocked();
    engine.hush();
    expect(speech.cancel).toHaveBeenCalled();
    vi.stubGlobal('speechSynthesis', undefined);
    expect(() => {
      engine.say('a', 1);
      engine.hush();
    }).not.toThrow();
  });
});
