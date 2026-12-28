import { expect, type Page, test } from '@playwright/test';

// The code given to `evaluate` runs in the page; the specs are checked without the DOM library.
declare const window: {
  __holidayInvaders: {
    read: () => Record<'level' | 'score' | 'lives' | 'banner' | 'heroX' | 'shots', number>;
    gameOver: () => void;
  };
};

/** The hook of the test build (`apps/game/src/play/testHook.ts`). */
const read = (page: Page) => page.evaluate(() => window.__holidayInvaders!.read());

test('a Run without a session: nickname, start, Game Over, Retry, Menu', async ({ page }) => {
  await page.goto('/play');
  await page.getByLabel('Your nickname').fill('  Ann  ');
  await page.keyboard.press('Enter');
  await expect(page.getByText('Ann', { exact: true })).toBeVisible();

  const start = page.getByRole('button', { name: 'Start Christmas run' });
  await expect(start).toBeFocused();
  await page.getByRole('button', { name: 'Level 10' }).click();
  await start.click();

  await expect(page.getByLabel('game area')).toBeVisible();
  await expect(page.getByText('Level 10', { exact: true })).toBeVisible();
  expect(await read(page)).toMatchObject({ level: 10, lives: 3, score: 0 });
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
  await expect(page.getByText('Out of Lives')).toBeVisible();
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
