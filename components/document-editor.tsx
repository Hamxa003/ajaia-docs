"use client";

import Placeholder from "@tiptap/extension-placeholder";
import { EditorContent, useEditor } from "@tiptap/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { api, messageOf } from "@/lib/client";
import { editorExtensions } from "@/lib/editor-extensions";
import type { DocumentDetail, User } from "@/lib/types";
import { Avatar } from "./avatar";
import { HistoryDialog } from "./history-dialog";
import { BackIcon, HistoryIcon } from "./icons";
import { ShareDialog } from "./share-dialog";
import { Toolbar } from "./toolbar";
import { useAutosave, type SaveStatus } from "./use-autosave";

const REFRESH_INTERVAL = 15_000;

const STATUS_TEXT: Record<SaveStatus, string> = {
  saved: "Saved",
  unsaved: "Unsaved changes",
  saving: "Saving…",
  retrying: "Not saved. Retrying…",
  conflict: "Not saved",
  blocked: "Not saved",
};

type Props = { document: DocumentDetail; user: User };

export function DocumentEditor({ document: initial, user }: Props) {
  const router = useRouter();
  const [role, setRole] = useState(initial.role);
  const [isPublic, setIsPublic] = useState(initial.isPublic);
  const [title, setTitle] = useState(initial.title);
  const savedTitle = useRef(initial.title);
  const [sharing, setSharing] = useState(false);
  const [showingHistory, setShowingHistory] = useState(false);
  const [actionError, setActionError] = useState("");
  const { status, error, version, queue, flush, resume, isDirty } = useAutosave(
    initial.id,
    initial.version,
  );
  const canEdit = role !== "viewer";

  const editor = useEditor({
    extensions: [...editorExtensions, Placeholder.configure({ placeholder: "Start writing…" })],
    content: initial.content,
    editable: canEdit,
    immediatelyRender: false, // the page is server-rendered first
    editorProps: { attributes: { "aria-label": "Document content", class: "page" } },
    onUpdate: ({ editor }) => queue({ content: editor.getJSON() }),
  });

  useEffect(() => {
    editor?.setEditable(canEdit, false);
  }, [editor, canEdit]);

  const show = useCallback(
    (latest: DocumentDetail) => {
      setRole(latest.role);
      setTitle(latest.title);
      savedTitle.current = latest.title;
      if (!editor) return;
      const { from, to } = editor.state.selection;
      editor.commands.setContent(latest.content, { emitUpdate: false });
      const end = editor.state.doc.content.size;
      editor.commands.setTextSelection({ from: Math.min(from, end), to: Math.min(to, end) });
    },
    [editor],
  );

  // Pick up other people's saves, but never while there is unsaved work here.
  useEffect(() => {
    if (!editor) return;
    let active = true;
    const refresh = async () => {
      if (document.visibilityState !== "visible" || isDirty()) return;
      try {
        const latest = await api<DocumentDetail>(`/documents/${initial.id}`);
        if (!active || isDirty()) return;
        setRole(latest.role);
        setIsPublic(latest.isPublic);
        if (latest.version > version.current) {
          show(latest);
          void resume(latest.version, false);
        }
      } catch {
        // A failed background check is harmless; saving reports real problems.
      }
    };
    void refresh();
    const interval = setInterval(refresh, REFRESH_INTERVAL);
    window.addEventListener("focus", refresh);
    return () => {
      active = false;
      clearInterval(interval);
      window.removeEventListener("focus", refresh);
    };
  }, [editor, initial.id, isDirty, resume, show, version]);

  async function resolveConflict(keepMine: boolean) {
    setActionError("");
    try {
      const latest = await api<DocumentDetail>(`/documents/${initial.id}`);
      if (!keepMine) show(latest);
      // Send everything on screen, not just the unsaved part, so the result matches it.
      else if (editor) queue({ title: savedTitle.current, content: editor.getJSON() });
      await resume(latest.version, keepMine);
    } catch (cause) {
      setActionError(messageOf(cause));
    }
  }

  async function openHistory() {
    await flush(); // so that the list includes what was just typed
    setShowingHistory(true);
  }

  async function restore(target: number) {
    await flush();
    if (isDirty()) {
      throw new Error("Your latest changes aren't saved yet. Close this and save them first.");
    }
    const latest = await api<DocumentDetail>(
      `/documents/${initial.id}/versions/${target}/restore`,
      "POST",
    );
    show(latest);
    await resume(latest.version, false);
  }

  function changeTitle(value: string) {
    setTitle(value);
    const trimmed = value.trim();
    if (trimmed) {
      savedTitle.current = trimmed;
      queue({ title: trimmed });
    }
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
          <input
            className="title"
            aria-label="Document name"
            value={title}
            maxLength={200}
            readOnly={!canEdit}
            onChange={(event) => changeTitle(event.target.value)}
            onBlur={() => !title.trim() && setTitle(savedTitle.current)}
            onKeyDown={(event) => {
              if (event.key === "Enter") editor?.commands.focus("start");
            }}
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

      {status === "conflict" && (
        <div className="banner" role="alert">
          <span>{error} Choose which version to keep.</span>
          <button className="button" onClick={() => resolveConflict(false)}>
            Load their version
          </button>
          <button className="button" onClick={() => resolveConflict(true)}>
            Replace with mine
          </button>
        </div>
      )}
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
          onVisibilityChange={setIsPublic}
          user={user}
          onClose={() => setSharing(false)}
        />
      )}
    </>
  );
}
