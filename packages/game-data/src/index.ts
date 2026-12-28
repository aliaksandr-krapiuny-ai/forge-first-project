import enemyTypes from './data/enemies.json' with { type: 'json' };
import formations from './data/formations.json' with { type: 'json' };
import levels from './data/levels.json' with { type: 'json' };
import powerUps from './data/powerups.json' with { type: 'json' };
import scoring from './data/scoring.json' with { type: 'json' };
import shieldLayouts from './data/shields.json' with { type: 'json' };
import { gameDataSchema } from './schema.ts';

export * from './schema.ts';

/** The catalogs as written, before the check. */
export const rawGameData = { formations, shieldLayouts, enemyTypes, scoring, powerUps, levels };

/** The game data, checked on load: a mistake in a catalog stops the app at once. */
export const gameData = gameDataSchema.parse(rawGameData);
