import { type ReactNode, useSyncExternalStore } from 'react';
import { strings } from '../strings.ts';
import { HANDHELD_QUERY, isDeviceSupported } from './deviceSupport.ts';

function subscribe(onChange: () => void): () => void {
  const handheld = window.matchMedia(HANDHELD_QUERY);
  handheld.addEventListener('change', onChange);
  return () => {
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
      {/* The page is hidden, not removed, so it keeps its state when the notice goes away. */}
      <div hidden={!supported}>{children}</div>
    </>
  );
}
