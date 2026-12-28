/** Types and schemas used by both the API and the web apps. */
import { z } from 'zod';

export interface HealthResponse {
  status: 'ok';
}

export const PASSWORD_MIN = 8;
export const PASSWORD_MAX = 128;
export const DISPLAY_NAME_MIN = 3;
export const DISPLAY_NAME_MAX = 20;
const EMAIL_MAX = 254;
/** Login takes no longer value: it would only cost hashing time. */
const LOGIN_PASSWORD_MAX = 1024;
/** Time between two resends of the verification email. */
export const RESEND_COOLDOWN_SECONDS = 60;
/** Version of the Terms of Use and Privacy Notice; a registration records that it was accepted. */
export const LEGAL_VERSION = '2026-12-24';
export const MINIMUM_AGE = 16;
/** Where Players ask about their data. A placeholder until the real address is decided. */
export const ADMIN_CONTACT = 'privacy-admin@example.com';

/** The API answers with these codes; the web app turns them into sentences. */
export const errorCodes = [
  'invalid_input',
  'conflict',
  'bad_credentials',
  'unauthorized',
  'forbidden_origin',
  'not_found',
  'internal',
  'email_required',
  'email_invalid',
  'email_taken',
  'password_required',
  'password_short',
  'password_long',
  'password_common',
  'name_length',
  'name_invalid',
  'name_taken',
  'age_required',
  'terms_required',
  'link_invalid',
  'resend_cooldown',
] as const;

export type ErrorCode = (typeof errorCodes)[number];

/** Characters, not UTF-16 units: an emoji counts as one. */
const length = (value: string) => [...value].length;

// Control, format, unassigned and other characters that show nothing, and every space but U+0020.
const INVISIBLE = /[\p{C}\p{Zl}\p{Zp}\p{Default_Ignorable_Code_Point}\u2800]|(?! )\p{Zs}/u;

const emailText = z.string('email_required').trim().toLowerCase().min(1, 'email_required');

export const emailSchema = emailText.pipe(z.email('email_invalid').max(EMAIL_MAX, 'email_invalid'));

/** The common-password list is checked by the API only. */
export const newPasswordSchema = z
  .string('password_required')
  // The same password typed on another keyboard or system must hash the same.
  .normalize('NFC')
  .min(1, { error: 'password_required', abort: true })
  .refine((value) => length(value) >= PASSWORD_MIN, 'password_short')
  .refine((value) => length(value) <= PASSWORD_MAX, 'password_long');

export const displayNameSchema = z
  .string('name_length')
  .normalize('NFC')
  .trim()
  // Repeated spaces show as one in a page, so two such names would look the same.
  .overwrite((value) => value.replace(/ {2,}/g, ' '))
  .refine((value) => !INVISIBLE.test(value), { error: 'name_invalid', abort: true })
  .refine(
    (value) => length(value) >= DISPLAY_NAME_MIN && length(value) <= DISPLAY_NAME_MAX,
    { error: 'name_length', abort: true },
  )
  // Combining marks alone show nothing to read.
  .refine((value) => /[\p{L}\p{N}\p{S}\p{P}]/u.test(value), 'name_invalid');

export const registerRequestSchema = z.object({
  email: emailSchema,
  password: newPasswordSchema,
  displayName: displayNameSchema,
  // Only `true` itself confirms: not "true" and not 1.
  confirmAge: z.literal(true, 'age_required'),
  acceptTerms: z.literal(true, 'terms_required'),
});

// Login does not apply the registration rules: a wrong value is just a wrong value.
export const loginRequestSchema = z.object({
  // No rule of registration, only what keeps the request safe: the database refuses NUL.
  email: emailText
    .max(EMAIL_MAX, 'email_invalid')
    .refine((value) => !value.includes('\u0000'), 'email_invalid'),
  password: z
    .string('password_required')
    .normalize('NFC')
    .min(1, 'password_required')
    .max(LOGIN_PASSWORD_MAX, 'password_long'),
});

