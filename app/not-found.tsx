import Link from "next/link";

export default function NotFound() {
  return (
    <main className="login">
      <h1>Document not found</h1>
      <p className="muted">
        It may have been deleted, or the owner hasn&apos;t shared it with this account.
      </p>
      <Link className="button primary" href="/">
        Go to your documents
      </Link>
    </main>
  );
}
