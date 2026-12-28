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
  }) satisfies Skin;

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

  it('skips the Hero when the blink is off', () => {
    const game = createRun(() => 0, 1);
    game.invulnerable = 0.15;
    const skin = fakeSkin();
    render(ctx, game, skin, 0);
    expect(skin.hero).not.toHaveBeenCalled();
  });
});
