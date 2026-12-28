import { execSync } from 'node:child_process';

/** The tests run a test build, with the game's hook: nothing may serve it afterwards. */
export default function teardown() {
  execSync('npm run build -w @holiday-invaders/game', { stdio: 'inherit' });
}
