import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseEnv } from 'node:util';

export const ROOT_DIR = fileURLToPath(new URL('../../..', import.meta.url));

export interface Config {
  host: string;
  port: number;
  databaseDir: string;
  /** How email leaves the game; Release 1 only saves it to a folder. */
  mailDelivery: 'folder';
  mailDir: string;
  /** Base address of the links in emails, without a trailing slash. */
  appUrl: string;
}

type Env = Record<string, string | undefined>;

/** Values of the root .env file, overridden by real environment variables. */
export function readEnv(rootDir: string = ROOT_DIR, processEnv: Env = process.env): Env {
  let fileEnv: Env = {};
  try {
    fileEnv = parseEnv(readFileSync(join(rootDir, '.env'), 'utf8')) as Env;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
  }
  return { ...fileEnv, ...processEnv };
}

export function loadConfig(env: Env, rootDir: string = ROOT_DIR): Config {
  const required = (name: string): string => {
    const value = env[name];
    if (!value) {
      throw new Error(
        `Missing setting ${name}. Copy its line from .env.example into .env ` +
          '(or run "npm run setup" when there is no .env).',
      );
    }
    return value;
  };

  const port = Number(required('PORT'));
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('Setting PORT must be a port number from 1 to 65535.');
  }

  const host = required('HOST');
  const databaseDir = resolve(rootDir, required('DATABASE_DIR'));

  // Optional, with defaults, so that a .env from before email keeps working.
  const mailDelivery = env.MAIL_DELIVERY || 'folder';
  if (mailDelivery !== 'folder') throw new Error('Setting MAIL_DELIVERY must be "folder".');

  return {
    host,
    port,
    databaseDir,
    mailDelivery,
    mailDir: resolve(rootDir, env.MAIL_DIR || 'data/mail'),
    appUrl: webAddress(env.APP_URL || localAddress(host, port)),
  };
}

/** The address a browser on this machine can open for a server listening on the host. */
function localAddress(host: string, port: string | number): string {
  // A wildcard is where to listen, not an address to open; an IPv6 address needs brackets.
  if (host === '0.0.0.0' || host === '::') return `http://localhost:${port}`;
  return `http://${host.includes(':') ? `[${host}]` : host}:${port}`;
}

/** In development the game is opened on Vite's port, so links in emails must lead there. */
export function devAppUrl(env: Env): string {
  return env.APP_URL || localAddress(env.HOST ?? 'localhost', env.DEV_PORT || 5173);
}

function webAddress(value: string): string {
  const url = URL.parse(value);
  const isAddress =
    url !== null &&
    (url.protocol === 'http:' || url.protocol === 'https:') &&
    url.pathname === '/' &&
    !url.search &&
    !url.hash;
  if (!isAddress) throw new Error('Setting APP_URL must be an address such as http://localhost:3000.');
  return url.origin;
}
