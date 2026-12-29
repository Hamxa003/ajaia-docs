# Ajaia Docs

A small collaborative document editor: write rich text, import files, and share documents with
view or edit access.

**Live:** https://ajaia-docs-lime-chi.vercel.app

## Run it locally

Needs Node 20.9 or newer. No database or accounts to set up.

```bash
npm install
```

```bash
npm run dev
```

Open http://localhost:3000. Data is kept in an embedded Postgres in `.data/`. Delete that folder
while the app is stopped to go back to the starting data.

## Demo accounts

Choose one on the sign-in page. There are no passwords.

| Account | Starting access to "Pilot launch plan" |
|---|---|
| Maya Chen, maya@example.com | Owner |
| Omar Haddad, omar@example.com | Can edit |
| Priya Nair, priya@example.com | Can view |

**To review sharing:** sign in as Maya, create a document, click **Share** and enter
`omar@example.com`. In a private window, sign in as Omar. The document is in his list, marked "Can edit".
Change Omar to "Can view" and the editor becomes read-only for him within 15 seconds.

## What it does

- Create, rename, edit, reopen and delete documents
- Bold, italic, underline, three heading levels, bulleted and numbered lists, undo and redo
- One list of your own and shared documents, newest first, with a choice of page size
- Autosave, with a visible status and a warning before leaving with unsaved work
- Conflict protection: if someone else saved first, you choose which version to keep
- Version history for the owner and editors: preview any earlier version and restore it. Restoring adds a
  new version, so nothing is lost
- Import a file as a new document
- Share by email as viewer or editor, change the role, remove access
- Documents are private by default. The owner can make one public in the Share dialog, and then anyone
  with the link can view it without signing in

**Supported imports:** `.txt`, `.md` and `.docx`, up to 4 MB, text files in UTF-8. Images are
dropped and tables become plain text; the app says so when it happens. The original file is not kept.

## Checks

```bash
npm test
```

```bash
npm run typecheck
```

Tests run the real SQL and access rules against an in-memory Postgres.

## Deploy to Vercel

1. Import this repository as a Vercel project.
2. Under Storage, create a Postgres database (Neon's free plan is enough) and connect it to the
   project. That sets `DATABASE_URL`.
3. Redeploy.

Tables and demo data are created on the first request. Session cookies are signed with a key derived
from `DATABASE_URL`, or with `SESSION_SECRET` if you set one.

## Known limits

- Sign-in is simulated: anyone with the URL can use any demo account. Do not store real documents.
- A public link is the document's normal address. Making the document private stops it working for
  everyone else; making it public again brings back the same link.
- Version history combines one person's saves within five minutes into one entry, and is never trimmed.
- Other people's changes appear on focus or within 15 seconds, not live.

See [ARCHITECTURE.md](ARCHITECTURE.md), [AI_WORKFLOW.md](AI_WORKFLOW.md) and [PLAN.md](PLAN.md).
