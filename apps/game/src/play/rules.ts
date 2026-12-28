/**
 * The rules of a Run: no DOM, timers or network, and the random source is passed in.
 * `step` advances the game by one fixed step from a snapshot of the input and says what happened.
 */
import { gameData, LEVEL_COUNT } from '@holiday-invaders/game-data';

export const STEP = 1 / 60;
export const WIDTH = 800;
export const HEIGHT = 600;
export const HERO_Y = 560;
export const HERO_HALF = 24;
export const CELL = 8;
export const ENEMY_W = 36;
export const ENEMY_H = 28;
export const LAST_LEVEL = LEVEL_COUNT;
export const START_LIVES = 3;
export const MAX_HERO_SHOTS = 2;
export const FIRE_SECONDS = 0.3;
export const INVULNERABLE_SECONDS = 2;
export const BANNER_SECONDS = 2;
export const SHOUT_SECONDS = 2;
export const BONUS_Y = 40;
export const HERO_SHOT_SPEED = 520;
export const MAX_LIVES = gameData.scoring.maxLives;
/** Where a Boss flies, how close to a side it turns, and half its hit box. */
export const BOSS_Y = 130;
export const BOSS_MARGIN = 80;
export const BOSS_HALF_W = 62;
export const BOSS_HALF_H = 48;

const HERO_SPEED = 320;
const ENEMY_SHOT_SPEED = 220;
const SHIELD_Y = 480;
/** Half the size of a Bonus Target, and how far outside the field it starts and leaves. */
const BONUS_HALF_W = 24;
const BONUS_HALF_H = 16;
const BONUS_START = 20;
const BONUS_GONE = 30;
/** The strong weapon's drop comes from near the top, away from the sides. */
const STRONG_DROP_Y = 60;
const STRONG_DROP_MARGIN = 100;

export interface Input {
  left: boolean;
  right: boolean;
  fire: boolean;
}

export interface Shot {
  x: number;
  y: number;
  /** Sideways speed, of a spread shot or a Boss shot. */
  vx?: number;
  /** Speed downwards of a Boss shot; other shots keep their own. */
  vy?: number;
  /** Fired by the spread-shot Power-up. */
  spread?: boolean;
  /** The strong weapon: wide, and nothing on the field stops it. */
  strong?: boolean;
}

export type TimedKind = 'rapid' | 'spread' | 'shield' | 'strong';
export type PowerKind = TimedKind | 'life';

/** A Power-up on its way down. */
export interface Drop {
  x: number;
  y: number;
  kind: PowerKind;
}

export interface BonusTarget {
  x: number;
  dir: 1 | -1;
}

export interface Enemy {
  x: number;
  y: number;
  row: number;
  col: number;
  type: string;
  hp: number;
  points: number;
  /** A zig-zag enemy's sway from its place in the Formation. */
  off: number;
  /** Where a diver is while it is out of the Formation. */
  dive?: { x: number; y: number };
}

export interface Boss {
  x: number;
  y: number;
  dir: 1 | -1;
  hp: number;
  maxHp: number;
  /** 1 for the Level 10 Boss, 2 for Level 20, 3 for Level 30. */
  rank: number;
  /** Seconds the Boss has been fighting. */
  clock: number;
  cooldown: number;
}

/** How the Level before ended, for the interstitial of the next one. */
export type LevelResult =
  | { kind: 'bonusCleared'; points: number }
  | { kind: 'timeUp' }
  | { kind: 'bossBonus'; points: number };

export interface Block {
  x: number;
  y: number;
}

export type EndCause = 'lives' | 'invaded' | 'completed' | 'quit';

export type GameEvent =
  | { type: 'fire' }
  | { type: 'enemyHit'; x: number; y: number }
  | { type: 'enemyDestroyed'; points: number; x: number; y: number }
  | { type: 'bonusHit'; points: number; x: number; y: number }
  | { type: 'pickup'; kind: PowerKind; x: number; y: number }
  /** An extra Life was earned or collected; `full` when there was no room for it. */
  | { type: 'life'; lives: number; full: boolean; x: number; y: number }
  | { type: 'lifeLost'; lives: number; x: number; y: number }
  | { type: 'levelCleared'; level: number; bonus: number }
  | { type: 'bossHit'; x: number; y: number }
  | { type: 'bossDefeated'; level: number; points: number; x: number; y: number }
  /** A bonus Level ran out of time. */
  | { type: 'timeUp'; level: number }
  | { type: 'levelStarted'; level: number }
  | { type: 'runEnded'; cause: EndCause; score: number };

