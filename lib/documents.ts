import type { JSONContent } from "@tiptap/core";
import { EMPTY_DOCUMENT } from "./content";
import type { Db } from "./db";
import { AppError, notFound } from "./errors";
import type {
  Collaborator,
  DocumentDetail,
  DocumentPage,
  DocumentSummary,
  PeoplePage,
  PublicDocumentDetail,
  Role,
  ShareRole,
  User,
} from "./types";

/*
 * Every access rule lives in this file. Callers pass the signed-in user's id and
 * never check roles themselves. getPublicDocument is the only function open to everyone.
 */

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

async function requireRole(db: Db, userId: string, documentId: string, allowed: Role[]) {
  if (!UUID.test(documentId)) throw notFound();
  const [row] = await db.query<{ role: Role | null }>(
    `SELECT CASE WHEN d.owner_id = $2 THEN 'owner' ELSE s.role END AS role
       FROM documents d
       LEFT JOIN document_shares s ON s.document_id = d.id AND s.user_id = $2
      WHERE d.id = $1`,
    [documentId, userId],
  );
  // No access looks the same as no document, so ids cannot be probed.
  if (!row?.role) throw notFound();
  if (!allowed.includes(row.role)) {
    throw new AppError(
      403,
      allowed.includes("editor")
        ? "You can view this document but not change it."
        : "Only the owner can do that.",
    );
  }
  return row.role;
}

/** Everything the person owns or has been given access to, newest first. */
export async function listDocuments(
  db: Db,
  userId: string,
  input: { page: number; pageSize: number },
): Promise<DocumentPage> {
  const visible = `documents d
       LEFT JOIN document_shares s ON s.document_id = d.id AND s.user_id = $1
       JOIN users o ON o.id = d.owner_id
      WHERE d.owner_id = $1 OR s.user_id IS NOT NULL`;
  const [{ total }] = await db.query<{ total: number }>(
    `SELECT count(*)::int AS total FROM ${visible}`,
    [userId],
  );
  // Deleting the only document on the last page would otherwise leave an empty page.
  const page = Math.min(input.page, Math.max(1, Math.ceil(total / input.pageSize)));
  const rows = await db.query<
    Omit<DocumentSummary, "createdAt" | "updatedAt"> & { createdAt: Date; updatedAt: Date }
  >(
    `SELECT d.id, d.title, d.created_at AS "createdAt", d.updated_at AS "updatedAt",
            o.name AS "ownerName", d.is_public AS "isPublic",
            CASE WHEN d.owner_id = $1 THEN 'owner' ELSE s.role END AS role,
            (SELECT count(*)::int FROM document_shares c WHERE c.document_id = d.id) AS "shareCount"
       FROM ${visible}
      ORDER BY d.created_at DESC, d.id DESC
      LIMIT $2 OFFSET $3`,
    [userId, input.pageSize, (page - 1) * input.pageSize],
  );
  const documents = rows.map((row) => ({
    ...row,
    createdAt: new Date(row.createdAt).toISOString(),
    updatedAt: new Date(row.updatedAt).toISOString(),
  }));
  return { documents, page, pageSize: input.pageSize, total };
}

export async function createDocument(
  db: Db,
  userId: string,
  input: { title?: string; content?: JSONContent } = {},
): Promise<string> {
  const [row] = await db.query<{ id: string }>(
    `INSERT INTO documents (owner_id, title, content, updated_by)
     VALUES ($1, $2, $3::jsonb, $1) RETURNING id`,
    [
      userId,
      (input.title ?? "Untitled document").slice(0, 200),
      JSON.stringify(input.content ?? EMPTY_DOCUMENT),
    ],
  );
  return row.id;
}

export async function getDocument(
  db: Db,
  userId: string,
  documentId: string,
): Promise<DocumentDetail> {
  const role = await requireRole(db, userId, documentId, ["owner", "editor", "viewer"]);
  const [row] = await db.query<Omit<DocumentDetail, "updatedAt" | "role"> & { updatedAt: Date }>(
    `SELECT d.id, d.title, d.content, d.version, d.updated_at AS "updatedAt",
            d.is_public AS "isPublic",
            o.name AS "ownerName", e.name AS "updatedByName"
       FROM documents d
       JOIN users o ON o.id = d.owner_id
       JOIN users e ON e.id = d.updated_by
      WHERE d.id = $1`,
    [documentId],
  );
  if (!row) throw notFound();
  return { ...row, role, updatedAt: new Date(row.updatedAt).toISOString() };
}

/** For anyone with the link, signed in or not. A private document looks like a missing one. */
export async function getPublicDocument(db: Db, documentId: string): Promise<PublicDocumentDetail> {
  if (!UUID.test(documentId)) throw notFound();
  const [row] = await db.query<PublicDocumentDetail>(
    `SELECT d.title, d.content, o.name AS "ownerName"
       FROM documents d JOIN users o ON o.id = d.owner_id
      WHERE d.id = $1 AND d.is_public`,
    [documentId],
  );
  if (!row) throw notFound();
  return row;
}

