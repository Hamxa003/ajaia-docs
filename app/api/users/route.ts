import { NextResponse } from "next/server";
import { createUser, registration } from "@/lib/accounts";
import { readJson, route } from "@/lib/api";
import { getDb } from "@/lib/db";
import { startSession } from "@/lib/session";

/** Creates an account and signs it in. */
export const POST = route(async (request: Request) => {
  const input = await readJson(request, registration);
  await startSession(await createUser(await getDb(), input));
  return NextResponse.json({ ok: true }, { status: 201 });
});
