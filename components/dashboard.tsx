"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { api, messageOf } from "@/lib/client";
import { IMPORT_EXTENSIONS, MAX_IMPORT_BYTES } from "@/lib/import-limits";
import { PAGE_SIZES } from "@/lib/page-sizes";
import type { DocumentPage, DocumentSummary, User } from "@/lib/types";
import { Avatar } from "./avatar";
import { TrashIcon } from "./icons";
import { Modal } from "./modal";

export function Dashboard({ user, list }: { user: User; list: DocumentPage }) {
  const router = useRouter();
  const fileInput = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState<"create" | "import" | null>(null);
  const [error, setError] = useState("");
  const [imported, setImported] = useState<{ id: string; warnings: string[] } | null>(null);
  const [deleting, setDeleting] = useState<DocumentSummary | null>(null);

  // The Back button can restore an old copy of this list.
  useEffect(() => router.refresh(), [router]);

  async function run(kind: "create" | "import", action: () => Promise<void>) {
    setBusy(kind);
    setError("");
    try {
      await action();
    } catch (cause) {
      setError(messageOf(cause));
      setBusy(null);
    }
  }

  const create = () =>
    run("create", async () => {
      const { id } = await api<{ id: string }>("/documents", "POST");
      router.push(`/documents/${id}`);
    });

  const importFile = (file: File) =>
    run("import", async () => {
      if (!IMPORT_EXTENSIONS.some((extension) => file.name.toLowerCase().endsWith(extension))) {
        throw new Error("Only .txt, .md and .docx files can be imported.");
      }
      if (file.size > MAX_IMPORT_BYTES) throw new Error("Files can be up to 4 MB.");
      const form = new FormData();
      form.set("file", file);
      const result = await api<{ id: string; warnings: string[] }>(
        "/documents/import",
        "POST",
        form,
      );
      if (result.warnings.length) {
        setImported(result);
        setBusy(null);
        router.refresh();
      } else {
        router.push(`/documents/${result.id}`);
      }
    });

  async function signOut() {
    try {
      await api("/session", "DELETE");
      router.push("/login");
      router.refresh();
    } catch (cause) {
      setError(messageOf(cause));
    }
  }

  async function confirmDelete(document: DocumentSummary) {
    setDeleting(null);
    setError("");
    try {
      await api(`/documents/${document.id}`, "DELETE");
      router.refresh();
    } catch (cause) {
      setError(messageOf(cause));
    }
  }

  const { documents, page, pageSize, total } = list;
  const lastPage = Math.max(1, Math.ceil(total / pageSize));
  const goTo = (nextPage: number, size = pageSize) =>
    router.push(`/?page=${nextPage}&pageSize=${size}`);

  return (
    <>
      <header className="topbar">
        <span className="brand">Ajaia Docs</span>
        <span className="spacer" />
        <Avatar name={user.name} />
        <span className="account-name">{user.name}</span>
        <button className="button quiet" onClick={signOut}>
          Switch account
        </button>
      </header>
      <main className="dashboard">
        <div className="actions">
          <button className="button primary" disabled={busy !== null} onClick={create}>
            {busy === "create" ? "Creating…" : "New document"}
          </button>
          <button
            className="button"
            disabled={busy !== null}
            onClick={() => fileInput.current?.click()}
          >
            {busy === "import" ? "Importing…" : "Import a file"}
          </button>
          <span className="muted">.txt, .md or .docx, up to 4 MB. Opens as a new document.</span>
          <input
            ref={fileInput}
            type="file"
            hidden
            aria-label="File to import"
            accept={IMPORT_EXTENSIONS.join(",")}
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = ""; // lets the same file be chosen again
              if (file) importFile(file);
            }}
          />
        </div>
        {error && <p className="error" role="alert">{error}</p>}

        <section aria-labelledby="documents">
          <SectionHeader id="documents" title="Documents" count={total} />
          {total === 0 ? (
            <p className="empty">
              Nothing here yet. Create a document or import a file. Documents that people share with
              you show up here too.
            </p>
          ) : (
            <>
              <ul className="documents">
                <ColumnLabels />
                {documents.map((document) => (
                  <li key={document.id}>
                    <Link href={`/documents/${document.id}`}>
                      <strong>{document.title}</strong>
                      <Access document={document} />
                      <DateCell label="Created" at={document.createdAt} />
                      <DateCell label="Edited" at={document.updatedAt} />
                    </Link>
                    {document.role === "owner" ? (
                      <button
                        className="icon-button delete"
                        title="Delete"
                        aria-label={`Delete ${document.title}`}
                        onClick={() => setDeleting(document)}
                      >
                        <TrashIcon />
                      </button>
                    ) : (
                      <span className="delete-space" />
                    )}
                  </li>
                ))}
              </ul>
              <nav className="pagination" aria-label="Pages">
                <label className="muted">
                  Per page{" "}
                  <select
                    value={pageSize}
                    onChange={(event) => goTo(1, Number(event.target.value))}
                  >
                    {PAGE_SIZES.map((size) => (
                      <option key={size} value={size}>
                        {size}
                      </option>
                    ))}
                  </select>
                </label>
                <span className="spacer" />
                <span className="muted" role="status">
                  {(page - 1) * pageSize + 1}–{Math.min(page * pageSize, total)} of {total}
                </span>
                <button className="button" disabled={page <= 1} onClick={() => goTo(page - 1)}>
                  Previous
                </button>
                <button className="button" disabled={page >= lastPage} onClick={() => goTo(page + 1)}>
                  Next
                </button>
              </nav>
            </>
          )}
        </section>
      </main>

      {deleting && (
        <Modal title={`Delete “${deleting.title}”?`} onClose={() => setDeleting(null)}>
          <p>
            This can&apos;t be undone.
            {deleting.shareCount > 0 && " Everyone it's shared with will lose it too."}
            {deleting.isPublic && " Its public link will stop working."}
          </p>
          <div className="modal-actions">
            <button className="button" onClick={() => setDeleting(null)}>
              Cancel
            </button>
            <button className="button danger" onClick={() => confirmDelete(deleting)}>
              Delete
            </button>
          </div>
        </Modal>
      )}
      {imported && (
        <Modal title="Imported with changes" onClose={() => setImported(null)}>
          <ul>
            {imported.warnings.map((warning) => (
              <li key={warning}>{warning}</li>
            ))}
          </ul>
          <div className="modal-actions">
            <button
              className="button primary"
              onClick={() => router.push(`/documents/${imported.id}`)}
            >
              Open document
            </button>
          </div>
        </Modal>
      )}
    </>
  );
}

