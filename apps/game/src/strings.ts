import type { ErrorCode } from '@holiday-invaders/shared';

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
};

/** The sentence for a field's error code. */
export const errorMessage = (code: ErrorCode): string => errorMessages[code] ?? strings.requestFailed;
