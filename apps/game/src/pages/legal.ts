/**
 * The draft texts of the Privacy Notice and the Terms of Use. A change of substance needs a new
 * `LEGAL_VERSION` in `packages/shared`.
 */
import { ADMIN_CONTACT, MINIMUM_AGE } from '@holiday-invaders/shared';
import { strings } from '../strings.ts';

export interface LegalSection {
  heading: string;
  paragraphs?: string[];
  list?: string[];
}

export interface LegalDocument {
  title: string;
  sections: LegalSection[];
}

export const privacyNotice: LegalDocument = {
  title: strings.privacyNotice,
  sections: [
    {
      heading: 'Who is responsible',
      paragraphs: [
        `Vention Holiday Invaders is run by its development team, who act as Admin. Release 1 runs on one demo computer, and its data stays on that computer. Contact the Admin at ${ADMIN_CONTACT}.`,
        'This draft describes Release 1 as planned: some of the features it mentions are not built yet.',
      ],
    },
    {
      heading: 'What we keep',
      list: [
        'Your email address',
        'Your Display Name',
        'Your Google account identifier, if you sign in with Google',
        'A hash of your password, never the password itself',
        'Records of your age confirmation and of your acceptance of the Terms of Use and Privacy Notice',
        'Your Checkpoints and scores',
        'Run records',
        'Logs of rejected score submissions',
        'Moderation flags',
        'Entries of the Admin audit log that name you',
        'IP addresses, used for rate limits',
        'Usage events, collected by the game itself',
      ],
    },
    {
      heading: 'Why we keep it',
      list: [
        'To create your Account, sign you in and send you verification and password reset emails',
        'To save your progress and show the Leaderboard',
        'To check that scores are genuine, limit abuse and moderate the game',
        'To record what Admins have done',
        'To see how the game is used and improve it',
      ],
    },
    {
      heading: 'How long we keep it',
      list: [
        'Run records and rejected score submission logs: 90 days',
        'IP addresses used for rate limits: at most 24 hours',
        'Acceptance records and moderation flags: as long as your Account',
        'Admin audit entries: 24 months, pseudonymised after your Account is deleted',
        'Other Account data: until you delete your Account, or after 24 months without activity',
        'All Release 1 data is deleted when the MVP ends.',
      ],
    },
    {
      heading: 'Legal basis',
      paragraphs: [
        'We use your Account and game data to provide the game you asked for (performance of a contract, Article 6(1)(b) GDPR).',
        'We use IP addresses, moderation flags, rejected submission logs, Admin audit entries, acceptance records and usage events for our legitimate interest in a safe, fair and working game and in showing what was accepted (Article 6(1)(f) GDPR).',
      ],
    },
    {
      heading: 'Cookies',
      paragraphs: [
        'The game sets one cookie, which keeps you logged in until you close the browser. There are no third-party requests, analytics services or tracking cookies.',
      ],
    },
    {
      heading: 'Your rights',
      paragraphs: [
        `You may ask for a copy of your data, for a correction or for its deletion, and you may object to its use. Write to ${ADMIN_CONTACT}. You may also complain to your data protection authority.`,
      ],
    },
  ],
};

export const termsOfUse: LegalDocument = {
  title: strings.termsOfUse,
  sections: [
    {
      heading: 'The game',
      paragraphs: [
        'Vention Holiday Invaders is a free holiday shooter for the desktop browser. Release 1 is a test version that runs on one demo computer. It may change, stop or lose progress at any time.',
      ],
    },
    {
      heading: 'Who may play',
      paragraphs: [`You must be ${MINIMUM_AGE} or older.`],
    },
    {
      heading: 'Your Account',
      list: [
        'Use your own email address and keep your password to yourself.',
        'Choose a Display Name that does not offend or pretend to be someone else.',
        'Log out when you leave a shared computer.',
      ],
    },
    {
      heading: 'Fair play',
      paragraphs: [
        'Do not cheat, send made-up scores, or try to break or overload the game. The Admin may remove scores, hide or rename a Player, or close an Account that breaks these terms.',
      ],
    },
    {
      heading: 'No warranty',
      paragraphs: [
        'The game is provided as it is, without any promise that it is free of faults. Nothing here limits rights that the law gives you.',
      ],
    },
    {
      heading: 'Data and contact',
      paragraphs: [
        `The Privacy Notice says what data we keep and why. All Release 1 data is deleted when the MVP ends. Contact the Admin at ${ADMIN_CONTACT}.`,
      ],
    },
  ],
};
