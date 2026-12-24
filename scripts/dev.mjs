// Runs the API and the Vite development server together, on Windows and macOS.
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { devAppUrl, readEnv } from '../apps/api/src/config.ts';

const root = fileURLToPath(new URL('..', import.meta.url));
const gameDir = join(root, 'apps', 'game');
const require = createRequire(join(gameDir, 'package.json'));
const viteBin = join(dirname(require.resolve('vite/package.json')), 'bin', 'vite.js');

const run = (args, cwd, env = process.env) =>
  spawn(process.execPath, args, { cwd, env, stdio: 'inherit' });

const appUrl = devAppUrl(readEnv());

const children = [
  run(['--watch', 'src/server.ts'], join(root, 'apps', 'api'), { ...process.env, APP_URL: appUrl }),
  run([viteBin], gameDir),
];

for (const child of children) {
  child.on('exit', (code) => {
    for (const other of children) other.kill();
    process.exitCode ||= code ?? 0;
  });
}
