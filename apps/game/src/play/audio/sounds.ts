/** The tunes and sound cues, as data for the engine. All are original and made in code. */
import type { GameEvent } from '../rules.ts';

export interface Track {
  /** Seconds per step. */
  step: number;
  lead: OscillatorType;
  /** MIDI notes, one per step; 0 is a rest. */
  melody: number[];
  /** One bass note per bar. */
  bass: number[];
  /** Steps per bar: 4, or 3 in the waltz. */
  beats: number;
}

/** A bright skip with bells, in G. */
export const christmasTune: Track = {
  step: 0.18,
  lead: 'triangle',
  beats: 4,
  melody: [
    79, 0, 74, 79, 83, 81, 79, 0, 76, 0, 72, 76, 81, 79, 76, 0,
    74, 78, 81, 0, 86, 0, 83, 81, 79, 83, 81, 78, 79, 0, 0, 0,
  ],
  bass: [43, 47, 48, 45, 50, 42, 43, 50],
};

/** A slow waltz, in F. */
export const valentineTune: Track = {
  step: 0.28,
  lead: 'sine',
  beats: 3,
  melody: [
    72, 77, 81, 79, 0, 77, 74, 77, 82, 81, 0, 0,
    70, 74, 79, 77, 0, 76, 72, 76, 79, 77, 0, 0,
  ],
  bass: [41, 45, 46, 41, 43, 48, 48, 41],
};

/** A march, in D minor. */
export const defenderTune: Track = {
  step: 0.15,
  lead: 'square',
  beats: 4,
  melody: [
    62, 0, 62, 62, 69, 0, 65, 0, 67, 0, 67, 65, 64, 0, 61, 0,
    62, 0, 65, 69, 74, 0, 72, 70, 69, 0, 64, 67, 62, 0, 0, 0,
  ],
  bass: [38, 45, 43, 45, 38, 46, 45, 38],
};

export const pitch = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

/** One tone that slides from `from` to `to` Hz, or a burst of noise. Times are in seconds. */
export type Part =
  | { wave: OscillatorType; from: number; to: number; at: number; length: number; volume: number }
  | { wave: 'noise'; at: number; length: number; volume: number };

/** A sound effect. */
export type Cue = Part[];

export type CueName =
  | 'fire'
  | 'hit'
  | 'destroyed'
  | 'lifeLost'
  | 'levelCleared'
  | 'levelStarted'
  | 'runEnded'
  | 'bonus'
  | 'pickup'
  | 'strong'
  | 'bossDown';

const tone = (
  wave: OscillatorType,
  from: number,
  to: number,
  length: number,
  volume = 0.12,
  at = 0,
): Part => ({ wave, from, to, at, length, volume });

const noise = (length: number, volume: number): Part => ({ wave: 'noise', at: 0, length, volume });

/** Notes one after another. */
const run = (wave: OscillatorType, notes: number[], gap: number, at = 0): Cue =>
  notes.map((note, i) => tone(wave, pitch(note), pitch(note), gap * 1.6, 0.12, at + i * gap));

/** The effects every holiday uses. */
export const cues: Record<CueName, Cue> = {
  fire: [tone('square', 880, 220, 0.08, 0.05)],
  hit: [tone('square', 180, 120, 0.07, 0.1)],
  destroyed: [noise(0.12, 0.15), tone('triangle', 320, 90, 0.1)],
  lifeLost: [noise(0.4, 0.3), tone('sawtooth', 400, 60, 0.45)],
  levelCleared: run('square', [67, 72, 76, 79], 0.1),
  // Comes in the same step as the clear, so it waits for that one to end.
  levelStarted: run('triangle', [79, 84], 0.09, 0.48),
  // Waits for the burst of the lost Life that comes in the same step.
  runEnded: run('triangle', [67, 63, 60, 55], 0.22, 0.45),
  bonus: run('sine', [84, 91, 88, 96], 0.07),
  pickup: run('triangle', [72, 76, 79, 84], 0.06),
  strong: run('sawtooth', [60, 67, 72, 79, 84], 0.07),
  bossDown: [noise(0.9, 0.4), tone('sawtooth', 220, 30, 0.9, 0.2)],
};

const cueNames: Record<GameEvent['type'], CueName | null> = {
  fire: 'fire',
  enemyHit: 'hit',
  enemyDestroyed: 'destroyed',
  lifeLost: 'lifeLost',
  levelCleared: 'levelCleared',
  levelStarted: 'levelStarted',
  runEnded: 'runEnded',
  bonusHit: 'bonus',
  pickup: 'pickup',
  bossHit: 'hit',
  bossDefeated: 'bossDown',
  // Running out of time is only seen.
  timeUp: null,
  // A collected Life sounds as a pickup; an earned one is only seen.
  life: null,
};

/** Which cue an event of the rules sounds, or null for none. */
export const cueOf = (event: GameEvent): CueName | null => {
  // A completed Run is not lost: its last Level clear is what sounds.
  if (event.type === 'runEnded' && event.cause === 'completed') return null;
  if (event.type === 'pickup' && event.kind === 'strong') return 'strong';
  return cueNames[event.type];
};
