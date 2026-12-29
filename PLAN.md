# Ajaia Docs: plan, progress and decisions

Living file. First version timeboxed to **3 hours** (the brief allows 4-6). Started 2026-12-29.
Phases 8-12 were added after that version was deployed.

Status key: `[ ]` not started, `[~]` in progress, `[x]` done and checked, `[!]` blocked on a person

## Goal

A small document editor where one person can write or import a document, share it with a
teammate as viewer or editor, and trust that nothing is silently lost. Depth goes into
**editing, saving and access control**. Everything else stays thin.

## Phases

| # | Phase | Budget | Status |
|---|-------|--------|--------|
| 0 | Environment check, scope, this plan | 10 min | [x] |
| 1 | Backend: schema, session, documents, sharing, import | 45 min | [x] |
| 2 | Frontend: sign-in, dashboard, editor, share dialog | 50 min | [x] |
| 3 | Automated tests | 20 min | [x] |
| 4 | Browser verification and fixes | 20 min | [x] |
| 5 | Deployment | 15 min | [x] |
| 6 | README, architecture note, AI note, SUBMISSION | 15 min | [x] |
| 7 | Walkthrough video, Drive upload | 15 min | [x] |
| 8 | Public links, private by default | added later | [x] |
| 9 | One paginated document list, paged user picker | added later | [x] |
| 10 | Version history with preview and restore | added later | [x] |
| 11 | Email and password accounts | added later | [x] |
| 12 | Live editing with Yjs | added later | [x] built and tested, [ ] deployed |

### Cut order if time runs short
1. Viewer/editor roles collapse to "shared = can edit"
2. `.docx` import (keep `.txt` and `.md`)
3. Visual polish

Never cut: persistence, server-side access checks, the test for them, deployment.

## Requirement checklist

- [x] Create, rename, edit, save, reopen a document
- [x] Bold, italic, underline, headings, bulleted and numbered lists
- [x] Upload `.txt`, `.md`, `.docx` into a new editable document; limits stated in UI
- [x] Owner, grant access; the list marks each document as yours or shared, and by whom
- [x] Content, formatting and shares survive refresh
- [x] Validation and error handling
- [x] Meaningful automated test
- [x] README, architecture note, AI note, SUBMISSION.md
- [x] Live URL
- [ ] Live editing on the live URL
- [x] Walkthrough video, Drive upload

Beyond the first scope:

- [x] Registration and password sign-in
- [x] Public read-only link
- [x] Version history and restore
- [x] Several people editing at once, without losing anyone's text

## Implementation path

```
Browser  Next.js pages + TipTap editor on a Yjs document
   |     fetch JSON, multipart for import, sync every 1-3 s while a document is open
API      app/api/**  thin: parse, authenticate, call a service, map errors
   |
Services lib/documents.ts   every access rule lives here
         lib/merge.ts       merges simultaneous edits, rescues text a merge would drop
         lib/accounts.ts    registration and sign-in
         lib/import.ts      file -> HTML -> TipTap JSON
         lib/content.ts     validates content against the editor schema
   |
Data     lib/db.ts  Postgres SQL: PGlite locally and in tests, hosted in production
```

**Tables:** `users` (name, email, password_hash), `documents` (owner, title, content jsonb, version, is_public,
ydoc: the Yjs state that title and content are read from),
`document_shares` (document, user, role), `document_versions` (document, version, title, content,
saved_by, co_editors, restored_from).

| Method and path | Who | Purpose |
|---|---|---|
| POST, DELETE `/api/session` | anyone | Sign in with email and password, sign out |
| POST `/api/users` | anyone | Register and sign in |
| POST `/api/documents` | signed in | Create |
| POST `/api/documents/import` | signed in | File to new document |
| GET `/api/documents/:id` | anyone with access | Read |
| POST `/api/documents/:id/sync` | send edits: owner, editor; receive: anyone with access | Save title and text edits, get everyone else's |
| DELETE `/api/documents/:id` | owner | Delete |
| GET `/api/documents?page=&pageSize=` | signed in | Owned and shared documents, newest first |
| GET `/api/documents/:id/people?search=&cursor=&limit=` | owner | People who can still be added |
| GET, POST `/api/documents/:id/shares` | read: anyone with access; write: owner | List, grant or change role |
| DELETE `/api/documents/:id/shares/:userId` | owner | Revoke |
| PUT `/api/documents/:id/visibility` | owner | Make public or private |
| GET `/api/documents/:id/versions?before=&limit=` | owner, editor | Version history, newest first |
| GET `/api/documents/:id/versions/:version` | owner, editor | Preview one version |
| POST `/api/documents/:id/versions/:version/restore` | owner, editor | Restore it as a new version |

## Decisions

