/** What a Holiday Mode supplies: the look of each game object, its sounds and names (epic-ADR6). */
import type { Cue, CueName, Track } from '../audio/sounds.ts';
import type { Block, Enemy, Shot } from '../rules.ts';
import type { Ctx } from './shapes.ts';

export interface Skin {
  id: 'christmas' | 'valentine' | 'defender';
  /** The mode name in the HUD. */
  name: string;
  /** The label of the button that starts a Run of this mode. */
  startLabel: string;
  sound: { music: Track; cues: Record<CueName, Cue> };
  /** For a skin with assets to fetch; the code-drawn ones have none. */
  load?: () => Promise<void>;
  /** `time` is the seconds played; it stands still while the game does. */
  background: (ctx: Ctx, time: number) => void;
  hero: (ctx: Ctx, x: number, y: number) => void;
  enemy: (ctx: Ctx, enemy: Pick<Enemy, 'x' | 'y' | 'row'>, time: number) => void;
  /** Around a tough enemy that has not been hit yet. */
  armour: (ctx: Ctx, x: number, y: number) => void;
  shields: (ctx: Ctx, blocks: Block[], size: number) => void;
  shot: (ctx: Ctx, shot: Shot) => void;
  enemyShot: (ctx: Ctx, shot: Shot) => void;
}
