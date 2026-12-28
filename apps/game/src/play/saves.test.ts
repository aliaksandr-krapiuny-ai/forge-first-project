import { afterEach, describe, expect, it, vi } from 'vitest';
import { createSaveQueue, createTabRunService, RETRY_MS, RUNS_KEY } from './saves.ts';

const run = (runId: string, score: number, player = 'Ann') => ({
  runId,
  player,
  holiday: 'christmas' as const,
  level: 1,
  score,
});
const warns = () => !window.dispatchEvent(new Event('beforeunload', { cancelable: true }));

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
  window.sessionStorage.clear();
});

/** Starts a Run and submits it. */
function hand(service: ReturnType<typeof createTabRunService>, score: number, player = 'Ann') {
  const { runId } = service.start(player, 'christmas');
  return service.submit(run(runId, score, player));
}

describe('the browser-tab stand-in', () => {
  it('keeps the Best Score for each nickname and holiday, and the best five', async () => {
    const service = createTabRunService();
    for (const score of [10, 70, 30, 60, 20, 50]) await hand(service, score);
    await hand(service, 999, 'Bob');
    expect(await hand(service, 5)).toEqual({ status: 'saved', best: 70 });
    expect(service.best('Ann', 'christmas')).toBe(70);
    expect(service.best('Ann', 'defender')).toBe(0);
    expect(service.results('Ann').map((r) => r.score)).toEqual([70, 60, 50, 30, 20]);
    // Kept for the tab.
    expect(createTabRunService().best('Ann', 'christmas')).toBe(70);
  });

  it('keeps 50 results, best first', async () => {
    const service = createTabRunService();
    for (let score = 0; score < 55; score++) await hand(service, score);
    const { results } = JSON.parse(window.sessionStorage.getItem(RUNS_KEY)!);
    expect(results).toHaveLength(50);
    expect(results[0].score).toBe(54);
  });

  it('lists the higher Level first among equal scores', async () => {
    const service = createTabRunService();
    for (const level of [2, 7, 4]) {
      const { runId } = service.start('Ann', 'christmas');
      await service.submit({ ...run(runId, 10), level });
    }
    expect(service.results('Ann').map((r) => r.level)).toEqual([7, 4, 2]);
  });

  it('fails offline, loses an unknown run id and rejects a broken score', async () => {
    const service = createTabRunService();
    expect(await service.submit(run('other', 1))).toEqual({ status: 'lost' });
    for (const score of [-1, 1.5, NaN]) {
      expect(await hand(service, score)).toEqual({ status: 'rejected' });
    }
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    await expect(hand(service, 1)).rejects.toThrow();
    expect(service.results('Ann')).toEqual([]);
  });

  it.each(['broken', 'null', '{"results":7,"best":{"[\\"Ann\\",\\"christmas\\"]":"x"}}'])(
    'starts afresh from "%s"',
    async (value) => {
      window.sessionStorage.setItem(RUNS_KEY, value);
      const service = createTabRunService();
      expect(service.best('Ann', 'christmas')).toBe(0);
      expect(await hand(service, 3)).toEqual({ status: 'saved', best: 3 });
    },
  );

  it.each([['getItem', 'setItem'], ['setItem']] as const)(
    'works with %s blocked',
    async (...blocked) => {
      for (const method of blocked) {
        vi.spyOn(Storage.prototype, method).mockImplementation(() => {
          throw new DOMException('blocked', 'SecurityError');
        });
      }
      const service = createTabRunService();
      await hand(service, 8);
      expect(service.best('Ann', 'christmas')).toBe(8);
      expect(service.results('Ann')).toHaveLength(1);
    },
  );
});

describe('the save queue', () => {
  it('retries every 5 s until saved, warns meanwhile and submits a Run once', async () => {
    vi.useFakeTimers();
    const service = createTabRunService();
    const submit = vi
      .fn(service.submit)
      .mockRejectedValueOnce(new Error('down'))
      .mockRejectedValueOnce(new Error('down'));
    const queue = createSaveQueue({ ...service, submit });
    const { runId } = service.start('Ann', 'christmas');
    queue.submit(run(runId, 10), 0);
    queue.submit(run(runId, 10), 0);
    expect(warns()).toBe(true);
    await vi.advanceTimersByTimeAsync(0);
    expect(queue.status(runId)).toEqual({ state: 'retrying', newBest: false });
    await vi.advanceTimersByTimeAsync(RETRY_MS - 1);
    expect(submit).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1 + RETRY_MS);
    expect(submit).toHaveBeenCalledTimes(3);
    expect(queue.status(runId)).toEqual({ state: 'saved', best: 10, newBest: true });
    expect(warns()).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
  });

  it.each([
    [300, 200, [true, false]],
    [200, 300, [true, true]],
  ])('compares with a pending Run too: %i, then %i', async (first, second, flags) => {
    vi.useFakeTimers();
    const service = createTabRunService();
    const submit = vi
      .fn(service.submit)
      .mockRejectedValueOnce(new Error('down'))
      .mockRejectedValueOnce(new Error('down'));
    const queue = createSaveQueue({ ...service, submit });
    const ids = [first, second].map((score) => {
      const { runId, best } = service.start('Ann', 'christmas');
      queue.submit(run(runId, score), best);
      return runId;
    });
    await vi.advanceTimersByTimeAsync(RETRY_MS);
    expect(ids.map((id) => queue.status(id)?.newBest)).toEqual(flags);
    queue.dispose();
  });

  it('drops its timer and warning when disposed', async () => {
    vi.useFakeTimers();
    const service = createTabRunService();
    const queue = createSaveQueue({ ...service, submit: () => Promise.reject(new Error('down')) });
    queue.submit(run('a', 1), 0);
    await vi.advanceTimersByTimeAsync(0);
    queue.dispose();
    expect(warns()).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
  });
});
