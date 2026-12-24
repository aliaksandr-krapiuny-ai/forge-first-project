import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';

const mailDir = join(process.env.E2E_DIR!, 'mail');

/** The verification link of the newest email to the address. */
function newestLink(to: string): string {
  const mail = readdirSync(mailDir)
    .filter((name) => name.endsWith('.eml'))
    .sort()
    .map((name) => readFileSync(join(mailDir, name), 'utf8'))
    .findLast((text) => text.includes(`To: ${to}\r\n`));
  return /^http\S+\/verify-email\?token=\S+$/m.exec(mail!)![0];
}

test('register, open the emailed link, and open it again', async ({ page, browser }) => {
  const email = 'dana@example.com';
  await page.goto('/register');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill('tinsel-reindeer-42');
  await page.getByLabel('Display Name').fill('Dana');
  await page.getByLabel('I am 16 or older.').check();
  await page.getByLabel('I accept the Terms of Use and Privacy Notice.').check();
  await page.getByRole('button', { name: 'Register' }).click();

  const banner = page.getByText('Verify your email to join the Leaderboard.');
  await expect(banner).toBeVisible();
  await expect(page.getByRole('status')).toHaveText(
    'Email sent to the test inbox on this computer.',
  );

  await page.getByRole('button', { name: 'Resend email' }).click();
  await expect(page.getByRole('status')).toHaveText('Email sent.');
  await expect(page.getByText(/^You can resend in \d+s\.$/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Resend email' })).toBeDisabled();
  const link = newestLink(email);

  await page.goto(link);
  await expect(
    page.getByRole('heading', { name: 'Email verified — play a mode to join the Leaderboard.' }),
  ).toBeFocused();
  await page.getByRole('link', { name: 'Continue' }).click();
  await expect(page.getByRole('heading', { name: 'Dana' })).toBeVisible();
  await expect(banner).toBeHidden();

  await page.goto(link);
  await expect(
    page.getByRole('heading', { name: 'This link has expired or was already used.' }),
  ).toBeVisible();
  // Verified by now: there is no banner to resend from.
  await expect(page.getByText('Resend the email from the banner on Mode Select.')).toBeHidden();

  const visitor = await browser.newPage();
  await visitor.goto(link);
  await visitor.getByRole('link', { name: 'Log in to resend' }).click();
  await expect(visitor.getByRole('button', { name: 'Log in' })).toBeVisible();
  await visitor.close();
});
