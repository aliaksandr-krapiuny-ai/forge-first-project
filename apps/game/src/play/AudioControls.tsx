/** The audio switches of the menus and the audio state in the HUD. */
import { strings } from '../strings.ts';
import type { AudioSettings } from './audio/settings.ts';

interface Props {
  settings: AudioSettings;
  toggle: (key: keyof AudioSettings) => void;
}

/** One button each for M, S and N (design row K2.5). */
export function AudioSwitches({ settings, toggle }: Props) {
  const text = strings.play.audio;
  const switches = [
    ['muted', settings.muted, settings.muted ? text.muted : text.soundOn],
    ['effects', !settings.effects, settings.effects ? text.effectsOn : text.effectsOff],
    ['music', !settings.music, settings.music ? text.musicOn : text.musicOff],
  ] as const;
  return (
    <div className="play-switches">
      {switches.map(([key, off, label]) => (
        <button
          key={key}
          type="button"
          className="button-secondary play-switch"
          data-off={off}
          onClick={() => toggle(key)}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

function audioState({ muted, effects, music }: AudioSettings) {
  const text = strings.play.audio.state;
  if (muted) return text.muted;
  if (!effects) return music ? text.effectsOff : text.soundOff;
  return music ? text.soundOn : text.musicOff;
}

/** The state in the HUD; a click mutes all, or ends the mute (design row K3.2). */
export function AudioStateButton({ settings, toggle }: Props) {
  const off = settings.muted || !settings.effects || !settings.music;
  return (
    <button
      type="button"
      // Not in the tab order: M does the same, and Tab stays with the panel.
      tabIndex={-1}
      className="button-secondary play-switch"
      data-off={off}
      onClick={() => toggle('muted')}
    >
      {audioState(settings)}
    </button>
  );
}
