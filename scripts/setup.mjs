import { fileURLToPath } from 'node:url';
import { assertNodeVersion } from './check-node.mjs';

assertNodeVersion();

// Imported only after the version check: these files need the pinned Node.js.
const { runSetup } = await import('./run-setup.mjs');
await runSetup(fileURLToPath(new URL('..', import.meta.url)));
