export const MIN_WIDTH = 1280;
export const MIN_HEIGHT = 720;

/** Primary input is coarse and cannot hover. Touch capability alone does not count. */
export const HANDHELD_QUERY = '(pointer: coarse) and (hover: none)';

export function isDeviceSupported(win: Window): boolean {
  if (win.innerWidth < MIN_WIDTH || win.innerHeight < MIN_HEIGHT) return false;
  return !win.matchMedia(HANDHELD_QUERY).matches;
}