export const availabilityRequestSchema = z.object({ name: displayNameSchema });

export const availabilityResponseSchema = z.object({ available: z.boolean() });

/** The logged-in Player, as told to that Player. */
export const playerSchema = z.object({
  id: z.string(),
  displayName: z.string().nullable(),
  /** Whether the email address is confirmed. */
  verified: z.boolean(),
});

export const playerResponseSchema = z.object({ player: playerSchema });

export const registerResponseSchema = playerResponseSchema.extend({
  /** False when the verification email could not be written. */
  verificationEmailSent: z.boolean(),
});

export const verifyEmailRequestSchema = z.object({ token: z.string().min(1).max(200) });

export const forgotPasswordRequestSchema = z.object({ email: emailSchema });

/** Checking a reset link. */
export const resetLinkRequestSchema = z.object({ token: z.string().min(1).max(200) });

/** Answered with `playerResponseSchema`: the Player is logged in. */
export const resetPasswordRequestSchema = resetLinkRequestSchema.extend({
  password: newPasswordSchema,
});

/** `verified` means nothing was sent because nothing is left to verify. */
export const resendResponseSchema = z.object({
  verified: z.boolean(),
  retryAfterSeconds: z.number().int().nonnegative(),
});

export const fieldErrorsSchema = z.partialRecord(
  z.enum(['email', 'password', 'displayName', 'name', 'confirmAge', 'acceptTerms']),
  z.enum(errorCodes),
);

export const errorResponseSchema = z.object({
  error: z.enum(errorCodes),
  fields: fieldErrorsSchema.optional(),
  /** With `resend_cooldown`: seconds until a resend is allowed. */
  retryAfterSeconds: z.number().int().positive().optional(),
  /** With `link_invalid` of a known reset link: the address it was sent to. */
  email: z.string().optional(),
});

export type RegisterRequest = z.input<typeof registerRequestSchema>;
export type LoginRequest = z.input<typeof loginRequestSchema>;
export type AvailabilityResponse = z.infer<typeof availabilityResponseSchema>;
export type Player = z.infer<typeof playerSchema>;
export type PlayerResponse = z.infer<typeof playerResponseSchema>;
export type RegisterResponse = z.infer<typeof registerResponseSchema>;
export type ResendResponse = z.infer<typeof resendResponseSchema>;
export type FieldErrors = z.infer<typeof fieldErrorsSchema>;
export type ErrorResponse = z.infer<typeof errorResponseSchema>;

/** The first error code of each field that failed. */
export function fieldErrorsOf(error: z.ZodError): FieldErrors {
  const fields: Record<string, ErrorCode> = {};
  for (const issue of error.issues) {
    const field = String(issue.path[0] ?? '');
    if (field) fields[field] ??= issue.message as ErrorCode;
  }
  return fields;
}

export type HolidayId = 'christmas' | 'valentine' | 'defender';

/** What the service says when a Run begins: its id, and the Best Score to beat. */
export interface RunStart {
  runId: string;
  best: number;
}

/** A finished Run, as handed in. */
export interface RunSubmission {
  runId: string;
  player: string;
  holiday: HolidayId;
  score: number;
  level: number;
}

/** A saved Run in the list of results. */
export type RunResult = Pick<RunSubmission, 'player' | 'holiday' | 'level' | 'score'>;

/** A final answer about a submission; `best` is the Best Score after it. */
export type SaveOutcome = { status: 'saved'; best: number } | { status: 'rejected' | 'lost' };

/** The single interface for saving Runs. */
export interface RunService {
  start: (player: string, holiday: HolidayId) => RunStart;
  /** A rejected promise means: not answered, try again. */
  submit: (run: RunSubmission) => Promise<SaveOutcome>;
  best: (player: string, holiday: HolidayId) => number;
  /** The best five of a Player, best first. */
  results: (player: string) => RunResult[];
}
