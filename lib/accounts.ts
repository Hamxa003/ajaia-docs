import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { Db } from "./db";
import { AppError } from "./errors";
import { hashPassword, verifyPassword } from "./password";
import { MAX_PASSWORD, MIN_PASSWORD } from "./password-limits";

// Stored in lower case, which is also how sharing looks people up.
const email = z
  .string("Enter your email address.")
  .trim()
  .toLowerCase()
  .max(254, "That email address is too long.")
  .pipe(z.email("Enter a valid email address."));

export const registration = z
  .object({
    name: z
      .string("Enter your name.")
      .trim()
      .min(1, "Enter your name.")
      .max(100, "Use a name of up to 100 characters."),
    email,
    password: z
      .string("Enter a password.")
      .min(MIN_PASSWORD, `Use a password of at least ${MIN_PASSWORD} characters.`)
      .max(MAX_PASSWORD, `Use a password of up to ${MAX_PASSWORD} characters.`),
    confirmPassword: z.string("Enter the password again."),
  })
  .refine((input) => input.password === input.confirmPassword, "The passwords don't match.");

export const credentials = z.object({
  email,
  password: z
    .string("Enter your password.")
    .min(1, "Enter your password.")
    .max(MAX_PASSWORD, "The email or password is incorrect."),
});

/** Returns the new user's id. */
export async function createUser(
  db: Db,
  input: { name: string; email: string; password: string },
): Promise<string> {
  // The unique email decides, so two simultaneous sign-ups cannot both succeed.
  const [user] = await db.query<{ id: string }>(
    `INSERT INTO users (id, name, email, password_hash) VALUES ($1, $2, $3, $4)
     ON CONFLICT (email) DO NOTHING RETURNING id`,
    [randomUUID(), input.name, input.email, await hashPassword(input.password)],
  );
  if (!user) throw new AppError(409, "An account with this email already exists. Sign in instead.");
  return user.id;
}

/** Returns the user's id. The error never says which of the two was wrong. */
export async function checkCredentials(
  db: Db,
  input: { email: string; password: string },
): Promise<string> {
  const [user] = await db.query<{ id: string; hash: string | null }>(
    "SELECT id, password_hash AS hash FROM users WHERE email = $1",
    [input.email],
  );
  const valid = await verifyPassword(input.password, user?.hash ?? null);
  if (!user || !valid) throw new AppError(401, "The email or password is incorrect.");
  return user.id;
}