export interface Game {
  level: number;
  score: number;
  lives: number;
  /** Set when the Run is over; nothing moves after that. */
  cause?: EndCause;
  /** Seconds the "Level N" interstitial still shows; everything is frozen meanwhile. */
  banner: number;
  heroX: number;
  invulnerable: number;
  cooldown: number;
  shots: Shot[];
  enemyShots: Shot[];
  enemies: Enemy[];
  /** Enemies the Level started with. */
  total: number;
  dir: 1 | -1;
  enemyCooldown: number;
  shields: Block[];
  boss: Boss | null;
  /** Seconds left of a bonus Level; 0 on the others. */
  bonusTime: number;
  /** Seconds played on this Level. */
  clock: number;
  /** Seconds until the next diver leaves the Formation. */
  diveIn: number;
  result?: LevelResult;
  /** The Score that earns the next extra Life. */
  nextLifeAt: number;
  bonus: BonusTarget | null;
  /** Seconds until the next Bonus Target, counted while none is on the field. */
  bonusIn: number;
  drops: Drop[];
  /** Seconds left of each timed Power-up; 0 is off. */
  timers: Record<TimedKind, number>;
  /** Seconds until the next strong-weapon drop, counted while that weapon is off. */
  strongIn: number;
  /** Seconds the holiday shout still shows. */
  shout: number;
  random: () => number;
}

/** A whole Level from 1 to the last one; what is not a number gives 1. */
export function clampLevel(value: unknown): number {
  const level = Math.trunc(Number(value));
  return Number.isNaN(level) ? 1 : Math.min(LAST_LEVEL, Math.max(1, level));
}

const byId = <T extends { id: string }>(list: T[], id: string) =>
  list.find((entry) => entry.id === id)!;

const levelEntry = (level: number) => gameData.levels[level - 1]!;

export const enemyTypeOf = (id: string) => byId(gameData.enemyTypes, id);

/** Where an enemy is drawn and hit: swaying about its place, or out on a dive. */
export const enemyPosition = (enemy: Enemy) =>
  enemy.dive ?? { x: enemy.x + enemy.off, y: enemy.y };

const diving = gameData.enemyTypes.find((type) => type.dive)?.dive;

/** One step less, ending at exactly 0: a rounding error adds no step. */
const countDown = (seconds: number) => (seconds - STEP < STEP / 2 ? 0 : seconds - STEP);

const wait = (random: () => number, { min, max }: { min: number; max: number }) =>
  min + random() * (max - min);

function buildShields(level: number): Block[] {
  const entry = levelEntry(level);
  if (entry.type === 'bonus') return [];
  const layout = byId(gameData.shieldLayouts, entry.shields);
  return layout.lefts.flatMap((left) =>
    layout.rows.flatMap((row, r) =>
      [...row].flatMap((cell, c) =>
        cell === '#' ? [{ x: left + c * CELL, y: SHIELD_Y + r * CELL }] : [],
      ),
    ),
  );
}

function buildFormation(level: number): Enemy[] {
  const entry = levelEntry(level);
  const enemies: Enemy[] = [];
  if (entry.type === 'boss') return enemies;
  byId(gameData.formations, entry.formation).rows.forEach((line, row) => {
    const type = byId(gameData.enemyTypes, entry.enemyRows[row]!);
    const points = gameData.scoring.rowPoints[row]! * type.pointsFactor;
    [...line].forEach((cell, col) => {
      if (cell !== '#') return;
      const place = { x: 120 + col * 54, y: entry.top + row * 42, row, col };
      const off = type.sway ? Math.sin(col) * type.sway.width : 0;
      enemies.push({ ...place, type: type.id, hp: type.hits, points, off });
    });
  });
  return enemies;
}

