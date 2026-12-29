"use client";

import { EditorContent, useEditor } from "@tiptap/react";
import { useEffect, useState } from "react";
import { api, messageOf } from "@/lib/client";
import { editorExtensions } from "@/lib/editor-extensions";
import type { VersionDetail, VersionPage, VersionSummary } from "@/lib/types";
import { Modal } from "./modal";

type Props = {
  documentId: string;
  /** Rejects with a message fit to display. */
  onRestore: (version: number) => Promise<void>;
  onClose: () => void;
};

const formatDate = (at: string) =>
  new Date(at).toLocaleString(undefined, {
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  });

function describe({ version, restoredFromSavedAt }: VersionSummary, isCurrent: boolean) {
  const notes = [
    isCurrent && "Current version",
    version === 1 && "Original",
    restoredFromSavedAt && `Restored from ${formatDate(restoredFromSavedAt)}`,
  ];
  return notes.filter(Boolean).join(" · ");
}

export function HistoryDialog({ documentId, onRestore, onClose }: Props) {
  const path = `/documents/${documentId}/versions`;
  const [versions, setVersions] = useState<VersionSummary[] | null>(null);
  const [nextBefore, setNextBefore] = useState<number | null>(null);
  const [selected, setSelected] = useState<number | null>(null);
  const [preview, setPreview] = useState<VersionDetail | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    api<VersionPage>(path).then(
      (page) => {
        if (!active) return;
        setVersions(page.versions);
        setNextBefore(page.nextBefore);
        setSelected(page.versions[0]?.version ?? null);
      },
      (cause) => active && setError(messageOf(cause)),
    );
    return () => {
      active = false;
    };
  }, [path]);

  useEffect(() => {
    if (selected === null) return;
    let active = true; // ignore a slow answer for a version no longer selected
    setPreview(null);
    setError("");
    api<VersionDetail>(`${path}/${selected}`).then(
      (version) => active && setPreview(version),
      (cause) => active && setError(messageOf(cause)),
    );
    return () => {
      active = false;
    };
  }, [path, selected]);

  async function loadMore() {
    setBusy(true);
    setError("");
    try {
      const page = await api<VersionPage>(`${path}?before=${nextBefore}`);
      setVersions((current) => [...(current ?? []), ...page.versions]);
      setNextBefore(page.nextBefore);
    } catch (cause) {
      setError(messageOf(cause));
    } finally {
      setBusy(false);
    }
  }

  async function restore() {
    if (!preview) return;
    setBusy(true);
    setError("");
    try {
      await onRestore(preview.version);
      onClose();
    } catch (cause) {
      setError(messageOf(cause));
      setBusy(false);
    }
  }

  const current = versions?.[0]?.version;

  return (
    <Modal title="Version history" onClose={onClose} wide>
      {error && <p className="error" role="alert">{error}</p>}
      {!versions && !error && <p className="muted">Loading…</p>}
      {versions && (
        <div className="history">
          <div className="history-list">
            <ul>
              {versions.map((version) => {
                const note = describe(version, version.version === current);
                return (
                  <li key={version.version}>
                    <button
                      aria-pressed={version.version === selected}
                      disabled={busy}
                      onClick={() => setSelected(version.version)}
                    >
                      <strong>{formatDate(version.savedAt)}</strong>
                      <span className="muted">{version.savedByName}</span>
                      {note && <span className="muted">{note}</span>}
                    </button>
                  </li>
                );
              })}
            </ul>
            {nextBefore !== null && (
              <button className="button" disabled={busy} onClick={loadMore}>
                Show older
              </button>
            )}
          </div>
          <div className="history-preview" tabIndex={0} role="region" aria-label="Preview">
            {preview ? (
              <VersionPreview key={preview.version} version={preview} />
            ) : (
              !error && <p className="muted">Loading…</p>
            )}
          </div>
        </div>
      )}
      <div className="modal-actions">
        <button className="button" onClick={onClose}>
          Close
        </button>
        <button
          className="button primary"
          disabled={busy || !preview || preview.version === current}
          onClick={restore}
        >
          Restore this version
        </button>
      </div>
    </Modal>
  );
}

function VersionPreview({ version }: { version: VersionDetail }) {
  const editor = useEditor({
    extensions: editorExtensions,
    content: version.content,
    editable: false,
    immediatelyRender: false,
    editorProps: { attributes: { "aria-label": "Version content", class: "page" } },
  });
  return (
    <>
      <h3>{version.title}</h3>
      <EditorContent editor={editor} />
    </>
  );
}
