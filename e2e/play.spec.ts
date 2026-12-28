import { expect, type Page, test } from '@playwright/test';

// The code given to `evaluate` runs in the page; the specs are checked without the DOM library.
declare const window: {
  __holidayInvaders: {
    read: () => Record<'level' | 'score' | 'lives' | 'banner' | 'heroX' | 'shots', number>;
    defeatBoss: () => void;
    expireBonus: () => void;
    gameOver: () => void;
    placeDrop: (kind: 'rapid') => void;
    placeBonus: () => void;
    failSaves: (fail: boolean) => void;
  };
};

/** Starts the first Run of a holiday from the menu and closes its "How to play". */
async function begin(page: Page, name = 'Start Christmas run') {
  await page.getByRole('button', { name }).click();
  await page.getByRole('button', { name: 'Start', exact: true }).click();
}

/** The hook of the test build (`apps/game/src/play/testHook.ts`). */
const read = (page: Page) => page.evaluate(() => window.__holidayInvaders!.read());

test('a Run without a session: nickname, start, Game Over, Retry, Menu', async ({ page }) => {
  await page.goto('/play');
  // M, S and N typed into the nickname are letters, not switches.
  const nickname = page.getByLabel('Your nickname');
  await nickname.pressSequentially('msn');
  await expect(nickname).toHaveValue('msn');
  await expect(page.getByRole('button', { name: 'Sound on (M)' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Effects on (S)' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Music on (N)' })).toBeVisible();
  await nickname.fill('  Ann  ');
  await page.keyboard.press('Enter');
  await expect(page.getByText('Ann', { exact: true })).toBeVisible();

  const start = page.getByRole('button', { name: 'Start Christmas run' });
  await expect(start).toBeFocused();
  await page.getByRole('button', { name: 'Level 10' }).click();
  await start.click();
  await page.keyboard.press('Enter');

  await expect(page.getByLabel('game area')).toBeVisible();
  await expect(page.getByText('Level 10', { exact: true })).toBeVisible();
  expect(await read(page)).toMatchObject({ level: 10, lives: 3, score: 0 });
  // A Boss Level.
  await expect(page.getByRole('meter', { name: 'Boss health' })).toBeVisible();
  // All of the game is inside 1280×720: the page hides what overflows, so it cannot be scrolled to.
  for (const part of ['.play-hud', '.play-keys']) {
    const box = (await page.locator(part).boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(1280);
    expect(box.y + box.height).toBeLessThanOrEqual(720);
  }

  // The interstitial ends, and the keys move the Hero and fire.
  await expect.poll(async () => (await read(page)).banner).toBe(0);
  const { heroX } = await read(page);
  await page.keyboard.down('ArrowLeft');
  await page.keyboard.down('Space');
  await expect.poll(async () => (await read(page)).heroX).toBeLessThan(heroX);
  await expect.poll(async () => (await read(page)).shots).toBeGreaterThan(0);
  await page.keyboard.up('ArrowLeft');

  await page.keyboard.press('p');
  const resume = page.getByRole('button', { name: 'Resume' });
  await expect(resume).toBeFocused();
  // Space was held into the pause: releasing it does not press Resume.
  await page.keyboard.up('Space');
  await expect(resume).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(resume).toBeHidden();

  // A smaller window pauses under the notice; a larger one brings the Run back.
  await page.setViewportSize({ width: 1279, height: 720 });
  await expect(page.getByText('Desktop browser required (min 1280×720)')).toBeVisible();
  await page.setViewportSize({ width: 1280, height: 720 });
  await expect(page.getByText('Paused while you were away')).toBeVisible();
  await expect(resume).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(resume).toBeHidden();

  // Space is down when the last Life goes: that must not press Retry.
  await page.keyboard.down('Space');
  await page.evaluate(() => window.__holidayInvaders!.gameOver());
  const retry = page.getByRole('button', { name: 'Retry' });
  await expect(retry).toBeFocused();
  await expect(page.getByRole('dialog').getByText('Out of Lives')).toBeVisible();
  await page.keyboard.down('Space');
  await page.keyboard.up('Space');
  await expect(retry).toBeVisible();

  await page.keyboard.press('Enter');
  await expect(retry).toBeHidden();
  expect(await read(page)).toMatchObject({ level: 10, lives: 3, score: 0 });

  await page.evaluate(() => window.__holidayInvaders!.gameOver());
  await page.getByRole('button', { name: 'Menu' }).click();
  await expect(start).toBeFocused();
});

test('the holiday choice and the mute', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  // Keeps the page's AudioContext in reach, to see that it really runs.
  await page.addInitScript(`
    window.AudioContext = class extends window.AudioContext {
      constructor() {
        super();
        window.__audio = this;
      }
    };
  `);
  await page.goto('/play');
  await page.getByLabel('Your nickname').fill('Ann');
  await page.keyboard.press('Enter');
  await expect.poll(() => page.evaluate<string>('window.__audio?.state')).toBe('running');
  await page.getByRole('radio', { name: 'Defender of the Fatherland Day' }).check();

  // The menu fits the window with the longest switch labels.
  for (const key of ['s', 'n']) await page.keyboard.press(key);
  // The keys act with a holiday radio focused.
  await expect(page.getByRole('button', { name: 'Effects off (S)' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Music off (N)' })).toBeVisible();
  const fits = () =>
    page.evaluate<boolean>(
      `document.documentElement.scrollHeight <= innerHeight &&
       document.documentElement.scrollWidth <= innerWidth &&
       [...document.querySelectorAll('.play-switch')].every((b) => b.scrollWidth <= b.clientWidth)`,
    );
  expect(await fits()).toBe(true);
  for (const key of ['s', 'n']) await page.keyboard.press(key);

  await begin(page, 'Start Defender run');
  await expect(page.getByText('Defender of the Fatherland Day')).toBeVisible();
  await expect(page.getByText('M: mute · S: effects · N: music')).toBeVisible();
  const state = (name: string) => page.getByRole('button', { name, exact: true });
  await expect(state('Sound on')).toBeVisible();
  await page.keyboard.press('m');
  await expect(state('Muted')).toBeVisible();

  // The choice outlasts a reload, and M gives the sound back.
  await page.reload();
  await expect(page.getByRole('button', { name: 'Muted (M)' })).toBeVisible();
  await page.keyboard.press('m');
  await expect(page.getByRole('button', { name: 'Sound on (M)' })).toBeVisible();
  expect(errors).toEqual([]);
});

test('a pickup counts down, and the Bonus Target pays 300', async ({ page }) => {
  await page.goto('/play');
  await page.getByLabel('Your nickname').fill('Ann');
  await page.keyboard.press('Enter');
  await begin(page);
  await expect(page.getByLabel('game area')).toBeVisible();

  await page.evaluate(() => window.__holidayInvaders!.placeDrop('rapid'));
  await expect(page.getByText('Rapid fire 8 s')).toBeVisible();
  // Any later value: a slow machine may miss a single second.
  await expect(page.getByText(/Rapid fire [1-7] s/)).toBeVisible();

  await page.evaluate(() => window.__holidayInvaders!.placeBonus());
  await expect(page.getByText('Level 1 · Score 300')).toBeVisible();
});

/** A Run started at a Level from the menu. */
async function startAt(page: Page, level: number) {
  await page.goto('/play');
  await page.getByLabel('Your nickname').fill('Ann');
  await page.keyboard.press('Enter');
  await page.getByLabel('Start Level (1–30)').fill(String(level));
  await begin(page);
  await expect(page.getByLabel('game area')).toBeVisible();
}

test('bonus Level 5 runs out of time: Level 6 with no bonus', async ({ page }) => {
  await startAt(page, 5);
  await expect(page.getByText('Bonus level — nobody shoots back')).toBeVisible();
  await expect(page.getByText(/Bonus time 1[0-5] s/)).toBeVisible();
  await page.evaluate(() => window.__holidayInvaders!.expireBonus());
  await expect(page.getByText("Time's up — no bonus")).toBeVisible();
  expect(await read(page)).toMatchObject({ level: 6, score: 0, lives: 3 });
});

test('the Level 10 Boss pays its bonus, and Level 11 starts', async ({ page }) => {
  await startAt(page, 10);
  await expect(page.getByText('Boss incoming')).toBeVisible();
  const bar = page.getByRole('meter', { name: 'Boss health' });
  await expect(bar).toBeVisible();
  await page.evaluate(() => window.__holidayInvaders!.defeatBoss());
  await expect(page.getByText('Boss bonus +2,000')).toBeVisible();
  await expect(bar).toBeHidden();
  expect(await read(page)).toMatchObject({ level: 11, score: 2000 });
});

test('the Level 30 Boss completes the Run', async ({ page }) => {
  await startAt(page, 30);
  await page.evaluate(() => window.__holidayInvaders!.defeatBoss());
  const panel = page.getByRole('dialog', { name: 'More levels coming soon' });
  await expect(panel).toBeVisible();
  await expect(panel.getByText('6,000').first()).toBeVisible();
});

/** The whole element is inside the 1280×720 window. */
async function fitsWindow(page: Page, selector: string) {
  const box = (await page.locator(selector).boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(1280);
  expect(box.y + box.height).toBeLessThanOrEqual(720);
}

/** Five earlier results, so that the tables are at their tallest. */
const earlier = JSON.stringify({
  best: { '["Ann","christmas"]': 100 },
  results: [100, 90, 80, 70, 60].map((score) => ({
    player: 'Ann',
    holiday: 'christmas',
    level: 1,
    score,
  })),
});

test('How to play, Pause with volume and countdown, Quit, New Best, a failing save', async ({
  page,
}) => {
  await page.goto('/play');
  await page.evaluate(`sessionStorage.setItem('holiday-invaders:runs', ${JSON.stringify(earlier)})`);
  await page.getByLabel('Your nickname').fill('Ann');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('table', { name: 'Your results' })).toBeVisible();
  await fitsWindow(page, '.screen-content');

  await page.getByRole('button', { name: 'Start Christmas run' }).press('Enter');
  const howTo = page.getByRole('dialog', { name: 'How to play' });
  await expect(howTo).toBeVisible();
  await fitsWindow(page, '.play-panel');
  await page.keyboard.press('Space');
  await expect(howTo).toBeHidden();

  await page.evaluate(() => window.__holidayInvaders!.placeBonus());
  await expect(page.getByText('Level 1 · Score 300')).toBeVisible();
  await page.keyboard.press('p');
  await fitsWindow(page, '.play-panel');
  const music = page.getByRole('slider', { name: 'Music' });
  await music.focus();
  await page.keyboard.press('ArrowLeft');
  await expect(music).toHaveValue('65');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await expect(music).toHaveValue('75');
  // The mouse drags it too.
  const box = (await music.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + 1, box.y + box.height / 2);
  await page.mouse.up();
  await expect(music).toHaveValue('0');
  await page.keyboard.press('p');
  const countdown = page.locator('.play-countdown');
  await expect(countdown).toHaveText('3');
  await expect(countdown).toHaveText('1');
  await expect(countdown).toBeHidden();

  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Quit' }).press('Enter');
  await expect(page.getByRole('button', { name: 'Cancel' })).toBeFocused();
  await page.getByRole('button', { name: 'Quit' }).click();
  const end = page.getByRole('dialog', { name: 'Game Over' });
  await expect(end.getByText('You quit')).toBeVisible();
  await expect(end.getByText('Saved')).toBeVisible();
  await expect(end.getByText('New Best!')).toBeVisible();
  await fitsWindow(page, '.play-panel');

  // The next Run cannot be saved until the service answers again.
  await end.getByRole('button', { name: 'Retry' }).click();
  await page.evaluate(() => window.__holidayInvaders!.failSaves(true));
  await page.evaluate(() => window.__holidayInvaders!.gameOver());
  await expect(
    end.getByText("Couldn't save yet — keep this tab open, retrying."),
  ).toBeVisible();
  await expect(end.getByRole('button', { name: 'Retry' })).toBeFocused();
  await fitsWindow(page, '.play-panel');
  const warned = page.waitForEvent('dialog');
  await page.close({ runBeforeUnload: true });
  const warning = await warned;
  expect(warning.type()).toBe('beforeunload');
  await warning.dismiss();
  await page.evaluate(() => window.__holidayInvaders!.failSaves(false));
  // Retried within 5 s.
  await expect(end.getByText('Saved')).toBeVisible({ timeout: 10_000 });
});
