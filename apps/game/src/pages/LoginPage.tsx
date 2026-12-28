import {
  emailSchema,
  type ErrorCode,
  type FieldErrors,
  fieldErrorsOf,
  loginRequestSchema,
  type Player,
} from '@holiday-invaders/shared';
import { type FormEvent, useState } from 'react';
import { api } from '../api.ts';
import { BrowserBanner } from '../browser/BrowserBanner.tsx';
import { FORGOT_PASSWORD_PATH, PLAY_PATH, REGISTER_PATH } from '../router.ts';
import { strings } from '../strings.ts';
import { AppLink, Field, FormScreen, LegalLinks, RetryNotice, SubmitButton } from './parts.tsx';
import { useFocusField } from './useFocusField.ts';

type Name = 'email' | 'password';

const EMAIL = 'login-email';
const PASSWORD = 'login-password';

export function LoginPage({ onLogin }: { onLogin: (player: Player) => void }) {
  const [values, setValues] = useState({ email: '', password: '' });
  const [errors, setErrors] = useState<FieldErrors>({});
  const [failure, setFailure] = useState<'credentials' | 'request'>();
  const [busy, setBusy] = useState(false);
  const focusField = useFocusField();

  const change = (name: Name, value: string) => {
    setValues((current) => ({ ...current, [name]: value }));
    setErrors((current) => ({ ...current, [name]: undefined }));
  };

  const emailError = (value: string) => {
    const result = emailSchema.safeParse(value);
    return result.success ? undefined : (result.error.issues[0]!.message as ErrorCode);
  };

  /** An empty field is reported on submit only. */
  const blurEmail = () => {
    if (values.email === '' || busy) return;
    setErrors((current) => ({ ...current, email: emailError(values.email) }));
  };

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setFailure(undefined);

    const input = loginRequestSchema.safeParse(values);
    const badEmail = emailError(values.email);
    if (!input.success || badEmail) {
      const fields: FieldErrors = {
        ...(!input.success && fieldErrorsOf(input.error)),
        ...(badEmail && { email: badEmail }),
      };
      setErrors(fields);
      focusField(fields.email ? EMAIL : PASSWORD);
      return;
    }
    setErrors({});
    setBusy(true);
    const result = await api.login(values);
    if (result.ok) return onLogin(result.data);
    setBusy(false);
    const wrong = result.reason === 'rejected' && result.status === 401;
    setFailure(wrong ? 'credentials' : 'request');
    focusField(EMAIL);
  }

  return (
    <>
      <BrowserBanner />
      <FormScreen>
        <form noValidate onSubmit={submit}>
          {failure === 'credentials' && (
            <p className="error" role="alert">
              {strings.badCredentials}
            </p>
          )}
          {failure === 'request' && <RetryNotice />}
          <Field
            id={EMAIL}
            label={strings.email}
            type="email"
            autoComplete="email"
            autoFocus
            readOnly={busy}
            value={values.email}
            error={errors.email}
            onChange={(event) => change('email', event.target.value)}
            onBlur={blurEmail}
          />
          <Field
            id={PASSWORD}
            label={strings.password}
            type="password"
            autoComplete="current-password"
            readOnly={busy}
            value={values.password}
            error={errors.password}
            onChange={(event) => change('password', event.target.value)}
          />
          <SubmitButton busy={busy}>{strings.logIn}</SubmitButton>
        </form>
        <div className="links">
          <AppLink to={FORGOT_PASSWORD_PATH + window.location.search}>
            {strings.forgotPasswordLink}
          </AppLink>
          <AppLink to={REGISTER_PATH + window.location.search}>{strings.register}</AppLink>
          <AppLink to={PLAY_PATH}>{strings.play.playNow}</AppLink>
        </div>
        <LegalLinks />
      </FormScreen>
    </>
  );
}
