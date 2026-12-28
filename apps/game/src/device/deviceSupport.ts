/** Primary input is coarse and cannot hover. Touch capability alone does not count. */
export const HANDHELD_QUERY = '(pointer: coarse) and (hover: none)';

export function isDeviceSupported(win: Window): boolean {
  return !win.matchMedia(HANDHELD_QUERY).matches;
}
