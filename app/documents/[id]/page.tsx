import { notFound } from "next/navigation";
import { DocumentEditor } from "@/components/document-editor";
import { getDb } from "@/lib/db";
import { getDocument } from "@/lib/documents";
import { AppError } from "@/lib/errors";
import { requireUserOrRedirect } from "@/lib/session";
import type { User } from "@/lib/types";

export default async function DocumentPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUserOrRedirect();
  const db = await getDb();
  const document = await getDocument(db, user.id, (await params).id).catch((error) => {
    if (error instanceof AppError && error.status === 404) notFound();
    throw error;
  });
  // Demo accounts only, so listing everyone as a suggestion reveals nothing private.
  const people = await db.query<User>("SELECT id, name, email FROM users ORDER BY name");
  return <DocumentEditor key={document.id} document={document} user={user} people={people} />;
}
