/** The Holiday Modes, in the order the menu offers them. */
import { christmas } from './christmas.ts';
import { defender } from './defender.ts';
import type { Skin } from './types.ts';
import { valentine } from './valentine.ts';

export const skins: readonly Skin[] = [christmas, valentine, defender];
