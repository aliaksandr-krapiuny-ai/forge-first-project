/** The audio switches, kept while the browser tab stays open (epic-ADR7). */
export const AUDIO_KEY = 'holiday-invaders:audio';

export interface AudioSettings {
  /** Everything is off; the two switches below are kept for when it ends. */
  muted: boolean;
  effects: boolean;
  music: boolean;
}

/** All on until the Player turns something off. */
export function loadSettings(): AudioSettings {
  type Saved = Partial<Record<keyof AudioSettings, unknown>> | null;
  let saved: Saved = null;
  try {
    saved = JSON.parse(window.sessionStorage.getItem(AUDIO_KEY) ?? 'null') as Saved;
  } catch {
    // Blocked storage or a broken value: the defaults.
  }
  return {
    muted: saved?.muted === true,
    effects: saved?.effects !== false,
    music: saved?.music !== false,
  };
}

export function saveSettings(settings: AudioSettings): void {
  try {
    window.sessionStorage.setItem(AUDIO_KEY, JSON.stringify(settings));
  } catch {
    // Storage is blocked: the choice lasts as long as the page.
  }
}
