/** The panels over the playfield, and the results table. */
import type { RunResult } from '@holiday-invaders/shared';
import type { Ref } from 'react';
import { strings } from '../strings.ts';
import { AudioSwitches, VolumeSliders } from './AudioControls.tsx';
import type { AudioSettings, AudioSwitch, VolumeKey } from './audio/settings.ts';
import { type EndCause, MAX_LIVES } from './rules.ts';
import type { SaveStatus } from './saves.ts';
import type { Skin } from './skins/types.ts';

export const points = (value: number) => value.toLocaleString('en-US');

/** A button that takes the focus when its panel opens, and again after the device notice. */
type Primary = Ref<HTMLButtonElement>;

export function HowToPlay({
  skin,
  primary,
  onStart,
}: {
  skin: Skin;
  primary: Primary;
  onStart: () => void;
}) {
  const text = strings.play.howTo;
  return (
    <div className="play-panel" role="dialog" aria-labelledby="howto-title">
      <h2 id="howto-title" className="heading">
        {text.title}
      </h2>
      <ul className="play-list">
        {text.controls.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
      <ul className="play-list">
        {text.powerUps(skin.strongName, MAX_LIVES).map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
      <button ref={primary} type="button" className="button-primary" autoFocus onClick={onStart}>
        {text.start}
      </button>
    </div>
  );
}

interface PauseProps {
  away: boolean;
  /** Back from the Quit question: the focus returns to Quit. */
  fromConfirm: boolean;
  primary: Primary;
  onResume: () => void;
  onQuit: () => void;
  settings: AudioSettings;
  toggle: (key: AudioSwitch) => void;
  setVolume: (key: VolumeKey, value: number) => void;
}

export function PausePanel(props: PauseProps) {
  const { away, fromConfirm, primary, onResume, onQuit, settings, toggle, setVolume } = props;
  const text = strings.play;
  return (
    <div className="play-panel" role="dialog" aria-labelledby="paused-title">
      <h2 id="paused-title" className="heading">
        {text.paused}
      </h2>
      <p>{away ? text.awayHint : text.resumeHint}</p>
      <button
        ref={fromConfirm ? undefined : primary}
        type="button"
        className="button-primary"
        autoFocus={!fromConfirm}
        onClick={onResume}
      >
        {text.resume}
      </button>
      <button
        ref={fromConfirm ? primary : undefined}
        type="button"
        className="button-secondary"
        autoFocus={fromConfirm}
        onClick={onQuit}
      >
        {text.quit}
      </button>
      <AudioSwitches settings={settings} toggle={toggle} />
      <VolumeSliders settings={settings} setVolume={setVolume} />
      <p className="play-keys">{text.keys}</p>
    </div>
  );
}

export function ConfirmQuit({
  primary,
  onCancel,
  onQuit,
}: {
  primary: Primary;
  onCancel: () => void;
  onQuit: () => void;
}) {
  const text = strings.play;
  return (
    <div className="play-panel" role="dialog" aria-labelledby="quit-title">
      <h2 id="quit-title" className="heading">
        {text.quitQuestion}
      </h2>
      <div className="play-actions">
        <button
          ref={primary}
          type="button"
          className="button-secondary"
          autoFocus
          onClick={onCancel}
        >
          {text.cancel}
        </button>
        <button type="button" className="button-secondary" onClick={onQuit}>
          {text.quit}
        </button>
      </div>
    </div>
  );
}

export function ResultsTable({ results }: { results: RunResult[] }) {
  const text = strings.play;
  if (results.length === 0) return null;
  return (
    <table className="play-results">
      <caption>{text.results}</caption>
      <thead>
        <tr>
          {text.resultColumns.map((column) => (
            <th key={column} scope="col">
              {column}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {results.map((result, i) => (
          <tr key={i}>
            <td>{text.shortHolidays[result.holiday]}</td>
            <td>{result.level}</td>
            <td>{points(result.score)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export const saveText = (state: SaveStatus['state']) => {
  const text = strings.play.save;
  return state === 'lost' ? `${text.lost}. ${text.expired}` : text[state];
};

export const endTitle = (cause: EndCause) =>
  cause === 'completed' ? strings.play.moreLevels : strings.play.gameOver;

interface EndProps {
  cause: EndCause;
  score: number;
  level: number;
  status: SaveStatus | undefined;
  results: RunResult[];
  primary: Primary;
  onRetry: () => void;
  onMenu: () => void;
}

export function EndPanel(props: EndProps) {
  const { cause, score, level, status, results, primary, onRetry, onMenu } = props;
  const text = strings.play;
  const state = status?.state ?? 'saving';
  const failed = state === 'retrying' || state === 'rejected' || state === 'lost';
  return (
    <div className="play-panel" role="dialog" aria-labelledby="over-title">
      <h2 id="over-title" className="heading">
        {endTitle(cause)}
      </h2>
      {cause !== 'completed' && <p>{text.causes[cause]}</p>}
      <dl className="play-figures">
        <div>
          <dt>{text.runScore}</dt>
          <dd className="play-title">{points(score)}</dd>
        </div>
        <div>
          <dt>{text.bestScore}</dt>
          {status?.best === undefined ? (
            <dd>{text.save.saving}</dd>
          ) : (
            <dd className="play-title">{points(status.best)}</dd>
          )}
          {status?.newBest && <dd className="play-new-best">{text.newBest}</dd>}
        </div>
        <div>
          <dt>{text.levelReached}</dt>
          <dd className="play-title">{level}</dd>
        </div>
      </dl>
      <p className={failed ? 'error' : 'hint'}>{saveText(state)}</p>
      <div className="play-actions">
        <button ref={primary} type="button" className="button-primary" autoFocus onClick={onRetry}>
          {strings.retry}
        </button>
        <button type="button" className="button-secondary" onClick={onMenu}>
          {text.menu}
        </button>
      </div>
      <ResultsTable results={results} />
    </div>
  );
}
