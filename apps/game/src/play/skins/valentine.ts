/** Saint Valentine's Day (design row K3.4). */
import { strings } from '../../strings.ts';
import { cues, valentineTune } from '../audio/sounds.ts';
import { HEIGHT, WIDTH } from '../rules.ts';
import { circle, type Ctx, heart, letter, line, polygon, powerLook, sky } from './shapes.ts';
import type { Skin } from './types.ts';

/** The `valentine-*` colours of the design. */
const colors = {
  skyTop: '#2b0a3d',
  skyBottom: '#8a1c4a',
  floor: '#e85d8a',
  shield: '#ff8fab',
  armour: '#ffd166',
  shot: '#ff2e55',
  robe: '#fff5f7',
  sash: '#e5254b',
  cloud: '#ffc2d1',
  flameBack: '#c77dff',
  flameMiddle: '#ff5400',
  flameFront: '#ffaa00',
};

/** Outer and inner flame colour, from the back row to the front one. */
const flames: [string, string][] = [
  [colors.flameBack, '#f1d4ff'],
  [colors.flameMiddle, '#ffd000'],
  [colors.flameMiddle, '#ffd000'],
  [colors.flameFront, '#fff3b0'],
  [colors.flameFront, '#fff3b0'],
];

function flame(ctx: Ctx, y: number, w: number, h: number, color: string, sway: number) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(-w, y);
  ctx.quadraticCurveTo(-w * 1.1, y - h * 0.55, -w * 0.45, y - h * 0.75);
  ctx.quadraticCurveTo(-w * 0.3, y - h * 0.45, sway, y - h);
  ctx.quadraticCurveTo(w * 0.35, y - h * 0.5, w * 0.6, y - h * 0.7);
  ctx.quadraticCurveTo(w * 1.2, y - h * 0.3, w, y);
  ctx.quadraticCurveTo(0, y + h * 0.25, -w, y);
  ctx.fill();
}

/** Flames on two crossed logs, with angry eyes. */
function bonfire(
  ctx: Ctx,
  x: number,
  y: number,
  [outer, inner]: [string, string],
  time: number,
  scale = 1,
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  const sway = Math.sin(time * 7 + x * 0.05) * 3;
  flame(ctx, 8, 13, 26, outer, sway);
  flame(ctx, 9, 7, 15, inner, -sway * 0.5);
  line(ctx, '#8a5a3b', 5, [-15, 8, 15, 15]);
  line(ctx, '#a9714b', 5, [15, 8, -15, 15]);
  line(ctx, '#3a0d12', 2, [-7, -2, -2, 1]);
  line(ctx, '#3a0d12', 2, [7, -2, 2, 1]);
  circle(ctx, -4, 3, 2, '#3a0d12');
  circle(ctx, 4, 3, 2, '#3a0d12');
  ctx.restore();
}

/** The great bonfire of each rank; the third burns blue. */
const bossFlames: [string, string][] = [
  ['#ff5400', '#ffd000'],
  ['#e5254b', '#ffd000'],
  ['#4cc9f0', '#e0fbff'],
];

