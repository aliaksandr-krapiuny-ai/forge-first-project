/**
 * The short-lived show over the playfield: bursts, floating labels and screen shake. It is fed with
 * the events of the rules and never changes the game.
 */
import { strings } from '../strings.ts';
import { type GameEvent, type PowerKind, WIDTH } from './rules.ts';
import type { Ctx } from './skins/shapes.ts';
import type { Skin } from './skins/types.ts';

export const SHAKE_SECONDS = 0.3;
/** How far the playfield may move, in units either way. */
export const SHAKE = 4;
export const BOSS_HIT_SHAKE_SECONDS = 0.12;
export const BOSS_DOWN_SHAKE_SECONDS = 0.5;
export const MAX_PARTICLES = 160;
export const LABEL_SECONDS = 1;
const PARTICLE_SECONDS = 0.5;
const FEW = 3;
const SOME = 8;
const MANY = 40;
/** With reduced motion: this share of the particles and of the shake. */
const CALM = 0.25;
const LABEL_COLOR = '#fff3b0';

type Look = Pick<Skin, 'spark' | 'strongName'>;

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  color: string;
}

export interface Label {
  x: number;
  y: number;
  text: string;
  life: number;
}

export function createFx(calm = false, random: () => number = Math.random) {
  let particles: Particle[] = [];
  let labels: Label[] = [];
  let shake = 0;
  let offset = { x: 0, y: 0 };
  const share = calm ? CALM : 1;

  function burst(x: number, y: number, count: number, color: string) {
    for (let i = 0; i < Math.ceil(count * share); i++) {
      const angle = random() * Math.PI * 2;
      const speed = 40 + random() * (count === MANY ? 240 : 110);
      const vx = Math.cos(angle) * speed;
      const vy = Math.sin(angle) * speed;
      particles.push({ x, y, vx, vy, life: PARTICLE_SECONDS, color });
    }
    particles = particles.slice(-MAX_PARTICLES);
  }

  function label(x: number, y: number, text: string) {
    // Inside the field, and above a label that has just appeared in the same place.
    const at = { x: Math.min(WIDTH - 40, Math.max(40, x)), y: Math.max(14, y) };
    const taken = () =>
      labels.some((l) => Math.abs(l.x - at.x) < 60 && Math.abs(l.y - at.y) < 16);
    while (taken() && at.y > 16) at.y -= 16;
    labels.push({ ...at, text, life: LABEL_SECONDS });
  }

  /** A shorter shake never cuts a longer one off. */
  const quake = (seconds: number) => (shake = Math.max(shake, seconds));

  const nameOf = (kind: Exclude<PowerKind, 'life'>, look: Look) =>
    kind === 'strong' ? look.strongName : strings.play.powerUps[kind];

  return {
    add(event: GameEvent, look: Look) {
      const { spark } = look;
      switch (event.type) {
        case 'enemyHit':
          burst(event.x, event.y, FEW, spark);
          break;
        case 'enemyDestroyed':
        case 'bonusHit':
          burst(event.x, event.y, SOME, spark);
          label(event.x, event.y, `+${event.points}`);
          break;
        case 'pickup': {
          const strong = event.kind === 'strong';
          burst(event.x, event.y, strong ? MANY : SOME, spark);
          if (strong) quake(SHAKE_SECONDS);
          // A collected Life is named by its `life` event.
          if (event.kind !== 'life') label(event.x, event.y, nameOf(event.kind, look));
          break;
        }
        case 'life':
          label(event.x, event.y, event.full ? strings.play.livesFull : strings.play.extraLife);
          break;
        case 'lifeLost':
          burst(event.x, event.y, MANY, spark);
          quake(SHAKE_SECONDS);
          break;
        case 'bossHit':
          burst(event.x, event.y, FEW, spark);
          quake(BOSS_HIT_SHAKE_SECONDS);
          break;
        case 'bossDefeated':
          burst(event.x, event.y, MANY, spark);
          label(event.x, event.y, strings.play.bossBonus(event.points.toLocaleString('en-US')));
          quake(BOSS_DOWN_SHAKE_SECONDS);
          break;
      }
    },
    update(dt: number) {
      shake = Math.max(0, shake - dt);
      const reach = shake > 0 ? SHAKE * share : 0;
      offset = { x: (random() * 2 - 1) * reach, y: (random() * 2 - 1) * reach };
      particles = particles.filter((p) => {
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        return (p.life -= dt) > 0;
      });
      labels = labels.filter((l) => {
        l.y -= 40 * dt;
        return (l.life -= dt) > 0;
      });
    },
    clear() {
      particles = [];
      labels = [];
      shake = 0;
      offset = { x: 0, y: 0 };
    },
    /** How far to move the playfield; it changes only on `update`, so a pause holds it still. */
    offset: () => offset,
    particles: (): readonly Readonly<Particle>[] => particles,
    labels: (): readonly Readonly<Label>[] => labels,
    draw(ctx: Ctx) {
      for (const p of particles) {
        ctx.globalAlpha = Math.min(1, p.life * 2);
        ctx.fillStyle = p.color;
        ctx.fillRect(p.x - 2, p.y - 2, 4, 4);
      }
      ctx.font = '700 14px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#0b1026';
      ctx.fillStyle = LABEL_COLOR;
      for (const l of labels) {
        ctx.globalAlpha = Math.min(1, l.life * 2);
        ctx.strokeText(l.text, l.x, l.y);
        ctx.fillText(l.text, l.x, l.y);
      }
      ctx.globalAlpha = 1;
    },
  };
}

export type Fx = ReturnType<typeof createFx>;