/** Puts a Level on the field. Lives and Score stay; the Cover Shields are new. */
export function loadLevel(game: Game, level: number): void {
  game.level = level;
  game.banner = BANNER_SECONDS;
  game.invulnerable = 0;
  game.cooldown = 0;
  game.shots = [];
  game.enemyShots = [];
  game.enemies = buildFormation(level);
  game.total = game.enemies.length;
  game.dir = 1;
  game.enemyCooldown = 1;
  game.shields = buildShields(level);
  const entry = levelEntry(level);
  game.boss =
    entry.type === 'boss'
      ? {
          x: WIDTH / 2,
          y: BOSS_Y,
          dir: 1,
          hp: entry.hp,
          maxHp: entry.hp,
          // One Boss to each ten Levels.
          rank: level / 10,
          clock: 0,
          cooldown: 1,
        }
      : null;
  game.bonusTime = entry.type === 'bonus' ? entry.seconds : 0;
  game.clock = 0;
  game.diveIn = diving?.first ?? 0;
  game.result = undefined;
  game.bonus = null;
  game.bonusIn = wait(game.random, gameData.powerUps.bonusTarget.first);
}

export function createRun(random: () => number, startLevel: unknown = 1): Game {
  const game: Game = {
    level: 1,
    score: 0,
    lives: START_LIVES,
    banner: 0,
    heroX: WIDTH / 2,
    invulnerable: 0,
    cooldown: 0,
    shots: [],
    enemyShots: [],
    enemies: [],
    total: 0,
    dir: 1,
    enemyCooldown: 0,
    shields: [],
    boss: null,
    bonusTime: 0,
    clock: 0,
    diveIn: 0,
    nextLifeAt: gameData.scoring.extraLifeEvery,
    bonus: null,
    bonusIn: 0,
    drops: [],
    timers: { rapid: 0, spread: 0, shield: 0, strong: 0 },
    strongIn: wait(random, gameData.powerUps.strong.first),
    shout: 0,
    random,
  };
  loadLevel(game, clampLevel(startLevel));
  return game;
}

function end(game: Game, cause: EndCause, events: GameEvent[]) {
  game.cause = cause;
  events.push({ type: 'runEnded', cause, score: game.score });
}

const hits = (shot: Shot, x: number, y: number, halfW: number, halfH: number) =>
  Math.abs(shot.x - x) <= halfW && Math.abs(shot.y - y) <= halfH;

/**
 * A shot that meets a shield is used up and takes a bite out of it. `fromY` is where the step
 * began: a fast shot moves further than a cell is high.
 */
function hitsShield(game: Game, shot: Shot, fromY: number): boolean {
  const top = Math.min(fromY, shot.y);
  const bottom = Math.max(fromY, shot.y);
  const met = game.shields.filter(
    (b) => shot.x >= b.x && shot.x < b.x + CELL && bottom >= b.y && top < b.y + CELL,
  );
  if (met.length === 0) return false;
  // The first one on the way.
  const block = met.reduce((a, b) => (Math.abs(b.y - fromY) < Math.abs(a.y - fromY) ? b : a));
  game.shields = game.shields.filter(
    (b) =>
      b !== block &&
      !(Math.hypot(b.x - block.x, b.y - block.y) <= CELL && game.random() < 0.4),
  );
  return true;
}

function fire(game: Game, events: GameEvent[]) {
  if (game.cooldown > 0) return;
  const { rapid, spread, strong } = gameData.powerUps;
  const { timers, heroX: x } = game;
  // Each weapon counts only its own shots, so that a pickup never holds the other one up.
  const inFlight = game.shots.filter((s) => !s.strong === !(timers.strong > 0)).length;
  if (timers.strong > 0) {
    if (inFlight >= strong.maxShots) return;
    game.cooldown = strong.fireSeconds;
    game.shots.push({ x, y: HERO_Y - 40, strong: true });
  } else {
    const fan = timers.spread > 0 ? [-spread.drift, 0, spread.drift] : undefined;
    const most = timers.rapid > 0 ? rapid.maxShots : MAX_HERO_SHOTS;
    // A whole volley has to fit under the cap.
    const volley = fan?.length ?? 1;
    if (inFlight + volley > most * volley) return;
    game.cooldown = timers.rapid > 0 ? rapid.fireSeconds : FIRE_SECONDS;
    const y = HERO_Y - 24;
    if (fan) for (const vx of fan) game.shots.push({ x, y, vx, spread: true });
    else game.shots.push({ x, y });
  }
  events.push({ type: 'fire' });
}

