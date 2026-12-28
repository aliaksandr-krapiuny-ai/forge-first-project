import { gameData } from '@holiday-invaders/game-data';
import { describe, expect, it } from 'vitest';
import { heroShown } from './render.ts';
import {
  BANNER_SECONDS,
  clampLevel,
  createRun,
  type Game,
  type GameEvent,
  HERO_HALF,
  HERO_Y,
  type Input,
  INVULNERABLE_SECONDS,
  LAST_LEVEL,
  MAX_HERO_SHOTS,
  step,
  STEP,
  WIDTH,
} from './rules.ts';

const idle: Input = { left: false, right: false, fire: false };

/** A repeatable random source (mulberry32). */
function seeded(seed: number) {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A Run past the interstitial. */
function playing(level = 1, random = seeded(1)): Game {
  const game = createRun(random, level);
  game.banner = 0;
  return game;
}

function run(game: Game, seconds: number, input: Input = idle): GameEvent[] {
  const events: GameEvent[] = [];
  for (let i = 0; i < Math.round(seconds / STEP); i++) events.push(...step(game, input));
  return events;
}

const enemyShotOnHero = (game: Game) =>
  void game.enemyShots.push({ x: game.heroX, y: HERO_Y - 4 });

const shootAt = (game: Game, target: { x: number; y: number }) =>
  (game.shots = [{ x: target.x, y: target.y + 8 }]);

describe('start', () => {
  it('begins at the chosen Level with 3 Lives and Score 0', () => {
    const game = createRun(seeded(1), 7);
    expect(game).toMatchObject({ level: 7, lives: 3, score: 0, banner: BANNER_SECONDS });
    expect(game.cause).toBeUndefined();
    expect(game.enemies.length).toBeGreaterThan(0);
  });

  it.each([
    ['', 1],
    ['0', 1],
    ['99', 30],
    ['abc', 1],
    ['-3', 1],
    ['7.9', 7],
  ])('clamps the start Level "%s" to %i', (typed, level) => {
    expect(clampLevel(typed)).toBe(level);
    expect(createRun(seeded(1), typed).level).toBe(level);
  });

  it('freezes everything while the interstitial shows', () => {
    const game = createRun(seeded(1), 1);
    const before = structuredClone({ ...game, random: undefined, banner: 0 });
    run(game, BANNER_SECONDS - STEP, { left: true, right: false, fire: true });
    expect({ ...game, random: undefined, banner: 0 }).toEqual(before);
    run(game, STEP);
    expect(game.banner).toBe(0);
    run(game, STEP, { ...idle, fire: true });
    expect(game.shots).toHaveLength(1);
  });

  it('is the same Run for the same seed', () => {
    const [a, b] = [playing(3, seeded(42)), playing(3, seeded(42))];
    const input = { left: true, right: false, fire: true };
    expect(run(a, 8, input)).toEqual(run(b, 8, input));
    expect({ ...a, random: undefined }).toEqual({ ...b, random: undefined });
  });
});

describe('move and fire', () => {
  it('keeps the Hero inside the playfield', () => {
    const game = playing();
    game.invulnerable = 1000;
    run(game, 3, { ...idle, left: true });
    expect(game.heroX).toBe(HERO_HALF);
    run(game, 3, { ...idle, right: true });
    expect(game.heroX).toBe(WIDTH - HERO_HALF);
    run(game, 0.5, { left: true, right: true, fire: false });
    expect(game.heroX).toBe(WIDTH - HERO_HALF);
  });

  it('fires at a capped rate with at most 2 Hero Projectiles in flight', () => {
    const game = playing();
    game.shields = [];
    const fired: number[] = [];
    for (let i = 0; i < 180; i++) {
      for (const event of step(game, { ...idle, fire: true })) {
        if (event.type === 'fire') fired.push(i);
      }
      expect(game.shots.length).toBeLessThanOrEqual(MAX_HERO_SHOTS);
    }
    expect(fired.length).toBeGreaterThan(2);
    const gaps = fired.slice(1).map((at, i) => at - fired[i]!);
    expect(Math.min(...gaps)).toBeGreaterThanOrEqual(0.3 / STEP - 1);
  });

  it('erodes a Cover Shield from either side', () => {
    const game = playing();
    const whole = game.shields.length;
    const block = game.shields[0]!;
    game.shots = [{ x: block.x + 1, y: block.y + 10 }];
    step(game, idle);
    expect(game.shots).toHaveLength(0);
    const after = game.shields.length;
    expect(after).toBeLessThan(whole);
    const top = game.shields[0]!;
    game.enemyShots = [{ x: top.x + 1, y: top.y - 2 }];
    step(game, idle);
    expect(game.enemyShots).toHaveLength(0);
    expect(game.shields.length).toBeLessThan(after);
  });
});

describe('Cover Shields', () => {
  it('stops a Hero shot that would pass a cell within one step', () => {
    const game = playing();
    game.shields = [{ x: 100, y: 500 }];
    game.shots = [{ x: 101, y: 508.3 }];
    step(game, idle);
    expect(game.shots).toEqual([]);
    expect(game.shields).toEqual([]);
  });

  it('loses a block that an enemy overlaps', () => {
    const game = playing();
    const { x, y } = game.enemies[0]!;
    game.shields = [
      { x, y },
      { x: 700, y: 480 },
    ];
    step(game, idle);
    expect(game.shields).toEqual([{ x: 700, y: 480 }]);
  });
});

describe('Formation', () => {
  /** How far the first enemy gets in one step, and the pause after a shot. */
  const pace = (game: Game) => {
    const { x } = game.enemies[0]!;
    game.enemyCooldown = 0;
    step(game, idle);
    return { moved: Math.abs(game.enemies[0]!.x - x), wait: game.enemyCooldown };
  };

  it('moves faster and fires sooner when thinned', () => {
    const [full, thinned] = [playing(), playing()];
    thinned.enemies.splice(10);
    const [a, b] = [pace(full), pace(thinned)];
    expect(b.moved).toBeGreaterThan(a.moved);
    expect(b.wait).toBeLessThan(a.wait);
  });

  it('moves faster and fires sooner on a later Level', () => {
    const [a, b] = [pace(playing(1)), pace(playing(9))];
    expect(b.moved).toBeGreaterThan(a.moved);
    expect(b.wait).toBeLessThan(a.wait);
  });

  it('steps down at an edge and turns around', () => {
    const game = playing();
    game.invulnerable = 1000;
    const { y } = game.enemies[0]!;
    while (game.dir === 1) step(game, idle);
    expect(game.enemies[0]!.y).toBe(y + 16);
  });

  it('fires downward from the lowest enemy of a column', () => {
    const game = playing();
    game.enemyCooldown = 0;
    step(game, idle);
    expect(game.enemyShots).toHaveLength(1);
    const lowest = Math.max(...game.enemies.map((e) => e.y));
    expect(game.enemyShots[0]!.y).toBeGreaterThan(lowest);
  });

  it('keeps a tough enemy after one hit, destroys it after two and pays more', () => {
    const game = playing(3);
    const tough = game.enemies.find((e) => e.type === 'tough')!;
    const total = game.enemies.length;
    game.shields = [];
    shootAt(game, tough);
    expect(step(game, idle)).toEqual([{ type: 'enemyHit' }]);
    expect(game.enemies).toHaveLength(total);
    expect(game.score).toBe(0);
    shootAt(game, tough);
    expect(step(game, idle)).toEqual([{ type: 'enemyDestroyed', points: tough.points }]);
    expect(game.enemies).toHaveLength(total - 1);
    expect(game.score).toBe(tough.points);
    const normal = gameData.scoring.rowPoints[tough.row]!;
    expect(tough.points).toBeGreaterThan(normal);
  });
});

describe('Level clear', () => {
  it('adds the bonus and starts the next Level with fresh shields, same Lives and Score', () => {
    const game = playing(1);
    const fresh = createRun(seeded(1), 2).shields;
    game.lives = 2;
    game.score = 100;
    game.enemies = [];
    const bonus = gameData.scoring.levelClearBonus;
    expect(step(game, idle)).toEqual([
      { type: 'levelCleared', level: 1, bonus },
      { type: 'levelStarted', level: 2 },
    ]);
    expect(game).toMatchObject({ level: 2, lives: 2, score: 100 + bonus, banner: BANNER_SECONDS });
    expect(game.shields).toEqual(fresh);
    expect(game.shots).toEqual([]);
    expect(game.enemyShots).toEqual([]);
  });

  it('ends the Run after Level 30', () => {
    const game = playing(LAST_LEVEL);
    game.enemies = [];
    const events = step(game, idle);
    expect(game).toMatchObject({ level: LAST_LEVEL, cause: 'completed' });
    expect(events.at(-1)).toMatchObject({ type: 'runEnded', cause: 'completed' });
  });

  it('can load and clear every Level', () => {
    const game = createRun(seeded(1), 1);
    for (let level = 1; level <= LAST_LEVEL; level++) {
      expect(game.level).toBe(level);
      expect(game.shields.length).toBeGreaterThan(0);
      game.banner = 0;
      game.enemies = [];
      step(game, idle);
    }
    expect(game.cause).toBe('completed');
  });
});

describe('hit', () => {
  it('costs a Life and ignores further hits for about 2 s', () => {
    const game = playing();
    enemyShotOnHero(game);
    expect(step(game, idle)).toEqual([{ type: 'lifeLost', lives: 2 }]);
    expect(game.invulnerable).toBe(INVULNERABLE_SECONDS);
    enemyShotOnHero(game);
    expect(step(game, idle)).toEqual([]);
    expect(game.lives).toBe(2);
    expect(game.enemyShots).toHaveLength(0);
    run(game, INVULNERABLE_SECONDS);
    expect(game.invulnerable).toBe(0);
    game.enemyShots = [];
    enemyShotOnHero(game);
    step(game, idle);
    expect(game.lives).toBe(1);
  });
});

describe('blinking', () => {
  it('hides and shows the Hero while invulnerable, and shows it otherwise', () => {
    const game = playing();
    expect(heroShown(game.invulnerable)).toBe(true);
    enemyShotOnHero(game);
    step(game, idle);
    const shown = new Set<boolean>();
    while (game.invulnerable > 0) {
      shown.add(heroShown(game.invulnerable));
      game.enemyShots = [];
      step(game, idle);
    }
    expect(shown).toEqual(new Set([true, false]));
    expect(heroShown(game.invulnerable)).toBe(true);
  });
});

describe('Game Over', () => {
  it('comes with the last Life, and nothing moves afterwards', () => {
    const game = playing();
    game.lives = 1;
    enemyShotOnHero(game);
    expect(step(game, idle)).toEqual([
      { type: 'lifeLost', lives: 0 },
      { type: 'runEnded', cause: 'lives', score: 0 },
    ]);
    expect(game.cause).toBe('lives');
    const x = game.enemies[0]!.x;
    expect(run(game, 1, { left: true, right: false, fire: true })).toEqual([]);
    expect(game.enemies[0]!.x).toBe(x);
    expect(game.heroX).toBe(WIDTH / 2);
  });

  it('comes when an enemy reaches the Hero line, whatever the Lives', () => {
    const game = playing();
    game.enemies[0]!.y = HERO_Y - 30;
    step(game, idle);
    expect(game).toMatchObject({ cause: 'invaded', lives: 3 });
  });
});
