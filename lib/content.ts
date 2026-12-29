import { getSchema, type JSONContent } from "@tiptap/core";
import { AppError } from "./errors";
import { editorExtensions, isSafeLink } from "./editor-extensions";

export const MAX_CONTENT_CHARS = 2_000_000;
export const EMPTY_DOCUMENT: JSONContent = { type: "doc", content: [{ type: "paragraph" }] };

export const contentSchema = getSchema(editorExtensions);

/** Rejects anything the editor could not have produced, and returns normalised JSON. */
export function validateContent(input: unknown): JSONContent {
  if (JSON.stringify(input ?? null).length > MAX_CONTENT_CHARS) {
    throw new AppError(413, "This document is too large to save.");
  }
  try {
    const doc = contentSchema.nodeFromJSON(input);
    if (doc.type !== contentSchema.topNodeType) throw new Error("Root node must be a document");
    doc.check();
    doc.descendants((node) => {
      for (const mark of node.marks) {
        if (mark.type.name === "link" && !isSafeLink(String(mark.attrs.href))) {
          throw new Error("Unsafe link");
        }
      }
    });
    return doc.toJSON();
  } catch {
    throw new AppError(400, "The document content is not valid.");
  }
}
