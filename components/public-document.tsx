"use client";

import { EditorContent, useEditor } from "@tiptap/react";
import Link from "next/link";
import { editorExtensions } from "@/lib/editor-extensions";
import type { PublicDocumentDetail } from "@/lib/types";

type Props = { document: PublicDocumentDetail; signedIn: boolean };

/** What people see when they open a public link to a document that isn't shared with them. */
export function PublicDocument({ document, signedIn }: Props) {
  const editor = useEditor({
    extensions: editorExtensions,
    content: document.content,
    editable: false,
    immediatelyRender: false, // the page is server-rendered first
    editorProps: { attributes: { "aria-label": "Document content", class: "page" } },
  });

  return (
    <>
      <header className="topbar editor-bar">
        <div className="document-heading">
          <h1 className="title">{document.title}</h1>
          <div className="document-meta">
            <span className="badge">View only</span>
            <span className="owner">Owned by {document.ownerName}</span>
          </div>
        </div>
        <Link className="button" href={signedIn ? "/" : "/login"}>
          {signedIn ? "Your documents" : "Sign in"}
        </Link>
      </header>
      <main className="canvas">
        <EditorContent editor={editor} />
      </main>
    </>
  );
}
