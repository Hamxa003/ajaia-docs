import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getDb } from "./db";
import { AppError } from "./errors";
import { createToken, readToken, SESSION_COOKIE, SESSION_SECONDS } from "./session-token";
import type { User } from "./types";

/** Signs the user in on this browser. For API routes. */
export async function startSession(userId: string) {
  (await cookies()).set(SESSION_COOKIE, createToken(userId), {
    httpOnly: true,
    sameSite: "lax",
    secure: Boolean(process.env.VERCEL),
    path: "/",
    maxAge: SESSION_SECONDS,
  });
}

export async function getUser(): Promise<User | null> {
  const userId = readToken((await cookies()).get(SESSION_COOKIE)?.value);
  if (!userId) return null;
  const db = await getDb();
  const [user] = await db.query<User>("SELECT id, name, email FROM users WHERE id = $1", [userId]);
  return user ?? null;
}

/** For API routes. */
export async function requireUser(): Promise<User> {
  const user = await getUser();
  if (!user) throw new AppError(401, "Your session has ended. Sign in again.");
  return user;
}

/** For pages. */
export async function requireUserOrRedirect(): Promise<User> {
  return (await getUser()) ?? redirect("/login");
}
