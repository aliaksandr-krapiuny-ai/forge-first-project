import { describe, expect, it } from 'vitest';
import { render } from '../render.ts';
import { createRun } from '../rules.ts';
import { skins } from './index.ts';
import type { Ctx } from './shapes.ts';

/** Records what is drawn: every method is noted, every property can be set. */
function recorder() {
  const calls: string[] = [];
  const colors: unknown[] = [];
  const gradient = { addColorStop: (_: number, color: string) => colors.push(color) };
  const ctx = new Proxy({} as Record<string, unknown>, {
    get: (target, name: string) =>
      name in target
        ? target[name]
        : (...args: unknown[]) => {
            if (args.some((arg) => typeof arg === 'number' && !Number.isFinite(arg))) {
              throw new Error(`${name} got ${args.join()}`);
            }
            calls.push(name);
            return name === 'createLinearGradient' ? gradient : undefined;
          },
    set: (target, name: string, value) => {
      if (name === 'fillStyle' || name === 'strokeStyle') colors.push(value);
      target[name] = value;
      return true;
    },
  }) as unknown as Ctx;
  return { ctx, calls, colors };
}

describe.each(skins)('the $id skin', (skin) => {
  it('supplies its names, tune and cues', () => {
    expect(skin.name).toBeTruthy();
    expect(skin.startLabel).toBeTruthy();
    expect(skin.sound.music.melody.length).toBeGreaterThan(0);
    expect(Object.keys(skin.sound.cues)).toHaveLength(11);
    expect(skin.shout).toBeTruthy();
    expect(skin.strongName).toBeTruthy();
  });

  const PARTS = [
    'background',
    'hero',
    'enemy',
    'armour',
    'shields',
    'shot',
    'enemyShot',
    'strongShot',
    'bonus',
    'drop',
    'boss',
  ] as const;

  it.each(PARTS)(
    'draws its %s',
    (part) => {
      const { ctx, calls } = recorder();
      const at = { x: 100, y: 100 };
      const draw = {
        background: () => skin.background(ctx, 3),
        hero: () => skin.hero(ctx, at.x, at.y),
        enemy: () => [0, 1, 2, 3, 4].forEach((row) => skin.enemy(ctx, { ...at, row }, 3)),
        armour: () => skin.armour(ctx, at.x, at.y),
        shields: () => skin.shields(ctx, [at], 8),
        shot: () => {
          skin.shot(ctx, at);
          [-110, 0, 110].forEach((vx) => skin.shot(ctx, { ...at, vx, spread: true }));
        },
        strongShot: () => skin.strongShot(ctx, at, 3),
        bonus: () => skin.bonus(ctx, at.x, at.y),
        drop: () =>
          (['rapid', 'spread', 'shield', 'life', 'strong'] as const).forEach((kind) =>
            skin.drop(ctx, at.x, at.y, kind),
          ),
        enemyShot: () => skin.enemyShot(ctx, at),
        boss: () => [1, 2, 3].forEach((rank) => skin.boss(ctx, { ...at, rank }, 3)),
      };
      draw[part]();
      expect(calls.length).toBeGreaterThan(0);
    },
  );

  it('draws the spread shot unlike the base one', () => {
    const drawn = (spread: boolean) => {
      const { ctx, calls, colors } = recorder();
      skin.shot(ctx, { x: 100, y: 100, vx: 110, spread });
      return [...calls, ...colors].join();
    };
    expect(drawn(true)).not.toBe(drawn(false));
  });

  it('draws each of its three Bosses unlike the others', () => {
    const drawn = [1, 2, 3].map((rank) => {
      const { ctx, calls, colors } = recorder();
      skin.boss(ctx, { x: 400, y: 130, rank }, 3);
      return [...calls, ...colors].join();
    });
    expect(new Set(drawn).size).toBe(3);
  });

  it.each([10, 21])('draws Level %i without error', (level) => {
    const game = createRun(() => 0, level);
    expect(() => render(recorder().ctx, game, skin, 5)).not.toThrow();
  });

  it('draws a whole Run without error', () => {
    const game = createRun(() => 0, 30);
    game.shots = [
      { x: 1, y: 2 },
      { x: 5, y: 2, strong: true },
    ];
    game.bonus = { x: 100, dir: 1 };
    game.drops = [{ x: 9, y: 9, kind: 'strong' }];
    game.timers.shield = 1;
    game.enemyShots = [{ x: 3, y: 4 }];
    expect(() => render(recorder().ctx, game, skin, 5)).not.toThrow();
  });
});

describe('the holidays', () => {
  it('differ in names, tune and colours', () => {
    const drawn = skins.map((skin) => {
      const { ctx, colors } = recorder();
      skin.background(ctx, 0);
      return colors.join();
    });
    const perSkin: unknown[][] = [
      drawn,
      skins.map((s) => s.id),
      skins.map((s) => s.name),
      skins.map((s) => s.startLabel),
      skins.map((s) => s.sound.music),
      skins.map((s) => s.shout),
      skins.map((s) => s.strongName),
      skins.map((s) => s.spark),
      skins.map((s) => s.bands),
      skins.map((s) => s.bossHealth),
    ];
    for (const values of perSkin) expect(new Set(values).size).toBe(3);
  });
});
