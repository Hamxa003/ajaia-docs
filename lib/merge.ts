import type { JSONContent } from "@tiptap/core";
import { initProseMirrorDoc, updateYFragment } from "@tiptap/y-tiptap";
import * as Y from "yjs";
import { contentSchema, validateContent } from "./content";
import { AppError } from "./errors";
import { contentOf, replaceText, titleOf } from "./ydoc";

/*
 * Server side of live editing. The stored state keeps deleted text, because rescuing someone's
 * typing (see below) needs to know where it was. Deleted text never leaves the server:
 * everything sent to a browser goes through stateFor.
 */

export type Merged = {
  state: Uint8Array;
  content: JSONContent;
  /** Null while the title is empty, which is never saved. */
  title: string | null;
  /** False when the update held nothing new, for example when a request is sent twice. */
  changed: boolean;
};

function load(state?: Uint8Array): Y.Doc {
  const doc = new Y.Doc({ gc: false });
  contentOf(doc); // tells Yjs the types of the two fields before anything is in them
  titleOf(doc);
  if (state) Y.applyUpdate(doc, state);
  return doc;
}

function finish(doc: Y.Doc, changed: boolean): Merged {
  return {
    content: validateContent(initProseMirrorDoc(contentOf(doc), contentSchema).doc.toJSON()),
    title: titleOf(doc).toString().replace(/\s+/g, " ").trim().slice(0, 200).trim() || null,
    state: Y.encodeStateAsUpdate(doc),
    changed,
  };
}

function setContent(doc: Y.Doc, title: string, content: JSONContent) {
  doc.transact(() => {
    replaceText(titleOf(doc), title);
    const { meta } = initProseMirrorDoc(contentOf(doc), contentSchema);
    updateYFragment(doc, contentOf(doc), contentSchema.nodeFromJSON(content), meta);
  });
}

/** First live state of a document that so far only had JSON content. */
export function createState(title: string, content: JSONContent): Uint8Array {
  const doc = load();
  setContent(doc, title, content);
  return Y.encodeStateAsUpdate(doc);
}

/** Changes the document to the given title and content, as one more edit that others merge with. */
export function replaceState(state: Uint8Array, title: string, content: JSONContent): Merged {
  const doc = load(state);
  setContent(doc, title, content);
  return finish(doc, true);
}

/** What a browser is missing, or everything if it has nothing yet. Holds no deleted text. */
export function stateFor(state: Uint8Array, vector?: Uint8Array): Uint8Array {
  const doc = new Y.Doc();
  Y.applyUpdate(doc, state);
  try {
    return Y.encodeStateAsUpdate(doc, vector);
  } catch {
    throw invalid();
  }
}

/** Merges a browser's edits into the stored state. */
export function mergeUpdate(state: Uint8Array, update: Uint8Array): Merged {
  const doc = load(state);
  let changed = false;
  doc.on("update", () => {
    changed = true;
  });
  try {
    const intended = Y.decodeUpdate(update).ds;
    doc.transact((transaction) => {
      Y.applyUpdate(doc, update);
      transaction.local = true; // what follows is this server's own edit
      const byMerge = lostText(transaction, intended);
      rescue(byMerge.lost, byMerge.deleted);
      // Two valid edits can add up to something invalid, such as a list without items. This
      // drops such nodes. It can also join neighbouring texts, which deletes no words.
      initProseMirrorDoc(contentOf(doc), contentSchema);
      const byCleanup = lostText(transaction, intended);
      rescue(
        byCleanup.lost.filter(
          (item) => !byMerge.deleted.has(item) && isDeleted((item.parent as Y.XmlText).parent),
        ),
        byCleanup.deleted,
      );
    });
  } catch (error) {
    console.warn("Refused an update that could not be merged:", error);
    throw invalid();
  }
  // The update builds on edits this server never saw, so it cannot be applied in full.
  if (doc.store.pendingStructs || doc.store.pendingDs) throw invalid();
  return finish(doc, changed);
}

const invalid = () => new AppError(400, "These changes are not valid.");

/*
 * Rescue. The editor changes a block's type, joins two blocks or moves one into a list by deleting
 * it and inserting a copy. Yjs then also drops whatever someone else was typing in the deleted
 * block at that moment. Nobody asked for that text to go, so it is put back: in the copy if that
 * can be recognised, otherwise in a paragraph of its own at the same place.
 */

const isDeleted = (type: Y.AbstractType<unknown> | null) => type?._item?.deleted ?? false;

