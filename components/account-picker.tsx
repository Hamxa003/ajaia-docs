"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { api, messageOf } from "@/lib/client";
import type { User } from "@/lib/types";
import { Avatar } from "./avatar";

export function AccountPicker({ users }: { users: User[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function signIn(userId: string) {
    setBusy(true);
    setError("");
    try {
      await api("/session", "POST", { userId });
      router.push("/");
      router.refresh();
    } catch (cause) {
      setError(messageOf(cause));
      setBusy(false);
    }
  }

  return (
    <>
      <ul className="accounts">
        {users.map((user) => (
          <li key={user.id}>
            <button disabled={busy} onClick={() => signIn(user.id)}>
              <Avatar name={user.name} />
              <span>
                <strong>{user.name}</strong>
                <span className="muted">{user.email}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
      {error && <p className="error" role="alert">{error}</p>}
    </>
  );
}
