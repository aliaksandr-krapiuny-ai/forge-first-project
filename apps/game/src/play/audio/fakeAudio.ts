/** A stand-in for the AudioContext, for tests: jsdom has no Web Audio. */
import { vi } from 'vitest';

export function fakeAudio(state: AudioContextState = 'running') {
  const start = vi.fn();
  const gains: ReturnType<typeof make>[] = [];
  const param = () => ({
    value: 1,
    setValueAtTime: vi.fn(),
    exponentialRampToValueAtTime: vi.fn(),
  });
  type Node = ReturnType<typeof make>;
  const sources: Node[] = [];
  function source() {
    const made = make();
    made.start = () => {
      sources.push(made);
      start();
    };
    return made;
  }
  function make() {
    return {
      type: '',
      buffer: null,
      frequency: param(),
      gain: param(),
      output: undefined as unknown,
      connect(to: unknown) {
        this.output = to;
        return to;
      },
      disconnect: vi.fn(),
      start: () => {},
      stop: vi.fn(),
    };
  }
  const context = {
    currentTime: 0,
    sampleRate: 100,
    state,
    destination: {},
    createOscillator: source,
    createGain() {
      const made = make();
      gains.push(made);
      return made;
    },
    createBufferSource: source,
    createBuffer: (_: number, length: number) => ({
      getChannelData: () => new Float32Array(length),
    }),
    resume: vi.fn(() => Promise.resolve()),
    close: vi.fn(() => Promise.resolve()),
  };
  return {
    context,
    make: vi.fn(() => context as unknown as AudioContext),
    /** Sources started so far: the notes and effects. */
    started: () => start.mock.calls.length,
    /** The gain nodes of the two channels, made first. */
    effects: () => gains[0]!,
    music: () => gains[1]!,
    gains: () => gains,
    /** The sources started, in order. */
    sources,
    /** The channel a source ends in: the node before the destination. */
    channelOf(from: Node) {
      let at = from;
      while (at.output !== context.destination) at = at.output as Node;
      return at;
    },
  };
}
