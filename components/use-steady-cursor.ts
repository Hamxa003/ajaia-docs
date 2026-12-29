import type { Editor } from "@tiptap/react";
import type { Node } from "@tiptap/pm/model";
import { absolutePositionToRelativePosition, ySyncPluginKey } from "@tiptap/y-tiptap";
import { useEffect } from "react";
import * as Y from "yjs";

type Cursor = { relative: Y.RelativePosition; text: string; offset: number; position: number };

/**
 * When someone else turns the block you are typing in into a heading or a list, or joins it to
 * another, that block is deleted and a copy appears. The editor would leave the cursor behind;
 * this moves it to the same place in the copy, so that you keep typing where you were.
 */
export function useSteadyCursor(editor: Editor | null, doc: Y.Doc) {
  useEffect(() => {
    if (!editor) return;
    let cursor: Cursor | null = null;

    const before = (transaction: Y.Transaction) => {
      cursor = null;
      const binding = ySyncPluginKey.getState(editor.state)?.binding;
      if (transaction.origin === binding || !binding || !editor.state.selection.empty) return;
      const { $from } = editor.state.selection;
      if (!$from.parent.isTextblock) return;
      cursor = {
        relative: absolutePositionToRelativePosition($from.pos, binding.type, binding.mapping),
        text: $from.parent.textContent,
        offset: $from.parentOffset,
        position: $from.pos,
      };
    };
    const after = () => {
      const from = cursor;
      cursor = null;
      if (!from) return;
      const place = Y.createAbsolutePositionFromRelativePosition(from.relative, doc);
      if (place && !place.type._item?.deleted) return; // the block is still there
      const position = findCopy(editor.state.doc, from);
      if (position !== null) editor.commands.setTextSelection(position);
    };
    doc.on("beforeTransaction", before);
    doc.on("afterTransaction", after);
    return () => {
      doc.off("beforeTransaction", before);
      doc.off("afterTransaction", after);
    };
  }, [doc, editor]);
}

/** The same place in the block with the most similar text, or the nearest of those. */
function findCopy(root: Node, { text, offset, position }: Cursor): number | null {
  if (!text) return null;
  let best: { score: number; distance: number; position: number } | null = null;
  root.descendants((node, start) => {
    if (!node.isTextblock) return;
    const value = node.textContent;
    const joined = value.indexOf(text);
    let score = text.length;
    let found = start + 1 + joined + offset;
    if (joined < 0) {
      // The last few characters typed may not have reached the copy yet.
      score = 0;
      while (score < text.length && text[score] === value[score]) score++;
      found = start + 1 + Math.min(offset, score);
    }
    const distance = Math.abs(found - position);
    if (score * 2 < text.length) return;
    if (!best || score > best.score || (score === best.score && distance < best.distance)) {
      best = { score, distance, position: found };
    }
  });
  return (best as { position: number } | null)?.position ?? null;
}
