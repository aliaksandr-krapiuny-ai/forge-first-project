import { type ReactNode, useSyncExternalStore } from 'react';
import { strings } from '../strings.ts';
import { HANDHELD_QUERY, isDeviceSupported } from './deviceSupport.ts';

function subscribe(onChange: () => void): () => void {
  const handheld = window.matchMedia(HANDHELD_QUERY);
  window.addEventListener('resize', onChange);
  handheld.addEventListener('change', onChange);
  return () => {
    window.removeEventListener('resize', onChange);
    handheld.removeEventListener('change', onChange);
  };
}

export function DeviceGate({ children }: { children: ReactNode }) {
  const supported = useSyncExternalStore(subscribe, () => isDeviceSupported(window));

  return (
    <>
      {!supported && (
        <div className="notice-screen">
          <h1>{strings.unsupportedDevice}</h1>
        </div>
      )}
      {/* The page is hidden, not removed, so it keeps its state when the window grows again. */}
      <div hidden={!supported}>{children}</div>
    </>
  );
}
