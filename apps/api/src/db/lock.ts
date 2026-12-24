import { readFileSync, rmSync, writeFileSync } from 'node:fs';

// PGlite does not stop two processes from opening one folder, which can damage
// the data. A lock file next to the folder, holding the process ID, prevents it.

function isRunning(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === 'EPERM';
  }
}

/** Takes the lock of a database folder and returns the function that releases it. */
export function lockDatabase(dataDir: string): () => void {
  const lockFile = `${dataDir}.lock`;
  const take = () => writeFileSync(lockFile, String(process.pid), { flag: 'wx' });

  try {
    take();
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
    const owner = Number(readFileSync(lockFile, 'utf8'));
    if (owner > 0 && isRunning(owner)) {
      throw new Error(
        `The database is in use by process ${owner}. Stop the running game (Ctrl+C) and try again. ` +
          `If nothing is running, delete ${lockFile}.`,
      );
    }
    // Left behind by a process that was killed.
    rmSync(lockFile, { force: true });
    take();
  }

  return () => rmSync(lockFile, { force: true });
}
