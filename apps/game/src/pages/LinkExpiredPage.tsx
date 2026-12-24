import { LOGIN_PATH } from '../router.ts';
import { strings } from '../strings.ts';
import { AppLink, FormScreen, ResultMessage } from './parts.tsx';

interface Props {
  hasSession: boolean;
  /** The logged-in Player is unverified, so Mode Select has the banner. */
  canResend: boolean;
}

export function LinkExpiredPage({ hasSession, canResend }: Props) {
  return (
    <FormScreen>
      <ResultMessage>{strings.linkExpired}</ResultMessage>
      <AppLink to={hasSession ? '/' : LOGIN_PATH} className="button-primary">
        {hasSession ? strings.continue : strings.logInToResend}
      </AppLink>
      {canResend && <p className="hint">{strings.resendHint}</p>}
    </FormScreen>
  );
}
