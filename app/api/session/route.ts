import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { checkCredentials, credentials } from "@/lib/accounts";
import { readJson, route } from "@/lib/api";
import { getDb } from "@/lib/db";
import { startSession } from "@/lib/session";
import { SESSION_COOKIE } from "@/lib/session-token";

export const POST = route(async (request: Request) => {
  const input = await readJson(request, credentials);
  await startSession(await checkCredentials(await getDb(), input));
  return NextResponse.json({ ok: true });
});

export const DELETE = route(async () => {
  (await cookies()).delete(SESSION_COOKIE);
  return NextResponse.json({ ok: true });
});
