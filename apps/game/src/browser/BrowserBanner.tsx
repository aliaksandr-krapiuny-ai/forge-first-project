import { useState } from 'react';
import { strings } from '../strings.ts';
import { isBrowserSupported } from './browserSupport.ts';

export const DISMISSED_KEY = 'browser-banner-dismissed';

// Storage can be blocked by browser settings; the banner must still work then.
function wasDismissed(): boolean {
  try {
    return window.sessionStorage.getItem(DISMISSED_KEY) !== null;
  } catch {
    return false;
  }
}

function rememberDismissed(): void {
  try {
    window.sessionStorage.setItem(DISMISSED_KEY, '1');
  } catch {
    // The banner stays closed until the page is reloaded.
  }
}

export function BrowserBanner() {
  const [visible, setVisible] = useState(
    () => !isBrowserSupported(window.navigator.userAgent) && !wasDismissed(),
  );
  if (!visible) return null;

  return (
    <aside className="browser-banner">
      <p>{strings.unsupportedBrowser}</p>
      <button
        type="button"
        aria-label={strings.dismiss}
        onClick={() => {
          rememberDismissed();
          setVisible(false);
        }}
      >
        ✕
      </button>
    </aside>
  );
}
