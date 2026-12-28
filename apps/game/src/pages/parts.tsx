import type { ErrorCode } from '@holiday-invaders/shared';
import { type ComponentProps, type MouseEvent, type ReactNode, useEffect, useRef } from 'react';
import { navigate, type PageState, PRIVACY_PATH, TERMS_PATH } from '../router.ts';
import { errorMessage, strings } from '../strings.ts';

// Pressing the mouse on a button or link must not blur the field first: the error that
// blur adds would move the target away before the click lands.
export const keepFocus = (event: MouseEvent) => event.preventDefault();

/** Login, Registration, the email link and legal pages: the game title above one panel. */
export function FormScreen({
  children,
  panelClassName,
  aside,
}: {
  children: ReactNode;
  panelClassName?: string;
  /** Beside the panel. Pass null while empty, so that the panel is never mounted anew. */
  aside?: ReactNode;
}) {
  const panel = (
    <div className={panelClassName ? `panel ${panelClassName}` : 'panel'}>{children}</div>
  );
  return (
    <main className="screen">
      <div className="screen-content">
        <h1>{strings.gameTitle}</h1>
        {aside === undefined ? (
          panel
        ) : (
          <div className="screen-row">
            {panel}
            {aside}
          </div>
        )}
      </div>
    </main>
  );
}

interface FieldProps extends ComponentProps<'input'> {
  id: string;
  label: string;
  error?: ErrorCode;
  hint?: string;
  /** A control beside the input. */
  addon?: ReactNode;
}

export function Field({ id, label, error, hint, addon, ...input }: FieldProps) {
  const describedBy = [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(' ');
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <div className="field-row">
        <input
          {...input}
          id={id}
          name={id}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy || undefined}
        />
        {addon}
      </div>
      {hint && (
        <p id={`${id}-hint`} className="hint">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${id}-error`} className="error" role="alert">
          {errorMessage(error)}
        </p>
      )}
    </div>
  );
}

interface CheckboxProps extends Omit<ComponentProps<'input'>, 'type'> {
  id: string;
  label: string;
  error?: ErrorCode;
}

/** A checkbox with its label to the right and its error under it. */
export function Checkbox({ id, label, error, ...input }: CheckboxProps) {
  return (
    <div className="field">
      {/* A press must not blur a field first: its new error would move the box away. */}
      <label className="check" htmlFor={id} onMouseDown={keepFocus}>
        <input
          {...input}
          type="checkbox"
          // The label keeps a press from moving the focus, so the click moves it here:
          // else the next key would still go to the field that had it.
          onClick={(event) => event.currentTarget.focus()}
          id={id}
          name={id}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-error` : undefined}
        />
        {label}
      </label>
      {error && (
        <p id={`${id}-error`} className="error" role="alert">
          {errorMessage(error)}
        </p>
      )}
    </div>
  );
}

/** Privacy Notice and Terms of Use. A new tab, so that a form keeps its input. */
export function LegalLinks() {
  const links = [
    [PRIVACY_PATH, strings.privacyNotice],
    [TERMS_PATH, strings.termsOfUse],
  ];
  return (
    <div className="links">
      {links.map(([to, label]) => (
        <a key={to} href={to} target="_blank" rel="noopener" onMouseDown={keepFocus}>
          {label}
        </a>
      ))}
    </div>
  );
}

export function SubmitButton({ busy, children }: { busy: boolean; children: string }) {
  return (
    <button type="submit" className="button-primary" disabled={busy} onMouseDown={keepFocus}>
      {children}
      {busy && strings.busy}
    </button>
  );
}

interface AppLinkProps {
  to: string;
  children: string;
  className?: string;
  state?: PageState;
}

export function AppLink({ to, children, className, state }: AppLinkProps) {
  return (
    <a
      href={to}
      className={className}
      onMouseDown={keepFocus}
      onClick={(event) => {
        // A modified click opens a new tab or window, as for any link.
        if (event.button !== 0 || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
        event.preventDefault();
        navigate(to, { state });
      }}
    >
      {children}
    </a>
  );
}

/** What happened to an email link. It takes focus, so that it is read out. */
export function ResultMessage({ children }: { children: string }) {
  const message = useRef<HTMLHeadingElement>(null);
  useEffect(() => message.current?.focus(), []);
  return (
    <h2 ref={message} tabIndex={-1} className="result">
      {children}
    </h2>
  );
}

/** The request did not get through. Without `onRetry`, Retry sends the surrounding form again. */
export function RetryNotice({ onRetry }: { onRetry?: () => void }) {
  return (
    <div className="retry" role="alert">
      <p className="error">{strings.requestFailed}</p>
      <button
        type={onRetry ? 'button' : 'submit'}
        className="button-secondary"
        onClick={onRetry}
        onMouseDown={keepFocus}
      >
        {strings.retry}
      </button>
    </div>
  );
}
