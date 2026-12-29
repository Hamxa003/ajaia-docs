"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { api, messageOf } from "@/lib/client";
import { IMPORT_EXTENSIONS, MAX_IMPORT_BYTES } from "@/lib/import-limits";
import type { DocumentSummary, User } from "@/lib/types";
import { Avatar } from "./avatar";
import { TrashIcon } from "./icons";
import { Modal } from "./modal";

export function Dashboard({ user, documents }: { user: User; documents: DocumentSummary[] }) {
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

  const owned = documents.filter((document) => document.role === "owner");
  const shared = documents.filter((document) => document.role !== "owner");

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

        <section aria-labelledby="owned">
          <SectionHeader id="owned" title="Your documents" count={owned.length} />
          {owned.length === 0 ? (
            <p className="empty">Nothing here yet. Create a document or import a file.</p>
          ) : (
            <ul className="documents">
              <ColumnLabels access="Access" />
              {owned.map((document) => (
                <li key={document.id}>
                  <Link href={`/documents/${document.id}`}>
                    <strong>{document.title}</strong>
                    <span className="muted">
                      {document.shareCount === 0
                        ? !document.isPublic && "Only you"
                        : `Shared with ${document.shareCount} ${document.shareCount === 1 ? "person" : "people"}`}
                      {document.isPublic && (
                        <>
                          {" "}
                          <span className="badge">Public link</span>
                        </>
                      )}
                    </span>
                    <Updated at={document.updatedAt} />
                  </Link>
                  <button
                    className="icon-button delete"
                    title="Delete"
                    aria-label={`Delete ${document.title}`}
                    onClick={() => setDeleting(document)}
                  >
                    <TrashIcon />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section aria-labelledby="shared">
          <SectionHeader id="shared" title="Shared with you" count={shared.length} />
          {shared.length === 0 ? (
            <p className="empty">When someone shares a document with you, it shows up here.</p>
          ) : (
            <ul className="documents shared">
              <ColumnLabels access="Shared by" />
              {shared.map((document) => (
                <li key={document.id}>
                  <Link href={`/documents/${document.id}`}>
                    <strong>{document.title}</strong>
                    <span className="muted">
                      From {document.ownerName}{" "}
                      <span className="badge">
                        {document.role === "editor" ? "Can edit" : "Can view"}
                      </span>
                    </span>
                    <Updated at={document.updatedAt} />
                  </Link>
                </li>
              ))}
            </ul>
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
function ColumnLabels({ access }: { access: string }) {
  return (
    <li className="column-labels" aria-hidden="true">
      <span>Name</span>
      <span>{access}</span>
      <span>Last edited</span>
    </li>
  );
}

/** Rendered in the browser only, because the server doesn't know the reader's time zone. */
function Updated({ at }: { at: string }) {
  const [label, setLabel] = useState("");
  useEffect(() => {
    setLabel(
      new Date(at).toLocaleString(undefined, {
        day: "numeric",
        month: "short",
        hour: "numeric",
        minute: "2-digit",
      }),
    );
  }, [at]);
  return <time dateTime={at}>{label}</time>;
}
