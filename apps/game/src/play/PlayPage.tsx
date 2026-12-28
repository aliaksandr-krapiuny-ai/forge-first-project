/** The game page, open without a session: nickname, temporary menu, Run. */
import {
  type FormEvent,
  type KeyboardEvent,
  useEffect,
  useState,
  useSyncExternalStore,
} from 'react';
import { Field, FormScreen } from '../pages/parts.tsx';
import { strings } from '../strings.ts';
import { AudioSwitches } from './AudioControls.tsx';
import { ResultsTable } from './Panels.tsx';
import { cleanName, loadName, saveName } from './results.ts';
import { clampLevel, LAST_LEVEL } from './rules.ts';
import { RunScreen } from './RunScreen.tsx';
import { saveQueue } from './saves.ts';
import { skins } from './skins/index.ts';
import { useGameAudio } from './useGameAudio.ts';
import './play.css';

const QUICK_LEVELS = [1, 10, 20, 30];

/** A key still held from the screen before must not submit a form or press a button. */
function cancelRepeats(event: KeyboardEvent) {
  if (!event.repeat) return;
  const typing = event.target instanceof HTMLInputElement && event.target.type === 'text';
  if (event.key === 'Enter' || (event.key === ' ' && !typing)) event.preventDefault();
}

export function PlayPage() {
  const [name, setName] = useState(loadName);
  const [typed, setTyped] = useState(name);
  const [screen, setScreen] = useState<'name' | 'menu' | 'run'>(name ? 'menu' : 'name');
  // As typed, so that the field can be empty while a number is being entered.
  const [level, setLevel] = useState('1');
  const [skin, setSkin] = useState(skins[0]!);
  const { settings, toggle, setVolume, sound } = useGameAudio();
  const [queue] = useState(saveQueue);
  // A save that lands while the menu is shown adds its result.
  useSyncExternalStore(queue.subscribe, queue.version);
  const switches = <AudioSwitches settings={settings} toggle={toggle} />;

  // The menus play the tune of the chosen holiday; a Run looks after its own.
  useEffect(() => {
    if (screen !== 'run') sound.music(skin.sound.music);
  }, [screen, skin, sound]);

  if (screen === 'run') {
    return (
      <RunScreen
        player={name}
        skin={skin}
        startLevel={clampLevel(level)}
        onMenu={() => setScreen('menu')}
        sound={sound}
        settings={settings}
        toggle={toggle}
        setVolume={setVolume}
      />
    );
  }

  if (screen === 'name') {
    const confirm = (event: FormEvent) => {
      event.preventDefault();
      const next = cleanName(typed);
      if (!next) return;
      saveName(next);
      setName(next);
      setTyped(next);
      setScreen('menu');
    };
    return (
      <FormScreen key="name">
        <form noValidate onSubmit={confirm} onKeyDown={cancelRepeats}>
          <Field
            id="nickname"
            label={strings.play.nickname}
            type="text"
            autoComplete="off"
            autoFocus
            value={typed}
            onChange={(event) => setTyped(event.target.value)}
          />
          <button type="submit" className="button-primary" disabled={!cleanName(typed)}>
            {strings.continue}
          </button>
          {switches}
        </form>
      </FormScreen>
    );
  }

  const start = (event: FormEvent) => {
    event.preventDefault();
    setLevel(String(clampLevel(level)));
    setScreen('run');
  };
  const results = queue.service.results(name);
  return (
    <FormScreen
      key="menu"
      aside={
        results.length > 0 ? (
          <div className="panel play-results-panel">
            <ResultsTable results={results} />
          </div>
        ) : null
      }
    >
      <form noValidate onSubmit={start} onKeyDown={cancelRepeats}>
        <div className="play-player">
          <strong>{name}</strong>
          <button type="button" className="button-secondary" onClick={() => setScreen('name')}>
            {strings.play.change}
          </button>
        </div>
        <fieldset className="play-holidays">
          <legend>{strings.play.holiday}</legend>
          {skins.map((choice) => (
            <label key={choice.id}>
              <input
                type="radio"
                name="holiday"
                value={choice.id}
                checked={choice === skin}
                onChange={() => setSkin(choice)}
              />
              {choice.name}
            </label>
          ))}
        </fieldset>
        <Field
          id="start-level"
          label={strings.play.startLevel}
          type="number"
          min={1}
          max={LAST_LEVEL}
          value={level}
          onChange={(event) => setLevel(event.target.value)}
        />
        <div className="play-quick">
          {QUICK_LEVELS.map((quick) => (
            <button
              key={quick}
              type="button"
              className="button-secondary"
              aria-pressed={level === String(quick)}
              aria-label={strings.play.quickLevel(quick)}
              onClick={() => setLevel(String(quick))}
            >
              {quick}
            </button>
          ))}
        </div>
        <button type="submit" className="button-primary" autoFocus>
          {skin.startLabel}
        </button>
        {switches}
        <p className="hint">{strings.play.menuHint}</p>
      </form>
    </FormScreen>
  );
}
