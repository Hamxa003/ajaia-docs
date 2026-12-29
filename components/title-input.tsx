import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type * as Y from "yjs";
import { replaceText } from "@/lib/ydoc";

type Props = { text: Y.Text; readOnly: boolean; onEnter: () => void };

/** The document name, shared live. Other people's edits do not move the cursor. */
export function TitleInput({ text, readOnly, onEnter }: Props) {
  const [title, setTitle] = useState(() => text.toString());
  const input = useRef<HTMLInputElement>(null);
  const selection = useRef<[number, number] | null>(null);

  useEffect(() => {
    const onChange = (event: Y.YTextEvent) => {
      if (event.transaction.local) return;
      const element = input.current;
      if (element && element === document.activeElement) {
        selection.current = [
          shift(element.selectionStart ?? 0, event.delta),
          shift(element.selectionEnd ?? 0, event.delta),
        ];
      }
      setTitle(text.toString());
    };
    text.observe(onChange);
    return () => text.unobserve(onChange);
  }, [text]);

  useLayoutEffect(() => {
    if (selection.current) input.current?.setSelectionRange(...selection.current);
    selection.current = null;
  }, [title]);

  return (
    <input
      ref={input}
      className="title"
      aria-label="Document name"
      value={title}
      maxLength={200}
      readOnly={readOnly}
      onChange={(event) => {
        setTitle(event.target.value);
        // An empty name is never saved, only shown until something is typed.
        if (event.target.value.trim()) replaceText(text, event.target.value);
      }}
      onBlur={() => !title.trim() && setTitle(text.toString())}
      onKeyDown={(event) => event.key === "Enter" && onEnter()}
    />
  );
}

/** Where a cursor position ends up after someone else's change. */
function shift(position: number, delta: Y.YTextEvent["delta"]): number {
  let index = 0;
  for (const { retain, insert, delete: removed } of delta) {
    if (index >= position) break;
    if (retain) index += retain;
    else if (typeof insert === "string") {
      index += insert.length;
      position += insert.length;
    } else if (removed) position -= Math.min(removed, position - index);
  }
  return position;
}
