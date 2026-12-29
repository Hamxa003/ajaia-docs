import StarterKit, { type StarterKitOptions } from "@tiptap/starter-kit";

export const isSafeLink = (url: string) => /^(https?:|mailto:)/i.test(url);

/**
 * The document format. The browser editor, server validation and file import all use
 * this one list, so they cannot disagree about what a valid document is.
 */
const options: Partial<StarterKitOptions> = {
  heading: { levels: [1, 2, 3] },
  link: { openOnClick: false, defaultProtocol: "https", isAllowedUri: isSafeLink },
};
export const editorExtensions = [StarterKit.configure(options)];

/**
 * The same format for live editing, which brings its own undo that leaves other people's edits
 * alone. Without the empty last paragraph, which every open tab would add on its own.
 */
export const liveEditorExtensions = [
  StarterKit.configure({ ...options, undoRedo: false, trailingNode: false }),
];
