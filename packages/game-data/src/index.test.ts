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
      const before = gameData.levels[i]!;
      if ('formation' in entry && 'formation' in before) {
        expect(entry.formation).not.toBe(before.formation);
      }
      if ('shields' in entry && 'shields' in before) {
        expect(entry.shields).not.toBe(before.shields);
      }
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

  it('makes Levels 5, 15 and 25 bonus Levels and 10, 20 and 30 Boss Levels', () => {
    const of = (type: string) =>
      gameData.levels.filter((entry) => entry.type === type).map((entry) => entry.level);
    expect(of('bonus')).toEqual([5, 15, 25]);
    expect(of('boss')).toEqual([10, 20, 30]);
  });

  it('brings in the enemy types as the Levels go up', () => {
    for (const entry of gameData.levels) {
      if (entry.type === 'boss') continue;
      const { level } = entry;
      const rows = Array<string>(5).fill('normal');
      if (entry.type === 'standard') {
        if (level >= 3 && level % 3 === 0) rows[0] = rows[1] = 'tough';
        if (level >= 4 && level % 3 === 2) rows[2] = 'zigzag';
        const dives = (level >= 7 && level % 3 === 1) || level >= 12;
        if (dives && rows[0] !== 'tough') rows[0] = 'diver';
      }
      expect(entry.enemyRows, `level ${level}`).toEqual(rows);
    }
  });

  it('makes each Boss tougher, with a bonus above any clear bonus', () => {
    const bosses = gameData.levels.flatMap((entry) => (entry.type === 'boss' ? [entry] : []));
    expect(bosses.map((boss) => [boss.bonus, boss.hp])).toEqual([
      [2000, 35],
      [4000, 50],
      [6000, 65],
    ]);
    const low = broken((data) => {
      const boss = data.levels[9] as { bonus?: number };
      boss.bonus = data.scoring.bonusClearBonus;
    });
    expect(low.success).toBe(false);
  });

  it('caps the Lives at 5, with an extra one every 10,000 points', () => {
    expect(gameData.scoring).toMatchObject({
      maxLives: 5,
      extraLifeEvery: 10_000,
      bonusTarget: 300,
    });
  });

  it('keeps the Power-up numbers', () => {
    expect(gameData.powerUps).toMatchObject({
      dropChance: 0.05,
      seconds: { rapid: 8, spread: 8, shield: 8 },
      strong: { seconds: 7 },
      bonusTarget: { every: { min: 15, max: 25 } },
    });
  });

  it('rejects a wait that ends before it begins, and an unknown drop', () => {
    expect(broken((data) => void (data.powerUps.strong.first.max = 1)).success).toBe(false);
    expect(broken((data) => void data.powerUps.dropKinds.push('laser')).success).toBe(false);
  });

  it.each([
    ['formation', (data: typeof rawGameData) => void (data.levels[3]!.formation = 'spiral')],
    ['shield layout', (data: typeof rawGameData) => void (data.levels[3]!.shields = 'spiral')],
    ['enemy type', (data: typeof rawGameData) => void (data.levels[3]!.enemyRows![0] = 'spiral')],
  ])('rejects an unknown %s', (kind, change) => {
    const result = broken(change);
    expect(result.success).toBe(false);
    expect(result.error!.issues[0]!.message).toBe(`level 4: unknown ${kind} "spiral"`);
  });

  it.each([
    ['a bonus formation', (data: typeof rawGameData) => void (data.levels[4]!.formation = 'x')],
    ['Boss shields', (data: typeof rawGameData) => void (data.levels[9]!.shields = 'x')],
    [
      'a diver on a bonus Level',
      (data: typeof rawGameData) => void (data.levels[4]!.enemyRows![0] = 'diver'),
    ],
    [
      'a Boss off a tenth Level',
      (data: typeof rawGameData) => {
        data.levels[10] = { ...data.levels[9]!, level: 11 };
      },
    ],
  ])('rejects %s', (_what, change) => {
    expect(broken(change).success).toBe(false);
  });

  it('rejects a missing or misnumbered Level', () => {
    expect(broken((data) => void data.levels.pop()).success).toBe(false);
    expect(broken((data) => void (data.levels[0]!.level = 2)).success).toBe(false);
  });
});
