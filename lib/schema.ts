import type { JSONContent } from "@tiptap/core";
import type { Query } from "./db";
import { hashPassword } from "./password";

export const SCHEMA_SQL = [
  `CREATE TABLE IF NOT EXISTS users (
     id    text PRIMARY KEY,
     name  text NOT NULL,
     email text NOT NULL UNIQUE
   )`,
  // Added after the first release. Someone without a password cannot sign in.
  `ALTER TABLE users ADD COLUMN IF NOT EXISTS password_hash text`,
  `CREATE TABLE IF NOT EXISTS documents (
     id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
     owner_id   text NOT NULL REFERENCES users(id),
     title      text NOT NULL,
     content    jsonb NOT NULL,
     version    integer NOT NULL DEFAULT 1,
     updated_by text NOT NULL REFERENCES users(id),
     created_at timestamptz NOT NULL DEFAULT now(),
     updated_at timestamptz NOT NULL DEFAULT now()
   )`,
  // Added after the first release, so existing databases need it too. Private unless changed.
  `ALTER TABLE documents ADD COLUMN IF NOT EXISTS is_public boolean NOT NULL DEFAULT false`,
  // Added with live editing: the Yjs state that `title` and `content` are read from. Null until the
  // document is first opened.
  `ALTER TABLE documents ADD COLUMN IF NOT EXISTS ydoc bytea`,
  `CREATE TABLE IF NOT EXISTS document_shares (
     document_id uuid NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
     user_id     text NOT NULL REFERENCES users(id),
     role        text NOT NULL CHECK (role IN ('viewer', 'editor')),
     created_at  timestamptz NOT NULL DEFAULT now(),
     PRIMARY KEY (document_id, user_id)
   )`,
  // Earlier states of each document. The newest row always matches the document itself.
  `CREATE TABLE IF NOT EXISTS document_versions (
     document_id   uuid NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
     version       integer NOT NULL,
     title         text NOT NULL,
     content       jsonb NOT NULL,
     saved_by      text NOT NULL REFERENCES users(id),
     started_at    timestamptz NOT NULL DEFAULT now(),
     saved_at      timestamptz NOT NULL DEFAULT now(),
     restored_from integer,
     PRIMARY KEY (document_id, version)
   )`,
  // Added with live editing: who else edited during this entry, besides saved_by.
  `ALTER TABLE document_versions ADD COLUMN IF NOT EXISTS co_editors text[] NOT NULL DEFAULT '{}'`,
  `CREATE INDEX IF NOT EXISTS documents_owner_idx ON documents (owner_id)`,
  `CREATE INDEX IF NOT EXISTS users_name_idx ON users (name, id)`,
  `CREATE INDEX IF NOT EXISTS document_shares_user_idx ON document_shares (user_id)`,
];

/** Gives documents saved before version history existed their current state as a first entry. */
export const BACKFILL_VERSIONS_SQL = `
  INSERT INTO document_versions
         (document_id, version, title, content, saved_by, started_at, saved_at)
  SELECT d.id, d.version, d.title, d.content, d.updated_by, d.updated_at, d.updated_at
    FROM documents d
   WHERE NOT EXISTS (
     SELECT 1 FROM document_versions v WHERE v.document_id = d.id AND v.version = d.version)
  ON CONFLICT DO NOTHING`;

/** Public on purpose, and listed in the README: the demo accounts are for trying the app. */
export const DEMO_PASSWORD = "ajaia-demo-2026";

const USERS = [
  ["maya", "Maya Chen", "maya@example.com"],
  ["omar", "Omar Haddad", "omar@example.com"],
  ["priya", "Priya Nair", "priya@example.com"],
];
export const DEMO_USER_IDS = USERS.map(([id]) => id);

const text = (value: string, ...marks: string[]): JSONContent => ({
  type: "text",
  text: value,
  ...(marks.length ? { marks: marks.map((type) => ({ type })) } : {}),
});
const paragraph = (...content: JSONContent[]): JSONContent => ({ type: "paragraph", content });
const heading = (value: string): JSONContent => ({
  type: "heading",
  attrs: { level: 2 },
  content: [text(value)],
});
const bullets = (...items: string[]): JSONContent => ({
  type: "bulletList",
  content: items.map((item) => ({ type: "listItem", content: [paragraph(text(item))] })),
});

const LAUNCH_PLAN: JSONContent = {
  type: "doc",
  content: [
    paragraph(
      text("Owned by Maya. "),
      text("Omar can edit", "bold"),
      text(" and "),
      text("Priya can only view", "italic"),
      text("."),
    ),
    heading("Before launch"),
    bullets("Agree on the pilot team", "Write the help page", "Test import with real files"),
    heading("Open questions"),
    paragraph(text("Who signs off on the final copy?")),
  ],
};

/** Adds the demo accounts and one shared document, on an empty database only. */
export async function seed(query: Query) {
  const [{ count }] = await query<{ count: number }>("SELECT count(*)::int AS count FROM users");
  if (count > 0) return;
  for (const user of USERS) {
    await query("INSERT INTO users (id, name, email) VALUES ($1, $2, $3)", user);
  }
  const [doc] = await query<{ id: string }>(
    `INSERT INTO documents (owner_id, title, content, updated_by)
     VALUES ('maya', 'Pilot launch plan', $1::jsonb, 'maya') RETURNING id`,
    [JSON.stringify(LAUNCH_PLAN)],
  );
  await query(
    `INSERT INTO document_shares (document_id, user_id, role)
     VALUES ($1, 'omar', 'editor'), ($1, 'priya', 'viewer')`,
    [doc.id],
  );
}

/** Demo accounts used to have no password. Gives one to any that still lack it. */
export async function setDemoPasswords(query: Query) {
  const users = await query<{ id: string }>(
    "SELECT id FROM users WHERE password_hash IS NULL AND id = ANY($1::text[])",
    [DEMO_USER_IDS],
  );
  for (const { id } of users) {
    await query("UPDATE users SET password_hash = $2 WHERE id = $1", [
      id,
      await hashPassword(DEMO_PASSWORD),
    ]);
  }
}
