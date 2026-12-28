import { type ErrorCode, MINIMUM_AGE } from '@holiday-invaders/shared';

/** All user-facing copy, English only in Release 1. */
export const strings = {
  gameTitle: 'Vention Holiday Invaders',
  unsupportedDevice: 'Desktop browser required (min 1280×720)',
  unsupportedBrowser:
    "This browser isn't fully supported. For the best experience use the latest Chrome, Edge, Firefox or Safari.",
  dismiss: 'Dismiss',
  email: 'Email',
  password: 'Password',
  displayName: 'Display Name',
  logIn: 'Log in',
  register: 'Register',
  logOut: 'Log out',
  account: 'Account',
  requestDataCopy: 'Request a copy of your data',
  privacyNotice: 'Privacy Notice',
  termsOfUse: 'Terms of Use',
  confirmAge: `I am ${MINIMUM_AGE} or older.`,
  acceptTerms: 'I accept the Terms of Use and Privacy Notice.',
  legalDraftNote: (version: string) =>
    `Version ${version}. Draft, not yet reviewed by legal. All Release 1 data is deleted when the MVP ends.`,
  showPassword: 'Show',
  hidePassword: 'Hide',
  busy: '…',
  passwordHint: 'At least 8 characters. Avoid common passwords.',
  badCredentials: 'Email or password is incorrect.',
  requestFailed: 'Something went wrong. Try again.',
  retry: 'Retry',
  verifyBanner: 'Verify your email to join the Leaderboard.',
  resendEmail: 'Resend email',
  emailSentToInbox: 'Email sent to the test inbox on this computer.',
  emailSent: 'Email sent.',
  resendIn: (seconds: number) => `You can resend in ${seconds}s.`,
  checkingLink: 'Checking your link…',
  verifiedRanked: "Email verified — you're on the Leaderboard.",
  verifiedUnranked: 'Email verified — play a mode to join the Leaderboard.',
  verifiedHidden: 'Email verified.',
  linkExpired: 'This link has expired or was already used.',
  continue: 'Continue',
  logInToResend: 'Log in to resend',
  resendHint: 'Resend the email from the banner on Mode Select.',
  forgotPasswordLink: 'Forgot password?',
  forgotPasswordHeading: 'Forgot password',
  sendResetLink: 'Send reset link',
  resetLinkSent: "If an account exists for this email, we've sent a reset link.",
  setNewPasswordHeading: 'Set new password',
  saveNewPassword: 'Save new password',
  sendNewLink: 'Send a new link',
  /** The game page. */
  play: {
    playNow: 'Play now',
    nickname: 'Your nickname',
    change: 'Change',
    christmas: 'Christmas / New Year',
    startChristmas: 'Start Christmas run',
    valentine: "Saint Valentine's Day",
    startValentine: "Start Valentine's run",
    defender: 'Defender of the Fatherland Day',
    startDefender: 'Start Defender run',
    holiday: 'Holiday',
    /** The switches in the menus, with their keys, and the state in the HUD. */
    audio: {
      soundOn: 'Sound on (M)',
      muted: 'Muted (M)',
      effectsOn: 'Effects on (S)',
      effectsOff: 'Effects off (S)',
      musicOn: 'Music on (N)',
      musicOff: 'Music off (N)',
      state: {
        soundOn: 'Sound on',
        muted: 'Muted',
        effectsOff: 'Effects off',
        musicOff: 'Music off',
        soundOff: 'Sound off',
      },
    },
    startLevel: 'Start Level (1–30)',
    quickLevel: (level: number) => `Level ${level}`,
    menuHint: '← → or A D move · Space fires · P or Esc pauses',
    keys: '← → or A D: move · Space: fire · P or Esc: pause · M: mute · S: effects · N: music',
    gameArea: 'game area',
    level: 'Level',
    score: 'Score',
    lives: 'Lives',
    levelTitle: (level: number) => `Level ${level}`,
    paused: 'Paused',
    resumeHint: 'Press P or Esc to resume.',
    awayHint: 'Paused while you were away — press P or Esc to resume.',
    resume: 'Resume',
    gameOver: 'Game Over',
    moreLevels: 'More levels coming soon',
    causes: { lives: 'Out of Lives', invaded: 'The invaders landed' },
    runScore: 'Run Score',
    menu: 'Menu',
    /** Power-up names, on their chips and as floating labels. */
    powerUps: { rapid: 'Rapid fire', spread: 'Spread shot', shield: 'Shield' },
    extraLife: '+1 Life',
    livesFull: 'Lives full',
    chip: (name: string, seconds: number) => `${name} ${seconds} s`,
    /** What each holiday calls out, and its name for the strong weapon. */
    shouts: { christmas: 'Ho-ho-ho!', valentine: 'Be mine!', defender: 'Hoorah!' },
    strongNames: { christmas: 'Snow Comet', valentine: 'Giant Heart', defender: 'Mega Beam' },
    strongHint: (name: string) => `${name}! Hold Space`,
    /** Bonus and Boss Levels. */
    bonusTime: (seconds: number) => `Bonus time ${seconds} s`,
    bossHealth: 'Boss health',
    bossIncoming: 'Boss incoming',
    bonusHint: 'Bonus level — nobody shoots back',
    bonusCleared: (points: string) => `Bonus level cleared +${points}`,
    timeUp: "Time's up — no bonus",
    bossBonus: (points: string) => `Boss bonus +${points}`,
  },
} as const;

/** The success message depends on whether the Player is, or can be, on the Leaderboard. */
export function verifiedMessage({ hasScore, hidden }: { hasScore: boolean; hidden: boolean }) {
  if (hidden) return strings.verifiedHidden;
  return hasScore ? strings.verifiedRanked : strings.verifiedUnranked;
}

const errorMessages: Partial<Record<ErrorCode, string>> = {
  email_required: 'Enter your email.',
  email_invalid: 'Enter a valid email address.',
  email_taken: 'An account with this email already exists — log in or reset your password.',
  password_required: 'Enter your password.',
  password_short: 'Use at least 8 characters.',
  password_long: 'Use at most 128 characters.',
  password_common: 'That password is too common.',
  name_length: 'Use 3–20 characters.',
  name_invalid: 'Please choose a different name.',
  name_taken: 'That name is taken.',
  age_required: `Confirm that you are ${MINIMUM_AGE} or older.`,
  terms_required: 'Accept the Terms of Use and Privacy Notice to register.',
};

/** The sentence for a field's error code. */
export const errorMessage = (code: ErrorCode): string => errorMessages[code] ?? strings.requestFailed;
