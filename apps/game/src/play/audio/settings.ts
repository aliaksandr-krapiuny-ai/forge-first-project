/** The audio switches and volumes, kept while the browser tab stays open (epic-ADR7). */
export const AUDIO_KEY = 'holiday-invaders:audio';

export interface AudioSettings {
  /** Everything is off; the two switches below are kept for when it ends. */
  muted: boolean;
  effects: boolean;
  music: boolean;
  /** 0–100. */
  musicVolume: number;
  effectsVolume: number;
}

export type AudioSwitch = 'muted' | 'effects' | 'music';
export type VolumeKey = 'musicVolume' | 'effectsVolume';

export const DEFAULT_VOLUME = 70;

const volume = (value: unknown) =>
  typeof value === 'number' && value >= 0 && value <= 100 ? value : DEFAULT_VOLUME;

/** All on, at the default volume, until the Player changes something. */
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
    musicVolume: volume(saved?.musicVolume),
    effectsVolume: volume(saved?.effectsVolume),
  };
}

export function saveSettings(settings: AudioSettings): void {
  try {
    window.sessionStorage.setItem(AUDIO_KEY, JSON.stringify(settings));
  } catch {
    // Storage is blocked: the choice lasts as long as the page.
  }
}
