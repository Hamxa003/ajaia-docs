import { NextResponse } from "next/server";
import { route } from "@/lib/api";
import { getDb } from "@/lib/db";
import { listCollaborators, unshareDocument } from "@/lib/documents";
import { requireUser } from "@/lib/session";

type Context = { params: Promise<{ id: string; userId: string }> };

export const DELETE = route(async (_request: Request, { params }: Context) => {
  const user = await requireUser();
  const { id, userId } = await params;
  const db = await getDb();
  await unshareDocument(db, user.id, id, userId);
  return NextResponse.json(await listCollaborators(db, user.id, id));
});
