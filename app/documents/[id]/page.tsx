import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { DocumentEditor } from "@/components/document-editor";
import { PublicDocument } from "@/components/public-document";
import { getDb } from "@/lib/db";
import { getDocument, getPublicDocument } from "@/lib/documents";
import { AppError } from "@/lib/errors";
import { getUser } from "@/lib/session";
import type { User } from "@/lib/types";

// Public means "anyone with the link", not "listed in search engines".
export const metadata: Metadata = { robots: { index: false, follow: false } };

const nullIfMissing = (error: unknown) => {
  if (error instanceof AppError && error.status === 404) return null;
  throw error;
};

export default async function DocumentPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await getUser();
  const db = await getDb();

  const document = user && (await getDocument(db, user.id, id).catch(nullIfMissing));
  if (document) {
    // Demo accounts only, so listing everyone as a suggestion reveals nothing private.
    const people = await db.query<User>("SELECT id, name, email FROM users ORDER BY name");
    return <DocumentEditor key={document.id} document={document} user={user} people={people} />;
  }

  const shared = await getPublicDocument(db, id).catch(nullIfMissing);
  if (shared) return <PublicDocument document={shared} signedIn={user !== null} />;

  if (!user) redirect("/login");
  notFound();
}
