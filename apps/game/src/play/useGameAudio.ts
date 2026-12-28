/**
 * The sound of the game page: the engine, the switches and the keys M, S and N. Audio starts on the
 * first key press or click, and the tune stops while the page cannot be seen.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { isDeviceSupported } from '../device/deviceSupport.ts';
import { createEngine } from './audio/engine.ts';
import {
  type AudioSettings,
  type AudioSwitch,
  loadSettings,
  saveSettings,
  type VolumeKey,
} from './audio/settings.ts';
import type { Cue, Track } from './audio/sounds.ts';

const KEYS: Record<string, AudioSwitch> = {
  KeyM: 'muted',
  KeyS: 'effects',
  KeyN: 'music',
};

/** A letter typed into one of these is text, not a command. */
const typing = (target: EventTarget | null) =>
  target instanceof HTMLInputElement && (target.type === 'text' || target.type === 'number');

export interface Sound {
  play: (cue: Cue) => void;
  /** Speaks a holiday shout. */
  say: (words: string, voicePitch: number) => void;
  /** Cuts the shout off. */
  hush: () => void;
  /** The tune of what is on the screen, or null for silence. Safe to call every frame. */
  music: (track: Track | null) => void;
}

export function useGameAudio() {
  const [settings, setSettings] = useState(loadSettings);
  const current = useRef(settings);
  const [engine] = useState(() => createEngine(current.current));
  const wanted = useRef<Track | null>(null);

  /** Passes the wanted tune on, unless the tab or the window hides the game. */
  const follow = useCallback(() => {
    const seen = !document.hidden && isDeviceSupported(window);
    if (!seen) engine.hush();
    engine.music(seen ? wanted.current : null);
  }, [engine]);

  // The same object for as long as the page: the frame loop holds on to it.
  const [sound] = useState<Sound>(() => ({
    play: engine.play,
    say: engine.say,
    hush: engine.hush,
    music(track) {
      wanted.current = track;
      follow();
    },
  }));

  const change = useCallback(
    (next: AudioSettings) => {
      current.current = next;
      saveSettings(next);
      engine.apply(next);
      engine.unlock();
      setSettings(next);
    },
    [engine],
  );
  const toggle = useCallback(
    (key: AudioSwitch) => change({ ...current.current, [key]: !current.current[key] }),
    [change],
  );
  const setVolume = useCallback(
    (key: VolumeKey, value: number) => change({ ...current.current, [key]: value }),
    [change],
  );

  useEffect(() => {
    const press = () => {
      // Under the device notice there is nothing to hear and no switch to stop it with.
      if (isDeviceSupported(window)) engine.unlock();
    };
    const down = (event: KeyboardEvent) => {
      if (!isDeviceSupported(window)) return;
      engine.unlock();
      const key = KEYS[event.code];
      if (!key || event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
      if (!typing(event.target)) toggle(key);
    };
    window.addEventListener('keydown', down);
    window.addEventListener('pointerup', press);
    window.addEventListener('resize', follow);
    document.addEventListener('visibilitychange', follow);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('pointerup', press);
      window.removeEventListener('resize', follow);
      document.removeEventListener('visibilitychange', follow);
      engine.dispose();
    };
  }, [engine, toggle, follow]);

  return { settings, toggle, setVolume, sound };
}
