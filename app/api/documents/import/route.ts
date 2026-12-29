import { NextResponse } from "next/server";
import { route } from "@/lib/api";
import { getDb } from "@/lib/db";
import { createDocument } from "@/lib/documents";
import { AppError } from "@/lib/errors";
import { importFile } from "@/lib/import";
import { requireUser } from "@/lib/session";

export const POST = route(async (request: Request) => {
  const user = await requireUser();
  const form = await request.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File)) throw new AppError(400, "Choose a file to import.");
  const { title, content, warnings } = await importFile(
    file.name,
    Buffer.from(await file.arrayBuffer()),
  );
  const id = await createDocument(await getDb(), user.id, { title, content });
  return NextResponse.json({ id, warnings }, { status: 201 });
});
