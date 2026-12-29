import type { JSONContent } from "@tiptap/core";
import { EMPTY_DOCUMENT } from "./content";
import type { Db, Query } from "./db";
import { AppError, notFound } from "./errors";
import { createState, mergeUpdate, replaceState, stateFor, type Merged } from "./merge";
import { DEMO_USER_IDS } from "./schema";
import type {
  Collaborator,
  DocumentDetail,
  DocumentPage,
  DocumentSummary,
  LiveDocument,
  PeoplePage,
  PublicDocumentDetail,
  Role,
  ShareRole,
  SyncResult,
  User,
  VersionDetail,
  VersionPage,
  VersionSummary,
} from "./types";
import { toBase64 } from "./ydoc";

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
    `WITH d AS (
       INSERT INTO documents (owner_id, title, content, updated_by)
       VALUES ($1, $2, $3::jsonb, $1) RETURNING *
     )
     INSERT INTO document_versions (document_id, version, title, content, saved_by)
     SELECT id, version, title, content, updated_by FROM d
     RETURNING document_id AS id`,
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

/** Leaves the version alone, so it is not an edit and adds nothing to the history. */
export async function setVisibility(
  db: Db,
  userId: string,
  documentId: string,
  isPublic: boolean,
) {
  await requireRole(db, userId, documentId, ["owner"]);
  await db.query("UPDATE documents SET is_public = $2 WHERE id = $1", [documentId, isPublic]);
}

type Stored = { title: string; content: JSONContent; version: number; state: Uint8Array };

/** Locks the document until the transaction ends, so edits are merged one at a time. */
async function lockDocument(query: Query, documentId: string): Promise<Stored> {
  const [row] = await query<Omit<Stored, "state"> & { ydoc: Uint8Array | null }>(
    "SELECT title, content, version, ydoc FROM documents WHERE id = $1 FOR UPDATE",
    [documentId],
  );
  if (!row) throw notFound();
  const { ydoc, ...rest } = row;
  if (ydoc) return { ...rest, state: ydoc };
  // Must happen only once: two states made from the same content would merge into a double text.
  const state = createState(row.title, row.content);
  await query("UPDATE documents SET ydoc = $2 WHERE id = $1", [documentId, Buffer.from(state)]);
  return { ...rest, state };
}

async function saveMerged(
  query: Query,
  userId: string,
  documentId: string,
  before: Stored,
  merged: Merged,
  restoredFrom: number | null,
): Promise<number> {
  const [row] = await query<{ version: number }>(
    `UPDATE documents
        SET title = COALESCE($2, title), content = $3::jsonb, ydoc = $4,
            version = version + 1, updated_by = $5, updated_at = now()
      WHERE id = $1
      RETURNING version`,
    [documentId, merged.title, JSON.stringify(merged.content), Buffer.from(merged.state), userId],
  );
  const removed = textLength(before.content) - textLength(merged.content);
  await recordVersion(query, documentId, restoredFrom, removed > LARGE_REMOVAL);
  return row.version;
}

const textLength = (node: JSONContent): number =>
  (node.text?.length ?? 0) + (node.content ?? []).reduce((sum, child) => sum + textLength(child), 0);

/** Removing more characters than this at once always leaves the earlier text in the history. */
const LARGE_REMOVAL = 200;

/**
 * Live editing saves every second or so, so saves within five minutes share one history entry if
 * they are by the same person, or by people editing together. The first version, restored versions
 * and the text before a large removal are never folded away.
 * Call it in the transaction that updated the document: that row lock keeps saves in order.
 */
async function recordVersion(
  query: Query,
  documentId: string,
  restoredFrom: number | null,
  keepPrevious: boolean,
) {
  if (restoredFrom === null && !keepPrevious) {
    const folded = await query(
      `UPDATE document_versions v
          SET version = d.version, title = d.title, content = d.content, saved_at = d.updated_at,
              saved_by = d.updated_by,
              co_editors = ARRAY(
                SELECT DISTINCT e FROM unnest(v.co_editors || v.saved_by) e WHERE e <> d.updated_by)
         FROM documents d
        WHERE d.id = $1 AND v.document_id = d.id AND v.version = d.version - 1
          AND v.version > 1 AND v.restored_from IS NULL
          AND (d.updated_by = v.saved_by OR d.updated_by = ANY(v.co_editors)
               OR v.saved_at > now() - interval '30 seconds')
          AND v.started_at > now() - interval '5 minutes'
        RETURNING v.version`,
      [documentId],
    );
    if (folded.length > 0) return;
  }
  await query(
    `INSERT INTO document_versions
            (document_id, version, title, content, saved_by, started_at, saved_at, restored_from)
     SELECT id, version, title, content, updated_by, updated_at, updated_at, $2::integer
       FROM documents WHERE id = $1`,
    [documentId, restoredFrom],
  );
}

/** The document with the live state an editor starts from. */
export async function openDocument(
  db: Db,
  userId: string,
  documentId: string,
): Promise<LiveDocument> {
  const detail = await getDocument(db, userId, documentId);
  const { title, content, version, state } = await db.transaction((query) =>
    lockDocument(query, documentId),
  );
  return { ...detail, title, content, version, state: toBase64(stateFor(state)) };
}

