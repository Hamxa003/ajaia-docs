import { NextResponse } from "next/server";
import { z } from "zod";
import { route } from "@/lib/api";
import { getDb } from "@/lib/db";
import { createDocument, listDocuments } from "@/lib/documents";
import { PAGE_SIZES } from "@/lib/page-sizes";
import { requireUser } from "@/lib/session";

const query = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().pipe(z.literal([...PAGE_SIZES])).default(PAGE_SIZES[0]),
});

export const GET = route(async (request: Request) => {
  const user = await requireUser();
  const input = query.parse(Object.fromEntries(new URL(request.url).searchParams));
  return NextResponse.json(await listDocuments(await getDb(), user.id, input));
});

export const POST = route(async () => {
  const user = await requireUser();
  const id = await createDocument(await getDb(), user.id);
  return NextResponse.json({ id }, { status: 201 });
});
