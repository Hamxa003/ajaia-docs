"use client";

import Collaboration from "@tiptap/extension-collaboration";
import Placeholder from "@tiptap/extension-placeholder";
import { EditorContent, useEditor } from "@tiptap/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { api } from "@/lib/client";
import { liveEditorExtensions } from "@/lib/editor-extensions";
import type { LiveDocument, User } from "@/lib/types";
import { contentOf, titleOf } from "@/lib/ydoc";
import { Avatar } from "./avatar";
import { HistoryDialog } from "./history-dialog";
import { BackIcon, HistoryIcon } from "./icons";
import { ShareDialog } from "./share-dialog";
import { TitleInput } from "./title-input";
import { Toolbar } from "./toolbar";
import { useLiveDocument, type SaveStatus } from "./use-live-document";
import { useSteadyCursor } from "./use-steady-cursor";

const STATUS_TEXT: Record<SaveStatus, string> = {
  saved: "Saved",
  unsaved: "Unsaved changes",
  saving: "Saving…",
  retrying: "Not saved. Retrying…",
  blocked: "Not saved",
};

type Props = { document: LiveDocument; user: User };

export function DocumentEditor({ document: initial, user }: Props) {
  const router = useRouter();
  const [sharing, setSharing] = useState(false);
  const [showingHistory, setShowingHistory] = useState(false);
  const [actionError, setActionError] = useState("");
  const { doc, status, error, access, setAccess, sync, flush, isDirty } = useLiveDocument(initial);
  const { role, isPublic } = access;
  const canEdit = role !== "viewer";

  const editor = useEditor({
    extensions: [
      ...liveEditorExtensions,
      Collaboration.configure({ fragment: contentOf(doc) }),
      Placeholder.configure({ placeholder: "Start writing…" }),
    ],
    editable: canEdit,
    immediatelyRender: false, // the page is server-rendered first
    editorProps: { attributes: { "aria-label": "Document content", class: "page" } },
  });

  useSteadyCursor(editor, doc);

  useEffect(() => {
    editor?.setEditable(canEdit, false);
  }, [editor, canEdit]);

  async function openHistory() {
    await flush(); // so that the list includes what was just typed
    setShowingHistory(true);
  }

  async function restore(target: number) {
    await flush();
    if (isDirty()) {
      throw new Error("Your latest changes aren't saved yet. Close this and save them first.");
    }
    await api(`/documents/${initial.id}/versions/${target}/restore`, "POST");
    // The restored text arrives like anyone else's edit. Twice, because the first call may join a
    // request that was already under way.
    await sync();
    await sync();
  }

  return (
    <>
      <header className="topbar editor-bar">
        <Link
          href="/"
          className="icon-button back"
          title="Back to documents"
          aria-label="Back to documents"
          onClick={async (event) => {
            if (!isDirty() || event.metaKey || event.ctrlKey) return;
            event.preventDefault();
            await flush();
            if (!isDirty()) router.push("/");
            else setActionError("Your latest changes aren't saved yet, so this page stayed open.");
          }}
        >
          <BackIcon />
        </Link>
        <div className="document-heading">
          <TitleInput
            text={titleOf(doc)}
            readOnly={!canEdit}
            onEnter={() => editor?.commands.focus("start")}
          />
          <div className="document-meta">
            {canEdit ? (
              <span className={`status ${status}`} role="status">
                {STATUS_TEXT[status]}
              </span>
            ) : (
              <span className="badge">View only</span>
            )}
            {isPublic && <span className="badge">Public link</span>}
            {role !== "owner" && <span className="owner">Owned by {initial.ownerName}</span>}
          </div>
        </div>
        {canEdit && (
          <button
            className="icon-button"
            title="Version history"
            aria-label="Version history"
            onClick={openHistory}
          >
            <HistoryIcon />
          </button>
        )}
        <button
          className={role === "owner" ? "button primary" : "button"}
          onClick={() => setSharing(true)}
        >
          {role === "owner" ? "Share" : "People"}
        </button>
        <span className="signed-in" title={`Signed in as ${user.name}`}>
          <Avatar name={user.name} />
        </span>
      </header>

      {status === "blocked" && (
        <div className="banner" role="alert">
          {error} Your latest changes aren&apos;t saved. Copy them before you leave.
        </div>
      )}
      {actionError && <div className="banner" role="alert">{actionError}</div>}

      {canEdit && editor && <Toolbar editor={editor} />}
      <main className="canvas">
        <EditorContent editor={editor} />
      </main>

      {showingHistory && (
        <HistoryDialog
          documentId={initial.id}
          onRestore={restore}
          onClose={() => setShowingHistory(false)}
        />
      )}
      {sharing && (
        <ShareDialog
          documentId={initial.id}
          isOwner={role === "owner"}
          isPublic={isPublic}
          onVisibilityChange={(isPublic) => setAccess((now) => ({ ...now, isPublic }))}
          user={user}
          onClose={() => setSharing(false)}
        />
      )}
    </>
  );
}
