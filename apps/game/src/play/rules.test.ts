import { gameData } from '@holiday-invaders/game-data';
import { describe, expect, it } from 'vitest';
import { heroShown } from './render.ts';
import {
  BANNER_SECONDS,
  BONUS_Y,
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
  MAX_LIVES,
  SHOUT_SECONDS,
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
    expect(step(game, idle)).toMatchObject([{ type: 'enemyHit' }]);
    expect(game.enemies).toHaveLength(total);
    expect(game.score).toBe(0);
    shootAt(game, tough);
    expect(step(game, idle)).toMatchObject([{ type: 'enemyDestroyed', points: tough.points }]);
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
    expect(step(game, idle)).toEqual([{ type: 'lifeLost', lives: 2, x: game.heroX, y: HERO_Y }]);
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
      { type: 'lifeLost', lives: 0, x: game.heroX, y: HERO_Y },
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

const { powerUps, scoring } = gameData;

/** A Run in which nothing happens by itself: no enemy fire, no Bonus Target, no strong drop. */
function quiet(level = 1, random = seeded(1)): Game {
  const game = playing(level, random);
  game.enemyCooldown = game.bonusIn = game.strongIn = 1000;
  return game;
}

const typed = (events: GameEvent[], type: GameEvent['type']) =>
  events.filter((event) => event.type === type);

const dropOnHero = (game: Game, kind: Game['drops'][number]['kind']) =>
  void game.drops.push({ x: game.heroX, y: HERO_Y - 10, kind });

describe('Bonus Target', () => {
  it('pays 300 where it was when a Hero shot meets it', () => {
    const game = quiet();
    game.bonus = { x: 400, dir: 1 };
    game.shots = [{ x: 400, y: BONUS_Y + 12 }];
    const [hit, ...rest] = step(game, idle);
    expect(hit).toMatchObject({ type: 'bonusHit', points: 300, y: BONUS_Y });
    expect(hit).toHaveProperty('x', expect.closeTo(400, -1));
    expect(rest).toEqual([]);
    expect(game).toMatchObject({ score: 300, bonus: null, shots: [] });
  });

  it('comes from a side, leaves by the other, and the next follows after 15-25 s', () => {
    const game = quiet();
    game.bonusIn = STEP;
    step(game, idle);
    expect(game.bonus).not.toBeNull();
    const delay = game.bonusIn;
    expect(delay).toBeGreaterThanOrEqual(15);
    expect(delay).toBeLessThanOrEqual(25);
    let seconds = 0;
    while (game.bonus) {
      step(game, idle);
      seconds += STEP;
    }
    // It crossed the whole field; the wait did not run meanwhile.
    expect(seconds).toBeGreaterThan(WIDTH / powerUps.bonusTarget.speed);
    expect(game.bonusIn).toBe(delay);
    expect(game.score).toBe(0);
    run(game, delay - 0.1);
    expect(game.bonus).toBeNull();
    run(game, 0.2);
    expect(game.bonus).not.toBeNull();
  });
});

describe('drops', () => {
  it('come from 5% of the destroyed enemies', () => {
    const shoot = (roll: number) => {
      const game = quiet(1, () => roll);
      game.shields = [];
      shootAt(game, game.enemies.at(-1)!);
      step(game, idle);
      return game.drops;
    };
    expect(shoot(0.049)).toHaveLength(1);
    expect(shoot(0.05)).toHaveLength(0);
  });

  it('start their effect when the Hero touches them', () => {
    const game = quiet();
    dropOnHero(game, 'rapid');
    expect(step(game, idle)).toMatchObject([{ type: 'pickup', kind: 'rapid' }]);
    expect(game.timers.rapid).toBe(8);
    expect(game.drops).toEqual([]);
  });

  it('are lost below the field with no effect', () => {
    const game = quiet();
    game.drops = [{ x: 100, y: 500, kind: 'shield' }];
    expect(run(game, 1)).toEqual([]);
    expect(game.drops).toEqual([]);
    expect(game.timers.shield).toBe(0);
  });
});

describe('timed Power-ups', () => {
  it('run out after their seconds, and a repeat pickup starts the time again', () => {
    const game = quiet();
    dropOnHero(game, 'spread');
    step(game, idle);
    run(game, 5);
    expect(game.timers.spread).toBeCloseTo(3);
    dropOnHero(game, 'spread');
    step(game, idle);
    expect(game.timers.spread).toBe(8);
    run(game, 8 - STEP);
    expect(game.timers.spread).toBeGreaterThan(0);
    run(game, STEP);
    expect(game.timers.spread).toBe(0);
  });

  it('stand still during the Level interstitial and are kept into the next Level', () => {
    const game = quiet();
    game.timers.rapid = 4;
    game.enemies = [];
    step(game, idle);
    expect(game.level).toBe(2);
    const left = game.timers.rapid;
    expect(left).toBeGreaterThan(3.9);
    run(game, BANNER_SECONDS);
    expect(game.timers.rapid).toBe(left);
  });

  it('fire faster with more shots in flight under rapid fire', () => {
    const game = quiet();
    game.shields = [];
    game.enemies = game.enemies.slice(0, 1);
    game.enemies[0]!.x = 100;
    game.timers.rapid = 8;
    let most = 0;
    const fired: number[] = [];
    for (let i = 0; i < 120; i++) {
      if (typed(step(game, { ...idle, fire: true }), 'fire').length) fired.push(i);
      most = Math.max(most, game.shots.length);
    }
    expect(most).toBe(powerUps.rapid.maxShots);
    expect(fired[1]! - fired[0]!).toBeLessThan(0.3 / STEP - 1);
  });

  it('fire three fanned shots with Space under spread shot', () => {
    const game = quiet();
    game.timers.spread = 8;
    expect(step(game, { ...idle, fire: true })).toEqual([{ type: 'fire' }]);
    expect(game.shots.map((shot) => [shot.vx, shot.spread])).toEqual([
      [-110, true],
      [0, true],
      [110, true],
    ]);
    step(game, idle);
    expect(game.shots[0]!.x).toBeLessThan(game.shots[1]!.x);
    expect(game.shots[2]!.x).toBeGreaterThan(game.shots[1]!.x);
  });

  it('swallow an enemy shot under the shield, with no Life lost', () => {
    const game = quiet();
    game.timers.shield = 8;
    enemyShotOnHero(game);
    expect(step(game, idle)).toEqual([]);
    expect(game).toMatchObject({ lives: 3, enemyShots: [] });
  });
});

describe('extra Life', () => {
  const clearFrom = (score: number, lives = 3) => {
    const game = quiet();
    Object.assign(game, { score, lives, enemies: [] });
    return { game, events: step(game, idle) };
  };

  it('comes each time the Score crosses a multiple of 10,000', () => {
    const { game, events } = clearFrom(9_800);
    expect(typed(events, 'life')).toMatchObject([{ lives: 4, full: false }]);
    expect(game).toMatchObject({ lives: 4, nextLifeAt: 20_000 });
  });

  it('comes twice when the Score jumps past two milestones', () => {
    const { game, events } = clearFrom(19_900);
    expect(typed(events, 'life')).toHaveLength(2);
    expect(game).toMatchObject({ lives: 5, nextLifeAt: 30_000 });
  });

  it('keeps 5 Lives and says they are full, earned or collected', () => {
    const { game, events } = clearFrom(9_800, MAX_LIVES);
    expect(MAX_LIVES).toBe(scoring.maxLives);
    expect(typed(events, 'life')).toMatchObject([{ lives: 5, full: true }]);
    game.banner = 0;
    game.enemyCooldown = game.bonusIn = game.strongIn = 1000;
    dropOnHero(game, 'life');
    expect(step(game, idle)).toMatchObject([
      { type: 'pickup', kind: 'life' },
      { type: 'life', lives: 5, full: true },
    ]);
  });

  it('adds a Life when collected below the cap', () => {
    const game = quiet();
    dropOnHero(game, 'life');
    step(game, idle);
    expect(game.lives).toBe(4);
  });
});

describe('strong weapon', () => {
  it('drops from the top from time to time, not while it is active', () => {
    const game = quiet();
    game.timers.strong = 1;
    game.strongIn = STEP;
    run(game, 0.9);
    expect(game.drops).toEqual([]);
    run(game, 0.2);
    expect(game.drops).toMatchObject([{ kind: 'strong' }]);
    expect(game.drops[0]!.y).toBeLessThan(100);
    expect(game.strongIn).toBeGreaterThan(20);
  });

  it('starts for 7 s with the shout when collected', () => {
    const game = quiet();
    dropOnHero(game, 'strong');
    step(game, idle);
    expect(game).toMatchObject({ timers: { strong: 7 }, shout: SHOUT_SECONDS });
    run(game, SHOUT_SECONDS);
    expect(game.shout).toBe(0);
  });

  it('destroys every enemy in a column, armoured too, and clears enemy fire past the shields', () => {
    const game = quiet(3);
    game.timers.strong = 7;
    const column = game.enemies.filter((enemy) => enemy.col === 4);
    expect(column.some((enemy) => enemy.hp > 1)).toBe(true);
    const others = game.enemies.length - column.length;
    game.heroX = column[0]!.x;
    // A shield right above the Hero.
    game.shields = [{ x: game.heroX, y: 480 }];
    step(game, { ...idle, fire: true });
    expect(game.shots).toMatchObject([{ strong: true }]);
    game.enemyShots = [{ x: game.heroX + 20, y: 300 }];
    const events = run(game, 1.2);
    expect(game.enemies.filter((enemy) => enemy.col === 4)).toEqual([]);
    expect(typed(events, 'enemyDestroyed').length).toBeGreaterThanOrEqual(column.length);
    // The wide shot may take neighbours, never the far columns.
    expect(game.enemies.length).toBeLessThanOrEqual(others);
    expect(game.enemies.length).toBeGreaterThan(0);
    expect(game.enemyShots).toEqual([]);
    expect(game.shields).toEqual([{ x: game.heroX, y: 480 }]);
  });

  it('takes the Bonus Target on its way', () => {
    const game = quiet();
    game.bonus = { x: 440, dir: 1 };
    game.shots = [{ x: 400, y: BONUS_Y + 12, strong: true }];
    expect(step(game, idle)).toMatchObject([{ type: 'bonusHit' }]);
    expect(game.shots).toHaveLength(1);
  });
});

describe('a new Level', () => {
  it('keeps the drops falling and clears the Bonus Target, and shouts', () => {
    const game = quiet();
    Object.assign(game, { enemies: [], bonus: { x: 100, dir: 1 } });
    game.drops = [{ x: 100, y: 200, kind: 'strong' }];
    step(game, idle);
    expect(game).toMatchObject({ level: 2, bonus: null, shout: SHOUT_SECONDS });
    expect(game.drops).toHaveLength(1);
    run(game, SHOUT_SECONDS);
    expect(game.shout).toBe(0);
  });

  it('waits for the first Bonus Target and strong weapon', () => {
    const game = createRun(seeded(1), 1);
    for (const [wait, range] of [
      [game.bonusIn, powerUps.bonusTarget.first],
      [game.strongIn, powerUps.strong.first],
    ] as const) {
      expect(wait).toBeGreaterThanOrEqual(range.min);
      expect(wait).toBeLessThanOrEqual(range.max);
    }
  });
});

describe('shot limits', () => {
  const most = (timers: Partial<Game['timers']>) => {
    const game = quiet();
    game.shields = [];
    game.enemies = game.enemies.slice(0, 1);
    game.enemies[0]!.x = 40;
    Object.assign(game.timers, timers);
    let peak = 0;
    for (let i = 0; i < 180; i++) {
      step(game, { ...idle, fire: true });
      peak = Math.max(peak, game.shots.length);
    }
    return peak;
  };

  it('keep whole spread volleys under the cap', () => {
    expect(most({ spread: 100 })).toBeLessThanOrEqual(MAX_HERO_SHOTS * 3);
    expect(most({ spread: 100, rapid: 100 })).toBeLessThanOrEqual(powerUps.rapid.maxShots * 3);
    expect(most({ spread: 100, rapid: 100 })).toBeGreaterThan(MAX_HERO_SHOTS * 3);
    expect(most({ strong: 100 })).toBeLessThanOrEqual(powerUps.strong.maxShots);
  });

  it('do not let normal shots in flight hold up the strong weapon', () => {
    const game = quiet();
    game.shots = [1, 2, 3].map(() => ({ x: 40, y: 400 }));
    game.timers.strong = 7;
    step(game, { ...idle, fire: true });
    expect(game.shots.filter((shot) => shot.strong)).toHaveLength(1);
  });
});

describe('extra Life by shooting', () => {
  it.each(['enemy', 'bonus'])('comes from the points of a destroyed %s', (target) => {
    const game = quiet();
    game.shields = [];
    game.score = 9_990;
    if (target === 'enemy') shootAt(game, game.enemies.at(-1)!);
    else {
      game.bonus = { x: 400, dir: 1 };
      game.shots = [{ x: 400, y: BONUS_Y + 12 }];
    }
    expect(typed(step(game, idle), 'life')).toHaveLength(1);
    expect(game.lives).toBe(4);
  });
});
