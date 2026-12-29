import StarterKit from "@tiptap/starter-kit";

export const isSafeLink = (url: string) => /^(https?:|mailto:)/i.test(url);

/**
 * The document format. The browser editor, server validation and file import all use
 * this one list, so they cannot disagree about what a valid document is.
 */
export const editorExtensions = [
  StarterKit.configure({
    heading: { levels: [1, 2, 3] },
    link: { openOnClick: false, defaultProtocol: "https", isAllowedUri: isSafeLink },
  }),
];
