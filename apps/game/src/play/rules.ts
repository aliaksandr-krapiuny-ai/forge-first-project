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
  /** Sideways speed, of a spread shot. */
  vx?: number;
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
}

export interface Block {
  x: number;
  y: number;
}

export type EndCause = 'lives' | 'invaded' | 'completed';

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

/** One step less, ending at exactly 0: a rounding error adds no step. */
const countDown = (seconds: number) => (seconds - STEP < STEP / 2 ? 0 : seconds - STEP);

const wait = (random: () => number, { min, max }: { min: number; max: number }) =>
  min + random() * (max - min);

function buildShields(level: number): Block[] {
  const layout = byId(gameData.shieldLayouts, levelEntry(level).shields);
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
  byId(gameData.formations, entry.formation).rows.forEach((line, row) => {
    const type = byId(gameData.enemyTypes, entry.enemyRows[row]!);
    const points = gameData.scoring.rowPoints[row]! * type.pointsFactor;
    [...line].forEach((cell, col) => {
      if (cell !== '#') return;
      const place = { x: 120 + col * 54, y: entry.top + row * 42, row, col };
      enemies.push({ ...place, type: type.id, hp: type.hits, points });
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
  const { x, y, points } = enemy;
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

/** A strong shot clears the enemy fire and every enemy in its path; shields let it through. */
function sweep(game: Game, shot: Shot, events: GameEvent[]) {
  const half = gameData.powerUps.strong.width / 2;
  game.enemyShots = game.enemyShots.filter((s) => !hits(s, shot.x, shot.y, half + 4, 20));
  if (hitsBonus(game, shot, half)) takeBonus(game, events);
  const met = game.enemies.filter((e) => hits(shot, e.x, e.y, ENEMY_W / 2 + half, ENEMY_H / 2));
  for (const enemy of met) destroy(game, enemy, events);
}

/** The share of the Formation already destroyed. */
const thinned = (game: Game) => 1 - game.enemies.length / game.total;

function moveFormation(game: Game, events: GameEvent[]) {
  const { speed } = levelEntry(game.level);
  const dx = game.dir * speed * (1 + 4 * thinned(game) ** 2) * STEP;
  const xs = game.enemies.map((e) => e.x);
  const edge =
    game.dir === 1
      ? Math.max(...xs) + dx + ENEMY_W / 2
      : Math.min(...xs) + dx - ENEMY_W / 2;
  if (edge > WIDTH - 10 || edge < 10) {
    game.dir = game.dir === 1 ? -1 : 1;
    for (const e of game.enemies) e.y += 16;
  } else {
    for (const e of game.enemies) e.x += dx;
  }
  game.shields = game.shields.filter(
    (b) =>
      !game.enemies.some(
        (e) => Math.abs(b.x - e.x) < ENEMY_W / 2 && Math.abs(b.y - e.y) < ENEMY_H / 2,
      ),
  );
  if (game.enemies.some((e) => e.y + ENEMY_H / 2 >= HERO_Y - 16)) end(game, 'invaded', events);
}

function enemyFire(game: Game) {
  game.enemyCooldown -= STEP;
  if (game.enemyCooldown > 0) return;
  game.enemyCooldown = levelEntry(game.level).fireEvery / (1 + thinned(game));
  // Only the lowest enemy of a column shoots.
  const front = new Map<number, Enemy>();
  for (const e of game.enemies) {
    const known = front.get(e.col);
    if (!known || known.row < e.row) front.set(e.col, e);
  }
  const shooters = [...front.values()];
  const shooter = shooters[Math.floor(game.random() * shooters.length)];
  if (shooter) game.enemyShots.push({ x: shooter.x, y: shooter.y + 16 });
}

function moveHeroShots(game: Game, events: GameEvent[]) {
  game.shots = game.shots.filter((shot) => {
    const fromY = shot.y;
    shot.y -= HERO_SHOT_SPEED * STEP;
    shot.x += (shot.vx ?? 0) * STEP;
    if (shot.y < 0 || shot.x < 0 || shot.x > WIDTH) return false;
    if (shot.strong) {
      sweep(game, shot, events);
      return true;
    }
    if (hitsShield(game, shot, fromY)) return false;
    if (hitsBonus(game, shot)) {
      takeBonus(game, events);
      return false;
    }
    const enemy = game.enemies.find((e) => hits(shot, e.x, e.y, ENEMY_W / 2, ENEMY_H / 2));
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
    shot.y += ENEMY_SHOT_SPEED * STEP;
    return shot.y <= HEIGHT && !hitsShield(game, shot, fromY);
  });
  const hit = game.enemyShots.find((s) => hits(s, game.heroX, HERO_Y, HERO_HALF, 14));
  if (!hit) return;
  // An invulnerable or shielded Hero swallows the shot.
  if (game.invulnerable > 0 || game.timers.shield > 0) {
    game.enemyShots = game.enemyShots.filter((s) => s !== hit);
    return;
  }
  game.lives -= 1;
  game.enemyShots = [];
  game.invulnerable = INVULNERABLE_SECONDS;
  events.push({ type: 'lifeLost', lives: game.lives, x: game.heroX, y: HERO_Y });
  if (game.lives <= 0) end(game, 'lives', events);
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

function clearLevel(game: Game, events: GameEvent[]) {
  const bonus = gameData.scoring.levelClearBonus;
  events.push({ type: 'levelCleared', level: game.level, bonus });
  addScore(game, bonus, events);
  game.shout = SHOUT_SECONDS;
  if (game.level >= LAST_LEVEL) {
    end(game, 'completed', events);
    return;
  }
  loadLevel(game, game.level + 1);
  events.push({ type: 'levelStarted', level: game.level });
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
  if (input.fire) fire(game, events);

  if (game.enemies.length > 0) {
    moveFormation(game, events);
    if (game.cause) return events;
    enemyFire(game);
  }
  moveBonusTarget(game);
  moveDrops(game, events);
  moveHeroShots(game, events);
  moveEnemyShots(game, events);
  if (!game.cause && game.enemies.length === 0) clearLevel(game, events);
  return events;
}
