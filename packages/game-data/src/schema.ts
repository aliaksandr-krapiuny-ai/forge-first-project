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

const scoringSchema = z.strictObject({
  /** Points of a normal enemy by formation row, top row first. */
  rowPoints: z.array(z.number().int().positive()).length(FORMATION_ROWS),
  levelClearBonus: z.number().int().nonnegative(),
  /** Points for destroying every enemy of a bonus Level in time. */
  bonusClearBonus: z.number().int().nonnegative(),
  /** Points for a Bonus Target. */
  bonusTarget: z.number().int().positive(),
  /** An extra Life each time the Score crosses a multiple of this. */
  extraLifeEvery: z.number().int().positive(),
  maxLives: z.number().int().positive(),
});

const count = z.number().int().positive();

/** A wait in seconds, picked at random between the two. */
const waitSchema = z
  .strictObject({ min: positive, max: positive })
  .refine((wait) => wait.min <= wait.max, 'min is above max');

const enemyTypeSchema = z.strictObject({
  id,
  hits: count,
  pointsFactor: positive,
  /** Sways about its place: how far to either side, and how fast. */
  sway: z.strictObject({ width: positive, rate: positive }).optional(),
  /** Leaves its place to swoop at the Hero. */
  dive: z
    .strictObject({
      /** Speed downwards, and sideways towards the Hero, units per second. */
      fall: positive,
      drift: positive,
      /** Seconds before the first dive of a Level, and between the next ones. */
      first: positive,
      every: waitSchema,
    })
    .optional(),
});

const powerUpsSchema = z.strictObject({
  /** Chance that a destroyed enemy drops a Power-up. */
  dropChance: z.number().min(0).max(1),
  /** Speed of a falling Power-up, units per second. */
  fallSpeed: positive,
  /** What an enemy can drop, each as likely as the others. */
  dropKinds: z.array(z.enum(['rapid', 'spread', 'shield', 'life'])).min(1),
  /** How long each timed Power-up lasts. */
  seconds: z.strictObject({ rapid: positive, spread: positive, shield: positive }),
  /** Rapid fire: the pause between shots and how many may be in flight. */
  rapid: z.strictObject({ fireSeconds: positive, maxShots: count }),
  /** Spread shot: sideways speed of the two outer shots. */
  spread: z.strictObject({ drift: positive }),
  /** The strong weapon. */
  strong: z.strictObject({
    seconds: positive,
    /** When its first drop comes, and the next ones. */
    first: waitSchema,
    every: waitSchema,
    width: positive,
    fireSeconds: positive,
    maxShots: count,
    /** Health one strong shot takes from a Boss. */
    bossDamage: count,
  }),
  bonusTarget: z.strictObject({ first: waitSchema, every: waitSchema, speed: positive }),
});

const formationFields = {
  level: z.number().int(),
  formation: id,
  /** Where the top row starts. */
  top: positive,
  /** Speed of the full formation, units per second. */
  speed: positive,
  /** The enemy type of each formation row. */
  enemyRows: z.array(id).length(FORMATION_ROWS),
};

const standardLevelSchema = z.strictObject({
  ...formationFields,
  type: z.literal('standard'),
  shields: id,
  /** Seconds between enemy shots while the formation is full. */
  fireEvery: positive,
});

/** Against the clock: no Cover Shields, no enemy shots, and the formation never steps down. */
const bonusLevelSchema = z.strictObject({
  ...formationFields,
  type: z.literal('bonus'),
  seconds: positive,
});

const bossLevelSchema = z.strictObject({
  level: z.number().int(),
  type: z.literal('boss'),
  shields: id,
  /** Points for destroying the Boss. */
  bonus: count,
  hp: count,
  /** Speed from side to side, units per second. */
  speed: positive,
  /** How long each attack lasts before the other takes its turn. */
  patternSeconds: positive,
  /** A volley aimed at the Hero: `spread` is the sideways speed added to each shot. */
  fan: z.strictObject({ every: positive, spread: z.array(z.number()).min(1), speed: positive }),
  /** Single shots from anywhere within `width` around the Boss. */
  rain: z.strictObject({ every: positive, speed: positive, width: positive }),
});

const levelSchema = z.discriminatedUnion('type', [
  standardLevelSchema,
  bonusLevelSchema,
  bossLevelSchema,
]);

export const gameDataSchema = z
  .strictObject({
    formations: z.array(formationSchema).min(1),
    shieldLayouts: z.array(shieldLayoutSchema).min(1),
    enemyTypes: z.array(enemyTypeSchema).min(1),
    scoring: scoringSchema,
    powerUps: powerUpsSchema,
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
      if (entry.type !== 'boss') {
        if (!formations.has(entry.formation)) {
          fail(`${at}: unknown formation "${entry.formation}"`);
        }
        for (const type of entry.enemyRows) {
          if (!enemies.has(type)) fail(`${at}: unknown enemy type "${type}"`);
        }
      }
      if (entry.type !== 'bonus' && !shields.has(entry.shields)) {
        fail(`${at}: unknown shield layout "${entry.shields}"`);
      }
      const { levelClearBonus, bonusClearBonus } = data.scoring;
      if (entry.type === 'boss' && entry.bonus <= Math.max(levelClearBonus, bonusClearBonus)) {
        fail(`${at}: the Boss bonus is not above the clear bonus`);
      }
      // One Boss to each ten Levels: its rank, and so its look, comes from the Level.
      if (entry.type === 'boss' && (index + 1) % 10 !== 0) fail(`${at}: a Boss needs a tenth Level`);
      const dives = (type: string) => data.enemyTypes.some((e) => e.id === type && e.dive);
      if (entry.type === 'bonus' && entry.enemyRows.some(dives)) {
        fail(`${at}: a bonus Level has no divers`);
      }
    });
  });

export type GameData = z.infer<typeof gameDataSchema>;
export type Formation = GameData['formations'][number];
export type ShieldLayout = GameData['shieldLayouts'][number];
export type EnemyType = GameData['enemyTypes'][number];
export type LevelEntry = GameData['levels'][number];