/** All text this transaction deleted so far, and the part that the update did not ask for. */
function lostText(transaction: Y.Transaction, intended: ReturnType<typeof Y.createDeleteSet>) {
  const deleted = new Set<Y.Item>();
  const lost: Y.Item[] = [];
  // Splits items at the borders of what was intended, so each is entirely in or out.
  Y.iterateDeletedStructs(transaction, intended, () => {});
  Y.iterateDeletedStructs(transaction, transaction.deleteSet, (item) => {
    if (
      item instanceof Y.Item &&
      item.content instanceof Y.ContentString &&
      item.parent instanceof Y.XmlText
    ) {
      deleted.add(item);
      if (!Y.isDeleted(intended, item.id)) lost.push(item);
    }
  });
  return { deleted, lost };
}

const textOf = (text: Y.XmlText): string =>
  text
    .toDelta()
    .map((part: { insert: unknown }) => (typeof part.insert === "string" ? part.insert : ""))
    .join("");

function rescue(lost: Y.Item[], deleted: Set<Y.Item>) {
  const lostItems = new Set(lost);
  for (const parent of new Set(lost.map((item) => item.parent as Y.XmlText))) {
    const items: Y.Item[] = [];
    for (let item = parent._start; item; item = item.right) {
      if (item.content instanceof Y.ContentString) items.push(item);
    }
    // If the block was deleted just now, this is exactly the text it had. If it was deleted
    // earlier, it may include words that had been removed before that.
    const now = items.filter((item) => !lostItems.has(item) && deleted.has(item));
    const known = new Set(now.length > 0 ? now : items.filter((item) => !lostItems.has(item)));
    let original = "";
    const pieces: { offset: number; text: string }[] = [];
    for (const item of items) {
      const { str } = item.content as Y.ContentString;
      if (lostItems.has(item)) pieces.push({ offset: original.length, text: str });
      else if (known.has(item)) original += str;
    }
    putBack(parent, original, pieces);
  }
}

function putBack(
  parent: Y.XmlText,
  original: string,
  pieces: { offset: number; text: string }[],
) {
  let block = parent._item!;
  while ((block.parent as Y.AbstractType<unknown>)._item) {
    block = (block.parent as Y.AbstractType<unknown>)._item!;
  }
  const root = block.parent as Y.XmlFragment;

  const copy = findCopy(block, original);
  if (copy) {
    // Last first, so that earlier offsets stay right.
    for (const { offset, text } of [...pieces].reverse()) copy.text.insert(copy.map(offset), text);
    return;
  }
  const text = pieces.map((piece) => piece.text).join("");
  if (!text.trim()) return;
  let index = 0;
  for (let item = block.left; item; item = item.left) if (!item.deleted) index += item.length;
  if (!block.deleted) index += block.length;
  const paragraph = new Y.XmlElement("paragraph");
  paragraph.insert(0, [new Y.XmlText(text)]);
  root.insert(index, [paragraph]);
}

type Copy = { text: Y.XmlText; map: (offset: number) => number };

/** Looks in the same place, and right before and after it, for a block with the same text. */
function findCopy(block: Y.Item, original: string): Copy | null {
  if (!original) return null;
  let left = block.left;
  while (left?.deleted) left = left.left;
  let right = block.right;
  while (right?.deleted) right = right.right;

  const texts: Y.XmlText[] = [];
  const collect = (type: unknown) => {
    if (type instanceof Y.XmlText) texts.push(type);
    else if (type instanceof Y.XmlElement) type.toArray().forEach(collect);
  };
  for (const item of [block.deleted ? null : block, right, left]) {
    if (item?.content instanceof Y.ContentType) collect(item.content.type);
  }

  const same = texts.find((text) => textOf(text) === original);
  if (same) return { text: same, map: (offset) => offset };

  // Joined to another block. Very short texts would match by accident.
  if (original.length >= 4) {
    for (const text of texts) {
      const start = textOf(text).indexOf(original);
      if (start >= 0) return { text, map: (offset) => start + offset };
    }
  }

  // The original may include words removed before the copy was made. Skip over those.
  for (const text of texts) {
    const value = textOf(text);
    if (value.length * 2 < original.length) continue;
    const positions: number[] = [];
    let matched = 0;
    for (const character of original.split("")) {
      positions.push(matched);
      if (character === value[matched]) matched++;
    }
    positions.push(matched);
    if (matched === value.length) return { text, map: (offset) => positions[offset] };
  }
  return null;
}
