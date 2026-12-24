import type { ErrorCode } from '@holiday-invaders/shared';
import { type ComponentProps, type MouseEvent, type ReactNode, useEffect, useRef } from 'react';
import { navigate, type PageState } from '../router.ts';
import { errorMessage, strings } from '../strings.ts';

// Pressing the mouse on a button or link must not blur the field first: the error that
// blur adds would move the target away before the click lands.
export const keepFocus = (event: MouseEvent) => event.preventDefault();

/** Login, Registration and the email link pages: the game title above one panel. */
export function FormScreen({ children }: { children: ReactNode }) {
  return (
    <main className="screen">
      <div className="screen-content">
        <h1>{strings.gameTitle}</h1>
        <div className="panel">{children}</div>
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
