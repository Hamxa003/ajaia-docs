# Architecture note

## Shape

One Next.js app in TypeScript, backed by Postgres.

- `components/`: dashboard, editor, share dialog, and the autosave hook
- `app/api/`: thin routes that authenticate, validate input and call a service
- `lib/documents.ts`: all document SQL and every access rule
- `lib/accounts.ts`: registration and sign-in; `lib/password.ts` hashes passwords with scrypt
- `lib/import.ts`: file to HTML to editor JSON
- `lib/editor-extensions.ts`: the document format, shared by browser, server and import
- `lib/db.ts`: hosted Postgres when `DATABASE_URL` is set, embedded Postgres otherwise

Four tables: `users`, `documents`, `document_shares` and `document_versions`.

## What I prioritised

**Not losing work.** Every save carries the version it was based on, and the check is part of the
`UPDATE` statement. Two people saving at once cannot both win: the second gets a 409 and chooses
"Load their version" or "Replace with mine". Network and server errors retry automatically.

**Going back.** Every save also updates the version history, in the same transaction. One person's saves
within five minutes share an entry, because autosave would otherwise create hundreds. The original,
restored versions and other people's work always keep their own entry. Restoring writes a new version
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
| Version check instead of real-time merging | People typing at the same time will see conflicts |
| Own email and password sign-in | No email verification, password reset or rate limiting yet |
| Polling every 15 seconds | Not live, and one small query per open tab |
| Schema created at startup | Fine for one version; needs real migrations after that |
| Full copy of the document per history entry, never trimmed | Storage grows with editing; large busy documents would need a limit |
| Import creates a new document only | No merging into an existing draft |

## Next 2-4 hours

1. Rate limiting for sign-in, then email verification and password reset
2. An end-to-end browser test of the share and conflict flows
3. Presence ("Omar is editing"), then Yjs if simultaneous editing proves common
