/** Draws the playfield in a skin. It only reads the state. */
import type { Fx } from './fx.ts';
import { BONUS_Y, CELL, type Game, HERO_Y } from './rules.ts';
import { circle, type Ctx } from './skins/shapes.ts';
import type { Skin } from './skins/types.ts';

/** The Hero blinks while invulnerable; the blink stands still with the game. */
export const heroShown = (invulnerable: number) => Math.floor(invulnerable * 10) % 2 === 0;

export function render(
  ctx: Ctx,
  game: Readonly<Game>,
  skin: Skin,
  time: number,
  fx?: Fx,
): void {
  skin.background(ctx, time);
  // The shake moves what is on the field, not the sky behind it.
  if (fx) {
    const { x, y } = fx.offset();
    ctx.save();
    ctx.translate(x, y);
  }
  skin.shields(ctx, game.shields, CELL);
  for (const enemy of game.enemies) {
    skin.enemy(ctx, enemy, time);
    // Armour, gone after the first hit.
    if (enemy.hp > 1) skin.armour(ctx, enemy.x, enemy.y);
  }
  if (game.bonus) skin.bonus(ctx, game.bonus.x, BONUS_Y);
  for (const shot of game.shots) {
    if (shot.strong) skin.strongShot(ctx, shot, time);
    else skin.shot(ctx, shot);
  }
  for (const shot of game.enemyShots) skin.enemyShot(ctx, shot);
  for (const drop of game.drops) {
    // The strong weapon's drop glows, so that it is worth running for.
    if (drop.kind === 'strong') {
      circle(ctx, drop.x, drop.y, 20 + Math.sin(time * 8) * 4, 'rgba(255,255,160,0.45)');
    }
    skin.drop(ctx, drop.x, drop.y, drop.kind);
  }
  if (game.timers.shield > 0) circle(ctx, game.heroX, HERO_Y - 6, 34, skin.bubble);
  if (heroShown(game.invulnerable)) skin.hero(ctx, game.heroX, HERO_Y);
  if (fx) {
    fx.draw(ctx);
    ctx.restore();
  }
}
