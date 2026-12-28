import { useEffect, useState } from 'react';
import { DeviceGate } from './device/DeviceGate.tsx';
import { ForgotPasswordPage } from './pages/ForgotPasswordPage.tsx';
import { privacyNotice, termsOfUse } from './pages/legal.ts';
import { LegalPage } from './pages/LegalPage.tsx';
import { LinkExpiredPage, ResetLinkExpiredPage } from './pages/LinkExpiredPage.tsx';
import { LoginPage } from './pages/LoginPage.tsx';
import { ModeSelectPage } from './pages/ModeSelectPage.tsx';
import { RegisterPage } from './pages/RegisterPage.tsx';
import { RetryNotice } from './pages/parts.tsx';
import { ResetPasswordPage } from './pages/ResetPasswordPage.tsx';
import { VerifyEmailPage } from './pages/VerifyEmailPage.tsx';
import { PlayPage } from './play/PlayPage.tsx';
import {
  FORGOT_PASSWORD_PATH,
  isLegalPath,
  isLinkPath,
  isPublicPath,
  LOGIN_PATH,
  loginAddress,
  navigate,
  pageState,
  isPlayPath,
  PRIVACY_PATH,
  REGISTER_PATH,
  RESET_PASSWORD_PATH,
  safeNext,
  TERMS_PATH,
  useAddress,
  VERIFY_EMAIL_PATH,
} from './router.ts';
import { useSession } from './session.ts';

function Pages() {
  const address = useAddress();
  const { pathname, search, hash } = new URL(
    // Appended, not resolved: a path that starts with "//" must not be read as a host.
    window.location.origin + address,
  );
  const { session, set, retry, refresh } = useSession(address);
  const isPublic = isPublicPath(pathname);
  const isLink = isLinkPath(pathname);
  // The Player whose registration has just sent the verification email.
  const [emailSentTo, setEmailSentTo] = useState<string>();

  // Where this visitor belongs instead, if not on this page.
  let redirect: string | undefined;
  if (session.status === 'player' && isPublic) redirect = safeNext(search);
  const isOpen = isLegalPath(pathname) || isPlayPath(pathname);
  if (session.status === 'anonymous' && !isPublic && !isLink && !isOpen) {
    redirect = loginAddress(address);
  }

  useEffect(() => {
    if (redirect !== undefined) navigate(redirect, { replace: true });
  }, [redirect]);

  const hasSession = session.status === 'player';

  // Before the session check: the legal pages also show when the API cannot be reached.
  if (isLegalPath(pathname)) {
    const content = pathname === PRIVACY_PATH ? privacyNotice : termsOfUse;
    return <LegalPage key={pathname} content={content} />;
  }

  // The game needs no session either, and stays as it is when the check ends or fails.
  if (isPlayPath(pathname)) return <PlayPage />;

  // Stays mounted while the session is checked, so that the token is sent only once.
  if (pathname === VERIFY_EMAIL_PATH) {
    const token = new URLSearchParams(search).get('token') ?? '';
    return (
      <VerifyEmailPage
        key={token}
        token={token}
        hasSession={session.status === 'checking' ? undefined : hasSession}
        onVerified={() => void refresh()}
      />
    );
  }

  // Needs no session, so the form and its input stay while the session is checked.
  if (pathname === RESET_PASSWORD_PATH) {
    const token = new URLSearchParams(hash.slice(1)).get('token') ?? '';
    return (
      <ResetPasswordPage
        key={token}
        token={token}
        onReset={(player) => {
          set(player);
          // The answer must not move a visitor who has left the page.
          if (window.location.pathname === RESET_PASSWORD_PATH) navigate('/', { replace: true });
        }}
      />
    );
  }

  if (session.status === 'checking' || redirect !== undefined) return null;

  if (pathname === FORGOT_PASSWORD_PATH) return <ForgotPasswordPage hasSession={hasSession} />;

  if (isLink) {
    const { reset, email } = pageState();
    if (reset) return <ResetLinkExpiredPage email={email} />;
    const unverified = session.status === 'player' && !session.player.verified;
    return <LinkExpiredPage hasSession={hasSession} canResend={unverified} />;
  }

  if (session.status === 'player') {
    return (
      <ModeSelectPage
        player={session.player}
        emailSent={emailSentTo === session.player.id}
        // Read again from the API: a late answer must not bring back a logged-out Player.
        onVerified={() => void refresh()}
        onLoggedOut={() => {
          set(null);
          setEmailSentTo(undefined);
          // Not the `next` of the page left behind: the next Player starts at Mode Select.
          navigate(LOGIN_PATH);
        }}
      />
    );
  }

  if (isPublic) {
    // The form stays usable when the check failed; sending it reports the same problem.
    if (pathname !== REGISTER_PATH) return <LoginPage onLogin={set} />;
    return (
      <RegisterPage
        onRegistered={(player, emailSent) => {
          setEmailSentTo(emailSent ? player.id : undefined);
          set(player);
        }}
      />
    );
  }

  return (
    <main className="screen">
      <div className="screen-content">
        <div className="panel">
          <RetryNotice onRetry={retry} />
        </div>
      </div>
    </main>
  );
}

export function App() {
  return (
    <DeviceGate>
      <Pages />
    </DeviceGate>
  );
}
