import { ADMIN_CONTACT } from '@holiday-invaders/shared';
import { type KeyboardEvent, useEffect, useRef, useState } from 'react';
import { api } from '../api.ts';
import { strings } from '../strings.ts';
import { LegalLinks, RetryNotice } from './parts.tsx';

const MENU = 'account-menu';

interface Props {
  displayName: string | null;
  onLoggedOut: () => void;
}

/** The "Account" button of Mode Select and the menu it opens under itself. */
export function AccountMenu({ displayName, onLoggedOut }: Props) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    // On the window: after a mouse click or a disabled button, focus may be outside the menu.
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setOpen(false);
      trigger.current?.focus();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open]);

  /** Arrow keys move through the items, as Tab does. */
  function moveFocus(event: KeyboardEvent) {
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    if (!step || !menu.current) return;
    event.preventDefault();
    const items = [...menu.current.querySelectorAll<HTMLElement>('a, button:enabled')];
    const at = items.indexOf(document.activeElement as HTMLElement);
    const next = at < 0 ? (step > 0 ? 0 : items.length - 1) : (at + step + items.length) % items.length;
    items[next]?.focus();
  }

  async function logOut() {
    setBusy(true);
    setFailed(false);
    const result = await api.logout();
    // 401: the session has already ended.
    if (result.ok || (result.reason === 'rejected' && result.status === 401)) return onLoggedOut();
    setBusy(false);
    setFailed(true);
    // The notice is in the menu, which may have been closed meanwhile.
    setOpen(true);
  }

  return (
    <>
      <button
        ref={trigger}
        type="button"
        className="button-secondary"
        aria-expanded={open}
        aria-controls={open ? MENU : undefined}
        onClick={() => setOpen((shown) => !shown)}
        // Focus stays here when the menu opens: the arrow keys lead from it into the menu.
        onKeyDown={moveFocus}
      >
        {strings.account}
      </button>
      {open && (
        <div
          ref={menu}
          id={MENU}
          className="account-menu"
          role="group"
          aria-label={strings.account}
          onKeyDown={moveFocus}
        >
          <p className="account-name">{displayName}</p>
          <div className="account-contact">
            <p className="hint">{strings.requestDataCopy}</p>
            <a href={`mailto:${ADMIN_CONTACT}`}>{ADMIN_CONTACT}</a>
          </div>
          <LegalLinks />
          {failed && <RetryNotice onRetry={logOut} />}
          <button type="button" className="button-secondary" disabled={busy} onClick={logOut}>
            {strings.logOut}
          </button>
        </div>
      )}
    </>
  );
}
