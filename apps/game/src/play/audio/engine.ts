/** Plays the cues and loops the tunes with the Web Audio API, on two channels. */
import { type AudioSettings, DEFAULT_VOLUME } from './settings.ts';
import { type Cue, type Part, pitch, type Track } from './sounds.ts';

/** The channel gains at the default volume. */
const EFFECTS_VOLUME = 0.8;
const MUSIC_VOLUME = 0.6;
/** Notes are scheduled this far ahead, so that a busy frame does not break the beat. */
const AHEAD = 0.3;
const TICK_MS = 100;

interface Live {
  context: AudioContext;
  effects: GainNode;
  music: GainNode;
}

interface Playing {
  track: Track;
  out: GainNode;
  timer: number;
}

export type Engine = ReturnType<typeof createEngine>;

export function createEngine(
  initial: AudioSettings,
  makeContext: () => AudioContext = () => new AudioContext(),
) {
  let settings = initial;
  let live: Live | undefined;
  let wanted: Track | null = null;
  let playing: Playing | undefined;

  const effectsOn = () => !settings.muted && settings.effects;
  const musicOn = () => !settings.muted && settings.music;

  function tone(
    context: AudioContext,
    out: AudioNode,
    type: OscillatorType,
    from: number,
    to: number,
    at: number,
    length: number,
    volume: number,
  ) {
    const source = context.createOscillator();
    const gain = context.createGain();
    source.type = type;
    source.frequency.setValueAtTime(from, at);
    source.frequency.exponentialRampToValueAtTime(to, at + length);
    gain.gain.setValueAtTime(volume, at);
    gain.gain.exponentialRampToValueAtTime(0.001, at + length);
    source.connect(gain).connect(out);
    source.start(at);
    source.stop(at + length);
  }

  /** A burst of noise that dies away, for explosions. */
  function noise(context: AudioContext, out: AudioNode, at: number, length: number, volume: number) {
    const size = Math.ceil(context.sampleRate * length);
    const buffer = context.createBuffer(1, size, context.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / data.length) ** 2;
    }
    const source = context.createBufferSource();
    const gain = context.createGain();
    source.buffer = buffer;
    gain.gain.value = volume;
    source.connect(gain).connect(out);
    source.start(at);
  }

  function part({ context, effects }: Live, p: Part) {
    const at = context.currentTime + p.at;
    if (p.wave === 'noise') noise(context, effects, at, p.length, p.volume);
    else tone(context, effects, p.wave, p.from, p.to, at, p.length, p.volume);
  }

  function stopMusic() {
    if (!playing) return;
    window.clearInterval(playing.timer);
    // Cuts the notes that are already scheduled too.
    playing.out.disconnect();
    playing = undefined;
  }

  function startMusic({ context, music }: Live, track: Track) {
    const out = context.createGain();
    out.connect(music);
    const volume = track.lead === 'square' ? 0.04 : 0.1;
    let index = 0;
    let at = context.currentTime + 0.05;
    const schedule = () => {
      at = Math.max(at, context.currentTime);
      while (at < context.currentTime + AHEAD) {
        const note = track.melody[index % track.melody.length]!;
        if (note) {
          tone(context, out, track.lead, pitch(note), pitch(note), at, track.step * 1.4, volume);
        }
        const beat = index % track.beats;
        const root = track.bass[Math.floor(index / track.beats) % track.bass.length]!;
        // The root on the first beat, its fifth above on the off beats.
        const bass = beat === 0 ? root : beat === 2 || track.beats === 3 ? root + 19 : 0;
        if (bass) {
          const loud = beat === 0 ? 0.14 : 0.05;
          tone(context, out, 'triangle', pitch(bass), pitch(bass), at, track.step * 0.9, loud);
        }
        index++;
        at += track.step;
      }
    };
    schedule();
    playing = { track, out, timer: window.setInterval(schedule, TICK_MS) };
  }

  /** Makes what is heard match the wanted tune, the switches and the context. */
  function reconcile() {
    if (live) {
      // A gain of 0 silences the notes already scheduled.
      const { effectsVolume, musicVolume } = settings;
      live.effects.gain.value = effectsOn() ? (EFFECTS_VOLUME * effectsVolume) / DEFAULT_VOLUME : 0;
      live.music.gain.value = musicOn() ? (MUSIC_VOLUME * musicVolume) / DEFAULT_VOLUME : 0;
    }
    const track = live && musicOn() ? wanted : null;
    if (playing?.track === track) return;
    stopMusic();
    if (live && track) startMusic(live, track);
  }

  /** A browser without speech stays with the sound effects. */
  const hush = () => window.speechSynthesis?.cancel();

  function create(): Live | undefined {
    try {
      const context = makeContext();
      const channel = () => {
        const gain = context.createGain();
        gain.connect(context.destination);
        return gain;
      };
      return { context, effects: channel(), music: channel() };
    } catch {
      return undefined; // no Web Audio here: the game stays silent
    }
  }

  return {
    /** Call only from a key press or a click: the browser starts audio from nothing else. */
    unlock() {
      live ??= create();
      if (live?.context.state === 'suspended') live.context.resume().catch(() => {});
      reconcile();
    },
    play(cue: Cue) {
      const to = live;
      if (to && effectsOn()) cue.forEach((p) => part(to, p));
    },
    /** A spoken shout: an effect, so it follows the mute and the effects switch. */
    say(words: string, voicePitch: number) {
      if (!live || !effectsOn() || !window.speechSynthesis) return;
      const spoken = new SpeechSynthesisUtterance(words);
      spoken.lang = 'en-US';
      spoken.pitch = voicePitch;
      // Speech goes no louder than 1, which is its loudness at the default.
      spoken.volume = Math.min(1, settings.effectsVolume / DEFAULT_VOLUME);
      hush();
      window.speechSynthesis.speak(spoken);
    },
    hush,
    /** The tune to loop now, or null for silence. Safe to call every frame. */
    music(track: Track | null) {
      wanted = track;
      reconcile();
    },
    apply(next: AudioSettings) {
      settings = next;
      if (!effectsOn()) hush();
      reconcile();
    },
    dispose() {
      stopMusic();
      hush();
      live?.context.close().catch(() => {});
      live = undefined;
    },
  };
}
