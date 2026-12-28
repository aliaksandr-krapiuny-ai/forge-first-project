/** A Run: the frame loop and keys, the playfield, and the HTML around and over it. */
import { gameData } from '@holiday-invaders/game-data';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { flushSync } from 'react-dom';
import { isDeviceSupported } from '../device/deviceSupport.ts';
import { keepFocus } from '../pages/parts.tsx';
import { strings } from '../strings.ts';
import { AudioStateButton } from './AudioControls.tsx';
import type { AudioSettings, AudioSwitch, VolumeKey } from './audio/settings.ts';
import { cueOf } from './audio/sounds.ts';
import { createFx } from './fx.ts';
import {
  ConfirmQuit,
  EndPanel,
  endTitle,
  HowToPlay,
  PausePanel,
  points,
  saveText,
} from './Panels.tsx';
import { render } from './render.ts';
import {
  createRun,
  type Game,
  type GameEvent,
  HEIGHT,
  type LevelResult,
  quit,
  STEP,
  step,
  WIDTH,
} from './rules.ts';
import { saveQueue } from './saves.ts';
import { hasSeenHowTo, markHowToSeen } from './seen.ts';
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

/** What holds the Run still; nothing while it is played. */
type Overlay = 'howto' | 'paused' | 'confirm' | 'countdown' | undefined;

const COUNTDOWN_SECONDS = 3;

const subscribeNetwork = (change: () => void) => {
  window.addEventListener('online', change);
  window.addEventListener('offline', change);
  return () => {
    window.removeEventListener('online', change);
    window.removeEventListener('offline', change);
  };
};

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
  /** The nickname the Run is saved under. */
  player: string;
  skin: Skin;
  startLevel: number;
  onMenu: () => void;
  sound: Sound;
  settings: AudioSettings;
  toggle: (key: AudioSwitch) => void;
  setVolume: (key: VolumeKey, value: number) => void;
}

