import { NextResponse } from "next/server";
import { z } from "zod";
import { route } from "@/lib/api";
import { getDb } from "@/lib/db";
import { restoreVersion } from "@/lib/documents";
import { requireUser } from "@/lib/session";

type Context = { params: Promise<{ id: string; version: string }> };

const versionNumber = z.coerce
  .number("The version is not valid.")
  .int("The version is not valid.")
  .positive("The version is not valid.")
  .max(2_147_483_647, "The version is not valid.");

export const POST = route(async (_request: Request, { params }: Context) => {
  const user = await requireUser();
  const { id, version } = await params;
  return NextResponse.json(
    await restoreVersion(await getDb(), user.id, id, versionNumber.parse(version)),
  );
});
