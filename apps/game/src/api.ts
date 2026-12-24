import {
  availabilityResponseSchema,
  type ErrorCode,
  errorResponseSchema,
  type FieldErrors,
  type LoginRequest,
  type Player,
  playerResponseSchema,
  type RegisterRequest,
  registerResponseSchema,
  resendResponseSchema,
} from '@holiday-invaders/shared';
import type { z } from 'zod';

export type Failure =
  /** No answer, or an answer that is not the API's: the request can be tried again. */
  | { ok: false; reason: 'unreachable' }
  | {
      ok: false;
      reason: 'rejected';
      status: number;
      error: ErrorCode;
      fields: FieldErrors;
      retryAfterSeconds?: number;
      email?: string;
    };

export type Result<T> = { ok: true; data: T } | Failure;

/** After this long without an answer the request counts as failed and can be retried. */
const TIMEOUT_MS = 15_000;

const unreachable: Failure = { ok: false, reason: 'unreachable' };

async function request<T>(
  path: string,
  schema: z.ZodType<T> | null,
  body?: unknown,
  method: 'GET' | 'POST' = body === undefined ? 'GET' : 'POST',
): Promise<Result<T>> {
  try {
    const response = await fetch(path, {
      method,
      signal: AbortSignal.timeout(TIMEOUT_MS),
      ...(body !== undefined && {
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      }),
    });
    if (response.ok) {
      // Without a schema, no content is expected.
      return { ok: true, data: schema ? schema.parse(await response.json()) : (undefined as T) };
    }
    if (response.status >= 500) return unreachable;
    const { fields = {}, ...rest } = errorResponseSchema.parse(await response.json());
    return { ok: false, reason: 'rejected', status: response.status, fields, ...rest };
  } catch {
    return unreachable;
  }
}

async function playerRequest(path: string, body?: unknown): Promise<Result<Player>> {
  const result = await request(path, playerResponseSchema, body);
  return result.ok ? { ok: true, data: result.data.player } : result;
}

export const api = {
  me: () => playerRequest('/api/auth/me'),
  login: (body: LoginRequest) => playerRequest('/api/auth/login', body),
  register: (body: RegisterRequest) => request('/api/auth/register', registerResponseSchema, body),
  verifyEmail: (token: string) => request<void>('/api/auth/verify-email', null, { token }),
  forgotPassword: (email: string) => request<void>('/api/auth/forgot-password', null, { email }),
  checkResetLink: (token: string) => request<void>('/api/auth/check-reset-link', null, { token }),
  resetPassword: (token: string, password: string) =>
    playerRequest('/api/auth/reset-password', { token, password }),
  resendVerification: () =>
    request('/api/auth/resend-verification', resendResponseSchema, undefined, 'POST'),
  logout: () => request<void>('/api/auth/logout', null, undefined, 'POST'),
  nameAvailability: (name: string) =>
    request(
      `/api/auth/display-name-availability?name=${encodeURIComponent(name)}`,
      availabilityResponseSchema,
    ),
};
