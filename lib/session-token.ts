import { createHash, createHmac, timingSafeEqual } from "node:crypto";

export const SESSION_COOKIE = "ajaia_session";
export const SESSION_SECONDS = 60 * 60 * 24 * 7;

/**
 * Without SESSION_SECRET, the key is derived from the database URL, which is already a
 * server-only secret in production. Changing the database password then signs everyone out.
 */
function secret() {
  const { SESSION_SECRET, DATABASE_URL, VERCEL } = process.env;
  if (SESSION_SECRET) return SESSION_SECRET;
  if (DATABASE_URL) return createHash("sha256").update(`session:${DATABASE_URL}`).digest("hex");
  if (VERCEL) throw new Error("Set DATABASE_URL or SESSION_SECRET in production.");
  return "local-development-only";
}

const sign = (payload: string) =>
  createHmac("sha256", secret()).update(payload).digest("base64url");

export function createToken(userId: string, now = Date.now()) {
  const payload = `${userId}.${now + SESSION_SECONDS * 1000}`;
  return `${payload}.${sign(payload)}`;
}

/** Returns the user id, or null if the token is missing, altered or expired. */
export function readToken(token: string | undefined, now = Date.now()): string | null {
  const [userId, expires, signature, ...rest] = token?.split(".") ?? [];
  if (!userId || !expires || !signature || rest.length) return null;
  const expected = Buffer.from(sign(`${userId}.${expires}`));
  const actual = Buffer.from(signature);
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return null;
  return Number(expires) > now ? userId : null;
}
