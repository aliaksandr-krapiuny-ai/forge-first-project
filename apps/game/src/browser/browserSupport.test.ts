import { describe, expect, it } from 'vitest';
import { isBrowserSupported, MINIMUM_VERSIONS } from './browserSupport.ts';

const WIN = 'Windows NT 10.0; Win64; x64';
const MAC = 'Macintosh; Intel Mac OS X 10_15_7';

const chrome = (os: string, v: number, extra = '') =>
  `Mozilla/5.0 (${os}) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${v}.0.0.0 Safari/537.36${extra}`;
const edge = (os: string, v: number) => chrome(os, 999, ` Edg/${v}.0.0.0`);
const firefox = (os: string, v: number) => `Mozilla/5.0 (${os}; rv:${v}.0) Gecko/20100101 Firefox/${v}.0`;
const safari = (os: string, v: number) =>
  `Mozilla/5.0 (${os}) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/${v}.0 Safari/605.1.15`;

describe.each([
  ['Chrome', chrome, MINIMUM_VERSIONS.chrome, [WIN, MAC]],
  ['Edge', edge, MINIMUM_VERSIONS.edge, [WIN, MAC]],
  ['Firefox', firefox, MINIMUM_VERSIONS.firefox, [WIN, MAC]],
  ['Safari', safari, MINIMUM_VERSIONS.safari, [MAC]],
])('%s', (_name, userAgent, minimum, systems) => {
  it.each(systems)('is supported from the minimum version on %s', (os) => {
    expect(isBrowserSupported(userAgent(os, minimum))).toBe(true);
    expect(isBrowserSupported(userAgent(os, minimum + 5))).toBe(true);
    expect(isBrowserSupported(userAgent(os, minimum - 1))).toBe(false);
  });
});

describe('outside the matrix', () => {
  it.each([
    ['Opera', chrome(WIN, 160, ' OPR/120.0.0.0')],
    ['Vivaldi', chrome(WIN, 160, ' Vivaldi/7.0')],
    ['Yandex Browser', chrome(WIN, 160, ' YaBrowser/25.0')],
    ['Electron', chrome(MAC, 160, ' Electron/40.0.0')],
    ['Chrome on an iPad', safari(MAC, 27).replace('Version/27.0', 'CriOS/160.0.0.0 Version/27.0')],
    ['Firefox on an iPad', safari(MAC, 27).replace('Version/27.0', 'FxiOS/162.0 Version/27.0')],
    ['Edge on an iPad', safari(MAC, 27).replace('Version/27.0', 'EdgiOS/159.0 Version/27.0')],
    ['Chrome on Linux', chrome('X11; Linux x86_64', 160)],
    ['Safari on Windows', safari(WIN, 27)],
    ['Internet Explorer', `Mozilla/5.0 (${WIN}; Trident/7.0; rv:11.0) like Gecko`],
    ['an empty user agent', ''],
  ])('%s is not supported', (_name, userAgent) => {
    expect(isBrowserSupported(userAgent)).toBe(false);
  });
});
