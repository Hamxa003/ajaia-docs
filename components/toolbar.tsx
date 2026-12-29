"use client";

import { useEditorState, type Editor } from "@tiptap/react";
import type { ReactNode } from "react";

const BLOCKS = [
  { value: "0", label: "Normal text" },
  { value: "1", label: "Heading 1" },
  { value: "2", label: "Heading 2" },
  { value: "3", label: "Heading 3" },
];

export function Toolbar({ editor }: { editor: Editor }) {
  const state = useEditorState({
    editor,
    selector: ({ editor }) => ({
      bold: editor.isActive("bold"),
      italic: editor.isActive("italic"),
      underline: editor.isActive("underline"),
      bullets: editor.isActive("bulletList"),
      numbers: editor.isActive("orderedList"),
      block: String([1, 2, 3].find((level) => editor.isActive("heading", { level })) ?? 0),
      canUndo: editor.can().undo(),
      canRedo: editor.can().redo(),
    }),
  });

  function setBlock(value: string) {
    const level = Number(value) as 0 | 1 | 2 | 3;
    const chain = editor.chain().focus();
    if (level === 0) chain.setParagraph().run();
    else chain.setHeading({ level }).run();
  }

  const button = (
    label: string,
    face: ReactNode,
    onClick: () => void,
    { pressed, disabled }: { pressed?: boolean; disabled?: boolean } = {},
  ) => (
    <button
      type="button"
      title={label}
      aria-label={label}
      aria-pressed={pressed}
      disabled={disabled}
      onMouseDown={(event) => event.preventDefault()} // keep the text selection
      onClick={onClick}
    >
      {face}
    </button>
  );

  const chain = () => editor.chain().focus();
  return (
    <div className="toolbar" role="toolbar" aria-label="Formatting">
      <select
        aria-label="Text style"
        value={state.block}
        onChange={(event) => setBlock(event.target.value)}
      >
        {BLOCKS.map((block) => (
          <option key={block.value} value={block.value}>
            {block.label}
          </option>
        ))}
      </select>
      <span className="divider" />
      {button("Bold", <b>B</b>, () => chain().toggleBold().run(), { pressed: state.bold })}
      {button("Italic", <i>I</i>, () => chain().toggleItalic().run(), { pressed: state.italic })}
      {button("Underline", <u>U</u>, () => chain().toggleUnderline().run(), {
        pressed: state.underline,
      })}
      <span className="divider" />
      {button("Bulleted list", <ListIcon />, () => chain().toggleBulletList().run(), {
        pressed: state.bullets,
      })}
      {button("Numbered list", <ListIcon numbered />, () => chain().toggleOrderedList().run(), {
        pressed: state.numbers,
      })}
      <span className="divider" />
      {button("Undo", "↶", () => chain().undo().run(), { disabled: !state.canUndo })}
      {button("Redo", "↷", () => chain().redo().run(), { disabled: !state.canRedo })}
    </div>
  );
}

function ListIcon({ numbered = false }: { numbered?: boolean }) {
  return (
    <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
      {[4, 9, 14].map((y, index) => (
        <g key={y}>
          {numbered ? (
            <text x="0.5" y={y + 2.5} fontSize="7" fill="currentColor">
              {index + 1}
            </text>
          ) : (
            <circle cx="2.5" cy={y} r="1.5" fill="currentColor" />
          )}
          <path d={`M7 ${y}h10`} stroke="currentColor" strokeWidth="1.6" />
        </g>
      ))}
    </svg>
  );
}
