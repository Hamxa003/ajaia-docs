"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { api, messageOf } from "@/lib/client";
import { MAX_PASSWORD, MIN_PASSWORD } from "@/lib/password-limits";

export function AuthForm({ mode }: { mode: "login" | "register" }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const registering = mode === "register";

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const input = Object.fromEntries(new FormData(event.currentTarget));
    setError("");
    if (registering && input.password !== input.confirmPassword) {
      return setError("The passwords don't match.");
    }
    setBusy(true);
    try {
      await api(registering ? "/users" : "/session", "POST", input);
      router.replace("/");
      router.refresh();
    } catch (cause) {
      setError(messageOf(cause));
      setBusy(false);
    }
  }

  return (
    // "post" keeps the password out of the address if the form is sent before the script loads.
    <form className="auth-form" method="post" onSubmit={submit}>
      {registering && (
        <label>
          Name
          <input name="name" autoComplete="name" required maxLength={100} />
        </label>
      )}
      <label>
        Email
        <input name="email" type="email" autoComplete="username" required maxLength={254} />
      </label>
      <label>
        Password
        <input
          name="password"
          type="password"
          autoComplete={registering ? "new-password" : "current-password"}
          required
          minLength={registering ? MIN_PASSWORD : undefined}
          maxLength={MAX_PASSWORD}
          aria-describedby={registering ? "password-hint" : undefined}
        />
      </label>
      {registering && (
        <>
          <p id="password-hint" className="muted">At least {MIN_PASSWORD} characters.</p>
          <label>
            Confirm password
            <input
              name="confirmPassword"
              type="password"
              autoComplete="new-password"
              required
              maxLength={MAX_PASSWORD}
            />
          </label>
        </>
      )}
      {error && <p className="error" role="alert">{error}</p>}
      <button className="button primary" disabled={busy}>
        {registering
          ? busy ? "Creating account…" : "Create account"
          : busy ? "Signing in…" : "Sign in"}
      </button>
    </form>
  );
}
