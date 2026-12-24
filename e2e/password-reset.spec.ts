import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';

const mailDir = join(process.env.E2E_DIR!, 'mail');

/** The reset link of the newest email to the address, or nothing yet. */
function newestLink(to: string): string | undefined {
  let names: string[];
  try {
    names = readdirSync(mailDir);
  } catch {
    return undefined;
  }
  return names
    .filter((name) => name.endsWith('.eml'))
    .sort()
    .map((name) => readFileSync(join(mailDir, name), 'utf8'))
    .filter((text) => text.includes(`To: ${to}\r\n`))
    .flatMap((text) => /^http\S+\/reset-password#token=\S+$/m.exec(text)?.[0] ?? [])
    .at(-1);
}

test('reset a forgotten password, and open the link again', async ({ page, browser }) => {
  // Not the address of the other spec: they share the server and may run together.
  const email = 'pavel@example.com';
  await page.goto('/register');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill('tinsel-reindeer-42');
  await page.getByLabel('Display Name').fill('Pavel');
  await page.getByLabel('I am 16 or older.').check();
  await page.getByLabel('I accept the Terms of Use and Privacy Notice.').check();
  await page.getByRole('button', { name: 'Register' }).click();
  await expect(page.getByRole('heading', { name: 'Pavel' })).toBeVisible();

  const visitor = await browser.newPage();
  await visitor.goto('/login');
  await visitor.getByRole('link', { name: 'Forgot password?' }).click();
  await visitor.getByLabel('Email').fill(email);
  await visitor.getByRole('button', { name: 'Send reset link' }).click();
  await expect(
    visitor.getByRole('heading', {
      name: "If an account exists for this email, we've sent a reset link.",
    }),
  ).toBeFocused();
  await expect.poll(() => newestLink(email)).toBeDefined();
  const link = newestLink(email)!;

  await visitor.goto(link);
  await visitor.getByLabel('Password', { exact: true }).fill('sleigh-bells-77');
  await visitor.getByRole('button', { name: 'Save new password' }).click();
  await expect(visitor.getByRole('heading', { name: 'Pavel' })).toBeVisible();

  // The session from before the reset has ended.
  await page.reload();
  await expect(page.getByRole('button', { name: 'Log in' })).toBeVisible();
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill('tinsel-reindeer-42');
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page.getByText('Email or password is incorrect.')).toBeVisible();

  await page.goto(link);
  await expect(
    page.getByRole('heading', { name: 'This link has expired or was already used.' }),
  ).toBeVisible();
  await page.getByRole('link', { name: 'Send a new link' }).click();
  await expect(page.getByLabel('Email')).toHaveValue(email);
  await visitor.close();
});
