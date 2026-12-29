import * as Y from "yjs";

/*
 * The live copy of a document is a Yjs document with two shared fields. Edits to it merge in any
 * order, so nobody has to lose theirs. Used by both the browser and the server.
 */

export const contentOf = (doc: Y.Doc) => doc.getXmlFragment("content");
export const titleOf = (doc: Y.Doc) => doc.getText("title");

/** Changes only the part that differs, so two people renaming at once keep both edits. */
export function replaceText(text: Y.Text, value: string) {
  const old = text.toString();
  if (old === value) return;
  const shortest = Math.min(old.length, value.length);
  let start = 0;
  while (start < shortest && old[start] === value[start]) start++;
  let end = 0;
  while (end < shortest - start && old[old.length - 1 - end] === value[value.length - 1 - end]) end++;
  text.doc?.transact(() => {
    text.delete(start, old.length - start - end);
    text.insert(start, value.slice(start, value.length - end));
  });
}

export function toBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary);
}

export const fromBase64 = (value: string) =>
  Uint8Array.from(atob(value), (character) => character.charCodeAt(0));