/**
 * One round of live editing: merges the browser's edits, if any, and returns what it is missing.
 * Edits are never refused for being based on an older version.
 */
export async function syncDocument(
  db: Db,
  userId: string,
  documentId: string,
  input: { version: number; vector: Uint8Array; update?: Uint8Array },
): Promise<SyncResult> {
  const { update } = input;
  const role = await requireRole(
    db,
    userId,
    documentId,
    update ? ["owner", "editor"] : ["owner", "editor", "viewer"],
  );
  if (!update) {
    const [row] = await db.query<{ version: number; isPublic: boolean }>(
      `SELECT version, is_public AS "isPublic" FROM documents WHERE id = $1`,
      [documentId],
    );
    if (!row) throw notFound();
    if (row.version === input.version) return { ...row, role, update: null };
  }
  const { version, state } = await db.transaction(async (query) => {
    const before = await lockDocument(query, documentId);
    if (!update) return before;
    const merged = mergeUpdate(before.state, update);
    if (!merged.changed) return before;
    return {
      version: await saveMerged(query, userId, documentId, before, merged, null),
      state: merged.state,
    };
  });
  const [{ isPublic }] = await db.query<{ isPublic: boolean }>(
    `SELECT is_public AS "isPublic" FROM documents WHERE id = $1`,
    [documentId],
  );
  return { version, role, isPublic, update: toBase64(stateFor(state, input.vector)) };
}

const versionNotFound = () =>
  new AppError(404, "This version is no longer available. Reopen the history to see the latest.");

/** Editors and the owner only: old versions can hold text that was removed on purpose. */
export async function listVersions(
  db: Db,
  userId: string,
  documentId: string,
  input: { before?: number; limit: number },
): Promise<VersionPage> {
  await requireRole(db, userId, documentId, ["owner", "editor"]);
  // One extra row tells whether there is another page.
  const rows = await db.query<
    Omit<VersionSummary, "savedAt" | "restoredFromSavedAt"> & {
      savedAt: Date;
      restoredFromSavedAt: Date | null;
    }
  >(
    `SELECT v.version, v.title, v.saved_at AS "savedAt",
            concat_ws(', ', u.name, (
              SELECT string_agg(c.name, ', ' ORDER BY c.name)
                FROM users c WHERE c.id = ANY(v.co_editors))) AS "savedByName",
            r.saved_at AS "restoredFromSavedAt"
       FROM document_versions v
       JOIN users u ON u.id = v.saved_by
       LEFT JOIN document_versions r
         ON r.document_id = v.document_id AND r.version = v.restored_from
      WHERE v.document_id = $1 AND ($2::integer IS NULL OR v.version < $2)
      ORDER BY v.version DESC
      LIMIT $3`,
    [documentId, input.before ?? null, input.limit + 1],
  );
  const versions = rows.slice(0, input.limit).map((row) => ({
    ...row,
    savedAt: new Date(row.savedAt).toISOString(),
    restoredFromSavedAt: row.restoredFromSavedAt && new Date(row.restoredFromSavedAt).toISOString(),
  }));
  const more = rows.length > input.limit;
  return { versions, nextBefore: more ? versions[versions.length - 1].version : null };
}

export async function getVersion(
  db: Db,
  userId: string,
  documentId: string,
  version: number,
): Promise<VersionDetail> {
  await requireRole(db, userId, documentId, ["owner", "editor"]);
  const [row] = await db.query<VersionDetail>(
    `SELECT version, title, content FROM document_versions
      WHERE document_id = $1 AND version = $2`,
    [documentId, version],
  );
  if (!row) throw versionNotFound();
  return row;
}

/**
 * Brings back an old title and content as a new version. It is merged like any other edit, so
 * what someone types meanwhile is kept, and what it replaces stays in the history.
 */
export async function restoreVersion(
  db: Db,
  userId: string,
  documentId: string,
  version: number,
): Promise<DocumentDetail> {
  await requireRole(db, userId, documentId, ["owner", "editor"]);
  await db.transaction(async (query) => {
    const before = await lockDocument(query, documentId);
    if (before.version === version) throw new AppError(400, "This is already the current version.");
    const [old] = await query<{ title: string; content: JSONContent }>(
      "SELECT title, content FROM document_versions WHERE document_id = $1 AND version = $2",
      [documentId, version],
    );
    if (!old) throw versionNotFound();
    const merged = replaceState(before.state, old.title, old.content);
    await saveMerged(query, userId, documentId, before, merged, version);
  });
  return getDocument(db, userId, documentId);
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

/** People without access yet, by name. Demo accounts are left out, but can be shared with by email. */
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
        AND u.id <> ALL($7::text[])
        AND NOT EXISTS (
          SELECT 1 FROM document_shares s WHERE s.document_id = $1 AND s.user_id = u.id)
        AND (strpos(lower(u.name), lower($3)) > 0 OR strpos(lower(u.email), lower($3)) > 0)
        AND ($4::text IS NULL OR (u.name, u.id) > ($4::text, $5::text))
      ORDER BY u.name, u.id
      LIMIT $6`,
    [documentId, userId, input.search ?? "", name, id, input.limit + 1, DEMO_USER_IDS],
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
