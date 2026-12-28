import { gameData } from '@holiday-invaders/game-data';
import { describe, expect, it } from 'vitest';
import { heroShown } from './render.ts';
import {
  quit,
  BANNER_SECONDS,
  BONUS_Y,
  BOSS_HALF_W,
  BOSS_MARGIN,
  BOSS_Y,
  clampLevel,
  createRun,
  ENEMY_H,
  enemyPosition,
  type Game,
  type GameEvent,
  HERO_HALF,
  HEIGHT,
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

/** A Hero shot that destroys the Boss on the next step. */
function lastHit(game: Game) {
  game.boss!.hp = 1;
  game.shots = [{ x: game.boss!.x, y: game.boss!.y + 8 }];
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
    lastHit(game);
    const events = step(game, idle);
    expect(game).toMatchObject({ level: LAST_LEVEL, cause: 'completed' });
    expect(events.at(-1)).toMatchObject({ type: 'runEnded', cause: 'completed' });
  });

  it('can load and finish every Level', () => {
    const game = createRun(seeded(1), 1);
    for (let level = 1; level <= LAST_LEVEL; level++) {
      expect(game.level).toBe(level);
      const { type } = gameData.levels[level - 1]!;
      expect(game.shields.length > 0).toBe(type !== 'bonus');
      expect(game.enemies.length > 0).toBe(type !== 'boss');
      expect(game.boss !== null).toBe(type === 'boss');
      game.banner = 0;
      if (game.boss) lastHit(game);
      else game.enemies = [];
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

/** The first enemy of a type, alone on the field with one far away, so that the Level goes on. */
function alone(game: Game, type: string) {
  const enemy = game.enemies.find((e) => e.type === type)!;
  const other = game.enemies.find((e) => e !== enemy)!;
  game.enemies = [enemy, other];
  game.total = 2;
  return enemy;
}

/** A diver just above the Hero. */
function crashing(game: Game) {
  const diver = alone(game, 'diver');
  diver.dive = { x: game.heroX, y: HERO_Y - 12 };
  game.diveIn = 1000;
  return diver;
}

describe('diving enemy', () => {
  it('costs the unprotected Hero a Life, is gone and pays nothing', () => {
    const game = quiet(7);
    const diver = crashing(game);
    expect(step(game, idle)).toEqual([{ type: 'lifeLost', lives: 2, x: game.heroX, y: HERO_Y }]);
    expect(game.enemies).not.toContain(diver);
    expect(game).toMatchObject({ score: 0, invulnerable: INVULNERABLE_SECONDS });
  });

  it('ends the Run with the last Life', () => {
    const game = quiet(7);
    game.lives = 1;
    crashing(game);
    expect(typed(step(game, idle), 'runEnded')).toMatchObject([{ cause: 'lives' }]);
  });

  it.each(['invulnerable', 'shield'])('is gone without a Life lost: %s', (guard) => {
    const game = quiet(7);
    if (guard === 'shield') game.timers.shield = 5;
    else game.invulnerable = 1;
    const diver = crashing(game);
    expect(step(game, idle)).toMatchObject([{ type: 'enemyHit' }]);
    expect(game.enemies).not.toContain(diver);
    expect(game.lives).toBe(3);
  });

  it('leaves one at a time, homes on the Hero and returns to its place when it misses', () => {
    const game = quiet(7);
    game.invulnerable = 1000;
    game.shields = [];
    const divers = () => game.enemies.filter((enemy) => enemy.dive);
    const rules = gameData.enemyTypes.find((type) => type.id === 'diver')!.dive!;
    expect(game.diveIn).toBe(rules.first);
    run(game, rules.first - 0.1);
    expect(divers()).toHaveLength(0);
    game.heroX = WIDTH - HERO_HALF;
    run(game, 0.2);
    expect(divers()).toHaveLength(1);
    expect(game.diveIn).toBeGreaterThan(rules.every.min - 0.2);
    expect(game.diveIn).toBeLessThanOrEqual(rules.every.max);
    const diver = divers()[0]!;
    const from = { ...diver.dive! };
    step(game, idle);
    expect(diver.dive!.y - from.y).toBeCloseTo(rules.fall * STEP);
    expect(diver.dive!.x - from.x).toBeCloseTo(rules.drift * STEP);
    // Far from the Hero, so that it misses.
    game.diveIn = 1000;
    diver.dive = { x: 100, y: HEIGHT + ENEMY_H };
    game.heroX = WIDTH - HERO_HALF;
    step(game, idle);
    expect(diver.dive).toBeUndefined();
    expect(game.enemies).toContain(diver);
    expect(enemyPosition(diver)).toEqual({ x: diver.x, y: diver.y });
    // Below the Hero line on a dive is not an invasion.
    expect(game.cause).toBeUndefined();
  });

  it('does not count as invaded on its way down, and does not fire', () => {
    const game = quiet(7);
    const diver = crashing(game);
    diver.dive = { x: 700, y: HERO_Y };
    game.enemies = [diver];
    game.enemyCooldown = 0;
    step(game, idle);
    expect(game.cause).toBeUndefined();
    expect(game.enemyShots).toEqual([]);
  });

  it('is shot, swept and erodes a shield where it is drawn', () => {
    for (const strong of [false, true]) {
      const game = quiet(7);
      const diver = alone(game, 'diver');
      diver.dive = { x: 600, y: 300 };
      game.diveIn = 1000;
      game.shots = [{ x: 600, y: 320, strong }];
      expect(typed(run(game, 2 * STEP), 'enemyDestroyed')).toMatchObject([
        { points: diver.points, x: expect.closeTo(600, -1), y: expect.closeTo(300, -2) },
      ]);
      expect(game.enemies).not.toContain(diver);
    }
    const game = quiet(7);
    const diver = alone(game, 'diver');
    diver.dive = { x: 600, y: 480 };
    game.diveIn = 1000;
    game.shields = [{ x: 600, y: 484 }];
    step(game, idle);
    expect(game.shields).toEqual([]);
  });
});

describe('zig-zag enemy', () => {
  it('starts in its sway and fires from where it is drawn', () => {
    const game = quiet(8);
    const enemy = alone(game, 'zigzag');
    const before = enemy.off;
    step(game, idle);
    expect(Math.abs(enemy.off - before)).toBeLessThan(1);
    game.enemies = [enemy];
    game.enemyCooldown = 0;
    step(game, idle);
    expect(game.enemyShots[0]!.x).toBeCloseTo(enemyPosition(enemy).x);
    expect(enemy.off).not.toBe(0);
  });

  it('sways about its place and is hit where it is drawn', () => {
    const game = quiet(8);
    const enemy = alone(game, 'zigzag');
    const { sway } = gameData.enemyTypes.find((type) => type.id === 'zigzag')!;
    const offsets: number[] = [];
    for (let i = 0; i < 180; i++) {
      step(game, idle);
      offsets.push(enemyPosition(enemy).x - enemy.x);
    }
    expect(Math.max(...offsets)).toBeCloseTo(sway!.width, 0);
    expect(Math.min(...offsets)).toBeCloseTo(-sway!.width, 0);
    while (Math.abs(enemy.off) < sway!.width - 1) step(game, idle);
    game.shields = [];
    // Beyond the edge of its place, inside the edge of where it is drawn.
    const x = enemy.x + enemy.off + Math.sign(enemy.off) * 16;
    game.shots = [{ x, y: enemy.y + 8 }];
    expect(typed(step(game, idle), 'enemyDestroyed')).toMatchObject([{ points: enemy.points }]);
  });
});

describe('bonus Level', () => {
  it('has a countdown, no shields, no enemy fire and never steps down', () => {
    const game = createRun(seeded(1), 5);
    expect(game).toMatchObject({ bonusTime: 15, shields: [] });
    run(game, BANNER_SECONDS);
    expect(game.bonusTime).toBe(15);
    game.bonusIn = game.strongIn = 1000;
    const { y } = game.enemies[0]!;
    let turns = 0;
    let dir = game.dir;
    for (let i = 0; i < 14 / STEP; i++) {
      step(game, idle);
      if (game.dir !== dir) turns++;
      dir = game.dir;
    }
    expect(turns).toBeGreaterThan(0);
    expect(game.enemies[0]!.y).toBe(y);
    expect(game.enemyShots).toEqual([]);
    expect(game.bonusTime).toBeCloseTo(1);
  });

  it('pays double the Level-clear bonus when cleared in time', () => {
    const game = quiet(5);
    game.enemies = [];
    const bonus = gameData.scoring.bonusClearBonus;
    expect(bonus).toBe(2 * gameData.scoring.levelClearBonus);
    expect(step(game, idle)).toEqual([
      { type: 'levelCleared', level: 5, bonus },
      { type: 'levelStarted', level: 6 },
    ]);
    expect(game).toMatchObject({
      level: 6,
      score: bonus,
      bonusTime: 0,
      result: { kind: 'bonusCleared', points: bonus },
    });
  });

  it('starts the next Level with no bonus when the time is up', () => {
    const game = quiet(5);
    expect(run(game, 15 - STEP)).toEqual([]);
    expect(step(game, idle)).toEqual([
      { type: 'timeUp', level: 5 },
      { type: 'levelStarted', level: 6 },
    ]);
    expect(game).toMatchObject({ level: 6, score: 0, lives: 3, result: { kind: 'timeUp' } });
  });
});

describe('Boss Level', () => {
  it('gives the later Bosses the higher ranks', () => {
    expect([20, 30].map((level) => createRun(seeded(1), level).boss!.rank)).toEqual([2, 3]);
  });

  it('is clipped by the width of a strong shot, and can be destroyed by it', () => {
    const half = gameData.powerUps.strong.width / 2;
    const game = quiet(10);
    game.boss!.cooldown = 1000;
    game.boss!.hp = 4;
    const x = game.boss!.x + BOSS_HALF_W + half - 4;
    game.shots = [{ x, y: BOSS_Y + 12, strong: true }];
    expect(typed(step(game, idle), 'bossDefeated')).toHaveLength(1);
  });

  it('has one Boss with full health, shields, no enemies and no Bonus Target', () => {
    const game = createRun(seeded(1), 10);
    expect(game.boss).toMatchObject({ x: WIDTH / 2, y: BOSS_Y, hp: 35, maxHp: 35, rank: 1 });
    expect(game.enemies).toEqual([]);
    expect(game.shields.length).toBeGreaterThan(0);
    game.banner = 0;
    game.invulnerable = 1000;
    game.bonusIn = STEP;
    run(game, 2);
    expect(game.bonus).toBeNull();
    expect(game.level).toBe(10);
  });

  it('bounces between the sides', () => {
    const game = quiet(30);
    game.invulnerable = 1000;
    const xs: number[] = [];
    for (let i = 0; i < 600; i++) {
      step(game, idle);
      xs.push(game.boss!.x);
    }
    expect(Math.min(...xs)).toBeCloseTo(BOSS_MARGIN, -1);
    expect(Math.max(...xs)).toBeCloseTo(WIDTH - BOSS_MARGIN, -1);
  });

  it('takes turns between an aimed fan and a rain every 5 s', () => {
    const game = quiet(10);
    game.shields = [];
    game.heroX = 100;
    const boss = game.boss!;
    boss.cooldown = STEP;
    step(game, idle);
    expect(game.enemyShots).toHaveLength(3);
    const [left, middle, right] = game.enemyShots;
    // Aimed: the middle shot reaches the Hero's line about where the Hero stands.
    expect(middle!.vx).toBeLessThan(0);
    const seconds = (HERO_Y - (BOSS_Y + 50)) / middle!.vy!;
    expect(middle!.x + middle!.vx! * seconds).toBeCloseTo(100, -1);
    expect(middle!.vx! - left!.vx!).toBeCloseTo(80);
    expect(right!.vx! - middle!.vx!).toBeCloseTo(80);
    game.enemyShots = [];
    Object.assign(boss, { clock: 5, cooldown: STEP });
    step(game, idle);
    expect(game.enemyShots).toMatchObject([{ vx: 0, vy: 230 }]);
    expect(Math.abs(game.enemyShots[0]!.x - boss.x)).toBeLessThanOrEqual(75);
    expect(boss.cooldown).toBeCloseTo(0.3);
  });

  it.each([
    [false, 1],
    [true, 4],
  ])('loses health to a hit (strong: %s): %i', (strong, damage) => {
    const game = quiet(10);
    const boss = game.boss!;
    game.shots = [{ x: boss.x + BOSS_HALF_W - 4, y: boss.y + 8, strong }];
    expect(step(game, idle)).toMatchObject([{ type: 'bossHit' }]);
    expect(boss.hp).toBe(boss.maxHp - damage);
    expect(game.shots).toEqual([]);
  });

  it('pays its bonus when destroyed, with no clear bonus, and starts the next Level', () => {
    const game = quiet(10);
    lastHit(game);
    game.enemyShots = [{ x: game.heroX, y: HERO_Y - 4 }];
    const events = step(game, idle);
    expect(events.map((event) => event.type)).toEqual(['bossDefeated', 'levelStarted']);
    expect(events[0]).toMatchObject({ level: 10, points: 2000 });
    expect(game).toMatchObject({
      level: 11,
      score: 2000,
      lives: 3,
      boss: null,
      shout: SHOUT_SECONDS,
      result: { kind: 'bossBonus', points: 2000 },
    });
  });

  it('completes the Run when the Level 30 Boss is destroyed', () => {
    const game = quiet(30);
    lastHit(game);
    const events = step(game, idle);
    expect(events.map((event) => event.type)).toEqual(['bossDefeated', 'runEnded']);
    expect(game).toMatchObject({ cause: 'completed', score: 6000, level: 30 });
  });

  it('costs the Hero a Life with a shot that hits', () => {
    const game = quiet(10);
    game.shields = [];
    game.enemyShots = [{ x: game.heroX - 2, y: HERO_Y - 4, vx: 100, vy: 230 }];
    expect(step(game, idle)).toMatchObject([{ type: 'lifeLost', lives: 2 }]);
  });

  it('has its shots stopped by the Cover Shields', () => {
    const game = quiet(10);
    game.shields = [{ x: 100, y: 500 }];
    game.enemyShots = [{ x: 101, y: 498, vx: 30, vy: 230 }];
    step(game, idle);
    expect(game.enemyShots).toEqual([]);
    expect(game.shields).toEqual([]);
  });
});

describe('quit', () => {
  it('ends the Run once, and nothing moves after it', () => {
    const game = createRun(() => 0.5);
    game.score = 40;
    expect(quit(game)).toEqual([{ type: 'runEnded', cause: 'quit', score: 40 }]);
    expect(game.cause).toBe('quit');
    expect(quit(game)).toEqual([]);
    expect(step(game, { left: true, right: false, fire: true })).toEqual([]);
  });
});
