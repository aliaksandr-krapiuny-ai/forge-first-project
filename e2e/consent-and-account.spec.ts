import { expect, type Page, test } from '@playwright/test';

/** Opens a legal page from a link and checks that it shows in a new tab. */
async function openInNewTab(page: Page, name: string) {
  const opened = page.waitForEvent('popup');
  await page.getByRole('link', { name }).click();
  const tab = await opened;
  await expect(tab.getByRole('heading', { name })).toBeVisible();
  await expect(tab.getByText('Draft, not yet reviewed by legal.')).toBeVisible();
  await tab.close();
}

test('consent, legal pages and the Account menu by keyboard', async ({ page, context, baseURL }) => {
  const addresses: string[] = [];
  context.on('request', (request) => addresses.push(request.url()));

  await page.goto('/register');
  // Not an address of the other specs: they share the server and may run together.
  await page.getByLabel('Email').fill('olga@example.com');
  await page.getByLabel('Password', { exact: true }).fill('tinsel-reindeer-42');
  await page.getByLabel('Display Name').fill('Olga');

  await openInNewTab(page, 'Privacy Notice');
  await openInNewTab(page, 'Terms of Use');
  await expect(page.getByLabel('Email')).toHaveValue('olga@example.com');
  await expect(page.getByLabel('Display Name')).toHaveValue('Olga');

  const age = page.getByLabel('I am 16 or older.');
  const terms = page.getByLabel('I accept the Terms of Use and Privacy Notice.');
  await page.getByRole('button', { name: 'Register' }).click();
  await expect(page.getByText('Confirm that you are 16 or older.')).toBeVisible();
  await expect(
    page.getByText('Accept the Terms of Use and Privacy Notice to register.'),
  ).toBeVisible();
  await expect(age).toBeFocused();

  await page.keyboard.press('Space');
  await expect(age).toBeChecked();
  await page.keyboard.press('Tab');
  await expect(terms).toBeFocused();
  await page.keyboard.press('Space');
  await page.getByRole('button', { name: 'Register' }).press('Enter');
  await expect(page.getByRole('heading', { name: 'Olga' })).toBeVisible();

  const account = page.getByRole('button', { name: 'Account' });
  const menu = page.getByRole('group', { name: 'Account' });
  await account.focus();
  for (const key of ['Enter', 'Space']) {
    await page.keyboard.press(key);
    await expect(menu).toBeVisible();
    await expect(account).toHaveAttribute('aria-expanded', 'true');
    for (const item of [
      menu.getByRole('link', { name: 'privacy-admin@example.com' }),
      menu.getByRole('link', { name: 'Privacy Notice' }),
      menu.getByRole('link', { name: 'Terms of Use' }),
      menu.getByRole('button', { name: 'Log out' }),
    ]) {
      await page.keyboard.press('Tab');
      await expect(item).toBeFocused();
    }
    await page.keyboard.press('Escape');
    await expect(menu).toBeHidden();
    await expect(account).toBeFocused();
  }

  // A legal page with a session stays itself.
  await page.goto('/privacy');
  await expect(page.getByRole('heading', { name: 'Privacy Notice' })).toBeVisible();
  await expect(page).toHaveURL(`${baseURL}/privacy`);

  await page.goto('/');
  await account.press('Enter');
  await menu.getByRole('button', { name: 'Log out' }).press('Enter');
  await expect(page.getByRole('button', { name: 'Log in' })).toBeVisible();
  await openInNewTab(page, 'Terms of Use');

  await page.getByLabel('Email').fill('olga@example.com');
  await page.getByLabel('Password', { exact: true }).fill('tinsel-reindeer-42');
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page.getByRole('heading', { name: 'Olga' })).toBeVisible();

  // Only the session cookie, and no request to another site.
  expect((await context.cookies()).map((cookie) => cookie.name)).toEqual(['session']);
  expect(addresses.filter((url) => new URL(url).origin !== baseURL)).toEqual([]);
});
