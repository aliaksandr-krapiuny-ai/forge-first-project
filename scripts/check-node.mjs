// Plain JavaScript with no dependencies, so that it also runs on a wrong Node.js version.
import { realpathSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export const REQUIRED_NODE_VERSION = '24.19.0';

export function nodeVersionError(version) {
  if (version === REQUIRED_NODE_VERSION) return null;
  return `Node.js ${REQUIRED_NODE_VERSION} is required, but this is Node.js ${version}. Install ${REQUIRED_NODE_VERSION} and run the command again.`;
}

export function assertNodeVersion() {
  const error = nodeVersionError(process.versions.node);
  if (error) {
    console.error(error);
    process.exit(1);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  assertNodeVersion();
}
