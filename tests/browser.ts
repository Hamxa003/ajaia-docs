import type { JSONContent } from "@tiptap/core";
import type { Node } from "@tiptap/pm/model";
import { EditorState, type Transaction } from "@tiptap/pm/state";
import { initProseMirrorDoc, updateYFragment } from "@tiptap/y-tiptap";
import * as Y from "yjs";
import { contentSchema } from "@/lib/content";
import type { Db } from "@/lib/db";
import { openDocument, syncDocument } from "@/lib/documents";
import { contentOf, fromBase64, replaceText, titleOf } from "@/lib/ydoc";

const REMOTE = "remote";

/** One open tab. Edits go through the same ProseMirror to Yjs binding as in the real editor. */
export class Browser {
  doc = new Y.Doc();
  pending: Uint8Array[] = [];
  version = 0;

  private constructor(
    private db: Db,
    private userId: string,
    private id: string,
  ) {}

  static async open(db: Db, userId: string, id: string) {
    const browser = new Browser(db, userId, id);
    const { state, version } = await openDocument(db, userId, id);
    browser.version = version;
    browser.doc.on("update", (update: Uint8Array, origin: unknown) => {
      if (origin !== REMOTE) browser.pending.push(update);
    });
    Y.applyUpdate(browser.doc, fromBase64(state), REMOTE);
    return browser;
  }

  /** `during` runs while the request is on its way back, like typing on a slow connection. */
  async sync(during?: () => void | Promise<void>) {
    const sending = this.pending;
    this.pending = [];
    const result = await syncDocument(this.db, this.userId, this.id, {
      version: this.version,
      vector: Y.encodeStateVector(this.doc),
      update: sending.length > 0 ? Y.mergeUpdates(sending) : undefined,
    });
    await during?.();
    this.version = result.version;
    if (result.update) Y.applyUpdate(this.doc, fromBase64(result.update), REMOTE);
    return sending;
  }

  get node(): Node {
    return initProseMirrorDoc(contentOf(this.doc), contentSchema).doc;
  }

  /** One line per block of text, such as "heading: Plan". */
  get lines(): string[] {
    const lines: string[] = [];
    this.node.descendants((node) => {
      if (node.isTextblock) lines.push(`${node.type.name}: ${node.textContent}`);
    });
    return lines;
  }

  edit(change: (tr: Transaction, state: EditorState) => void) {
    const { doc, meta } = initProseMirrorDoc(contentOf(this.doc), contentSchema);
    const state = EditorState.create({ doc });
    const { tr } = state;
    change(tr, state);
    this.doc.transact(() => updateYFragment(this.doc, contentOf(this.doc), tr.doc, meta));
  }

  /** The position of the block of text that contains `text`. */
  find(text: string): number {
    let found = -1;
    this.node.descendants((node, position) => {
      if (found < 0 && node.isTextblock && node.textContent.includes(text)) found = position;
    });
    if (found < 0) throw new Error(`No block contains "${text}"`);
    return found;
  }

  type(block: string, offset: number, text: string) {
    const position = this.find(block) + 1 + offset;
    this.edit((tr) => tr.insertText(text, position));
  }

  rename(title: string) {
    replaceText(titleOf(this.doc), title);
  }

  setContent(content: JSONContent) {
    this.edit((tr) =>
      tr.replaceWith(0, tr.doc.content.size, contentSchema.nodeFromJSON(content).content),
    );
  }
}
