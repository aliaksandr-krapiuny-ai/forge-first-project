/** Defender of the Fatherland Day (design row K3.5). */
import { strings } from '../../strings.ts';
import { cues, defenderTune } from '../audio/sounds.ts';
import { HEIGHT, HERO_SHOT_SPEED, WIDTH } from '../rules.ts';
import { circle, type Ctx, letter, line, polygon, powerLook, sky, star } from './shapes.ts';
import type { Skin } from './types.ts';

/** The `defender-*` colours of the design. */
const colors = {
  skyTop: '#010404',
  skyBottom: '#0e2620',
  floor: '#3b4a3f',
  shield: '#7d8f9f',
  armour: '#ffffff',
  hull: '#dbe5ee',
  wing: '#7f98ac',
  redStar: '#e5252a',
  raiderBack: '#c9d65b',
  raiderMiddle: '#8fbf7f',
  raiderFront: '#8ea3b8',
  plasma: '#b9ff66',
};

/** Hull colour, from the back row to the front one. */
const hulls = [
  colors.raiderBack,
  colors.raiderMiddle,
  colors.raiderMiddle,
  colors.raiderFront,
  colors.raiderFront,
];

/** An enemy starship, nose down: swept wings in the upper rows, saucers in the front ones. */
function raider(ctx: Ctx, x: number, y: number, row: number, time: number) {
  const color = hulls[row]!;
  ctx.save();
  ctx.translate(x, y);
  if (row < 3) {
    polygon(ctx, color, [0, 14, -18, -12, -8, -7, 0, -13, 8, -7, 18, -12]);
    circle(ctx, 0, -1, 4, '#0a0f14');
    circle(ctx, 0, -1, 2, '#c77dff');
  } else {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.ellipse(0, 2, 18, 7, 0, 0, Math.PI * 2);
    ctx.fill();
    circle(ctx, 0, -3, 7, '#4a6076');
    const lit = Math.floor(time * 4) % 3;
    for (let i = -1; i <= 1; i++) {
      circle(ctx, i * 10, 3, 2, i + 1 === lit ? '#e9ff70' : '#2a3540');
    }
  }
  ctx.restore();
}

