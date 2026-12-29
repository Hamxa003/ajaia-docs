"use client";

import { useEffect, useState, type FormEvent } from "react";
import { api, messageOf } from "@/lib/client";
import type { Collaborator, ShareRole, User } from "@/lib/types";
import { Avatar } from "./avatar";
import { Modal } from "./modal";

type Props = {
  documentId: string;
  isOwner: boolean;
  user: User;
  people: User[];
  onClose: () => void;
};

export function ShareDialog({ documentId, isOwner, user, people, onClose }: Props) {
  const path = `/documents/${documentId}/shares`;
  const [list, setList] = useState<Collaborator[] | null>(null);
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<ShareRole>("editor");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    api<Collaborator[]>(path).then(setList, (cause) => setError(messageOf(cause)));
  }, [path]);

  async function change(request: Promise<Collaborator[]>) {
    setBusy(true);
    setError("");
    try {
      setList(await request);
      return true;
    } catch (cause) {
      setError(messageOf(cause));
      return false;
    } finally {
      setBusy(false);
    }
  }

  const grant = (target: string, targetRole: ShareRole) =>
    change(api<Collaborator[]>(path, "POST", { email: target, role: targetRole }));

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (await grant(email, role)) setEmail("");
  }

  const suggestions = people.filter((person) => !list?.some((entry) => entry.id === person.id));

  return (
    <Modal title={isOwner ? "Share document" : "People with access"} onClose={onClose}>
      {isOwner && (
        <form className="share-form" onSubmit={submit}>
          <input
            type="email"
            required
            aria-label="Email address"
            placeholder="Email address"
            list="people"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
          <datalist id="people">
            {suggestions.map((person) => (
              <option key={person.id} value={person.email}>
                {person.name}
              </option>
            ))}
          </datalist>
          <select
            aria-label="Access level"
            value={role}
            onChange={(event) => setRole(event.target.value as ShareRole)}
          >
            <option value="editor">Can edit</option>
            <option value="viewer">Can view</option>
          </select>
          <button className="button primary" disabled={busy}>
            Share
          </button>
        </form>
      )}
      {isOwner && suggestions.length > 0 && (
        <p className="muted">Demo accounts: {suggestions.map((p) => p.email).join(", ")}</p>
      )}
      {error && <p className="error" role="alert">{error}</p>}
      {!list && !error && <p className="muted">Loading…</p>}
      <ul className="people">
        {list?.map((person) => (
          <li key={person.id}>
            <Avatar name={person.name} />
            <span className="person">
              <strong>
                {person.name}
                {person.id === user.id && " (you)"}
              </strong>
              <span className="muted">{person.email}</span>
            </span>
            {person.role === "owner" || !isOwner ? (
              <span className="muted">
                {{ owner: "Owner", editor: "Can edit", viewer: "Can view" }[person.role]}
              </span>
            ) : (
              <>
                <select
                  aria-label={`Access for ${person.name}`}
                  value={person.role}
                  disabled={busy}
                  onChange={(event) => grant(person.email, event.target.value as ShareRole)}
                >
                  <option value="editor">Can edit</option>
                  <option value="viewer">Can view</option>
                </select>
                <button
                  className="button quiet"
                  aria-label={`Remove ${person.name}`}
                  disabled={busy}
                  onClick={() => change(api<Collaborator[]>(`${path}/${person.id}`, "DELETE"))}
                >
                  Remove
                </button>
              </>
            )}
          </li>
        ))}
      </ul>
      <div className="modal-actions">
        <button className="button" onClick={onClose}>
          Done
        </button>
      </div>
    </Modal>
  );
}
