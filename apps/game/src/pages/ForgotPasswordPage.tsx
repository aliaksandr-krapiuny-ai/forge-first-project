import { emailSchema, type ErrorCode } from '@holiday-invaders/shared';
import { type FormEvent, useState } from 'react';
import { api } from '../api.ts';
import { LOGIN_PATH, pageState } from '../router.ts';
import { strings } from '../strings.ts';
import { AppLink, Field, FormScreen, ResultMessage, RetryNotice, SubmitButton } from './parts.tsx';
import { useFocusField } from './useFocusField.ts';

const EMAIL = 'forgot-email';

const emailError = (value: string) => {
  const result = emailSchema.safeParse(value);
  return result.success ? undefined : (result.error.issues[0]!.message as ErrorCode);
};

/** Asks for a reset link. The answer is the same whether or not the Account exists. */
export function ForgotPasswordPage({ hasSession }: { hasSession: boolean }) {
  const [email, setEmail] = useState(() => pageState().email ?? '');
  const [error, setError] = useState<ErrorCode>();
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const focusField = useFocusField();

  const showError = (code: ErrorCode) => {
    setError(code);
    focusField(EMAIL);
  };

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setFailed(false);

    const invalid = emailError(email);
    if (invalid) return showError(invalid);
    setError(undefined);
    setBusy(true);
    const result = await api.forgotPassword(email);
    if (result.ok) return setSent(true);
    setBusy(false);
    if (result.reason === 'rejected' && result.fields.email) showError(result.fields.email);
    else setFailed(true);
  }

  const back = (
    <AppLink to={hasSession ? '/' : LOGIN_PATH + window.location.search}>
      {hasSession ? strings.continue : strings.logIn}
    </AppLink>
  );

  if (sent) {
    return (
      <FormScreen>
        <ResultMessage>{strings.resetLinkSent}</ResultMessage>
        <p className="hint">{strings.emailSentToInbox}</p>
        {back}
      </FormScreen>
    );
  }

  return (
    <FormScreen>
      <h2 className="heading">{strings.forgotPasswordHeading}</h2>
      <form noValidate onSubmit={submit}>
        {failed && <RetryNotice />}
        <Field
          id={EMAIL}
          label={strings.email}
          type="email"
          autoComplete="email"
          autoFocus
          readOnly={busy}
          value={email}
          error={error}
          onChange={(event) => {
            setEmail(event.target.value);
            setError(undefined);
          }}
          // An empty field is reported on submit only.
          onBlur={() => {
            if (email !== '' && !busy) setError(emailError(email));
          }}
        />
        <SubmitButton busy={busy}>{strings.sendResetLink}</SubmitButton>
      </form>
      {back}
    </FormScreen>
  );
}
