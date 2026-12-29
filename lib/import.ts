import { generateJSON } from "@tiptap/html/server";
import type { JSONContent } from "@tiptap/core";
import mammoth from "mammoth";
import { marked } from "marked";
import { validateContent } from "./content";
import { editorExtensions } from "./editor-extensions";
import { AppError } from "./errors";
import { MAX_IMPORT_BYTES } from "./import-limits";

export type ImportResult = { title: string; content: JSONContent; warnings: string[] };

const escapeHtml = (value: string) =>
  value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

function decodeText(bytes: Buffer) {
  try {
    const value = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    if (value.includes("\0")) throw new Error("binary");
    return value;
  } catch {
    throw new AppError(400, "This file isn't readable text. Save it as UTF-8 and try again.");
  }
}

function textToHtml(value: string) {
  return value
    .replace(/\r\n?/g, "\n")
    .split(/\n{2,}/)
    .map((block) => `<p>${escapeHtml(block).replace(/\n/g, "<br>")}</p>`)
    .join("");
}

async function toHtml(extension: string, bytes: Buffer): Promise<string> {
  switch (extension) {
    case "txt":
      return textToHtml(decodeText(bytes));
    case "md":
      return marked.parse(decodeText(bytes), { async: true });
    case "docx":
      try {
        const options = { styleMap: ["u => u"] };
        return (await mammoth.convertToHtml({ buffer: bytes }, options)).value;
      } catch {
        throw new AppError(400, "This .docx file couldn't be read. It may be damaged.");
      }
    default:
      throw new AppError(415, "Only .txt, .md and .docx files can be imported.");
  }
}

/** The editor has no node for these, so say what was lost instead of dropping it quietly. */
function findLosses(html: string) {
  const warnings: string[] = [];
  if (/<img\b/i.test(html)) warnings.push("Images were left out.");
  if (/<table\b/i.test(html)) warnings.push("Tables were converted to plain text.");
  return warnings;
}

export async function importFile(fileName: string, bytes: Buffer): Promise<ImportResult> {
  if (bytes.length === 0) throw new AppError(400, "This file is empty.");
  if (bytes.length > MAX_IMPORT_BYTES) throw new AppError(413, "Files can be up to 4 MB.");

  const match = /^(.*)\.([^.]+)$/.exec(fileName);
  const html = await toHtml(match?.[2].toLowerCase() ?? "", bytes);
  const json = generateJSON(html, editorExtensions) as JSONContent;
  return {
    title: match?.[1].trim() || "Imported document",
    content: validateContent(json),
    warnings: findLosses(html),
  };
}
