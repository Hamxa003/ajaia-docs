import { NextResponse } from "next/server";
import { z } from "zod";
import { readJson, route } from "@/lib/api";
import { getDb } from "@/lib/db";
import { setVisibility } from "@/lib/documents";
import { requireUser } from "@/lib/session";

type Context = { params: Promise<{ id: string }> };

const visibility = z.object({ isPublic: z.boolean() });

export const PUT = route(async (request: Request, { params }: Context) => {
  const user = await requireUser();
  const { isPublic } = await readJson(request, visibility);
  await setVisibility(await getDb(), user.id, (await params).id, isPublic);
  return NextResponse.json({ isPublic });
});