export function RunScreen(props: Props) {
  const { player, skin, startLevel, onMenu, sound, settings, toggle, setVolume } = props;
  const canvas = useRef<HTMLCanvasElement>(null);
  const primary = useRef<HTMLButtonElement>(null);
  const [first] = useState(() => createRun(Math.random, startLevel));
  const game = useRef(first);
  const [fx] = useState(() =>
    createFx(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false),
  );
  const [view, setView] = useState(() => viewOf(first));
  const shown = useRef(view);
  const [queue] = useState(saveQueue);
  const [firstRun] = useState(() => queue.service.start(player, skin.id));
  const run = useRef(firstRun);
  const [firstOverlay] = useState<Overlay>(() => (hasSeenHowTo(skin.id) ? undefined : 'howto'));
  const [overlay, setOverlay] = useState(firstOverlay);
  // Read by the key and frame handlers, which are set up once.
  const current = useRef(firstOverlay);
  /** Paused by the game itself, because the tab or the window could not be played. */
  const [away, setAway] = useState(false);
  const [fromConfirm, setFromConfirm] = useState(false);
  /** Seconds left of the countdown, and the digit shown. */
  const countdown = useRef(0);
  const [digit, setDigit] = useState(COUNTDOWN_SECONDS);
  /** Lives lost in this Run: each one starts the emphasis afresh. */
  const [hurt, setHurt] = useState(0);
  const online = useSyncExternalStore(subscribeNetwork, () => navigator.onLine);
  useSyncExternalStore(queue.subscribe, queue.version);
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
  const show = (next: Overlay) => {
    releaseKeys();
    current.current = next;
    setOverlay(next);
    // Now: a hidden tab draws no frame that would do it.
    if (next) {
      sound.music(null);
      sound.hush();
    }
  };
  const pause = (byItself: boolean) => {
    setAway(byItself);
    setFromConfirm(false);
    show('paused');
  };
  const resume = () => {
    countdown.current = COUNTDOWN_SECONDS;
    setDigit(COUNTDOWN_SECONDS);
    show('countdown');
  };
  const cancelQuit = () => {
    setFromConfirm(true);
    show('paused');
  };
  const dismissHowTo = () => {
    markHowToSeen(skin.id);
    show(undefined);
  };
  /** Sounds and shows what the rules reported, and hands in a Run that has ended. */
  const handle = (events: GameEvent[]) => {
    for (const event of events) {
      const cue = cueOf(event);
      if (cue) sound.play(skin.sound.cues[cue]);
      fx.add(event, skin);
      if (event.type === 'lifeLost') setHurt((n) => n + 1);
      // The moments on which the rules start the shout.
      // What completes the Run shows no shout, so none is spoken.
      const moved = event.type === 'levelCleared' || event.type === 'bossDefeated';
      if (
        (moved && !game.current.cause) ||
        (event.type === 'pickup' && event.kind === 'strong')
      ) {
        sound.say(skin.shout, skin.voicePitch);
      }
      if (event.type === 'runEnded') {
        const { runId, best } = run.current;
        const { level } = game.current;
        queue.submit({ runId, player, holiday: skin.id, score: event.score, level }, best);
      }
    }
  };
  const confirmQuit = () => {
    handle(quit(game.current));
    show(undefined);
    shown.current = viewOf(game.current);
    setView(shown.current);
  };
  const retry = () => {
    game.current = createRun(Math.random, startLevel);
    // Reads the Best Score afresh.
    run.current = queue.service.start(player, skin.id);
    fx.clear();
    sound.hush();
    setHurt(0);
    shown.current = viewOf(game.current);
    setView(shown.current);
    show(undefined);
  };
  // The effect below is set up once: it reaches the functions of the latest render through this.
  const actions = useRef({ pause, resume, cancelQuit, dismissHowTo, handle });
  actions.current = { pause, resume, cancelQuit, dismissHowTo, handle };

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

    /** The Run does not advance: something is over the playfield, or it has ended. */
    const stopped = () => current.current !== undefined || game.current.cause !== undefined;
    const leave = () => {
      held.clear();
      const open = current.current;
      if (!game.current.cause && (open === undefined || open === 'countdown')) {
        actions.current.pause(true);
      }
    };
    const hidden = () => {
      if (document.hidden) leave();
    };
    /** A key held since before a panel opened must not press its button. */
    const arm = (event: KeyboardEvent) => {
      if (event.repeat) event.preventDefault();
      else armed.add(event.code);
    };

    const down = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      // The notice hides the page: no key may act on what cannot be seen.
      if (!isDeviceSupported(window)) return;
      const { code, repeat } = event;
      if (game.current.cause) {
        if (BUTTON_KEYS.includes(code)) arm(event);
        else if (!repeat && code === 'Escape') {
          event.preventDefault();
          menu.current();
        }
        return;
      }
      switch (current.current) {
        case 'howto':
          if (!BUTTON_KEYS.includes(code) && code !== 'Escape') return;
          event.preventDefault();
          if (!repeat) actions.current.dismissHowTo();
          return;
        case 'paused':
          if (BUTTON_KEYS.includes(code)) arm(event);
          else if (!repeat && PAUSE_KEYS.includes(code)) {
            event.preventDefault();
            actions.current.resume();
          }
          return;
        case 'confirm':
          if (BUTTON_KEYS.includes(code)) arm(event);
          else if (!repeat && code === 'Escape') {
            event.preventDefault();
            actions.current.cancelQuit();
          }
          return;
        case 'countdown':
          if (PAUSE_KEYS.includes(code)) {
            event.preventDefault();
            if (!repeat) actions.current.pause(false);
          } else if (PLAY_KEYS.includes(code)) {
            event.preventDefault();
            // Still down when the countdown ends, it acts; a tap does nothing.
            held.add(code);
          }
          return;
      }
      if (PAUSE_KEYS.includes(code)) {
        event.preventDefault();
        if (!repeat) actions.current.pause(false);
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
      if (!fits) leave();
      // The panel was hidden under the notice and lost the focus.
      else if (!supported) primary.current?.focus();
      supported = fits;

      if (current.current === 'countdown') {
        countdown.current -= Math.min(0.1, elapsed);
        if (countdown.current <= 1e-6) {
          // Not `show`: the keys held now stay held.
          current.current = undefined;
          setOverlay(undefined);
        } else {
          setDigit(Math.ceil(countdown.current - 1e-6));
        }
      }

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
          actions.current.handle(step(game.current, input));
          time += STEP;
        }
        if (plan.steps > 0) {
          applied = tapped.size > 0;
          tapped.clear();
        }
        if (game.current.cause) releaseKeys();
      }
      // The show runs out after the Run ends too, and stands still in a pause.
      if (!current.current) fx.update(Math.min(0.1, elapsed));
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
    window.addEventListener('blur', leave);
    document.addEventListener('visibilitychange', hidden);
    return () => {
      cancelAnimationFrame(frame);
      removeHook?.();
      sound.hush();
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', leave);
      document.removeEventListener('visibilitychange', hidden);
    };
  }, [skin, sound, fx]);

  const { level, score, lives, interstitial, cause, bossHp, bossMaxHp, result } = view;
  const text = strings.play;
  const hint = hintOf(level);
  const nameOf = (kind: (typeof CHIPS)[number]) =>
    kind === 'strong' ? skin.strongName : text.powerUps[kind];
  const status = cause ? queue.status(run.current.runId) : undefined;

  return (
    // A click beside a button must not take the focus from it; a slider must still be dragged.
    <main
      className="play"
      onMouseDown={(event) => {
        const { target } = event;
        if (!(target instanceof HTMLInputElement && target.type === 'range')) keepFocus(event);
      }}
    >
      <div className="play-column">
        <div className="play-hud">
          <span>{skin.name}</span>
          <span>
            {text.level} {level} · {text.score} {points(score)}
          </span>
          <span>
            <AudioStateButton settings={settings} toggle={toggle} />{' '}
            {!online && <span className="play-offline">{text.offline}</span>}
            {text.lives}{' '}
            <strong key={hurt} className={hurt ? 'play-life-lost' : undefined}>
              {lives}
            </strong>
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
            {/* Not under "How to play", so that the Level start is announced after it. */}
            {interstitial && !cause && overlay !== 'howto' && (
              <div className={`play-banner${overlay === 'countdown' ? ' play-unseen' : ''}`}>
                <p className="play-title">{text.levelTitle(level)}</p>
                <p>
                  {text.score} {points(score)} · {text.lives} {lives}
                </p>
                {hint && <p>{hint}</p>}
                {result && <p>{resultText(result)}</p>}
              </div>
            )}
          </div>
          <div aria-live="polite" className="play-announce">
            {cause && (
              <p>
                {endTitle(cause)}. {cause !== 'completed' && `${text.causes[cause]}. `}
                {text.runScore} {points(score)}. {text.levelReached} {level}.
              </p>
            )}
            {status && status.state !== 'saving' && (
              <p>
                {saveText(status.state)} {status.newBest && text.newBest}
              </p>
            )}
          </div>
          {overlay === 'howto' && !cause && (
            <HowToPlay skin={skin} primary={primary} onStart={dismissHowTo} />
          )}
          {overlay === 'paused' && !cause && (
            <PausePanel
              away={away}
              fromConfirm={fromConfirm}
              primary={primary}
              onResume={resume}
              onQuit={() => show('confirm')}
              settings={settings}
              toggle={toggle}
              setVolume={setVolume}
            />
          )}
          {overlay === 'confirm' && !cause && (
            <ConfirmQuit primary={primary} onCancel={cancelQuit} onQuit={confirmQuit} />
          )}
          {overlay === 'countdown' && !cause && <p className="play-countdown">{digit}</p>}
          {cause && (
            <EndPanel
              cause={cause}
              score={score}
              level={level}
              status={status}
              results={queue.service.results(player)}
              primary={primary}
              onRetry={retry}
              onMenu={onMenu}
            />
          )}
        </div>
        <p className="play-keys">{text.keys}</p>
      </div>
    </main>
  );
}