/** Gives a Life if there is room for it, and says which of the two happened. */
function awardLife(game: Game, events: GameEvent[]) {
  const full = game.lives >= MAX_LIVES;
  if (!full) game.lives += 1;
  events.push({ type: 'life', lives: game.lives, full, x: game.heroX, y: HERO_Y - 30 });
}

function addScore(game: Game, points: number, events: GameEvent[]) {
  game.score += points;
  while (game.score >= game.nextLifeAt) {
    game.nextLifeAt += gameData.scoring.extraLifeEvery;
    awardLife(game, events);
  }
}

function destroy(game: Game, enemy: Enemy, events: GameEvent[]) {
  const { points } = enemy;
  const { x, y } = enemyPosition(enemy);
  game.enemies.splice(game.enemies.indexOf(enemy), 1);
  events.push({ type: 'enemyDestroyed', points, x, y });
  addScore(game, points, events);
  const { dropChance, dropKinds } = gameData.powerUps;
  if (game.random() < dropChance) {
    const kind = dropKinds[Math.floor(game.random() * dropKinds.length)]!;
    game.drops.push({ x, y, kind });
  }
}

const hitsBonus = (game: Game, shot: Shot, halfW = 0) =>
  game.bonus !== null && hits(shot, game.bonus.x, BONUS_Y, BONUS_HALF_W + halfW, BONUS_HALF_H);

function takeBonus(game: Game, events: GameEvent[]) {
  const points = gameData.scoring.bonusTarget;
  events.push({ type: 'bonusHit', points, x: game.bonus!.x, y: BONUS_Y });
  game.bonus = null;
  addScore(game, points, events);
}

const hitsBoss = (game: Game, shot: Shot, halfW = 0) =>
  game.boss !== null &&
  hits(shot, game.boss.x, game.boss.y, BOSS_HALF_W + halfW, BOSS_HALF_H);

function hurtBoss(game: Game, damage: number, events: GameEvent[]) {
  const boss = game.boss!;
  boss.hp = Math.max(0, boss.hp - damage);
  if (boss.hp > 0) {
    events.push({ type: 'bossHit', x: boss.x, y: boss.y + 30 });
    return;
  }
  const entry = levelEntry(game.level);
  if (entry.type !== 'boss') return;
  const { x, y } = boss;
  game.boss = null;
  // Its shots go with it.
  game.enemyShots = [];
  game.shout = SHOUT_SECONDS;
  events.push({ type: 'bossDefeated', level: game.level, points: entry.bonus, x, y });
  addScore(game, entry.bonus, events);
}

/**
 * A strong shot clears the enemy fire and every enemy in its path; shields let it through. A Boss
 * stops it, and then it says false.
 */
function sweep(game: Game, shot: Shot, events: GameEvent[]): boolean {
  const { width, bossDamage } = gameData.powerUps.strong;
  const half = width / 2;
  game.enemyShots = game.enemyShots.filter((s) => !hits(s, shot.x, shot.y, half + 4, 20));
  if (hitsBonus(game, shot, half)) takeBonus(game, events);
  if (hitsBoss(game, shot, half)) {
    hurtBoss(game, bossDamage, events);
    return false;
  }
  const met = game.enemies.filter((enemy) => {
    const { x, y } = enemyPosition(enemy);
    return hits(shot, x, y, ENEMY_W / 2 + half, ENEMY_H / 2);
  });
  for (const enemy of met) destroy(game, enemy, events);
  return true;
}

/** The share of the Formation already destroyed. */
const thinned = (game: Game) => 1 - game.enemies.length / game.total;

