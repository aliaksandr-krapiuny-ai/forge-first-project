import { describe, expect, it, vi } from 'vitest';
import { strings } from '../strings.ts';
import {
  BOSS_DOWN_SHAKE_SECONDS,
  BOSS_HIT_SHAKE_SECONDS,
  createFx,
  LABEL_SECONDS,
  MAX_PARTICLES,
  SHAKE,
  SHAKE_SECONDS,
} from './fx.ts';
import type { GameEvent } from './rules.ts';

const look = { spark: '#abc', strongName: 'Snow Comet' };
const at = { x: 400, y: 300 };
const lost: GameEvent = { type: 'lifeLost', lives: 2, ...at };
/** A source at its top, so that the shake is at its widest. */
const top = () => 1;

const texts = (events: GameEvent[]) => {
  const fx = createFx();
  for (const event of events) fx.add(event, look);
  return fx.labels().map((label) => label.text);
};

describe('bursts', () => {
  it('are few for a hit and many for a lost Life or the strong weapon, in the spark colour', () => {
    const count = (event: GameEvent) => {
      const fx = createFx();
      fx.add(event, look);
      expect(fx.particles().every((p) => p.color === look.spark)).toBe(true);
      return fx.particles().length;
    };
    expect(count({ type: 'enemyHit', ...at })).toBe(3);
    expect(count(lost)).toBe(40);
    expect(count({ type: 'pickup', kind: 'strong', ...at })).toBe(40);
  });

  it('die away, and never pile up past the cap', () => {
    const fx = createFx();
    for (let i = 0; i < 10; i++) fx.add(lost, look);
    expect(fx.particles()).toHaveLength(MAX_PARTICLES);
    fx.update(1);
    expect(fx.particles()).toEqual([]);
  });
});

describe('floating labels', () => {
  it('give the points and name each pickup', () => {
    expect(
      texts([
        { type: 'enemyDestroyed', points: 30, x: 100, y: 100 },
        { type: 'bonusHit', points: 300, x: 200, y: 40 },
        { type: 'pickup', kind: 'rapid', x: 300, y: 500 },
        { type: 'pickup', kind: 'strong', x: 400, y: 500 },
        { type: 'life', lives: 4, full: false, x: 500, y: 500 },
        { type: 'life', lives: 5, full: true, x: 600, y: 500 },
      ]),
    ).toEqual(['+30', '+300', 'Rapid fire', 'Snow Comet', '+1 Life', strings.play.livesFull]);
  });

  it('name a collected Life once', () => {
    expect(
      texts([
        { type: 'pickup', kind: 'life', ...at },
        { type: 'life', lives: 4, full: false, ...at },
      ]),
    ).toEqual(['+1 Life']);
  });

  it('rise for about a second, one above the other when they start together', () => {
    const fx = createFx();
    const life: GameEvent = { type: 'life', lives: 5, full: false, ...at };
    fx.add(life, look);
    fx.add(life, look);
    const [a, b] = fx.labels();
    expect(a!.y - b!.y).toBe(16);
    const from = a!.y;
    fx.update(LABEL_SECONDS / 2);
    expect(fx.labels()[0]!.y).toBeLessThan(from);
    fx.update(LABEL_SECONDS / 2);
    expect(fx.labels()).toEqual([]);
  });

  it('stay inside the playfield', () => {
    const fx = createFx();
    fx.add({ type: 'life', lives: 4, full: false, x: 5, y: -5 }, look);
    expect(fx.labels()[0]).toMatchObject({ x: 40, y: 14 });
  });
});

describe('screen shake', () => {
  const reach = (calm: boolean, event: GameEvent) => {
    const fx = createFx(calm, top);
    fx.add(event, look);
    fx.update(0.01);
    return fx.offset().x;
  };

  it('comes with a lost Life and the strong weapon, for under half a second', () => {
    expect(reach(false, lost)).toBe(SHAKE);
    expect(reach(false, { type: 'pickup', kind: 'strong', ...at })).toBe(SHAKE);
    expect(reach(false, { type: 'pickup', kind: 'rapid', ...at })).toBe(0);
    expect(SHAKE_SECONDS).toBeLessThan(0.5);
    const fx = createFx(false, top);
    fx.add(lost, look);
    fx.update(SHAKE_SECONDS);
    expect(fx.offset()).toEqual({ x: 0, y: 0 });
  });

  it('is a quarter, with a quarter of the particles, under reduced motion', () => {
    expect(reach(true, lost)).toBe(SHAKE / 4);
    const fx = createFx(true);
    fx.add(lost, look);
    expect(fx.particles()).toHaveLength(10);
  });

  it('is cleared for a new Run', () => {
    const fx = createFx(false, top);
    fx.add(lost, look);
    fx.add({ type: 'enemyDestroyed', points: 10, ...at }, look);
    fx.update(0.01);
    fx.clear();
    expect([fx.particles(), fx.labels(), fx.offset()]).toEqual([[], [], { x: 0, y: 0 }]);
  });
});

describe('the Boss', () => {
  const hit: GameEvent = { type: 'bossHit', ...at };
  const down: GameEvent = { type: 'bossDefeated', level: 20, points: 4000, ...at };

  it.each([
    [false, 1],
    [true, 0.25],
  ])('gives a small burst per hit and a large one on defeat; calm: %s', (calm, share) => {
    const small = createFx(calm);
    small.add(hit, look);
    expect(small.particles()).toHaveLength(Math.ceil(3 * share));
    expect(small.labels()).toEqual([]);
    const large = createFx(calm);
    large.add(down, look);
    expect(large.particles()).toHaveLength(40 * share);
    expect(large.labels().map((label) => label.text)).toEqual(['Boss bonus +4,000']);
  });

  it.each([
    [hit, BOSS_HIT_SHAKE_SECONDS, false],
    [down, BOSS_DOWN_SHAKE_SECONDS, false],
    [down, BOSS_DOWN_SHAKE_SECONDS, true],
  ])('shakes for as long as the moment is big', (event, seconds, calm) => {
    const fx = createFx(calm, top);
    fx.add(event, look);
    fx.update(seconds - 0.01);
    expect(fx.offset().x).toBe(calm ? SHAKE / 4 : SHAKE);
    fx.update(0.02);
    expect(fx.offset().x).toBe(0);
  });

  it('keeps its long shake when an extra Life or a hit comes with it', () => {
    const fx = createFx(false, top);
    fx.add(down, look);
    fx.add(hit, look);
    fx.update(SHAKE_SECONDS);
    expect(fx.offset().x).toBe(SHAKE);
  });
});

describe('drawing', () => {
  it('paints the bursts and writes the labels', () => {
    const fx = createFx();
    fx.add({ type: 'life', lives: 5, full: true, ...at }, look);
    fx.add(lost, look);
    const ctx = { fillRect: vi.fn(), fillText: vi.fn(), strokeText: vi.fn() };
    fx.draw(ctx as unknown as CanvasRenderingContext2D);
    expect(ctx.fillRect).toHaveBeenCalledTimes(fx.particles().length);
    expect(ctx.fillText).toHaveBeenCalledWith(strings.play.livesFull, at.x, at.y);
  });
});
