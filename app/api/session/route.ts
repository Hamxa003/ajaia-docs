import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { z } from "zod";
import { readJson, route } from "@/lib/api";
import { getDb } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { createToken, SESSION_COOKIE, SESSION_SECONDS } from "@/lib/session-token";

const signIn = z.object({ userId: z.string().min(1) });

export const POST = route(async (request: Request) => {
  const { userId } = await readJson(request, signIn);
  const db = await getDb();
  const [user] = await db.query("SELECT id FROM users WHERE id = $1", [userId]);
  if (!user) throw new AppError(400, "That demo account doesn't exist.");
  (await cookies()).set(SESSION_COOKIE, createToken(userId), {
    httpOnly: true,
    sameSite: "lax",
    secure: Boolean(process.env.VERCEL),
    path: "/",
    maxAge: SESSION_SECONDS,
  });
  return NextResponse.json({ ok: true });
});

export const DELETE = route(async () => {
  (await cookies()).delete(SESSION_COOKIE);
  return NextResponse.json({ ok: true });
});
