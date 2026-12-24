import { useEffect } from 'react';
import { DeviceGate } from './device/DeviceGate.tsx';
import { LoginPage } from './pages/LoginPage.tsx';
import { ModeSelectPage } from './pages/ModeSelectPage.tsx';
import { RegisterPage } from './pages/RegisterPage.tsx';
import { RetryNotice } from './pages/parts.tsx';
import {
  isPublicPath,
  LOGIN_PATH,
  loginAddress,
  navigate,
  REGISTER_PATH,
  safeNext,
  useAddress,
} from './router.ts';
import { useSession } from './session.ts';

function Pages() {
  const address = useAddress();
  const { pathname, search } = new URL(
    // Appended, not resolved: a path that starts with "//" must not be read as a host.
    window.location.origin + address,
  );
  const { session, set, retry } = useSession(address);
  const isPublic = isPublicPath(pathname);

  // Where this visitor belongs instead, if not on this page.
  let redirect: string | undefined;
  if (session.status === 'player' && isPublic) redirect = safeNext(search);
  if (session.status === 'anonymous' && !isPublic) redirect = loginAddress(address);

  useEffect(() => {
    if (redirect !== undefined) navigate(redirect, { replace: true });
  }, [redirect]);

  if (session.status === 'checking' || redirect !== undefined) return null;

  if (session.status === 'player') {
    return (
      <ModeSelectPage
        player={session.player}
        onLoggedOut={() => {
          set(null);
          // Not the `next` of the page left behind: the next Player starts at Mode Select.
          navigate(LOGIN_PATH);
        }}
      />
    );
  }

  if (isPublic) {
    // The form stays usable when the check failed; sending it reports the same problem.
    return pathname === REGISTER_PATH ? <RegisterPage onLogin={set} /> : <LoginPage onLogin={set} />;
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
