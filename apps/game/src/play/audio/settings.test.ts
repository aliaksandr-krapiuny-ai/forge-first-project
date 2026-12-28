import { afterEach, describe, expect, it, vi } from 'vitest';
import { AUDIO_KEY, loadSettings, saveSettings } from './settings.ts';

const volumes = { musicVolume: 70, effectsVolume: 70 };
const defaults = { muted: false, effects: true, music: true, ...volumes };

afterEach(() => {
  vi.restoreAllMocks();
  window.sessionStorage.clear();
});

describe('audio settings', () => {
  it('are all on by default and kept for the tab', () => {
    expect(loadSettings()).toEqual(defaults);
    saveSettings({ muted: true, effects: false, music: true, musicVolume: 0, effectsVolume: 100 });
    expect(window.sessionStorage.getItem(AUDIO_KEY)).not.toBeNull();
    expect(loadSettings()).toEqual({
      muted: true,
      effects: false,
      music: true,
      musicVolume: 0,
      effectsVolume: 100,
    });
  });

  it.each(['broken', 'null', '7', '{"muted":"yes","effects":0,"musicVolume":101,"effectsVolume":"5"}'])(
    'fall back to the defaults on "%s"',
    (value) => {
      window.sessionStorage.setItem(AUDIO_KEY, value);
      expect(loadSettings()).toEqual(defaults);
    },
  );

  it('work when storage is blocked', () => {
    const blocked = () => {
      throw new DOMException('blocked', 'SecurityError');
    };
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(blocked);
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(blocked);
    expect(() => saveSettings(defaults)).not.toThrow();
    expect(loadSettings()).toEqual(defaults);
  });
});
