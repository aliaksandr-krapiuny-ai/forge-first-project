/**
 * Oldest supported major version per browser: the latest two major versions
 * as of 2026-12-24 (Chrome 160, Edge 159, Firefox 162, Safari 27).
 * Newer versions are supported too. Raise these numbers from time to time.
 */
export const MINIMUM_VERSIONS = {
  chrome: 159,
  edge: 158,
  firefox: 161,
  safari: 26,
} as const;

type Browser = keyof typeof MINIMUM_VERSIONS;

function detect(userAgent: string): { browser: Browser; version: number } | null {
  const isMac = userAgent.includes('Macintosh');
  if (!isMac && !userAgent.includes('Windows NT')) return null;
  // Other browsers that also name Chrome or Safari in their user agent.
  if (/OPR\/|Vivaldi\/|YaBrowser\/|SamsungBrowser\/|Electron\/|CriOS\/|FxiOS\/|EdgiOS\//.test(userAgent)) {
    return null;
  }

  const patterns: [Browser, RegExp][] = [
    ['edge', /Edg\/(\d+)/],
    ['firefox', /Firefox\/(\d+)/],
    ['chrome', /Chrome\/(\d+)/],
  ];
  if (isMac) patterns.push(['safari', /Version\/(\d+)[\d.]* Safari\//]);

  for (const [browser, pattern] of patterns) {
    const match = pattern.exec(userAgent);
    if (match) return { browser, version: Number(match[1]) };
  }
  return null;
}

export function isBrowserSupported(userAgent: string): boolean {
  const found = detect(userAgent);
  return found !== null && found.version >= MINIMUM_VERSIONS[found.browser];
}
