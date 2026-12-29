import { NextResponse } from "next/server";
import { z } from "zod";
import { readJson, route } from "@/lib/api";
import { getDb } from "@/lib/db";
import { listCollaborators, shareDocument } from "@/lib/documents";
import { requireUser } from "@/lib/session";

type Context = { params: Promise<{ id: string }> };

const share = z.object({
  email: z.string().trim().pipe(z.email("Enter a valid email address.")),
  role: z.enum(["viewer", "editor"]),
});

export const GET = route(async (_request: Request, { params }: Context) => {
  const user = await requireUser();
  return NextResponse.json(await listCollaborators(await getDb(), user.id, (await params).id));
});

export const POST = route(async (request: Request, { params }: Context) => {
  const user = await requireUser();
  const { id } = await params;
  const db = await getDb();
  await shareDocument(db, user.id, id, await readJson(request, share));
  return NextResponse.json(await listCollaborators(db, user.id, id));
});
