"use client";

export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <main className="login">
      <h1>This page didn&apos;t load</h1>
      <p className="muted">The server had a problem. Your saved documents are not affected.</p>
      <button className="button primary" onClick={reset}>
        Try again
      </button>
    </main>
  );
}
