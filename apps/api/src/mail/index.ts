import { randomUUID } from 'node:crypto';
import { mkdir, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Config } from '../config.ts';

export interface Message {
  to: string;
  subject: string;
  /** Plain text; lines are separated by "\n". */
  text: string;
  /** The link of the message, also printed to the console unless `privateLink`. */
  link: string;
  /** Keeps the link off the console: it lets its holder into the Account. */
  privateLink?: boolean;
}

export interface Mailer {
  send(message: Message): Promise<void>;
}

/** Saves each message as one .eml file in the mail folder, the test inbox. */
export function createMailer(
  { mailDir }: Pick<Config, 'mailDir'>,
  log: (line: string) => void = console.log,
): Mailer {
  return {
    async send({ to, subject, text, link, privateLink }) {
      const now = new Date();
      const eml = [
        'From: Vention Holiday Invaders <no-reply@localhost>',
        `To: ${to}`,
        `Subject: ${subject}`,
        `Date: ${now.toUTCString().replace('GMT', '+0000')}`,
        'MIME-Version: 1.0',
        'Content-Type: text/plain; charset=utf-8',
        'Content-Transfer-Encoding: 8bit',
        '',
        ...text.split('\n'),
        '',
      ].join('\r\n');

      await mkdir(mailDir, { recursive: true });
      const file = join(mailDir, `${now.toISOString().replaceAll(':', '-')}-${randomUUID()}.eml`);
      // Written under another name first, so that a reader never sees half a message.
      await writeFile(`${file}.tmp`, eml, { flag: 'wx' });
      await rename(`${file}.tmp`, file);
      const saved = `Email "${subject}" to ${to} saved in ${file}`;
      log(privateLink ? saved : `${saved}\n${link}`);
    },
  };
}