| # | Decision | Why | Rejected |
|---|---|---|---|
| D1 | Next.js, one TypeScript app | One deploy, one language, shared types | Separate SPA and API: more setup, no benefit here |
| D2 | Postgres everywhere; PGlite when no `DATABASE_URL` | Reviewers run it without a database, and tests use the same SQL dialect as production | SQLite file: does not persist on serverless hosting |
| D3 | TipTap (ProseMirror) | Real document schema, solid lists and paste | `contenteditable` by hand: a bug farm. Lexical: more assembly |
| D4 | Store TipTap JSON, not HTML | Lossless, can be validated on the server, no HTML to sanitise on render | HTML in the database: XSS risk |
| D5 | *Replaced by D15.* Seeded users, one-click sign-in, signed cookie | Reviewers can swap users in seconds. Authorisation is real even though authentication is simulated | Full auth: hours spent on something the brief says may be mocked |
| D6 | *Replaced by D16.* Autosave with a `version` check | Two editors on one document cannot silently overwrite each other; the loser gets a choice | Last write wins: silent data loss. CRDT: too large for the timebox |
| D7 | Import creates a new document | Never destroys existing work | Import into an open draft: needs merge or undo semantics |
| D8 | No access returns 404, insufficient role returns 403 | Does not reveal that a document exists | 403 for both |
| D9 | Stretch item in the first version: viewer and editor roles only. History came later, see D14 | Extends the sharing core instead of adding a new surface | Comments, history, PDF export |
| D10 | Hosting must cost nothing: Vercel Hobby plus a free hosted Postgres (Neon) | Zero running cost, and reviewers must not pay | MongoDB Atlas free tier is the **fallback** if free Postgres is unavailable. Not first choice: sharing is relational, and it means rewriting `lib/db.ts`, `lib/schema.ts` and `lib/documents.ts` |
| D11 | Created and imported documents are rows in `documents`; uploaded files are converted and not kept | One store to back up, no file storage needed | Object storage for originals |
| D12 | Private by default; a public document opens read-only at its normal address, without sign-in | One link to share whoever it goes to; ids are random and cannot be guessed | Separate secret link per document: can be replaced if leaked, but is a second address to explain |
| D13 | Page numbers for documents, a cursor for the people picker | Pages let you jump and show a total; a scrolling list must not repeat or skip people when someone is added | One style for both |
| D14 | History keeps full copies, one entry per five minutes for one person or people editing together; restoring adds a version | Simple to read and restore, a short list, and a restore can be undone | An entry per autosave: unusable list. Diffs: more code for storage that is not yet a problem |
| D15 | Email and password accounts, replacing the one-click sign-in of D5; passwords hashed with Node's scrypt | Real accounts with no new dependency or outside service; the demo users keep their documents | Auth provider: another service to set up for reviewers |
| D16 | Live editing with Yjs, synced over short requests and merged in Postgres under a row lock, replacing the version check | Nobody has to discard their changes, and it runs on Vercel with no extra service | WebSocket server or hosted Yjs provider: faster, but another service to run |

## Deliberately not built

Live cursors, comments, images and tables, folders, document search, PDF export,
email invites, sign-in rate limiting, email verification, password reset.

## Progress log

- Phase 0: Node 20 and Vercel CLI available; no Docker or GitHub CLI. Chose D1-D9.
- Phase 1: backend written. Vercel CLI turned out not to be signed in, so deployment needs the owner.
- Phase 2 and 3: UI written. 20 of 20 tests, type check and production build pass.
- Phase 4: main flow checked in the browser at desktop and phone widths. Fixed one bug: "Replace with
  mine" saved the text but not the title shown on screen. Production build checked against a real
  Postgres server (temporary database, since removed).
- Phase 6: documents, screenshots and video script written.
- Phase 5: published at https://github.com/Hamxa003/ajaia-docs and deployed to
  https://ajaia-docs-lime-chi.vercel.app with a free Neon database. Pushing to `main` redeploys.
  Imports, sharing, roles, conflicts and session checks were re-tested on the live site.
- The session key is now derived from `DATABASE_URL` when `SESSION_SECRET` is not set, which removes
  a manual deployment step.
- Phase 8 to 11: public links, the paginated list, version history and accounts added one at a time, each
  with tests, and pushed to `main`.
- Phase 12: the version check and its "Replace with mine" choice were removed in favour of merging. Plain Yjs
  dropped text typed in a block that someone else turned into a heading or list, so the server now puts it back.
- 2026-12-29: 74 of 74 tests, type check and production build pass. Screenshots retaken from the production
  build, including two people typing at the same moment. Live editing is on the `live-collaboration` branch and
  is not on the live site yet.
- 2026-12-29: walkthrough video recorded, and the project zip shared on Google Drive.

## Waiting on the owner

1. Approve merging `live-collaboration` into `main`, which deploys live editing.
2. Read `AI_WORKFLOW.md` and correct anything that doesn't match your own account.
