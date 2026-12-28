import { strings } from '../../strings.ts';
import { christmasTune, cues } from '../audio/sounds.ts';
import { HEIGHT, WIDTH } from '../rules.ts';
import { circle, type Ctx, polygon } from './shapes.ts';
import type { Skin } from './types.ts';

/** The `game-*` colours of the design. */
const colors = {
  sky: '#0b1026',
  snow: '#e8eeff',
  shield: '#80b918',
  coal: '#ff5400',
  coalCore: '#2b2b2b',
  popper: '#ffd166',
  impFront: '#2a9d8f',
  impMiddle: '#ff7b00',
  impBack: '#e5383b',
  armour: '#dbe5ee',
  santaRed: '#e63946',
  sleighRed: '#c1121f',
};

/** From the back row to the front one. */
const rowColors = [
  colors.impBack,
  colors.impMiddle,
  colors.impMiddle,
  colors.impFront,
  colors.impFront,
];

/** A devil with horns. */
function imp(ctx: Ctx, x: number, y: number, color: string, wink: boolean) {
  ctx.save();
  ctx.translate(x, y);
  polygon(ctx, '#ffe2a8', [-14, -6, -16, -18, -6, -11]);
  polygon(ctx, '#ffe2a8', [14, -6, 16, -18, 6, -11]);
  circle(ctx, 0, 0, 14, color);
  circle(ctx, -5, -3, 3.5, '#fff');
  circle(ctx, 5, -3, 3.5, '#fff');
  circle(ctx, -5, -3, 1.5, '#111');
  circle(ctx, 5, -3, 1.5, '#111');
  ctx.fillStyle = '#111';
  ctx.fillRect(-6, 5, 12, wink ? 2 : 4);
  polygon(ctx, color, [-10, 8, -16, 16, -4, 12]);
  polygon(ctx, color, [10, 8, 16, 16, 4, 12]);
  ctx.restore();
}

export const christmas: Skin = {
  id: 'christmas',
  name: strings.play.christmas,
  startLabel: strings.play.startChristmas,
  sound: { music: christmasTune, cues },

  background(ctx, time) {
    ctx.fillStyle = colors.sky;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
    // Falling snow.
    for (let i = 0; i < 70; i++) {
      const y = (i * 97 + time * (18 + (i % 4) * 8)) % HEIGHT;
      circle(ctx, (i * 131) % WIDTH, y, 1 + (i % 3) * 0.5, 'rgba(255,255,255,0.45)');
    }
    ctx.fillStyle = colors.snow;
    ctx.fillRect(0, HEIGHT - 14, WIDTH, 14);
  },

  /** Santa in a sleigh. */
  hero(ctx, x, y) {
    ctx.save();
    ctx.translate(x, y);
    circle(ctx, 0, -10, 8, '#ffd9b8');
    circle(ctx, 0, -4, 7, '#f5f7ff'); // beard
    polygon(ctx, colors.santaRed, [-9, -15, 9, -15, 6, -28]);
    circle(ctx, 6, -28, 3, '#f5f7ff');
    ctx.fillStyle = colors.sleighRed;
    ctx.beginPath();
    ctx.roundRect(-24, -2, 48, 14, [2, 2, 10, 10]);
    ctx.fill();
    ctx.strokeStyle = colors.popper; // the gold runner
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-24, 17);
    ctx.lineTo(20, 17);
    ctx.quadraticCurveTo(30, 15, 27, 6);
    ctx.stroke();
    ctx.restore();
  },

  enemy(ctx, e, time) {
    imp(ctx, e.x, e.y, rowColors[e.row]!, Math.floor(time * 2) % 2 === 0);
  },

  armour(ctx, x, y) {
    ctx.strokeStyle = colors.armour;
    ctx.lineWidth = 2;
    ctx.strokeRect(x - 21, y - 18, 42, 35);
  },

  shields(ctx, blocks, size) {
    ctx.fillStyle = colors.shield;
    for (const block of blocks) ctx.fillRect(block.x, block.y, size, size);
  },

  /** A party popper. */
  shot(ctx, s) {
    polygon(ctx, colors.popper, [s.x, s.y - 9, s.x - 5, s.y + 6, s.x + 5, s.y + 6]);
    circle(ctx, s.x, s.y + 10, 2, '#ff6b9a');
  },

  /** A lump of coal. */
  enemyShot(ctx, s) {
    circle(ctx, s.x, s.y, 5, colors.coal);
    circle(ctx, s.x, s.y, 3, colors.coalCore);
  },
};