function moveFormation(game: Game, events: GameEvent[]) {
  const entry = levelEntry(game.level);
  if (entry.type === 'boss') return;
  const { speed } = entry;
  const dx = game.dir * speed * (1 + 4 * thinned(game) ** 2) * STEP;
  const xs = game.enemies.map((e) => e.x);
  const edge =
    game.dir === 1
      ? Math.max(...xs) + dx + ENEMY_W / 2
      : Math.min(...xs) + dx - ENEMY_W / 2;
  if (edge > WIDTH - 10 || edge < 10) {
    game.dir = game.dir === 1 ? -1 : 1;
    // A bonus Level never comes closer.
    if (entry.type !== 'bonus') for (const e of game.enemies) e.y += 16;
  } else {
    for (const e of game.enemies) e.x += dx;
  }
  game.shields = game.shields.filter(
    (b) =>
      !game.enemies.some((enemy) => {
        const { x, y } = enemyPosition(enemy);
        return Math.abs(b.x - x) < ENEMY_W / 2 && Math.abs(b.y - y) < ENEMY_H / 2;
      }),
  );
  if (game.enemies.some((e) => e.y + ENEMY_H / 2 >= HERO_Y - 16)) end(game, 'invaded', events);
}

/** The Hero loses a Life and is invulnerable for a while; the enemy fire is gone. */
function loseLife(game: Game, events: GameEvent[]) {
  game.lives -= 1;
  game.enemyShots = [];
  game.invulnerable = INVULNERABLE_SECONDS;
  events.push({ type: 'lifeLost', lives: game.lives, x: game.heroX, y: HERO_Y });
  if (game.lives <= 0) end(game, 'lives', events);
}

const isProtected = (game: Game) => game.invulnerable > 0 || game.timers.shield > 0;

/** Zig-zag enemies sway; now and then a diver swoops at the Hero. */
function moveSpecials(game: Game, events: GameEvent[]) {
  for (const enemy of game.enemies) {
    const { sway } = enemyTypeOf(enemy.type);
    if (sway) enemy.off = Math.sin(game.clock * sway.rate + enemy.col) * sway.width;
  }
  if (!diving) return;
  game.diveIn -= STEP;
  if (game.diveIn <= 0) {
    game.diveIn = wait(game.random, diving.every);
    const waiting = game.enemies.filter((e) => !e.dive && enemyTypeOf(e.type).dive);
    const next = waiting[Math.floor(game.random() * waiting.length)];
    if (next) next.dive = enemyPosition(next);
  }
  for (const enemy of [...game.enemies]) {
    const { dive } = enemy;
    if (!dive) continue;
    const { fall, drift } = enemyTypeOf(enemy.type).dive!;
    dive.y += fall * STEP;
    dive.x += Math.max(-drift * STEP, Math.min(drift * STEP, game.heroX - dive.x));
    if (dive.y > HEIGHT + ENEMY_H) {
      // Missed: back to its place.
      enemy.dive = undefined;
    } else if (
      Math.abs(dive.x - game.heroX) <= HERO_HALF + 12 &&
      Math.abs(dive.y - HERO_Y) <= 20
    ) {
      // It crashes into the Hero, and pays nothing.
      game.enemies.splice(game.enemies.indexOf(enemy), 1);
      if (isProtected(game)) events.push({ type: 'enemyHit', x: dive.x, y: dive.y });
      else loseLife(game, events);
      if (game.cause) return;
    }
  }
}

function enemyFire(game: Game) {
  const entry = levelEntry(game.level);
  if (entry.type !== 'standard') return;
  game.enemyCooldown -= STEP;
  if (game.enemyCooldown > 0) return;
  game.enemyCooldown = entry.fireEvery / (1 + thinned(game));
  // Only the lowest enemy of a column shoots.
  const front = new Map<number, Enemy>();
  for (const e of game.enemies) {
    if (e.dive) continue;
    const known = front.get(e.col);
    if (!known || known.row < e.row) front.set(e.col, e);
  }
  const shooters = [...front.values()];
  const shooter = shooters[Math.floor(game.random() * shooters.length)];
  if (!shooter) return;
  const { x, y } = enemyPosition(shooter);
  game.enemyShots.push({ x, y: y + 16 });
}

