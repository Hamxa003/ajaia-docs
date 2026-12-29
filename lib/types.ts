import type { JSONContent } from "@tiptap/core";

export type Role = "owner" | "editor" | "viewer";
export type ShareRole = Exclude<Role, "owner">;

export type User = { id: string; name: string; email: string };

export type DocumentSummary = {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  ownerName: string;
  role: Role;
  /** How many people other than the owner have access. */
  shareCount: number;
  /** Anyone with the link can view it, without signing in. */
  isPublic: boolean;
};

export type DocumentPage = {
  documents: DocumentSummary[];
  /** Starts at 1. */
  page: number;
  pageSize: number;
  /** Documents on all pages together. */
  total: number;
};

/** `nextCursor` is null on the last page. */
export type PeoplePage = { people: User[]; nextCursor: string | null };

export type DocumentDetail = {
  id: string;
  title: string;
  content: JSONContent;
  /** Goes up by one on every save. Tells whether there is anything new to fetch. */
  version: number;
  updatedAt: string;
  updatedByName: string;
  ownerName: string;
  role: Role;
  /** Anyone with the link can view it, without signing in. */
  isPublic: boolean;
};

/** A document opened for live editing. `state` is its Yjs state in base64. */
export type LiveDocument = DocumentDetail & { state: string };

export type SyncResult = {
  version: number;
  role: Role;
  isPublic: boolean;
  /** Yjs update in base64 with what the browser is missing, or null if it is up to date. */
  update: string | null;
};

/** All that a visitor with only the public link gets to see. */
export type PublicDocumentDetail = Pick<DocumentDetail, "title" | "content" | "ownerName">;

export type VersionSummary = {
  version: number;
  title: string;
  savedAt: string;
  /** Everyone who edited during this entry, the last one first. */
  savedByName: string;
  /** When the version this one was restored from was saved, or null if it is an ordinary save. */
  restoredFromSavedAt: string | null;
};

/** Newest first. `nextBefore` is null on the last page. */
export type VersionPage = { versions: VersionSummary[]; nextBefore: number | null };

export type VersionDetail = Pick<DocumentDetail, "version" | "title" | "content">;

export type Collaborator = User & { role: Role };
