import { NextResponse } from "next/server";
import { route } from "@/lib/api";
import { getDb } from "@/lib/db";
import { deleteDocument, getDocument } from "@/lib/documents";
import { requireUser } from "@/lib/session";

type Context = { params: Promise<{ id: string }> };

export const GET = route(async (_request: Request, { params }: Context) => {
  const user = await requireUser();
  return NextResponse.json(await getDocument(await getDb(), user.id, (await params).id));
});

export const DELETE = route(async (_request: Request, { params }: Context) => {
  const user = await requireUser();
  await deleteDocument(await getDb(), user.id, (await params).id);
  return NextResponse.json({ ok: true });
});
