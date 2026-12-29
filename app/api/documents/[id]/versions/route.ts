import { NextResponse } from "next/server";
import { z } from "zod";
import { route } from "@/lib/api";
import { getDb } from "@/lib/db";
import { listVersions } from "@/lib/documents";
import { requireUser } from "@/lib/session";

type Context = { params: Promise<{ id: string }> };

const query = z.object({
  before: z.coerce.number().int().positive().max(2_147_483_647).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export const GET = route(async (request: Request, { params }: Context) => {
  const user = await requireUser();
  const input = query.parse(Object.fromEntries(new URL(request.url).searchParams));
  return NextResponse.json(await listVersions(await getDb(), user.id, (await params).id, input));
});
