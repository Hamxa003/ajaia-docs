import { Document, HeadingLevel, Packer, Paragraph, TextRun } from "docx";
import { describe, expect, it } from "vitest";
import { validateContent } from "@/lib/content";
import { importFile } from "@/lib/import";
import { MAX_IMPORT_BYTES } from "@/lib/import-limits";
import { createToken, readToken, SESSION_SECONDS } from "@/lib/session-token";

const linkTo = (href: string) => ({
  type: "doc",
  content: [
    {
      type: "paragraph",
      content: [{ type: "text", text: "x", marks: [{ type: "link", attrs: { href } }] }],
    },
  ],
});

describe("content validation", () => {
  it("accepts safe links and rejects script links", () => {
    expect(() => validateContent(linkTo("https://example.com"))).not.toThrow();
    expect(() => validateContent(linkTo("javascript:alert(1)"))).toThrow(/not valid/);
  });

  it.each([null, "text", {}, { type: "paragraph" }, { type: "doc", content: [{ type: "iframe" }] }])(
    "rejects %j",
    (input) => expect(() => validateContent(input)).toThrow(/not valid/),
  );
});

describe("file import", () => {
  it("keeps Markdown structure and drops unsafe markup", async () => {
    const source = [
      "# Plan",
      "**bold** and *italic* [bad](javascript:alert(1))",
      "- one\n- two",
      "1. first",
      "<script>alert(1)</script>",
      "![pic](a.png)",
    ].join("\n\n");
    const result = await importFile("Q1 plan.md", Buffer.from(source));
    const json = JSON.stringify(result.content);
    expect(result.title).toBe("Q1 plan");
    expect(result.content.content?.[0]).toMatchObject({ type: "heading", attrs: { level: 1 } });
    for (const type of ["bold", "italic", "bulletList", "orderedList"]) {
      expect(json).toContain(`"type":"${type}"`);
    }
    expect(json).not.toMatch(/javascript:|alert\(1\)<|"image"/);
    expect(result.warnings).toEqual(["Images were left out."]);
  });

  it("treats text files literally", async () => {
    const result = await importFile("a.txt", Buffer.from("<b>not bold</b>\nline two\n\nnext"));
    expect(result.content.content).toHaveLength(2);
    expect(result.content.content?.[0].content).toEqual([
      { type: "text", text: "<b>not bold</b>" },
      { type: "hardBreak" },
      { type: "text", text: "line two" },
    ]);
  });

  it("keeps headings, bold and underline from Word files", async () => {
    const file = new Document({
      sections: [
        {
          children: [
            new Paragraph({ text: "Title", heading: HeadingLevel.HEADING_1 }),
            new Paragraph({
              children: [
                new TextRun({ text: "strong", bold: true }),
                new TextRun({ text: "under", underline: {} }),
              ],
            }),
          ],
        },
      ],
    });
    const { content } = await importFile("Report.docx", await Packer.toBuffer(file));
    expect(content.content?.[0].type).toBe("heading");
    expect(content.content?.[1].content?.map((node) => node.marks?.[0].type)).toEqual([
      "bold",
      "underline",
    ]);
  });

  it("explains why a file was refused", async () => {
    const text = Buffer.from("x");
    await expect(importFile("a.pdf", text)).rejects.toMatchObject({ status: 415 });
    await expect(importFile("a.docx", text)).rejects.toMatchObject({ status: 400 });
    await expect(importFile("a.txt", Buffer.from([0xff, 0xfe, 0]))).rejects.toMatchObject({ status: 400 });
    await expect(importFile("a.txt", Buffer.alloc(0))).rejects.toMatchObject({ status: 400 });
    await expect(importFile("a.txt", Buffer.alloc(MAX_IMPORT_BYTES + 1))).rejects.toMatchObject({ status: 413 });
  });
});

describe("session token", () => {
  it("accepts its own token and rejects altered or expired ones", () => {
    const token = createToken("maya");
    expect(readToken(token)).toBe("maya");
    expect(readToken(token.replace("maya", "omar"))).toBeNull();
    expect(readToken(token, Date.now() + SESSION_SECONDS * 1000 + 1)).toBeNull();
    expect(readToken(undefined)).toBeNull();
  });
});
