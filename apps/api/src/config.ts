import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseEnv } from 'node:util';

export const ROOT_DIR = fileURLToPath(new URL('../../..', import.meta.url));

export interface Config {
  host: string;
  port: number;
  databaseDir: string;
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

  return {
    host: required('HOST'),
    port,
    databaseDir: resolve(rootDir, required('DATABASE_DIR')),
  };
}
