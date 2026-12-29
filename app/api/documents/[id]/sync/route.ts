import { NextResponse } from "next/server";
import { z } from "zod";
import { readJson, route } from "@/lib/api";
import { getDb } from "@/lib/db";
import { syncDocument } from "@/lib/documents";
import { requireUser } from "@/lib/session";
import { fromBase64 } from "@/lib/ydoc";

type Context = { params: Promise<{ id: string }> };

const bytes = (maxLength: number) =>
  z
    .string()
    .max(maxLength, "This change is too large to save.")
    .regex(/^[A-Za-z0-9+/]+={0,2}$/, "These changes are not valid.")
    .refine((value) => value.length % 4 === 0, "These changes are not valid.")
    .transform(fromBase64);

const body = z.object({
  version: z.number().int().positive(),
  vector: bytes(1_000_000),
  update: bytes(4_000_000).optional(),
});

/** Sends this browser's edits, if any, and receives everyone else's. */
export const POST = route(async (request: Request, { params }: Context) => {
  const user = await requireUser();
  const input = await readJson(request, body);
  return NextResponse.json(await syncDocument(await getDb(), user.id, (await params).id, input));
});
