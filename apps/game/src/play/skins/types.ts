/** What a Holiday Mode supplies: the look of each game object, its sounds and names (epic-ADR6). */
import type { HolidayId } from '@holiday-invaders/shared';
import type { Cue, CueName, Track } from '../audio/sounds.ts';
import type { Block, Boss, Enemy, PowerKind, Shot } from '../rules.ts';
import type { Ctx } from './shapes.ts';

export interface Skin {
  id: HolidayId;
  /** The mode name in the HUD. */
  name: string;
  /** The label of the button that starts a Run of this mode. */
  startLabel: string;
  sound: { music: Track; cues: Record<CueName, Cue> };
  /** What the holiday calls out on a big moment, and the pitch of the voice that says it. */
  shout: string;
  voicePitch: number;
  /** The name of the strong weapon. */
  strongName: string;
  /** The colour of the bursts, and of the shield bubble over the Hero. */
  spark: string;
  bubble: string;
  /** The sky washes of Levels 11–20 and 21–30. */
  bands: [string, string];
  /** The fill of the Boss health bar. */
  bossHealth: string;
  /** For a skin with assets to fetch; the code-drawn ones have none. */
  load?: () => Promise<void>;
  /** `time` is the seconds played; it stands still while the game does. */
  background: (ctx: Ctx, time: number) => void;
  hero: (ctx: Ctx, x: number, y: number) => void;
  enemy: (ctx: Ctx, enemy: Pick<Enemy, 'x' | 'y' | 'row'>, time: number) => void;
  /** Around a tough enemy that has not been hit yet. */
  armour: (ctx: Ctx, x: number, y: number) => void;
  shields: (ctx: Ctx, blocks: Block[], size: number) => void;
  /** The base weapon, or the spread-shot weapon when `shot.spread`. */
  shot: (ctx: Ctx, shot: Shot) => void;
  strongShot: (ctx: Ctx, shot: Shot, time: number) => void;
  bonus: (ctx: Ctx, x: number, y: number) => void;
  /** The Boss of Level 10, 20 or 30, by its rank. */
  boss: (ctx: Ctx, boss: Pick<Boss, 'x' | 'y' | 'rank'>, time: number) => void;
  /** A falling Power-up, with the colour and mark of its kind. */
  drop: (ctx: Ctx, x: number, y: number, kind: PowerKind) => void;
  enemyShot: (ctx: Ctx, shot: Shot) => void;
}
