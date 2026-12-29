import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getDb } from "./db";
import { AppError } from "./errors";
import { readToken, SESSION_COOKIE } from "./session-token";
import type { User } from "./types";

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