/** Leaves the version alone, so it never conflicts with someone who is editing. */
export async function setVisibility(
  db: Db,
  userId: string,
  documentId: string,
  isPublic: boolean,
) {
  await requireRole(db, userId, documentId, ["owner"]);
  await db.query("UPDATE documents SET is_public = $2 WHERE id = $1", [documentId, isPublic]);
}

/**
 * Saves a title, content or both, but only if nobody saved since `version` was read.
 * The check is part of the UPDATE, so two simultaneous saves cannot both succeed.
 */
export async function updateDocument(
  db: Db,
  userId: string,
  documentId: string,
  input: { version: number; title?: string; content?: JSONContent },
): Promise<{ version: number; updatedAt: string }> {
  await requireRole(db, userId, documentId, ["owner", "editor"]);
  const [row] = await db.query<{ version: number; updatedAt: Date }>(
    `UPDATE documents
        SET title = COALESCE($3, title),
            content = COALESCE($4::jsonb, content),
            version = version + 1,
            updated_by = $5,
            updated_at = now()
      WHERE id = $1 AND version = $2
      RETURNING version, updated_at AS "updatedAt"`,
    [
      documentId,
      input.version,
      input.title ?? null,
      input.content ? JSON.stringify(input.content) : null,
      userId,
    ],
  );
  if (!row) {
    throw new AppError(409, "Someone else changed this document while you were editing.", "conflict");
  }
  return { version: row.version, updatedAt: new Date(row.updatedAt).toISOString() };
}

export async function deleteDocument(db: Db, userId: string, documentId: string) {
  await requireRole(db, userId, documentId, ["owner"]);
  await db.query("DELETE FROM documents WHERE id = $1", [documentId]);
}

export async function listCollaborators(
  db: Db,
  userId: string,
  documentId: string,
): Promise<Collaborator[]> {
  await requireRole(db, userId, documentId, ["owner", "editor", "viewer"]);
  return db.query<Collaborator>(
    `SELECT u.id, u.name, u.email, 'owner' AS role, 0 AS rank
       FROM documents d JOIN users u ON u.id = d.owner_id WHERE d.id = $1
     UNION ALL
     SELECT u.id, u.name, u.email, s.role, 1 AS rank
       FROM document_shares s JOIN users u ON u.id = s.user_id WHERE s.document_id = $1
     ORDER BY rank, name`,
    [documentId],
  );
}

/** A cursor is the name and id of the last person already listed. */
const encodeCursor = (user: User) =>
  Buffer.from(JSON.stringify([user.name, user.id])).toString("base64url");

function decodeCursor(cursor: string): [string, string] {
  try {
    const value: unknown = JSON.parse(Buffer.from(cursor, "base64url").toString());
    if (Array.isArray(value) && value.length === 2 && value.every((v) => typeof v === "string")) {
      return value as [string, string];
    }
  } catch {
    // Falls through to the error below.
  }
  throw new AppError(400, "The cursor is not valid.");
}

/** People without access yet, by name. */
export async function listPeopleToShareWith(
  db: Db,
  userId: string,
  documentId: string,
  input: { search?: string; cursor?: string; limit: number },
): Promise<PeoplePage> {
  await requireRole(db, userId, documentId, ["owner"]);
  const [name, id] = input.cursor ? decodeCursor(input.cursor) : [null, null];
  // One extra row tells whether there is another page.
  const rows = await db.query<User>(
    `SELECT u.id, u.name, u.email
       FROM users u
      WHERE u.id <> $2
        AND NOT EXISTS (
          SELECT 1 FROM document_shares s WHERE s.document_id = $1 AND s.user_id = u.id)
        AND (strpos(lower(u.name), lower($3)) > 0 OR strpos(lower(u.email), lower($3)) > 0)
        AND ($4::text IS NULL OR (u.name, u.id) > ($4::text, $5::text))
      ORDER BY u.name, u.id
      LIMIT $6`,
    [documentId, userId, input.search ?? "", name, id, input.limit + 1],
  );
  const people = rows.slice(0, input.limit);
  const more = rows.length > input.limit;
  return { people, nextCursor: more ? encodeCursor(people[people.length - 1]) : null };
}

/** Grants access, or changes the role of someone who already has it. */
export async function shareDocument(
  db: Db,
  userId: string,
  documentId: string,
  input: { email: string; role: ShareRole },
) {
  await requireRole(db, userId, documentId, ["owner"]);
  const [target] = await db.query<{ id: string }>("SELECT id FROM users WHERE email = $1", [
    input.email.trim().toLowerCase(),
  ]);
  if (!target) throw new AppError(404, `No one here uses ${input.email.trim()}.`);
  if (target.id === userId) throw new AppError(400, "You already own this document.");
  await db.query(
    `INSERT INTO document_shares (document_id, user_id, role) VALUES ($1, $2, $3)
     ON CONFLICT (document_id, user_id) DO UPDATE SET role = excluded.role`,
    [documentId, target.id, input.role],
  );
}

export async function unshareDocument(
  db: Db,
  userId: string,
  documentId: string,
  targetUserId: string,
) {
  await requireRole(db, userId, documentId, ["owner"]);
  await db.query("DELETE FROM document_shares WHERE document_id = $1 AND user_id = $2", [
    documentId,
    targetUserId,
  ]);
}
