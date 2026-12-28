/** The nickname, kept while the browser tab stays open. */
export const PLAYER_KEY = 'holiday-invaders:player';
export const NAME_MAX = 16;

/** Surrounding spaces are ignored, and only the first 16 characters count. */
export const cleanName = (value: string) =>
  Array.from(value.trim()).slice(0, NAME_MAX).join('').trim();

export function loadName(): string {
  try {
    const saved: unknown = JSON.parse(window.sessionStorage.getItem(PLAYER_KEY) ?? '{}');
    const name = (saved as { name?: unknown } | null)?.name;
    return typeof name === 'string' ? cleanName(name) : '';
  } catch {
    return '';
  }
}

export function saveName(name: string): void {
  try {
    window.sessionStorage.setItem(PLAYER_KEY, JSON.stringify({ name }));
  } catch {
    // Storage is blocked: the name lasts as long as the page.
  }
}
