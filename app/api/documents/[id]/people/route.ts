import { NextResponse } from "next/server";
import { z } from "zod";
import { route } from "@/lib/api";
import { getDb } from "@/lib/db";
import { listPeopleToShareWith } from "@/lib/documents";
import { requireUser } from "@/lib/session";

type Context = { params: Promise<{ id: string }> };

const query = z.object({
  search: z.string().trim().max(200).default(""),
  cursor: z.string().max(1000).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(10),
});

export const GET = route(async (request: Request, { params }: Context) => {
  const user = await requireUser();
  const input = query.parse(Object.fromEntries(new URL(request.url).searchParams));
  return NextResponse.json(
    await listPeopleToShareWith(await getDb(), user.id, (await params).id, input),
  );
});
