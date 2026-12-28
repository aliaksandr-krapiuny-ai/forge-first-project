/** How many fixed steps a frame runs, and the timing log of `?timing=1`. */
import { STEP } from './rules.ts';

/** A frame that comes a little early still runs its step. */
const EARLY = 0.002;

/**
 * `pending` is the time not yet played. A new key press is applied on this frame even when no step
 * is due; the time is taken from the next frames.
 */
export function planSteps(pending: number, elapsed: number, pressed: boolean) {
  // A long gap is not caught up.
  const due = pending + Math.min(0.1, Math.max(0, elapsed));
  let steps = Math.max(0, Math.floor((due + EARLY) / STEP));
  if (steps === 0 && pressed && due > 0) steps = 1;
  return { steps, pending: due - steps * STEP };
}

/** Logs the frame rate once a second and the time from each key press to the frame that shows it. */
export function createTiming(search: string, log: (line: string) => void = console.log) {
  const on = new URLSearchParams(search).get('timing') === '1';
  let presses: { code: string; at: number; frames: number }[] = [];
  let since: number | undefined;
  let frames = 0;

  return {
    press(code: string, at: number) {
      if (on) presses.push({ code, at, frames: 0 });
    },
    /** Called after a frame is drawn; `applied` when its steps saw the presses. */
    frame(now: number, applied: boolean) {
      if (!on) return;
      for (const press of presses) press.frames += 1;
      if (applied) {
        for (const { code, at, frames: waited } of presses) {
          log(`[timing] ${code}: ${(now - at).toFixed(1)} ms, frame ${waited}`);
        }
        presses = [];
      }
      if (since === undefined) {
        since = now;
        return;
      }
      frames += 1;
      if (now - since >= 1000) {
        log(`[timing] ${((frames * 1000) / (now - since)).toFixed(1)} FPS`);
        since = now;
        frames = 0;
      }
    },
  };
}