/** Two attacks take turns: a fan aimed at the Hero, and a rain. */
function moveBoss(game: Game, boss: Boss) {
  const entry = levelEntry(game.level);
  if (entry.type !== 'boss') return;
  const { speed, patternSeconds, fan, rain } = entry;
  boss.x += boss.dir * speed * STEP;
  if (boss.x >= WIDTH - BOSS_MARGIN) boss.dir = -1;
  if (boss.x <= BOSS_MARGIN) boss.dir = 1;
  boss.clock += STEP;
  boss.cooldown -= STEP;
  if (boss.cooldown > 0) return;
  const y = boss.y + 50;
  if (Math.floor(boss.clock / patternSeconds) % 2 === 0) {
    boss.cooldown = fan.every;
    const aim = ((game.heroX - boss.x) / (HERO_Y - y)) * fan.speed;
    for (const off of fan.spread) {
      game.enemyShots.push({ x: boss.x, y, vx: aim + off, vy: fan.speed });
    }
  } else {
    boss.cooldown = rain.every;
    const x = boss.x + (game.random() - 0.5) * rain.width;
    game.enemyShots.push({ x, y, vx: 0, vy: rain.speed });
  }
}

function moveHeroShots(game: Game, events: GameEvent[]) {
  game.shots = game.shots.filter((shot) => {
    const fromY = shot.y;
    shot.y -= HERO_SHOT_SPEED * STEP;
    shot.x += (shot.vx ?? 0) * STEP;
    if (shot.y < 0 || shot.x < 0 || shot.x > WIDTH) return false;
    if (shot.strong) return sweep(game, shot, events);
    if (hitsShield(game, shot, fromY)) return false;
    if (hitsBonus(game, shot)) {
      takeBonus(game, events);
      return false;
    }
    if (hitsBoss(game, shot)) {
      hurtBoss(game, 1, events);
      return false;
    }
    const enemy = game.enemies.find((e) => {
      const { x, y } = enemyPosition(e);
      return hits(shot, x, y, ENEMY_W / 2, ENEMY_H / 2);
    });
    if (!enemy) return true;
    enemy.hp -= 1;
    if (enemy.hp > 0) events.push({ type: 'enemyHit', x: shot.x, y: shot.y });
    else destroy(game, enemy, events);
    return false;
  });
}

function moveEnemyShots(game: Game, events: GameEvent[]) {
  game.enemyShots = game.enemyShots.filter((shot) => {
    const fromY = shot.y;
    shot.y += (shot.vy ?? ENEMY_SHOT_SPEED) * STEP;
    shot.x += (shot.vx ?? 0) * STEP;
    return shot.y <= HEIGHT && !hitsShield(game, shot, fromY);
  });
  const hit = game.enemyShots.find((s) => hits(s, game.heroX, HERO_Y, HERO_HALF, 14));
  if (!hit) return;
  // An invulnerable or shielded Hero swallows the shot.
  if (isProtected(game)) {
    game.enemyShots = game.enemyShots.filter((s) => s !== hit);
    return;
  }
  loseLife(game, events);
}

function moveBonusTarget(game: Game) {
  const { every, speed } = gameData.powerUps.bonusTarget;
  if (game.bonus) {
    game.bonus.x += game.bonus.dir * speed * STEP;
    if (game.bonus.x < -BONUS_GONE || game.bonus.x > WIDTH + BONUS_GONE) game.bonus = null;
    return;
  }
  game.bonusIn -= STEP;
  if (game.bonusIn > 0) return;
  const dir = game.random() < 0.5 ? 1 : -1;
  game.bonus = { x: dir === 1 ? -BONUS_START : WIDTH + BONUS_START, dir };
  game.bonusIn = wait(game.random, every);
}

/** Runs down the Power-ups and drops the strong weapon from time to time. */
function tickPowerUps(game: Game) {
  const { timers } = game;
  for (const kind of Object.keys(timers) as TimedKind[]) timers[kind] = countDown(timers[kind]);
  if (timers.strong > 0) return;
  game.strongIn -= STEP;
  if (game.strongIn > 0) return;
  game.strongIn = wait(game.random, gameData.powerUps.strong.every);
  const x = STRONG_DROP_MARGIN + game.random() * (WIDTH - 2 * STRONG_DROP_MARGIN);
  game.drops.push({ x, y: STRONG_DROP_Y, kind: 'strong' });
}

