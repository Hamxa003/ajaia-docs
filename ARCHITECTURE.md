# Architecture note

## Shape

One Next.js app in TypeScript, backed by Postgres.

- `components/`: sign-in forms, dashboard, editor, share and history dialogs, and the live editing hook
  (`use-live-document.ts`)
- `app/api/`: thin routes that authenticate, validate input and call a service
- `lib/documents.ts`: all document SQL and every access rule
- `lib/merge.ts`: merges people's edits with Yjs; `lib/ydoc.ts` is the part shared with the browser
- `lib/accounts.ts`: registration and sign-in; `lib/password.ts` hashes passwords with scrypt
- `lib/session-token.ts`: signed session cookie, valid for seven days
- `lib/import.ts`: file to HTML to editor JSON
- `lib/editor-extensions.ts`: the document format, shared by browser, server and import
- `lib/db.ts`: hosted Postgres when `DATABASE_URL` is set, embedded Postgres otherwise

Four tables: `users`, `documents`, `document_shares` and `document_versions`.

How an edit travels:

```
Browser A  types -> Yjs edit, queued
   |  POST /api/documents/:id/sync   (0.4 s after typing starts)
Server     check role -> lock row -> merge -> validate -> save document and history
   |  the reply carries the edits A is missing
Browser B  asks every 1 s while anyone is typing, every 3 s when idle -> receives A's edit
```

## What I prioritised

**Not losing work.** Each open document is a Yjs document. The browser sends its edits, not the whole
text, to `POST /api/documents/:id/sync` and gets everyone else's back. The server merges them into
`documents.ydoc` while holding a lock on the row, and writes the plain `title` and `content` from the
result. Nothing is refused for being based on an older version. Edits stay queued in the browser until
the server confirms them, network and server errors retry, and sending an edit twice is harmless.

Yjs alone still loses text in one case. The editor changes a paragraph into a heading or list, or joins
two, by deleting the block and inserting a copy, which also drops what someone else was typing in it.
`lib/merge.ts` finds text that was deleted without anyone asking for it and puts it back, in the copy if
it recognises one, otherwise as a paragraph in the same place. For that, the stored state keeps deleted
text; it is stripped from everything sent to a browser.

**Going back.** Every save also updates the version history, in the same transaction. Saves within
five minutes share an entry if they are by one person or by people editing together, because live editing
would otherwise create hundreds. The entry names everyone involved. The original, restored versions and
the text before a large removal always keep their own entry. Restoring writes a new version
rather than rewinding, so it can itself be undone. Viewers and public visitors cannot see history,
since it can hold text that was removed on purpose.

**Access rules in one place.** Routes never check roles. Each service function does, so a new route
cannot forget to. People without access get a 404, which does not reveal that a document exists.
Documents are private unless the owner makes them public. Public visitors go through one separate
read-only function that returns the title, content and owner's name, never the list of collaborators.

**One document format.** Content is stored as editor JSON and checked on the server against the same
schema the editor uses. Unknown nodes and `javascript:` links are rejected, and no stored HTML is
ever rendered.

**A cheap setup for reviewers.** Embedded Postgres means `npm install` and `npm run dev` are enough,
while tests and production still use the same SQL.

## Tradeoffs

| Choice | Cost |
|---|---|
| Own email and password sign-in | No email verification, password reset or rate limiting yet |
| Yjs over short requests instead of WebSockets | Works on Vercel with only Postgres, but changes take about a second and each open tab asks every 1 to 3 seconds |
| Stored Yjs state keeps deleted text | It grows with editing; very old, busy documents would need trimming |
| Schema created at startup | Fine for one version; needs real migrations after that |
| Full copy of the document per history entry, never trimmed | Storage grows with editing; large busy documents would need a limit |
| Import creates a new document only | No merging into an existing draft |

## Next 2-4 hours

1. Rate limiting for sign-in, then email verification and password reset
2. An end-to-end browser test of the share and live editing flows
3. Presence and live cursors ("Omar is editing")
