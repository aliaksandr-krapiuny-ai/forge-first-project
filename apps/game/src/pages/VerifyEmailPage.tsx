import { useEffect, useRef, useState } from 'react';
import { api } from '../api.ts';
import { LINK_EXPIRED_PATH, LOGIN_PATH, navigate } from '../router.ts';
import { strings, verifiedMessage } from '../strings.ts';
import { AppLink, FormScreen, ResultMessage, RetryNotice } from './parts.tsx';

interface Props {
  token: string;
  /** Unknown while the session is being checked. */
  hasSession: boolean | undefined;
  onVerified: () => void;
}

const linkExpired = () => navigate(LINK_EXPIRED_PATH, { replace: true });

/** Where the verification link opens. The page sends the token; opening it changes nothing. */
export function VerifyEmailPage({ token, hasSession, onVerified }: Props) {
  const [outcome, setOutcome] = useState<'checking' | 'verified' | 'failed'>('checking');
  // The token works once, and StrictMode runs effects twice.
  const sent = useRef(false);
  const shown = useRef(true);

  async function verify() {
    setOutcome('checking');
    const result = await api.verifyEmail(token);
    // The answer must not move a visitor who has left the page.
    if (!shown.current) return;
    if (result.ok) {
      setOutcome('verified');
      onVerified();
    } else if (result.reason === 'rejected' && result.error === 'link_invalid') {
      linkExpired();
    } else {
      setOutcome('failed');
    }
  }

  useEffect(() => {
    shown.current = true;
    if (!sent.current) {
      sent.current = true;
      if (token) void verify();
      else linkExpired();
    }
    return () => {
      shown.current = false;
    };
  }, []);

  return (
    <FormScreen>
      {outcome === 'failed' && <RetryNotice onRetry={() => void verify()} />}
      {(outcome === 'checking' || (outcome === 'verified' && hasSession === undefined)) && (
        <p className="hint">{strings.checkingLink}</p>
      )}
      {outcome === 'verified' && hasSession !== undefined && (
        <>
          {/* Scores and moderation arrive with later stories. */}
          <ResultMessage>{verifiedMessage({ hasScore: false, hidden: false })}</ResultMessage>
          <AppLink to={hasSession ? '/' : LOGIN_PATH} className="button-primary">
            {hasSession ? strings.continue : strings.logIn}
          </AppLink>
        </>
      )}
    </FormScreen>
  );
}
