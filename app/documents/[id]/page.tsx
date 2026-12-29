import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { DocumentEditor } from "@/components/document-editor";
import { PublicDocument } from "@/components/public-document";
import { getDb } from "@/lib/db";
import { getPublicDocument, openDocument } from "@/lib/documents";
import { AppError } from "@/lib/errors";
import { getUser } from "@/lib/session";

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

  const document = user && (await openDocument(db, user.id, id).catch(nullIfMissing));
  if (document) return <DocumentEditor key={document.id} document={document} user={user} />;

  const shared = await getPublicDocument(db, id).catch(nullIfMissing);
  if (shared) return <PublicDocument document={shared} signedIn={user !== null} />;

  if (!user) redirect("/login");
  notFound();
}
