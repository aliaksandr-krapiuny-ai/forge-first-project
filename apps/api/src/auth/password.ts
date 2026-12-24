import { randomBytes } from 'node:crypto';
import { hash, verify } from '@node-rs/argon2';
import { dictionary } from '@zxcvbn-ts/language-common';

const commonPasswords = new Set(
  (dictionary['passwords-common'] as string[]).map((password) => password.toLowerCase()),
);

export const isCommonPassword = (password: string) => commonPasswords.has(password.toLowerCase());

/** Argon2id is the library's default. */
export const hashPassword = (password: string) => hash(password);

// Made at start, so that the first unknown email costs no more than the next one.
const dummyHash = hashPassword(randomBytes(32).toString('base64url'));

/**
 * Checks a password against a stored hash. Without a hash it verifies against a dummy one,
 * so that an unknown email takes as long to answer as a wrong password.
 */
export async function verifyPassword(storedHash: string | null | undefined, password: string) {
  const matches = await verify(storedHash ?? (await dummyHash), password);
  return Boolean(storedHash) && matches;
}
