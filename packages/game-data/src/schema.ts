import { z } from 'zod';

export const LEVEL_COUNT = 30;
/** Places of a formation: five rows of nine. */
export const FORMATION_ROWS = 5;
export const FORMATION_COLUMNS = 9;

const id = z.string().min(1);
const positive = z.number().positive();

const formationSchema = z.strictObject({
  id,
  /** `#` is an enemy, `.` an empty place. */
  rows: z
    .array(z.string().regex(new RegExp(`^[#.]{${FORMATION_COLUMNS}}$`)))
    .length(FORMATION_ROWS)
    .refine((rows) => rows.some((row) => row.includes('#')), 'a formation needs an enemy'),
});

const shieldLayoutSchema = z.strictObject({
  id,
  /** Left edge of each Cover Shield, in playfield units. */
  lefts: z.array(z.number().int().nonnegative()).min(3).max(5),
  /** One shield as rows of cells; `#` is a cell. */
  rows: z.array(z.string().regex(/^[#.]+$/)).min(1),
});

const enemyTypeSchema = z.strictObject({
  id,
  hits: z.number().int().positive(),
  pointsFactor: positive,
});

const scoringSchema = z.strictObject({
  /** Points of a normal enemy by formation row, top row first. */
  rowPoints: z.array(z.number().int().positive()).length(FORMATION_ROWS),
  levelClearBonus: z.number().int().nonnegative(),
});

const levelSchema = z.strictObject({
  level: z.number().int(),
  type: z.literal('standard'),
  formation: id,
  shields: id,
  /** Where the top row starts. */
  top: positive,
  /** Speed of the full formation, units per second. */
  speed: positive,
  /** Seconds between enemy shots while the formation is full. */
  fireEvery: positive,
  /** The enemy type of each formation row. */
  enemyRows: z.array(id).length(FORMATION_ROWS),
});

export const gameDataSchema = z
  .strictObject({
    formations: z.array(formationSchema).min(1),
    shieldLayouts: z.array(shieldLayoutSchema).min(1),
    enemyTypes: z.array(enemyTypeSchema).min(1),
    scoring: scoringSchema,
    levels: z.array(levelSchema).length(LEVEL_COUNT),
  })
  .superRefine((data, context) => {
    const fail = (message: string) => context.addIssue({ code: 'custom', message });
    const idsOf = (name: string, list: { id: string }[]) => {
      const ids = new Set(list.map((entry) => entry.id));
      if (ids.size !== list.length) fail(`${name}: an id is used twice`);
      return ids;
    };
    const formations = idsOf('formations', data.formations);
    const shields = idsOf('shieldLayouts', data.shieldLayouts);
    const enemies = idsOf('enemyTypes', data.enemyTypes);
    data.levels.forEach((entry, index) => {
      const at = `level ${index + 1}`;
      if (entry.level !== index + 1) fail(`${at}: the entry is numbered ${entry.level}`);
      if (!formations.has(entry.formation)) fail(`${at}: unknown formation "${entry.formation}"`);
      if (!shields.has(entry.shields)) fail(`${at}: unknown shield layout "${entry.shields}"`);
      for (const type of entry.enemyRows) {
        if (!enemies.has(type)) fail(`${at}: unknown enemy type "${type}"`);
      }
    });
  });

export type GameData = z.infer<typeof gameDataSchema>;
export type Formation = GameData['formations'][number];
export type ShieldLayout = GameData['shieldLayouts'][number];
export type EnemyType = GameData['enemyTypes'][number];
export type LevelEntry = GameData['levels'][number];
