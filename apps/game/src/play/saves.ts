/**
 * Saving Runs. `createTabRunService` stands in for the server: it keeps Best Scores and results while
 * the browser tab stays open. The save queue lives outside the React tree, so that a submission is
 * retried after Menu or Retry too. What is pending is never stored.
 */
import type {
  HolidayId,
  RunResult,
  RunService,
  RunSubmission,
  SaveOutcome,
} from '@holiday-invaders/shared';

export const RUNS_KEY = 'holiday-invaders:runs';
export const RETRY_MS = 5000;
const KEPT = 50;
const SHOWN = 5;

interface Kept {
  best: Record<string, number>;
  results: RunResult[];
}

const isScore = (value: unknown): value is number =>
  Number.isInteger(value) && (value as number) >= 0;

export function createTabRunService(): RunService {
  let memory: Kept = { best: {}, results: [] };
  /** The storage refused a write: from then on only the memory is current. */
  let blocked = false;
  let count = 0;
  const issued = new Set<string>();
  const saved = new Set<string>();

  const read = (): Kept => {
    if (blocked) return memory;
    try {
      const value = JSON.parse(window.sessionStorage.getItem(RUNS_KEY) ?? 'null') as Partial<Kept>;
      return {
        best: { ...value?.best },
        results: Array.isArray(value?.results) ? value.results.filter((r) => isScore(r?.score)) : [],
      };
    } catch (error) {
      // A broken value starts afresh; blocked storage leaves the memory.
      return error instanceof SyntaxError ? { best: {}, results: [] } : memory;
    }
  };
  const write = (next: Kept) => {
    memory = next;
    try {
      window.sessionStorage.setItem(RUNS_KEY, JSON.stringify(next));
    } catch {
      blocked = true;
    }
  };
  const keyOf = (player: string, holiday: HolidayId) => JSON.stringify([player, holiday]);
  const bestIn = (kept: Kept, key: string) => {
    const value = kept.best[key];
    return isScore(value) ? value : 0;
  };

  return {
    start(player, holiday) {
      const runId = `run-${Date.now().toString(36)}-${++count}`;
      issued.add(runId);
      return { runId, best: bestIn(read(), keyOf(player, holiday)) };
    },
    async submit({ runId, player, holiday, level, score }) {
      if (!navigator.onLine) throw new Error('offline');
      if (!issued.has(runId)) return { status: 'lost' };
      if (!isScore(score)) return { status: 'rejected' };
      const kept = read();
      const key = keyOf(player, holiday);
      if (saved.has(runId)) return { status: 'saved', best: bestIn(kept, key) };
      const best = Math.max(bestIn(kept, key), score);
      const results = [...kept.results, { player, holiday, level, score }]
        .sort((a, b) => b.score - a.score || b.level - a.level)
        .slice(0, KEPT);
      write({ best: { ...kept.best, [key]: best }, results });
      saved.add(runId);
      return { status: 'saved', best };
    },
    best: (player, holiday) => bestIn(read(), keyOf(player, holiday)),
    results: (player) =>
      read()
        .results.filter((result) => result.player === player)
        .slice(0, SHOWN),
  };
}

export interface SaveStatus {
  state: 'saving' | 'saved' | 'retrying' | 'rejected' | 'lost';
  /** The Best Score after this Run; not known until the service has answered. */
  best?: number;
  newBest: boolean;
}

interface Entry {
  run: RunSubmission;
  bestAtStart: number;
  status: SaveStatus;
  timer?: number;
  inFlight: boolean;
}

export type SaveQueue = ReturnType<typeof createSaveQueue>;

export function createSaveQueue(service: RunService) {
  const entries = new Map<string, Entry>();
  const listeners = new Set<() => void>();
  let version = 0;
  let watching = false;
  let disposed = false;

  const isPending = (entry: Entry) =>
    entry.status.state === 'saving' || entry.status.state === 'retrying';

  const warn = (event: BeforeUnloadEvent) => {
    event.preventDefault();
    // Older browsers ask only with this set.
    event.returnValue = '';
  };
  const online = () => {
    for (const entry of entries.values()) if (isPending(entry)) void attempt(entry);
  };
  /** The leave warning and the `online` listener stand exactly while something is pending. */
  const watch = () => {
    const pending = !disposed && [...entries.values()].some(isPending);
    if (pending === watching) return;
    watching = pending;
    const change = pending ? window.addEventListener : window.removeEventListener;
    change.call(window, 'beforeunload', warn as EventListener);
    change.call(window, 'online', online);
  };
  const update = (entry: Entry, status: SaveStatus) => {
    entry.status = status;
    version++;
    watch();
    for (const listener of listeners) listener();
  };

  async function attempt(entry: Entry) {
    if (entry.inFlight || disposed) return;
    window.clearTimeout(entry.timer);
    entry.inFlight = true;
    let outcome: SaveOutcome;
    try {
      outcome = await service.submit(entry.run);
    } catch {
      entry.inFlight = false;
      if (disposed) return;
      entry.timer = window.setTimeout(() => void attempt(entry), RETRY_MS);
      update(entry, { state: 'retrying', newBest: false });
      return;
    }
    entry.inFlight = false;
    if (disposed) return;
    const { player, holiday, score } = entry.run;
    update(
      entry,
      outcome.status === 'saved'
        ? { state: 'saved', best: outcome.best, newBest: score > entry.bestAtStart && score >= outcome.best }
        : { state: outcome.status, best: service.best(player, holiday), newBest: false },
    );
  }

  return {
    service,
    /** One submission for each Run. */
    submit(run: RunSubmission, bestAtStart: number) {
      if (entries.has(run.runId)) return;
      // An earlier Run that is still on its way is one to beat too.
      for (const { run: other, status } of entries.values()) {
        const pending = status.state === 'saving' || status.state === 'retrying';
        if (pending && other.player === run.player && other.holiday === run.holiday) {
          bestAtStart = Math.max(bestAtStart, other.score);
        }
      }
      const entry: Entry = {
        run,
        bestAtStart,
        status: { state: 'saving', newBest: false },
        inFlight: false,
      };
      entries.set(run.runId, entry);
      update(entry, entry.status);
      void attempt(entry);
    },
    status: (runId: string) => entries.get(runId)?.status,
    /** Changes with every change of any status. */
    version: () => version,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    dispose() {
      disposed = true;
      for (const entry of entries.values()) window.clearTimeout(entry.timer);
      watch();
    },
  };
}

let current = createSaveQueue(createTabRunService());

/** The queue of the page. */
export const saveQueue = () => current;

/** A fresh queue, for tests. */
export function resetSaves(service: RunService = createTabRunService()) {
  current.dispose();
  current = createSaveQueue(service);
}
