/** Draws the playfield in a skin. It only reads the state. */
import { CELL, type Game, HERO_Y } from './rules.ts';
import type { Ctx } from './skins/shapes.ts';
import type { Skin } from './skins/types.ts';

/** The Hero blinks while invulnerable; the blink stands still with the game. */
export const heroShown = (invulnerable: number) => Math.floor(invulnerable * 10) % 2 === 0;

export function render(ctx: Ctx, game: Readonly<Game>, skin: Skin, time: number): void {
  skin.background(ctx, time);
  skin.shields(ctx, game.shields, CELL);
  for (const enemy of game.enemies) {
    skin.enemy(ctx, enemy, time);
    // Armour, gone after the first hit.
    if (enemy.hp > 1) skin.armour(ctx, enemy.x, enemy.y);
  }
  for (const shot of game.shots) skin.shot(ctx, shot);
  for (const shot of game.enemyShots) skin.enemyShot(ctx, shot);
  if (heroShown(game.invulnerable)) skin.hero(ctx, game.heroX, HERO_Y);
}
