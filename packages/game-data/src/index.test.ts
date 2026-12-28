import { describe, expect, it } from 'vitest';
import { gameData, gameDataSchema, rawGameData } from './index.ts';

const broken = (change: (data: typeof rawGameData) => void) => {
  const data = structuredClone(rawGameData);
  change(data);
  return gameDataSchema.safeParse(data);
};

describe('game data', () => {
  it('has one entry for each of Levels 1-30, in order', () => {
    expect(gameData.levels.map((entry) => entry.level)).toEqual(
      Array.from({ length: 30 }, (_, i) => i + 1),
    );
  });

  it('gives neighbouring Levels different formations and shields, 3 to 5 of them', () => {
    gameData.levels.slice(1).forEach((entry, i) => {
      expect(entry.formation).not.toBe(gameData.levels[i]!.formation);
      expect(entry.shields).not.toBe(gameData.levels[i]!.shields);
    });
    for (const layout of gameData.shieldLayouts) {
      expect(layout.lefts.length).toBeGreaterThanOrEqual(3);
      expect(layout.lefts.length).toBeLessThanOrEqual(5);
    }
  });

  it('makes a tough enemy take two hits and be worth more', () => {
    const [normal, tough] = ['normal', 'tough'].map(
      (id) => gameData.enemyTypes.find((type) => type.id === id)!,
    );
    expect(tough!.hits).toBe(2);
    expect(tough!.pointsFactor).toBeGreaterThan(normal!.pointsFactor);
  });

  it.each([
    ['formation', (data: typeof rawGameData) => void (data.levels[3]!.formation = 'spiral')],
    ['shield layout', (data: typeof rawGameData) => void (data.levels[3]!.shields = 'spiral')],
    ['enemy type', (data: typeof rawGameData) => void (data.levels[3]!.enemyRows[0] = 'spiral')],
  ])('rejects an unknown %s', (kind, change) => {
    const result = broken(change);
    expect(result.success).toBe(false);
    expect(result.error!.issues[0]!.message).toBe(`level 4: unknown ${kind} "spiral"`);
  });

  it('rejects a missing or misnumbered Level', () => {
    expect(broken((data) => void data.levels.pop()).success).toBe(false);
    expect(broken((data) => void (data.levels[0]!.level = 2)).success).toBe(false);
  });
});
