/**
 * Lets the end-to-end test read a Run and bring it to a Level clear or Game Over. Installed only in
 * development and test builds: the caller checks, so that a production bundle drops this file.
 */
import { BONUS_Y, type Game, HERO_Y, type PowerKind } from './rules.ts';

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
  };
  /** The last enemy is gone on the next step. */
  clearLevel: () => void;
  /** The last Life is lost on the next step. */
  gameOver: () => void;
  /** A Power-up just above the Hero, collected on the next step. */
  placeDrop: (kind: PowerKind) => void;
  /** A Bonus Target above the Hero, with a shot just under it that hits it on the next step. */
  placeBonus: () => void;
}

declare global {
  interface Window {
    __holidayInvaders?: TestHook;
  }
}

export function installTestHook(current: () => Game): () => void {
  window.__holidayInvaders = {
    read() {
      const { level, score, lives, cause, banner, heroX, shots, enemies } = current();
      return {
        level,
        score,
        lives,
        cause,
        banner,
        heroX,
        shots: shots.length,
        enemies: enemies.length,
      };
    },
    clearLevel() {
      const game = current();
      game.banner = 0;
      game.enemies = [];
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
