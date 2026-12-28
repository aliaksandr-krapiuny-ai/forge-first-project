/**
 * Lets the end-to-end test read a Run and bring it to a Level clear or Game Over. Installed only in
 * development and test builds: the caller checks, so that a production bundle drops this file.
 */
import { saveQueue } from './saves.ts';
import { BONUS_Y, type Game, HERO_Y, type PowerKind, STEP } from './rules.ts';

export interface TestHook {
  read: () => {
    level: number;
    score: number;
    lives: number;
    cause: Game['cause'];
    banner: number;
    heroX: number;
    shots: number;
    enemies: number;
    boss: { hp: number; maxHp: number } | null;
    bonusTime: number;
  };
  /** The last enemy is gone on the next step; on a Boss Level the Boss is defeated. */
  clearLevel: () => void;
  /** A shot that hits the Boss on the next step. */
  hitBoss: () => void;
  /** A shot that destroys the Boss on the next step. */
  defeatBoss: () => void;
  /** The time of a bonus Level ends on the next step. */
  expireBonus: () => void;
  /** The last Life is lost on the next step. */
  gameOver: () => void;
  /** A Power-up just above the Hero, collected on the next step. */
  placeDrop: (kind: PowerKind) => void;
  /** A Bonus Target above the Hero, with a shot just under it that hits it on the next step. */
  placeBonus: () => void;
  /** Submissions fail while true. */
  failSaves: (fail: boolean) => void;
}

declare global {
  interface Window {
    __holidayInvaders?: TestHook;
  }
}

/** The real `submit` of a service whose submissions were made to fail. */
const real = new WeakMap<object, ReturnType<typeof saveQueue>['service']['submit']>();

function failSaves(fail: boolean) {
  const { service } = saveQueue();
  const submit = real.get(service) ?? service.submit;
  real.set(service, submit);
  service.submit = fail ? () => Promise.reject(new Error('made to fail')) : submit;
}

export function installTestHook(current: () => Game): () => void {
  const hitBoss = () => {
    const game = current();
    if (!game.boss) return;
    game.banner = 0;
    game.shots.push({ x: game.boss.x, y: game.boss.y + 8 });
  };
  const defeatBoss = () => {
    const { boss } = current();
    if (boss) boss.hp = 1;
    hitBoss();
  };
  window.__holidayInvaders = {
    read() {
      const { level, score, lives, cause, banner, heroX, shots, enemies, boss, bonusTime } =
        current();
      return {
        level,
        score,
        lives,
        cause,
        banner,
        heroX,
        shots: shots.length,
        enemies: enemies.length,
        boss: boss && { hp: boss.hp, maxHp: boss.maxHp },
        bonusTime,
      };
    },
    clearLevel() {
      const game = current();
      game.banner = 0;
      game.enemies = [];
      defeatBoss();
    },
    hitBoss,
    defeatBoss,
    failSaves,
    expireBonus() {
      const game = current();
      game.banner = 0;
      game.bonusTime = STEP;
    },
    gameOver() {
      const game = current();
      Object.assign(game, { banner: 0, lives: 1, invulnerable: 0 });
      game.timers.shield = 0;
      game.enemyShots = [{ x: game.heroX, y: HERO_Y - 4 }];
    },
    placeDrop(kind) {
      const game = current();
      game.banner = 0;
      game.drops.push({ x: game.heroX, y: HERO_Y - 10, kind });
    },
    placeBonus() {
      const game = current();
      game.banner = 0;
      game.bonus = { x: game.heroX, dir: 1 };
      game.shots.push({ x: game.heroX, y: BONUS_Y + 12 });
    },
  };
  return () => delete window.__holidayInvaders;
}
