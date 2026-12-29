// Shared with the browser. Vercel rejects request bodies over 4.5 MB, so stay below that.
export const MAX_IMPORT_BYTES = 4 * 1024 * 1024;
export const IMPORT_EXTENSIONS = [".txt", ".md", ".docx"];
