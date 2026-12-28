/** Draws the playfield in a skin. It only reads the state. */
import type { Fx } from './fx.ts';
import {
  BONUS_Y,
  CELL,
  type Enemy,
  enemyPosition,
  enemyTypeOf,
  type Game,
  HEIGHT,
  HERO_Y,
  WIDTH,
} from './rules.ts';
import { circle, type Ctx, line } from './skins/shapes.ts';
import type { Skin } from './skins/types.ts';

/** The Hero blinks while invulnerable; the blink stands still with the game. */
export const heroShown = (invulnerable: number) => Math.floor(invulnerable * 10) % 2 === 0;

/** Each band of ten Levels has its own sky: the second far hills, the third a pale moon. */
function levelSky(ctx: Ctx, skin: Skin, level: number) {
  const band = Math.floor((level - 1) / 10);
  if (band === 0) return;
  ctx.fillStyle = skin.bands[band - 1]!;
  ctx.fillRect(0, 0, WIDTH, HEIGHT - 14);
  if (band === 1) {
    for (let x = 0; x <= WIDTH; x += 200) circle(ctx, x, HEIGHT + 80, 160, 'rgba(0,0,0,0.25)');
  } else {
    circle(ctx, 110, 130, 46, 'rgba(255,240,200,0.18)');
  }
}

/** An enemy with the mark of its type, where the rules say it is. */
function drawEnemy(ctx: Ctx, skin: Skin, enemy: Enemy, time: number) {
  const { x, y } = enemyPosition(enemy);
  const { sway, dive } = enemyTypeOf(enemy.type);
  if (dive) circle(ctx, x, y, 21, enemy.dive ? 'rgba(255,60,60,0.55)' : 'rgba(255,60,60,0.25)');
  skin.enemy(ctx, { x, y, row: enemy.row }, time);
  // Armour, gone after the first hit.
  if (enemy.hp > 1) skin.armour(ctx, x, y);
  if (sway) {
    for (const side of [-1, 1]) {
      const out = x + side * 24;
      const inner = x + side * 19;
      line(ctx, '#80ffdb', 2, [out, y - 8, inner, y - 2, out, y + 4, inner, y + 10]);
    }
  }
}

export function render(
  ctx: Ctx,
  game: Readonly<Game>,
  skin: Skin,
  time: number,
  fx?: Fx,
): void {
  skin.background(ctx, time);
  levelSky(ctx, skin, game.level);
  // The shake moves what is on the field, not the sky behind it.
  if (fx) {
    const { x, y } = fx.offset();
    ctx.save();
    ctx.translate(x, y);
  }
  skin.shields(ctx, game.shields, CELL);
  for (const enemy of game.enemies) drawEnemy(ctx, skin, enemy, time);
  if (game.boss) skin.boss(ctx, game.boss, time);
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
