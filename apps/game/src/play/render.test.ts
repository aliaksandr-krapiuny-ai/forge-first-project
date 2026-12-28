import { describe, expect, it, vi } from 'vitest';
import { christmasTune, cues } from './audio/sounds.ts';
import { render } from './render.ts';
import { CELL, createRun, HERO_Y } from './rules.ts';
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

  it('skips the Hero when the blink is off', () => {
    const game = createRun(() => 0, 1);
    game.invulnerable = 0.15;
    const skin = fakeSkin();
    render(ctx, game, skin, 0);
    expect(skin.hero).not.toHaveBeenCalled();
  });
});
