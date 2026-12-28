/** A Run: the frame loop and keys, the playfield, and the HTML around and over it. */
import { gameData } from '@holiday-invaders/game-data';
import { useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { isDeviceSupported } from '../device/deviceSupport.ts';
import { keepFocus } from '../pages/parts.tsx';
import { strings } from '../strings.ts';
import { AudioStateButton } from './AudioControls.tsx';
import type { AudioSettings } from './audio/settings.ts';
import { cueOf } from './audio/sounds.ts';
import { createFx } from './fx.ts';
import { render } from './render.ts';
import { createRun, type Game, HEIGHT, type LevelResult, STEP, step, WIDTH } from './rules.ts';
import type { Skin } from './skins/types.ts';
import { installTestHook } from './testHook.ts';
import { createTiming, planSteps } from './timing.ts';
import type { Sound } from './useGameAudio.ts';

const LEFT = ['ArrowLeft', 'KeyA'];
const RIGHT = ['ArrowRight', 'KeyD'];
const FIRE = ['Space'];
const PLAY_KEYS = [...LEFT, ...RIGHT, ...FIRE];
const PAUSE_KEYS = ['KeyP', 'Escape'];
/** The keys that press a focused button. */
const BUTTON_KEYS = ['Space', 'Enter', 'NumpadEnter'];

/** `away`: paused by the game itself, because the tab or the window could not be played. */
type Pause = 'asked' | 'away' | undefined;

/** What the HTML shows of a Run; it is drawn again only when one of these changes. */
const viewOf = (game: Game) => {
  const { level, score, lives, banner, cause, timers, shout, boss, bonusTime, result } = game;
  return {
    level,
    score,
    lives,
    interstitial: banner > 0,
    cause,
    // Whole seconds left, 0 when off; less a little, so that a rounding error adds no second.
    rapid: Math.ceil(timers.rapid - 1e-6),
    spread: Math.ceil(timers.spread - 1e-6),
    shield: Math.ceil(timers.shield - 1e-6),
    strong: Math.ceil(timers.strong - 1e-6),
    shout: shout > 0,
    // 0 when there is no Boss.
    bossHp: boss?.hp ?? 0,
    bossMaxHp: boss?.maxHp ?? 0,
    bonusTime: Math.ceil(bonusTime - 1e-6),
    result,
  };
};
type View = ReturnType<typeof viewOf>;
const same = (a: View, b: View) =>
  (Object.keys(a) as (keyof View)[]).every((key) => a[key] === b[key]);

const points = (value: number) => value.toLocaleString('en-US');

const resultText = (result: LevelResult) => {
  const text = strings.play;
  switch (result.kind) {
    case 'bonusCleared':
      return text.bonusCleared(points(result.points));
    case 'timeUp':
      return text.timeUp;
    case 'bossBonus':
      return text.bossBonus(points(result.points));
  }
};

/** What the interstitial says of the Level about to start. */
const hintOf = (level: number) => {
  const { type } = gameData.levels[level - 1]!;
  if (type === 'boss') return strings.play.bossIncoming;
  return type === 'bonus' ? strings.play.bonusHint : undefined;
};

/** The chips of the timed Power-ups, in the order they are shown. */
const CHIPS = ['rapid', 'spread', 'shield', 'strong'] as const;

interface Props {
  skin: Skin;
  startLevel: number;
  onMenu: () => void;
  sound: Sound;
  settings: AudioSettings;
  toggle: (key: keyof AudioSettings) => void;
}

export function RunScreen({ skin, startLevel, onMenu, sound, settings, toggle }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const primary = useRef<HTMLButtonElement>(null);
  const [first] = useState(() => createRun(Math.random, startLevel));
  const game = useRef(first);
  const [fx] = useState(() =>
    createFx(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false),
  );
  const [view, setView] = useState(() => viewOf(first));
  const shown = useRef(view);
  const [pause, setPause] = useState<Pause>();
  // Read by the key and frame handlers, which are set up once.
  const paused = useRef<Pause>(undefined);
  const menu = useRef(onMenu);
  menu.current = onMenu;
  const keys = useRef({
    held: new Set<string>(),
    /** Pressed since the last step: a tap shorter than a frame still counts. */
    tapped: new Set<string>(),
    /** Button keys pressed afresh while a panel is open. */
    armed: new Set<string>(),
  });

  const releaseKeys = () => {
    keys.current.held.clear();
    keys.current.tapped.clear();
    keys.current.armed.clear();
  };
  const setPaused = (next: Pause) => {
    releaseKeys();
    paused.current = next;
    setPause(next);
    // Now: a hidden tab draws no frame that would do it.
    if (next) {
      sound.music(null);
      sound.hush();
    }
  };
  const retry = () => {
    game.current = createRun(Math.random, startLevel);
    fx.clear();
    sound.hush();
    shown.current = viewOf(game.current);
    setView(shown.current);
    setPaused(undefined);
  };

  useEffect(() => {
    const ctx = canvas.current!.getContext('2d');
    const { held, tapped, armed } = keys.current;
    const timing = createTiming(window.location.search);
    void skin.load?.();
    let removeHook: (() => void) | undefined;
    if (import.meta.env.DEV || import.meta.env.MODE === 'test') {
      removeHook = installTestHook(() => game.current);
    }
    let frame = 0;
    let last: number | undefined;
    let pending = 0;
    let time = 0;
    let supported = true;

    /** A panel is open over the playfield. */
    const stopped = () => paused.current !== undefined || game.current.cause !== undefined;
    const away = () => {
      held.clear();
      if (!stopped()) setPaused('away');
    };
    const hidden = () => {
      if (document.hidden) away();
    };

    const down = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      // The notice hides the page: no key may act on what cannot be seen.
      if (!isDeviceSupported(window)) return;
      const { code, repeat } = event;
      if (stopped()) {
        if (BUTTON_KEYS.includes(code)) {
          // A key held since before the panel opened must not press its button.
          if (repeat) event.preventDefault();
          else armed.add(code);
        } else if (!repeat && paused.current && PAUSE_KEYS.includes(code)) {
          event.preventDefault();
          setPaused(undefined);
        } else if (!repeat && game.current.cause && code === 'Escape') {
          event.preventDefault();
          menu.current();
        }
        return;
      }
      if (PAUSE_KEYS.includes(code)) {
        event.preventDefault();
        if (!repeat) setPaused('asked');
        return;
      }
      if (!PLAY_KEYS.includes(code)) return;
      event.preventDefault();
      held.add(code);
      if (repeat) return;
      tapped.add(code);
      // The interstitial applies no key.
      if (game.current.banner === 0) timing.press(code, event.timeStamp);
    };
    const up = (event: KeyboardEvent) => {
      held.delete(event.code);
      if (stopped() && BUTTON_KEYS.includes(event.code) && !armed.has(event.code)) {
        event.preventDefault();
      }
    };

    const tick = (now: number) => {
      const elapsed = last === undefined ? STEP : (now - last) / 1000;
      last = now;

      // A window too small for the game shows the device notice instead.
      const fits = isDeviceSupported(window);
      if (!fits) away();
      // The panel was hidden under the notice and lost the focus.
      else if (!supported) primary.current?.focus();
      supported = fits;

      let applied = false;
      if (stopped()) {
        pending = 0;
      } else {
        const plan = planSteps(pending, elapsed, tapped.size > 0);
        pending = plan.pending;
        for (let i = 0; i < plan.steps; i++) {
          const pressed = (codes: string[]) =>
            codes.some((code) => held.has(code) || (i === 0 && tapped.has(code)));
          const input = { left: pressed(LEFT), right: pressed(RIGHT), fire: pressed(FIRE) };
          for (const event of step(game.current, input)) {
            const cue = cueOf(event);
            if (cue) sound.play(skin.sound.cues[cue]);
            fx.add(event, skin);
            // The moments on which the rules start the shout.
            // What completes the Run shows no shout, so none is spoken.
            const moved = event.type === 'levelCleared' || event.type === 'bossDefeated';
            if (
              (moved && !game.current.cause) ||
              (event.type === 'pickup' && event.kind === 'strong')
            ) {
              sound.say(skin.shout, skin.voicePitch);
            }
          }
          time += STEP;
        }
        if (plan.steps > 0) {
          applied = tapped.size > 0;
          tapped.clear();
        }
        if (game.current.cause) releaseKeys();
      }
      // The show runs out after the Run ends too, and stands still in a pause.
      if (!paused.current) fx.update(Math.min(0.1, elapsed));
      // The tune plays only while the Run does.
      sound.music(stopped() ? null : skin.sound.music);

      const next = viewOf(game.current);
      if (!same(next, shown.current)) {
        shown.current = next;
        // Now, so that the HUD changes in the same frame as the playfield.
        flushSync(() => setView(next));
      }
      if (ctx) render(ctx, game.current, skin, time, fx);
      timing.frame(performance.now(), applied);
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);

    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    window.addEventListener('blur', away);
    document.addEventListener('visibilitychange', hidden);
    return () => {
      cancelAnimationFrame(frame);
      removeHook?.();
      sound.hush();
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', away);
      document.removeEventListener('visibilitychange', hidden);
    };
  }, [skin, sound, fx]);

  const { level, score, lives, interstitial, cause, bossHp, bossMaxHp, result } = view;
  const text = strings.play;
  const hint = hintOf(level);
  const nameOf = (kind: (typeof CHIPS)[number]) =>
    kind === 'strong' ? skin.strongName : text.powerUps[kind];

  return (
    // A click beside a button must not take the focus from it.
    <main className="play" onMouseDown={keepFocus}>
      <div className="play-column">
        <div className="play-hud">
          <span>{skin.name}</span>
          <span>
            {text.level} {level} · {text.score} {points(score)}
          </span>
          <span>
            <AudioStateButton settings={settings} toggle={toggle} /> {text.lives}{' '}
            <strong>{lives}</strong>
          </span>
        </div>
        <div className="play-field">
          <canvas
            ref={canvas}
            width={WIDTH}
            height={HEIGHT}
            role="img"
            aria-label={text.gameArea}
          />
          {!cause && (
            <div className="play-chips">
              {view.bonusTime > 0 && (
                <span className="play-chip">{text.bonusTime(view.bonusTime)}</span>
              )}
              {CHIPS.filter((kind) => view[kind] > 0).map((kind) => (
                <span key={kind} className={`play-chip play-chip-${kind}`}>
                  {text.chip(nameOf(kind), view[kind])}
                </span>
              ))}
            </div>
          )}
          {bossHp > 0 && !cause && (
            <div
              className="play-boss-bar"
              role="meter"
              aria-label={text.bossHealth}
              aria-valuemin={0}
              aria-valuemax={bossMaxHp}
              aria-valuenow={bossHp}
            >
              <div style={{ width: `${(100 * bossHp) / bossMaxHp}%`, background: skin.bossHealth }} />
            </div>
          )}
          {view.shout && !cause && (
            <div className="play-shout">
              <p>{skin.shout}</p>
              {view.strong > 0 && !interstitial && (
                <p className="play-shout-hint">{text.strongHint(skin.strongName)}</p>
              )}
            </div>
          )}
          <div aria-live="polite">
            {interstitial && !cause && (
              <div className="play-banner">
                <p className="play-title">{text.levelTitle(level)}</p>
                <p>
                  {text.score} {points(score)} · {text.lives} {lives}
                </p>
                {hint && <p>{hint}</p>}
                {result && <p>{resultText(result)}</p>}
              </div>
            )}
          </div>
          {pause && !cause && (
            <div className="play-panel" role="dialog" aria-labelledby="paused-title">
              <h2 id="paused-title" className="heading">
                {text.paused}
              </h2>
              <p>{pause === 'away' ? text.awayHint : text.resumeHint}</p>
              <button
                ref={primary}
                type="button"
                className="button-primary"
                autoFocus
                onClick={() => setPaused(undefined)}
              >
                {text.resume}
              </button>
            </div>
          )}
          {cause && (
            <div className="play-panel" role="dialog" aria-labelledby="over-title">
              <h2 id="over-title" className="heading">
                {cause === 'completed' ? text.moreLevels : text.gameOver}
              </h2>
              {cause !== 'completed' && <p>{text.causes[cause]}</p>}
              <p>{text.runScore}</p>
              <p className="play-title">{points(score)}</p>
              <button
                ref={primary}
                type="button"
                className="button-primary"
                autoFocus
                onClick={retry}
              >
                {strings.retry}
              </button>
              <button type="button" className="button-secondary" onClick={onMenu}>
                {text.menu}
              </button>
            </div>
          )}
        </div>
        <p className="play-keys">{text.keys}</p>
      </div>
    </main>
  );
}