export const defender: Skin = {
  id: 'defender',
  name: strings.play.defender,
  startLabel: strings.play.startDefender,
  sound: { music: defenderTune, cues },
  shout: strings.play.shouts.defender,
  voicePitch: 0.9,
  strongName: strings.play.strongNames.defender,
  spark: '#e9ff70',
  bubble: 'rgba(76,201,240,0.3)',
  bands: ['rgba(60,60,160,0.25)', 'rgba(150,50,20,0.25)'],
  bossHealth: '#c9d65b',

  background(ctx, time) {
    sky(ctx, WIDTH, HEIGHT, colors.skyTop, colors.skyBottom);
    // A ringed planet far away.
    circle(ctx, 660, 420, 70, '#17382f');
    line(ctx, '#2c5a4b', 4, [560, 448, 760, 392]);
    // Stars streaking past.
    for (let i = 0; i < 55; i++) {
      const y = (i * 89 + time * (60 + (i % 5) * 35)) % HEIGHT;
      ctx.fillStyle = 'rgba(214,255,240,0.4)';
      ctx.fillRect((i * 173) % WIDTH, y, 1.5, 4 + (i % 5) * 2);
    }
    // A striped deck.
    ctx.fillStyle = colors.floor;
    ctx.fillRect(0, HEIGHT - 14, WIDTH, 14);
    for (let x = 0; x < WIDTH; x += 32) {
      polygon(ctx, '#d9b526', [
        x, HEIGHT - 14, x + 12, HEIGHT - 14, x + 4, HEIGHT - 8, x - 8, HEIGHT - 8,
      ]);
    }
  },

  /** A starship with a red star on its hull. */
  hero(ctx, x, y) {
    ctx.save();
    ctx.translate(x, y);
    polygon(ctx, '#ffb703', [-9, 15, -5, 24, -1, 15]);
    polygon(ctx, '#ffb703', [1, 15, 5, 24, 9, 15]);
    polygon(ctx, colors.wing, [-26, 16, -8, -4, -8, 14]);
    polygon(ctx, colors.wing, [26, 16, 8, -4, 8, 14]);
    polygon(ctx, colors.hull, [0, -28, 11, -8, 12, 16, -12, 16, -11, -8]);
    star(ctx, 0, 3, 9, colors.redStar);
    circle(ctx, 0, -14, 3.5, '#1d3557');
    ctx.restore();
  },

  enemy(ctx, e, time) {
    raider(ctx, e.x, e.y, e.row, time);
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

  /** A dreadnought, then a ring station, then a twin-hulled flagship. */
  boss(ctx, { x, y, rank }, time) {
    if (rank === 2) {
      ctx.strokeStyle = colors.raiderFront;
      ctx.lineWidth = 14;
      ctx.beginPath();
      ctx.arc(x, y, 46, 0, Math.PI * 2);
      ctx.stroke();
      line(ctx, colors.raiderFront, 8, [x - 60, y, x + 60, y]);
      circle(ctx, x, y, 22, '#4a6076');
      for (let i = 0; i < 6; i++) {
        const angle = time + (i * Math.PI) / 3;
        circle(ctx, x + Math.cos(angle) * 46, y + Math.sin(angle) * 46, 4, '#e9ff70');
      }
    } else if (rank >= 3) {
      for (const side of [-1, 1]) {
        polygon(ctx, '#7b5ea7', [
          x + side * 20, y - 44, x + side * 66, y - 30,
          x + side * 46, y + 50, x + side * 28, y + 24,
        ]);
        circle(ctx, x + side * 46, y - 12, 6, '#e9ff70');
      }
      polygon(ctx, '#b8a1d9', [x - 30, y - 20, x + 30, y - 20, x, y + 46]);
    } else {
      polygon(ctx, colors.raiderMiddle, [
        x, y + 48, x - 62, y - 14, x - 40, y - 36, x + 40, y - 36, x + 62, y - 14,
      ]);
      polygon(ctx, '#5c8a52', [x, y + 30, x - 28, y - 22, x + 28, y - 22]);
      for (const side of [-40, 0, 40]) circle(ctx, x + side, y - 34, 6, '#e9ff70');
    }
    // The core that pulses.
    circle(ctx, x, y, 11, '#0a0f14');
    circle(ctx, x, y, 6 + Math.sin(time * 5) * 2, '#c77dff');
  },

  /** A missile with its exhaust; spread, a laser beam along its line of flight. */
  shot(ctx, s) {
    if (s.spread) {
      const lean = (-(s.vx ?? 0) / HERO_SHOT_SPEED) * 24;
      line(ctx, 'rgba(76,201,240,0.45)', 7, [s.x, s.y - 12, s.x + lean, s.y + 12]);
      line(ctx, '#e0fbff', 2, [s.x, s.y - 12, s.x + lean, s.y + 12]);
      return;
    }
    polygon(ctx, colors.redStar, [s.x, s.y - 12, s.x - 4, s.y - 4, s.x + 4, s.y - 4]);
    ctx.fillStyle = colors.hull;
    ctx.fillRect(s.x - 3, s.y - 4, 6, 12);
    polygon(ctx, colors.redStar, [s.x - 7, s.y + 10, s.x - 3, s.y + 2, s.x + 3, s.y + 2, s.x + 7, s.y + 10]);
    circle(ctx, s.x, s.y + 13, 3, '#ffb703');
  },

  /** A blue-white beam. */
  strongShot(ctx, s, time) {
    const width = 54 + Math.sin(time * 30) * 6;
    ctx.fillStyle = 'rgba(76,201,240,0.4)';
    ctx.fillRect(s.x - width / 2, s.y - 30, width, 70);
    ctx.fillStyle = '#4cc9f0';
    ctx.fillRect(s.x - 16, s.y - 30, 32, 70);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(s.x - 6, s.y - 30, 12, 70);
  },

  /** A supply satellite. */
  bonus(ctx, x, y) {
    ctx.fillStyle = '#4895ef';
    ctx.fillRect(x - 24, y - 8, 14, 16);
    ctx.fillRect(x + 10, y - 8, 14, 16);
    line(ctx, '#dbe5ee', 2, [x - 12, y, x + 12, y]);
    circle(ctx, x, y, 9, '#ffd166');
  },

  /** A supply crate. */
  drop(ctx, x, y, kind) {
    const [color, mark] = powerLook[kind];
    polygon(ctx, color, [x - 6, y - 12, x + 6, y - 12, x + 13, y, x + 6, y + 12, x - 6, y + 12, x - 13, y]);
    letter(ctx, mark, x, y);
  },

  /** A plasma bolt. */
  enemyShot(ctx, s) {
    ctx.fillStyle = 'rgba(120,255,80,0.35)';
    ctx.beginPath();
    ctx.ellipse(s.x, s.y, 5, 10, 0, 0, Math.PI * 2);
    ctx.fill();
    circle(ctx, s.x, s.y + 2, 3, colors.plasma);
  },
};
