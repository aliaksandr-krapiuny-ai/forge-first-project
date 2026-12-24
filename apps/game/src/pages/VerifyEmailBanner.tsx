import { useEffect, useState } from 'react';
import { api } from '../api.ts';
import { strings } from '../strings.ts';

interface Props {
  /** Registration has just sent the verification email. */
  emailSent: boolean;
  onVerified: () => void;
  onSessionEnded: () => void;
}

/** Asks an unverified Player to verify, and sends the email again on request. */
export function VerifyEmailBanner({ emailSent, onVerified, onSessionEnded }: Props) {
  const [status, setStatus] = useState('');
  const [failed, setFailed] = useState(false);
  const [sending, setSending] = useState(false);
  const [cooldown, setCooldown] = useState({ until: 0, left: 0 });

  // Filled after the first draw: a live region announces changes only.
  useEffect(() => {
    if (emailSent) setStatus(strings.emailSentToInbox);
  }, [emailSent]);

  const startCooldown = (seconds: number) =>
    setCooldown({ until: Date.now() + seconds * 1000, left: seconds });

  useEffect(() => {
    if (!cooldown.until) return;
    // Counted from the clock, which timers of a hidden tab fall behind.
    const timer = setInterval(() => {
      const left = Math.max(0, Math.ceil((cooldown.until - Date.now()) / 1000));
      setCooldown(left ? { until: cooldown.until, left } : { until: 0, left: 0 });
    }, 250);
    return () => clearInterval(timer);
  }, [cooldown.until]);

  async function resend() {
    setSending(true);
    setFailed(false);
    setStatus('');
    const result = await api.resendVerification();
    setSending(false);
    if (result.ok) {
      if (result.data.verified) return onVerified();
      setStatus(strings.emailSent);
      return startCooldown(result.data.retryAfterSeconds);
    }
    if (result.reason === 'rejected') {
      if (result.status === 401) return onSessionEnded();
      if (result.retryAfterSeconds) return startCooldown(result.retryAfterSeconds);
    }
    setFailed(true);
  }

  return (
    <div className="verify-banner">
      <p>{strings.verifyBanner}</p>
      <button
        type="button"
        className="button-secondary"
        disabled={sending || cooldown.left > 0}
        onClick={resend}
      >
        {strings.resendEmail}
      </button>
      <p className="hint" role="status">
        {status}
      </p>
      {cooldown.left > 0 && <p className="hint">{strings.resendIn(cooldown.left)}</p>}
      {failed && (
        <p className="error" role="alert">
          {strings.requestFailed}
        </p>
      )}
    </div>
  );
}
