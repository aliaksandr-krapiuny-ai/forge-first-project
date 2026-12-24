import { LEGAL_VERSION } from '@holiday-invaders/shared';
import { useEffect, useRef } from 'react';
import { strings } from '../strings.ts';
import type { LegalDocument } from './legal.ts';
import { FormScreen } from './parts.tsx';

/** The Privacy Notice or the Terms of Use. It shows without an answer from the API. */
export function LegalPage({ content: { title, sections } }: { content: LegalDocument }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);
  // Each opens in a tab of its own, which its title tells apart.
  useEffect(() => {
    const before = document.title;
    document.title = `${title} — ${strings.gameTitle}`;
    return () => void (document.title = before);
  }, [title]);

  return (
    <FormScreen panelClassName="panel-legal">
      <h2 ref={heading} tabIndex={-1} className="heading">
        {title}
      </h2>
      <p className="hint">{strings.legalDraftNote(LEGAL_VERSION)}</p>
      {sections.map((section) => (
        <section key={section.heading} className="legal-section">
          <h3>{section.heading}</h3>
          {section.paragraphs?.map((text) => <p key={text}>{text}</p>)}
          {section.list && (
            <ul>
              {section.list.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          )}
        </section>
      ))}
    </FormScreen>
  );
}