function collect(game: Game, kind: PowerKind, events: GameEvent[]) {
  events.push({ type: 'pickup', kind, x: game.heroX, y: HERO_Y - 30 });
  if (kind === 'life') {
    awardLife(game, events);
  } else if (kind === 'strong') {
    game.timers.strong = gameData.powerUps.strong.seconds;
    game.cooldown = 0;
    game.shout = SHOUT_SECONDS;
  } else {
    // A repeat pickup starts the time again.
    game.timers[kind] = gameData.powerUps.seconds[kind];
  }
}

/** A drop is collected by touching it and lost below the field. */
function moveDrops(game: Game, events: GameEvent[]) {
  game.drops = game.drops.filter((drop) => {
    drop.y += gameData.powerUps.fallSpeed * STEP;
    const touched =
      Math.abs(drop.x - game.heroX) <= HERO_HALF + 8 && Math.abs(drop.y - HERO_Y) <= 20;
    if (touched) collect(game, drop.kind, events);
    return !touched && drop.y < HEIGHT;
  });
}

/** On to the next Level, or the Run is completed. */
function nextLevel(game: Game, events: GameEvent[], result?: LevelResult) {
  if (game.level >= LAST_LEVEL) {
    end(game, 'completed', events);
    return;
  }
  loadLevel(game, game.level + 1);
  game.result = result;
  events.push({ type: 'levelStarted', level: game.level });
}

/** Moves on when the Level is over: the Boss destroyed, the enemies gone, or the time up. */
function finishLevel(game: Game, events: GameEvent[]) {
  const entry = levelEntry(game.level);
  if (entry.type === 'boss') {
    // The Boss bonus is paid on the hit that destroys it; there is no clear bonus.
    if (!game.boss) nextLevel(game, events, { kind: 'bossBonus', points: entry.bonus });
  } else if (game.enemies.length === 0) {
    const { levelClearBonus, bonusClearBonus } = gameData.scoring;
    const timed = entry.type === 'bonus';
    const bonus = timed ? bonusClearBonus : levelClearBonus;
    events.push({ type: 'levelCleared', level: game.level, bonus });
    addScore(game, bonus, events);
    game.shout = SHOUT_SECONDS;
    nextLevel(game, events, timed ? { kind: 'bonusCleared', points: bonus } : undefined);
  } else if (entry.type === 'bonus' && game.bonusTime === 0) {
    events.push({ type: 'timeUp', level: game.level });
    nextLevel(game, events, { kind: 'timeUp' });
  }
}

/** The Player ends the Run. A Run that is over already stays as it ended. */
export function quit(game: Game): GameEvent[] {
  const events: GameEvent[] = [];
  if (!game.cause) end(game, 'quit', events);
  return events;
}

/** One step of `STEP` seconds. */
export function step(game: Game, input: Input): GameEvent[] {
  const events: GameEvent[] = [];
  if (game.cause) return events;
  // The shout is only show: it runs out under the interstitial too.
  game.shout = countDown(game.shout);
  if (game.banner > 0) {
    game.banner = countDown(game.banner);
    return events;
  }

  const move = (input.right ? 1 : 0) - (input.left ? 1 : 0);
  game.heroX = Math.min(
    WIDTH - HERO_HALF,
    Math.max(HERO_HALF, game.heroX + move * HERO_SPEED * STEP),
  );
  game.invulnerable = Math.max(0, game.invulnerable - STEP);
  game.cooldown = Math.max(0, game.cooldown - STEP);
  tickPowerUps(game);
  game.clock += STEP;
  game.bonusTime = countDown(game.bonusTime);
  if (input.fire) fire(game, events);

  if (game.boss) {
    moveBoss(game, game.boss);
  } else if (game.enemies.length > 0) {
    moveFormation(game, events);
    if (game.cause) return events;
    moveSpecials(game, events);
    if (game.cause) return events;
    enemyFire(game);
  }
  // A Boss Level has no Bonus Target.
  if (levelEntry(game.level).type !== 'boss') moveBonusTarget(game);
  moveDrops(game, events);
  moveHeroShots(game, events);
  moveEnemyShots(game, events);
  if (!game.cause) finishLevel(game, events);
  return events;
}
