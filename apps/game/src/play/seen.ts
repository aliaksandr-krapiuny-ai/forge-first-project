/** Which holidays have shown "How to play", while the browser tab stays open. */
import type { HolidayId } from '@holiday-invaders/shared';

export const SEEN_KEY = 'holiday-invaders:howto';
/** What could not be stored. */
const unsaved = new Set<HolidayId>();

function stored(): unknown[] {
  try {
    const value: unknown = JSON.parse(window.sessionStorage.getItem(SEEN_KEY) ?? '[]');
    return Array.isArray(value) ? value : [];
  } catch {
    return [];
  }
}

export const hasSeenHowTo = (holiday: HolidayId) =>
  unsaved.has(holiday) || stored().includes(holiday);

/** For tests: forgets what only the memory holds. */
export const resetSeen = () => unsaved.clear();

export function markHowToSeen(holiday: HolidayId): void {
  try {
    window.sessionStorage.setItem(SEEN_KEY, JSON.stringify([...new Set([...stored(), holiday])]));
  } catch {
    unsaved.add(holiday);
  }
}
