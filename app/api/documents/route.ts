import { NextResponse } from "next/server";
import { route } from "@/lib/api";
import { getDb } from "@/lib/db";
import { createDocument } from "@/lib/documents";
import { requireUser } from "@/lib/session";

export const POST = route(async () => {
  const user = await requireUser();
  const id = await createDocument(await getDb(), user.id);
  return NextResponse.json({ id }, { status: 201 });
});
