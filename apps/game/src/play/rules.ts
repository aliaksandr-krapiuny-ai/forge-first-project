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

const HERO_SPEED = 320;
const SHOT_SPEED = 520;
const ENEMY_SHOT_SPEED = 220;
const SHIELD_Y = 480;

export interface Input {
  left: boolean;
  right: boolean;
  fire: boolean;
}

export interface Shot {
  x: number;
  y: number;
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
  | { type: 'enemyHit' }
  | { type: 'enemyDestroyed'; points: number }
  | { type: 'lifeLost'; lives: number }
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
  if (game.cooldown > 0 || game.shots.length >= MAX_HERO_SHOTS) return;
  game.cooldown = FIRE_SECONDS;
  game.shots.push({ x: game.heroX, y: HERO_Y - 24 });
  events.push({ type: 'fire' });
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
    shot.y -= SHOT_SPEED * STEP;
    if (shot.y < 0 || hitsShield(game, shot, fromY)) return false;
    const enemy = game.enemies.find((e) => hits(shot, e.x, e.y, ENEMY_W / 2, ENEMY_H / 2));
    if (!enemy) return true;
    enemy.hp -= 1;
    if (enemy.hp > 0) {
      events.push({ type: 'enemyHit' });
    } else {
      game.enemies.splice(game.enemies.indexOf(enemy), 1);
      game.score += enemy.points;
      events.push({ type: 'enemyDestroyed', points: enemy.points });
    }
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
  // An invulnerable Hero swallows the shot.
  if (game.invulnerable > 0) {
    game.enemyShots = game.enemyShots.filter((s) => s !== hit);
    return;
  }
  game.lives -= 1;
  game.enemyShots = [];
  game.invulnerable = INVULNERABLE_SECONDS;
  events.push({ type: 'lifeLost', lives: game.lives });
  if (game.lives <= 0) end(game, 'lives', events);
}

function clearLevel(game: Game, events: GameEvent[]) {
  const bonus = gameData.scoring.levelClearBonus;
  game.score += bonus;
  events.push({ type: 'levelCleared', level: game.level, bonus });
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
  if (game.banner > 0) {
    // Counted in steps, so that a rounding error adds none.
    game.banner = game.banner - STEP < STEP / 2 ? 0 : game.banner - STEP;
    return events;
  }

  const move = (input.right ? 1 : 0) - (input.left ? 1 : 0);
  game.heroX = Math.min(
    WIDTH - HERO_HALF,
    Math.max(HERO_HALF, game.heroX + move * HERO_SPEED * STEP),
  );
  game.invulnerable = Math.max(0, game.invulnerable - STEP);
  game.cooldown = Math.max(0, game.cooldown - STEP);
  if (input.fire) fire(game, events);

  if (game.enemies.length > 0) {
    moveFormation(game, events);
    if (game.cause) return events;
    enemyFire(game);
  }
  moveHeroShots(game, events);
  moveEnemyShots(game, events);
  if (!game.cause && game.enemies.length === 0) clearLevel(game, events);
  return events;
}
