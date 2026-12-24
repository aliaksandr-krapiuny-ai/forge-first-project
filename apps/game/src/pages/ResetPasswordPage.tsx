import { type ErrorCode, newPasswordSchema, type Player } from '@holiday-invaders/shared';
import { type FormEvent, useEffect, useRef, useState } from 'react';
import { api } from '../api.ts';
import { LINK_EXPIRED_PATH, navigate } from '../router.ts';
import { strings } from '../strings.ts';
import { Field, FormScreen, keepFocus, RetryNotice, SubmitButton } from './parts.tsx';
import { useFocusField } from './useFocusField.ts';

const PASSWORD = 'reset-password';

const passwordError = (value: string) => {
  const result = newPasswordSchema.safeParse(value);
  return result.success ? undefined : (result.error.issues[0]!.message as ErrorCode);
};

const linkExpired = (email?: string) =>
  navigate(LINK_EXPIRED_PATH, { replace: true, state: { reset: true, email } });

interface Props {
  token: string;
  onReset: (player: Player) => void;
}

/** Where the reset link opens. Opening it only checks the link; saving uses it up. */
export function ResetPasswordPage({ token, onReset }: Props) {
  const [link, setLink] = useState<'checking' | 'usable' | 'unchecked'>('checking');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<ErrorCode>();
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const focusField = useFocusField();
  const shown = useRef(true);
  // StrictMode runs effects twice; one check is enough.
  const checked = useRef(false);

  async function check() {
    setLink('checking');
    const result = await api.checkResetLink(token);
    // The answer must not move a visitor who has left the page.
    if (!shown.current) return;
    if (result.ok) setLink('usable');
    else if (result.reason === 'rejected' && result.error === 'link_invalid') {
      linkExpired(result.email);
    } else {
      setLink('unchecked');
    }
  }

  useEffect(() => {
    shown.current = true;
    if (!checked.current) {
      checked.current = true;
      if (token) void check();
      else linkExpired();
    }
    return () => {
      shown.current = false;
    };
  }, []);

  const showError = (code: ErrorCode) => {
    setError(code);
    focusField(PASSWORD);
  };

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setFailed(false);

    const invalid = passwordError(password);
    if (invalid) return showError(invalid);
    setError(undefined);
    setBusy(true);
    const result = await api.resetPassword(token, password);
    if (result.ok) return onReset(result.data);
    if (!shown.current) return;
    setBusy(false);
    if (result.reason === 'rejected' && result.error === 'link_invalid') {
      linkExpired(result.email);
    } else if (result.reason === 'rejected' && result.fields.password) {
      showError(result.fields.password);
    } else {
      setFailed(true);
    }
  }

  return (
    <FormScreen>
      {link === 'checking' && <p className="hint">{strings.checkingLink}</p>}
      {link === 'unchecked' && <RetryNotice onRetry={() => void check()} />}
      {link === 'usable' && (
        <>
          <h2 className="heading">{strings.setNewPasswordHeading}</h2>
          <form noValidate onSubmit={submit}>
            {failed && <RetryNotice />}
            <Field
              id={PASSWORD}
              label={strings.password}
              type={showPassword ? 'text' : 'password'}
              autoComplete="new-password"
              autoFocus
              hint={strings.passwordHint}
              readOnly={busy}
              value={password}
              error={error}
              onChange={(event) => {
                setPassword(event.target.value);
                setError(undefined);
              }}
              // An empty field is reported on submit only.
              onBlur={() => {
                if (password !== '' && !busy) setError(passwordError(password));
              }}
              addon={
                <button
                  type="button"
                  className="button-secondary"
                  aria-controls={PASSWORD}
                  onMouseDown={keepFocus}
                  onClick={() => setShowPassword((visible) => !visible)}
                >
                  {showPassword ? strings.hidePassword : strings.showPassword}
                </button>
              }
            />
            <SubmitButton busy={busy}>{strings.saveNewPassword}</SubmitButton>
          </form>
        </>
      )}
    </FormScreen>
  );
}
