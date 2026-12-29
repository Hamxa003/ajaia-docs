import { NextResponse } from "next/server";
import { z } from "zod";
import { readJson, route } from "@/lib/api";
import { validateContent } from "@/lib/content";
import { getDb } from "@/lib/db";
import { deleteDocument, getDocument, updateDocument } from "@/lib/documents";
import { requireUser } from "@/lib/session";

type Context = { params: Promise<{ id: string }> };

const patch = z
  .object({
    version: z.number().int().positive(),
    title: z
      .string()
      .trim()
      .min(1, "Give the document a name.")
      .max(200, "Names can be up to 200 characters.")
      .optional(),
    content: z.unknown().optional(),
  })
  .refine((body) => body.title !== undefined || body.content !== undefined, "Nothing to save.");

export const GET = route(async (_request: Request, { params }: Context) => {
  const user = await requireUser();
  return NextResponse.json(await getDocument(await getDb(), user.id, (await params).id));
});

export const PATCH = route(async (request: Request, { params }: Context) => {
  const user = await requireUser();
  const { version, title, content } = await readJson(request, patch);
  const saved = await updateDocument(await getDb(), user.id, (await params).id, {
    version,
    title,
    content: content === undefined ? undefined : validateContent(content),
  });
  return NextResponse.json(saved);
});

export const DELETE = route(async (_request: Request, { params }: Context) => {
  const user = await requireUser();
  await deleteDocument(await getDb(), user.id, (await params).id);
  return NextResponse.json({ ok: true });
});
