import { describe, expect, it, vi } from 'vitest';
import { christmasTune, cues } from './audio/sounds.ts';
import type { Fx } from './fx.ts';
import { render } from './render.ts';
import { BONUS_Y, CELL, createRun, HERO_Y } from './rules.ts';
import type { Ctx } from './skins/shapes.ts';
import type { Skin } from './skins/types.ts';

const fakeSkin = () =>
  ({
    id: 'christmas',
    name: '',
    startLabel: '',
    sound: { music: christmasTune, cues },
    background: vi.fn(),
    hero: vi.fn(),
    enemy: vi.fn(),
    armour: vi.fn(),
    shields: vi.fn(),
    shot: vi.fn(),
    enemyShot: vi.fn(),
    shout: '',
    voicePitch: 1,
    strongName: '',
    spark: '#fff',
    bubble: '#000',
    strongShot: vi.fn(),
    bonus: vi.fn(),
    drop: vi.fn(),
    bands: ['#111', '#222'],
    bossHealth: '#333',
    boss: vi.fn(),
  }) satisfies Skin;

/** A context that notes what is drawn on it. */
function noting() {
  const fills: unknown[] = [];
  const circles: unknown[][] = [];
  const lines: number[][] = [];
  const drawing = {
    beginPath: vi.fn(),
    fill: vi.fn(),
    stroke: vi.fn(),
    moveTo: (x: number, y: number) => void lines.push([x, y]),
    lineTo: vi.fn(),
    arc: (x: number, y: number, r: number) => void circles.push([x, y, r, drawing.fillStyle]),
    fillRect: () => void fills.push(drawing.fillStyle),
    fillStyle: '' as unknown,
  };
  return { drawing: drawing as unknown as Ctx, fills, circles, lines };
}

const ctx = {} as Ctx;

describe('render', () => {
  it('draws the shields, enemies, shots and Hero, with armour only above 1 hp', () => {
    const game = createRun(() => 0, 3);
    game.shots = [{ x: 1, y: 2 }];
    game.enemyShots = [{ x: 3, y: 4 }];
    const armoured = game.enemies.filter((enemy) => enemy.hp > 1);
    const skin = fakeSkin();
    render(ctx, game, skin, 5);
    expect(skin.shields).toHaveBeenCalledWith(ctx, game.shields, CELL);
    expect(skin.enemy).toHaveBeenCalledTimes(game.enemies.length);
    expect(skin.shot).toHaveBeenCalledWith(ctx, game.shots[0]);
    expect(skin.enemyShot).toHaveBeenCalledWith(ctx, game.enemyShots[0]);
    expect(skin.hero).toHaveBeenCalledWith(ctx, game.heroX, HERO_Y);
    expect(armoured.length).toBeGreaterThan(0);
    expect(armoured.length).toBeLessThan(game.enemies.length);
    expect(skin.armour.mock.calls).toEqual(armoured.map((enemy) => [ctx, enemy.x, enemy.y]));
  });

  it('draws the Bonus Target, the drops, the strong shot and the shield bubble', () => {
    const game = createRun(() => 0, 1);
    game.bonus = { x: 200, dir: 1 };
    game.drops = [
      { x: 10, y: 20, kind: 'rapid' },
      { x: 30, y: 40, kind: 'strong' },
    ];
    game.shots = [{ x: 1, y: 2, strong: true }];
    game.timers.shield = 1;
    const circles = vi.fn();
    const drawing = { beginPath: vi.fn(), arc: circles, fill: vi.fn() } as unknown as Ctx;
    const skin = fakeSkin();
    render(drawing, game, skin, 0);
    expect(skin.bonus).toHaveBeenCalledWith(drawing, 200, BONUS_Y);
    expect(skin.drop.mock.calls.map((call) => call.slice(1))).toEqual([
      [10, 20, 'rapid'],
      [30, 40, 'strong'],
    ]);
    expect(skin.strongShot).toHaveBeenCalledWith(drawing, game.shots[0], 0);
    expect(skin.shot).not.toHaveBeenCalled();
    // The glow of the strong drop, and the bubble over the Hero.
    expect(circles.mock.calls.map((call) => call.slice(0, 3))).toEqual([
      [30, 40, 20],
      [game.heroX, HERO_Y - 6, 34],
    ]);
  });

  it('shakes what is on the field and not the background', () => {
    const order: string[] = [];
    const drawing = {
      save: () => order.push('save'),
      translate: (x: number, y: number) => order.push(`translate ${x},${y}`),
      restore: () => order.push('restore'),
    } as unknown as Ctx;
    const skin = fakeSkin();
    skin.background.mockImplementation(() => order.push('background'));
    skin.hero.mockImplementation(() => order.push('hero'));
    const fx = { offset: () => ({ x: 3, y: -2 }), draw: () => order.push('fx') };
    render(drawing, createRun(() => 0, 1), skin, 0, fx as unknown as Fx);
    expect(order).toEqual(['background', 'save', 'translate 3,-2', 'hero', 'fx', 'restore']);
  });

  it.each([
    [1, [], 0],
    [11, ['#111'], 5],
    [21, ['#222'], 1],
  ])('washes the sky of Level %i', (level, washes, far) => {
    const game = createRun(() => 0, level);
    game.enemies = [];
    const { drawing, fills, circles } = noting();
    render(drawing, game, fakeSkin(), 0);
    expect(fills).toEqual(washes);
    expect(circles).toHaveLength(far);
  });

  it('marks a diver with a halo, stronger on its dive, and a zig-zag enemy with strokes', () => {
    const game = createRun(() => 0, 8);
    const zigzag = game.enemies.find((enemy) => enemy.type === 'zigzag')!;
    zigzag.off = 5;
    const diver = createRun(() => 0, 7).enemies.find((enemy) => enemy.type === 'diver')!;
    game.enemies = [zigzag, diver];
    const skin = fakeSkin();
    const { drawing, circles, lines } = noting();
    render(drawing, game, skin, 0);
    expect(circles).toEqual([[diver.x, diver.y, 21, 'rgba(255,60,60,0.25)']]);
    expect(lines.map(([x]) => x)).toEqual([zigzag.x + 5 - 24, zigzag.x + 5 + 24]);
    expect(skin.enemy).toHaveBeenCalledWith(
      drawing,
      { x: zigzag.x + 5, y: zigzag.y, row: zigzag.row },
      0,
    );
    diver.dive = { x: 50, y: 300 };
    circles.length = 0;
    render(drawing, game, skin, 0);
    expect(circles).toEqual([[50, 300, 21, 'rgba(255,60,60,0.55)']]);
    expect(skin.enemy).toHaveBeenCalledWith(drawing, { x: 50, y: 300, row: diver.row }, 0);
  });

  it('draws the Boss', () => {
    const game = createRun(() => 0, 10);
    const skin = fakeSkin();
    render(ctx, game, skin, 2);
    expect(skin.boss).toHaveBeenCalledWith(ctx, game.boss, 2);
    expect(skin.enemy).not.toHaveBeenCalled();
  });

  it('skips the Hero when the blink is off', () => {
    const game = createRun(() => 0, 1);
    game.invulnerable = 0.15;
    const skin = fakeSkin();
    render(ctx, game, skin, 0);
    expect(skin.hero).not.toHaveBeenCalled();
  });
});
