import type { Player } from '@holiday-invaders/shared';
import { useEffect, useRef } from 'react';
import { BrowserBanner } from '../browser/BrowserBanner.tsx';
import { AccountMenu } from './AccountMenu.tsx';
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
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => heading.current?.focus(), []);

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
            <AccountMenu displayName={player.displayName} onLoggedOut={onLoggedOut} />
          </div>
        </div>
      </main>
    </>
  );
}
