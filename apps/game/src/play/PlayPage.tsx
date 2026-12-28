/** The game page, open without a session: nickname, temporary menu, Run. */
import { type FormEvent, type KeyboardEvent, useState } from 'react';
import { Field, FormScreen } from '../pages/parts.tsx';
import { strings } from '../strings.ts';
import { cleanName, loadName, saveName } from './results.ts';
import { clampLevel, LAST_LEVEL } from './rules.ts';
import { RunScreen } from './RunScreen.tsx';
import { christmas } from './skins/christmas.ts';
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
  const skin = christmas;

  if (screen === 'run') {
    return <RunScreen skin={skin} startLevel={clampLevel(level)} onMenu={() => setScreen('menu')} />;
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
        </form>
      </FormScreen>
    );
  }

  const start = (event: FormEvent) => {
    event.preventDefault();
    setLevel(String(clampLevel(level)));
    setScreen('run');
  };
  return (
    <FormScreen key="menu">
      <form noValidate onSubmit={start} onKeyDown={cancelRepeats}>
        <div className="play-player">
          <strong>{name}</strong>
          <button type="button" className="button-secondary" onClick={() => setScreen('name')}>
            {strings.play.change}
          </button>
        </div>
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
        <p className="hint">{strings.play.menuHint}</p>
      </form>
    </FormScreen>
  );
}