function SectionHeader({ id, title, count }: { id: string; title: string; count: number }) {
  return (
    <div className="section-header">
      <h2 id={id}>{title}</h2>
      {count > 0 && <span className="count">{count}</span>}
    </div>
  );
}

/** Visual only: each row already reads as a full sentence to a screen reader. */
function ColumnLabels() {
  return (
    <li className="column-labels" aria-hidden="true">
      <span>Name</span>
      <span>Access</span>
      <span>Created</span>
      <span>Last edited</span>
    </li>
  );
}

function Access({ document }: { document: DocumentSummary }) {
  const { role, shareCount, isPublic, ownerName } = document;
  if (role !== "owner") {
    return (
      <span className="muted">
        From {ownerName}{" "}
        <span className="badge">{role === "editor" ? "Can edit" : "Can view"}</span>
      </span>
    );
  }
  return (
    <span className="muted">
      {shareCount === 0
        ? !isPublic && "Only you"
        : `Shared with ${shareCount} ${shareCount === 1 ? "person" : "people"}`}{" "}
      {isPublic && <span className="badge">Public link</span>}
    </span>
  );
}

/** Rendered in the browser only, because the server doesn't know the reader's time zone. */
function DateCell({ label, at }: { label: string; at: string }) {
  const [text, setText] = useState("");
  useEffect(() => {
    setText(
      new Date(at).toLocaleString(undefined, {
        day: "numeric",
        month: "short",
        hour: "numeric",
        minute: "2-digit",
      }),
    );
  }, [at]);
  return (
    <span className="date">
      <span className="date-label">{label} </span>
      <time dateTime={at}>{text}</time>
    </span>
  );
}
