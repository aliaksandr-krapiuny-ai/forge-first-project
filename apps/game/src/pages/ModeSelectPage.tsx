import type { Player } from '@holiday-invaders/shared';
import { useEffect, useRef, useState } from 'react';
import { api } from '../api.ts';
import { BrowserBanner } from '../browser/BrowserBanner.tsx';
import { strings } from '../strings.ts';
import { RetryNotice } from './parts.tsx';
import { VerifyEmailBanner } from './VerifyEmailBanner.tsx';

interface Props {
  player: Player;
  /** Registration has just sent the verification email. */
  emailSent: boolean;
  onVerified: () => void;
  onLoggedOut: () => void;
}

/** Placeholder home: the Holiday Mode tiles arrive with a later story. */
export function ModeSelectPage({ player, emailSent, onVerified, onLoggedOut }: Props) {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => heading.current?.focus(), []);

  async function logOut() {
    setBusy(true);
    setFailed(false);
    const result = await api.logout();
    // 401: the session has already ended.
    if (result.ok || (result.reason === 'rejected' && result.status === 401)) return onLoggedOut();
    setBusy(false);
    setFailed(true);
  }

  return (
    <>
      <BrowserBanner />
      <main className="screen">
        <div className="screen-content">
          <div className="panel">
            <h1 ref={heading} tabIndex={-1}>
              {player.displayName}
            </h1>
            {!player.verified && (
              <VerifyEmailBanner
                emailSent={emailSent}
                onVerified={() => {
                  onVerified();
                  // The banner goes away with its button, which had the focus.
                  heading.current?.focus();
                }}
                onSessionEnded={onLoggedOut}
              />
            )}
            {failed && <RetryNotice onRetry={logOut} />}
            <button type="button" className="button-secondary" disabled={busy} onClick={logOut}>
              {strings.logOut}
            </button>
          </div>
        </div>
      </main>
    </>
  );
}
