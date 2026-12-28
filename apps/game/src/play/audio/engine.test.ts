import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GameEvent } from '../rules.ts';
import { createEngine } from './engine.ts';
import { fakeAudio } from './fakeAudio.ts';
import type { AudioSettings } from './settings.ts';
import { christmasTune, cueOf, cues, defenderTune, valentineTune } from './sounds.ts';

const on: AudioSettings = { muted: false, effects: true, music: true };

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
  ] as const)('sounds the event %s with the cue %s', (type, name) => {
    expect(cueOf({ type } as GameEvent)).toBe(name);
    expect(cues[name].length).toBeGreaterThan(0);
  });

  it('has no game-over cue for a completed Run', () => {
    expect(cueOf({ type: 'runEnded', cause: 'completed', score: 0 })).toBeNull();
  });
});
