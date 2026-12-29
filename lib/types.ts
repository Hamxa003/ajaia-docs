import type { JSONContent } from "@tiptap/core";

export type Role = "owner" | "editor" | "viewer";
export type ShareRole = Exclude<Role, "owner">;

export type User = { id: string; name: string; email: string };

export type DocumentSummary = {
  id: string;
  title: string;
  updatedAt: string;
  ownerName: string;
  role: Role;
  /** How many people other than the owner have access. */
  shareCount: number;
  /** Anyone with the link can view it, without signing in. */
  isPublic: boolean;
};

export type DocumentDetail = {
  id: string;
  title: string;
  content: JSONContent;
  /** Goes up by one on every save. Used to detect conflicting edits. */
  version: number;
  updatedAt: string;
  updatedByName: string;
  ownerName: string;
  role: Role;
  /** Anyone with the link can view it, without signing in. */
  isPublic: boolean;
};

/** All that a visitor with only the public link gets to see. */
export type PublicDocumentDetail = Pick<DocumentDetail, "title" | "content" | "ownerName">;

export type Collaborator = User & { role: Role };
