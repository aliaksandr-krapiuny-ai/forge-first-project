import {
  type ErrorCode,
  type FieldErrors,
  fieldErrorsOf,
  type Player,
  registerRequestSchema,
} from '@holiday-invaders/shared';
import { type FormEvent, useRef, useState } from 'react';
import { api } from '../api.ts';
import { LOGIN_PATH } from '../router.ts';
import { strings } from '../strings.ts';
import {
  AppLink,
  Checkbox,
  Field,
  FormScreen,
  keepFocus,
  LegalLinks,
  RetryNotice,
  SubmitButton,
} from './parts.tsx';
import { useFocusField } from './useFocusField.ts';

type TextName = 'email' | 'password' | 'displayName';
type CheckName = 'confirmAge' | 'acceptTerms';
type Name = TextName | CheckName;

/** In the order of the form. */
const fieldIds: Record<Name, string> = {
  email: 'register-email',
  password: 'register-password',
  displayName: 'register-display-name',
  confirmAge: 'register-confirm-age',
  acceptTerms: 'register-accept-terms',
};
const names = Object.keys(fieldIds) as Name[];

interface Props {
  onRegistered: (player: Player, verificationEmailSent: boolean) => void;
}

export function RegisterPage({ onRegistered }: Props) {
  const [values, setValues] = useState({ email: '', password: '', displayName: '' });
  const [checked, setChecked] = useState({ confirmAge: false, acceptTerms: false });
  const [errors, setErrors] = useState<FieldErrors>({});
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const focusField = useFocusField();
  // What is in the name field now, for an availability answer that arrives later.
  const currentName = useRef('');

  const setError = (name: Name, error: ErrorCode | undefined) =>
    setErrors((current) => ({ ...current, [name]: error }));

  const change = (name: TextName, value: string) => {
    if (name === 'displayName') currentName.current = value;
    setValues((current) => ({ ...current, [name]: value }));
    setError(name, undefined);
  };

  const check = (name: CheckName, value: boolean) => {
    // A checkbox cannot be read-only; while the form is sent it just does not change.
    if (busy) return;
    setChecked((current) => ({ ...current, [name]: value }));
    setError(name, undefined);
  };

  /** Checks one field on leaving it. An empty field is reported on submit only. */
  async function blur(name: TextName) {
    const value = values[name];
    if (value === '' || busy) return;
    const result = registerRequestSchema.shape[name].safeParse(value);
    if (!result.success) return setError(name, result.error.issues[0]!.message as ErrorCode);
    if (name !== 'displayName') return;
    const answer = await api.nameAvailability(result.data);
    // A failed check says nothing here: registration checks the name again.
    if (answer.ok && !answer.data.available && currentName.current === value) {
      setError('displayName', 'name_taken');
    }
  }

  const showErrors = (fields: FieldErrors) => {
    setErrors(fields);
    const first = names.find((name) => fields[name]);
    if (first) focusField(fieldIds[first]);
  };

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setFailed(false);

    const input = registerRequestSchema.safeParse({ ...values, ...checked });
    if (!input.success) return showErrors(fieldErrorsOf(input.error));
    setErrors({});
    setBusy(true);
    const { confirmAge, acceptTerms } = input.data;
    const result = await api.register({ ...values, confirmAge, acceptTerms });
    if (result.ok) return onRegistered(result.data.player, result.data.verificationEmailSent);
    setBusy(false);
    if (result.reason === 'rejected' && names.some((name) => result.fields[name])) {
      showErrors(result.fields);
    } else {
      setFailed(true);
    }
  }

  const checkbox = (name: CheckName) => ({
    id: fieldIds[name],
    checked: checked[name],
    error: errors[name],
    onChange: (event: { target: { checked: boolean } }) => check(name, event.target.checked),
  });

  const field = (name: TextName) => ({
    id: fieldIds[name],
    value: values[name],
    error: errors[name],
    readOnly: busy,
    onChange: (event: { target: { value: string } }) => change(name, event.target.value),
    onBlur: () => void blur(name),
  });

  return (
    <FormScreen>
      <form noValidate onSubmit={submit}>
        {failed && <RetryNotice />}
        <Field
          {...field('email')}
          label={strings.email}
          type="email"
          autoComplete="email"
          autoFocus
        />
        <Field
          {...field('password')}
          label={strings.password}
          type={showPassword ? 'text' : 'password'}
          autoComplete="new-password"
          hint={strings.passwordHint}
          addon={
            <button
              type="button"
              className="button-secondary"
              aria-controls={fieldIds.password}
              onMouseDown={keepFocus}
              onClick={() => setShowPassword((shown) => !shown)}
            >
              {showPassword ? strings.hidePassword : strings.showPassword}
            </button>
          }
        />
        <Field {...field('displayName')} label={strings.displayName} autoComplete="nickname" />
        <Checkbox {...checkbox('confirmAge')} label={strings.confirmAge} />
        <Checkbox {...checkbox('acceptTerms')} label={strings.acceptTerms} />
        <LegalLinks />
        <SubmitButton busy={busy}>{strings.register}</SubmitButton>
      </form>
      <AppLink to={LOGIN_PATH + window.location.search}>{strings.logIn}</AppLink>
    </FormScreen>
  );
}