export const valentine: Skin = {
  id: 'valentine',
  name: strings.play.valentine,
  startLabel: strings.play.startValentine,
  sound: { music: valentineTune, cues },
  shout: strings.play.shouts.valentine,
  voicePitch: 1.5,
  strongName: strings.play.strongNames.valentine,
  spark: '#ff8fab',
  bubble: 'rgba(255,194,209,0.35)',
  bands: ['rgba(255,120,60,0.2)', 'rgba(40,20,120,0.35)'],
  bossHealth: '#ffaa00',

  background(ctx, time) {
    sky(ctx, WIDTH, HEIGHT, colors.skyTop, colors.skyBottom);
    // Hearts drifting up.
    for (let i = 0; i < 28; i++) {
      const y = HEIGHT - ((i * 137 + time * (14 + (i % 3) * 9)) % HEIGHT);
      const x = ((i * 149) % WIDTH) + Math.sin(time + i) * 10;
      heart(ctx, x, y, 3 + (i % 4) * 2, 'rgba(255,183,205,0.22)');
    }
    // A scalloped floor.
    ctx.fillStyle = colors.floor;
    ctx.fillRect(0, HEIGHT - 14, WIDTH, 14);
    for (let x = 10; x < WIDTH; x += 40) circle(ctx, x, HEIGHT - 14, 6, colors.floor);
  },

  /** Saint Valentine: halo, white robe with a red sash, a bow, on a cloud. */
  hero(ctx, x, y) {
    ctx.save();
    ctx.translate(x, y);
    polygon(ctx, colors.robe, [-7, -10, 7, -10, 13, 10, -13, 10]);
    line(ctx, colors.sash, 4, [-6, -9, 8, 6]);
    circle(ctx, 0, -16, 7, '#f0c4a0');
    ctx.strokeStyle = '#ffd166';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.ellipse(0, -27, 10, 3.5, 0, 0, Math.PI * 2); // halo
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(14, -6, 12, -Math.PI * 0.42, Math.PI * 0.42); // bow
    ctx.stroke();
    for (const [dx, dy, r] of [
      [-17, 13, 8],
      [-6, 14, 10],
      [8, 14, 10],
      [18, 13, 7],
    ] as const) {
      circle(ctx, dx, dy, r, colors.cloud);
    }
    ctx.restore();
  },

  enemy(ctx, e, time) {
    bonfire(ctx, e.x, e.y, flames[e.row]!, time);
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

  /** A great bonfire; then with torches beside it; then a blue pyre on a stone bowl. */
  boss(ctx, { x, y, rank }, time) {
    if (rank === 2) {
      bonfire(ctx, x - 52, y + 14, flames[0]!, time, 1.6);
      bonfire(ctx, x + 52, y + 14, flames[0]!, time, 1.6);
    }
    if (rank >= 3) {
      for (let i = -2; i <= 2; i++) {
        ctx.save();
        ctx.translate(x + i * 24, y + 26);
        flame(ctx, 0, 16, 70 - Math.abs(i) * 10, '#4361ee', Math.sin(time * 6 + i) * 6);
        ctx.restore();
      }
      polygon(ctx, '#8d99ae', [x - 66, y + 30, x + 66, y + 30, x + 40, y + 50, x - 40, y + 50]);
    }
    bonfire(ctx, x, y, bossFlames[rank - 1]!, time, rank >= 3 ? 2.6 : 3.2);
  },

  /** A heart; spread, a volley in which each shot trails two smaller hearts. */
  shot(ctx, s) {
    if (s.spread) {
      const vx = s.vx ?? 0;
      heart(ctx, s.x, s.y - 2, 7, '#ff4d8d');
      heart(ctx, s.x - vx * 0.025, s.y + 11, 4.5, '#ff8fab');
      heart(ctx, s.x - vx * 0.045, s.y + 21, 3, '#ffc2d1');
      return;
    }
    heart(ctx, s.x, s.y, 7, colors.shot);
    circle(ctx, s.x - 3, s.y - 3, 1.5, '#fff');
  },

  /** A giant beating heart. */
  strongShot(ctx, s, time) {
    const size = 30 + Math.sin(time * 18) * 3;
    heart(ctx, s.x, s.y + 34, 12, 'rgba(255,143,171,0.5)');
    heart(ctx, s.x, s.y, size, '#ff2e63');
    heart(ctx, s.x, s.y, size * 0.55, '#ffc2d1');
  },

  /** A love letter. */
  bonus(ctx, x, y) {
    ctx.fillStyle = '#fff5f7';
    ctx.fillRect(x - 19, y - 12, 38, 24);
    line(ctx, '#c9788f', 2, [x - 19, y - 12, x, y + 3, x + 19, y - 12]);
    heart(ctx, x, y + 2, 6, '#e5254b');
  },

  /** A candy heart. */
  drop(ctx, x, y, kind) {
    const [color, mark] = powerLook[kind];
    heart(ctx, x, y, 13, color);
    letter(ctx, mark, x, y - 1);
  },

  /** A falling spark; it flickers as it falls. */
  enemyShot(ctx, s) {
    const flick = Math.sin(s.y / 11) * 2;
    polygon(ctx, '#ff7b00', [s.x - 5, s.y, s.x + flick, s.y - 13, s.x + 5, s.y]);
    circle(ctx, s.x, s.y, 5, '#ff7b00');
    circle(ctx, s.x, s.y + 1, 2.5, '#fff3b0');
  },
};
