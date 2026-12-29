import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";

// One of the scrypt settings OWASP recommends. Needs 32 MB per hash, just over Node's default cap.
const COST = { N: 2 ** 15, r: 8, p: 3, maxmem: 64 * 1024 * 1024 };
const KEY_BYTES = 32;

const derive = (password: string, salt: Buffer) =>
  new Promise<Buffer>((resolve, reject) => {
    // Normalised, so an accented letter matches however the keyboard composed it.
    scrypt(password.normalize("NFKC"), salt, KEY_BYTES, COST, (error, key) =>
      error ? reject(error) : resolve(key),
    );
  });

/** Returns "salt.key", both base64url. */
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  return `${salt.toString("base64url")}.${(await derive(password, salt)).toString("base64url")}`;
}

/**
 * Without a stored hash it still does the work and then fails, so the response time doesn't
 * reveal whether an account exists.
 */
export async function verifyPassword(password: string, stored: string | null): Promise<boolean> {
  const [salt, key] = (stored ?? "").split(".").map((part) => Buffer.from(part, "base64url"));
  const actual = await derive(password, salt);
  return key?.length === KEY_BYTES && timingSafeEqual(actual, key);
}
