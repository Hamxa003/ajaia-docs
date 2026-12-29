# Ajaia Docs

A small collaborative document editor: write rich text, import files, and share documents with
view or edit access.

**Live:** https://ajaia-docs-lime-chi.vercel.app

**Walkthrough video:** https://www.loom.com/share/8332034c49154e90bc5489715894d8fb

The live site is deployed from `main`. Live editing is finished in this source but not deployed there yet;
run the app locally to try it. Screenshots of the current app are in [screenshots/](screenshots/).

## Run it locally

Needs Node 20.9 or newer. No database to set up.

```bash
npm install
```

```bash
npm run dev
```

Open http://localhost:3000. Data is kept in an embedded Postgres in `.data/`. Delete that folder
while the app is stopped to go back to the starting data.

## Demo accounts

Create your own account from the sign-in page, or use one of these. Their password is `ajaia-demo-2026`.

| Account | Starting access to "Pilot launch plan" |
|---|---|
| Maya Chen, maya@example.com | Owner |
| Omar Haddad, omar@example.com | Can edit |
| Priya Nair, priya@example.com | Can view |

**To review sharing:** sign in as Maya, create a document, click **Share** and enter
`omar@example.com`. In a private window, sign in as Omar. The document is in his list, marked "Can edit".
Change Omar to "Can view" and the editor becomes read-only for him within a few seconds.

**To review live editing:** with Omar set to "Can edit", open the same document in both windows and type in
both at once. Both people's text appears in both windows.

## What it does

- Register with a name, email and password, then sign in with the email and password
- Create, rename, edit, reopen and delete documents
- Bold, italic, underline, three heading levels, bulleted and numbered lists, undo and redo
- One list of your own and shared documents, newest first, with a choice of page size
- Autosave, with a visible status and a warning before leaving with unsaved work
- Live editing: several people can type in the same document at once. Everyone's changes are merged and show
  up for the others within a few seconds, and undo only undoes your own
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

Tests run the real SQL and access rules against an in-memory Postgres. The live editing tests simulate
several open tabs editing at the same moment, including random edits.

## Deploy to Vercel

1. Import this repository as a Vercel project.
2. Under Storage, create a Postgres database (Neon's free plan is enough) and connect it to the
   project. That sets `DATABASE_URL`.
3. Redeploy.

Tables and demo data are created on the first request. Session cookies are signed with a key derived
from `DATABASE_URL`, or with `SESSION_SECRET` if you set one.

## Known limits

- The demo accounts' password is public, so do not keep or share real documents with them.
- Email addresses are not verified, there is no password reset, and sign-in attempts are not rate limited.
- Anyone who registers can find other people's names and emails through the Share dialog. Demo accounts
  are not listed there; share with them by typing the full email.
- A public link is the document's normal address. Making the document private stops it working for
  everyone else; making it public again brings back the same link.
- Version history combines saves within five minutes into one entry if they are by one person, or by people
  editing together. It is never trimmed.
- Other people's changes arrive about a second apart while anyone is typing, and there are no live cursors.
- If two people restructure the same paragraph at the same moment, for example both turn it into a heading,
  it can appear twice. Text typed in a block that someone else deletes at that moment is kept as its own
  paragraph, or put into the block that replaced it, without its bold, italic or link formatting.

See [ARCHITECTURE.md](ARCHITECTURE.md), [AI_WORKFLOW.md](AI_WORKFLOW.md) and [PLAN.md](PLAN.md).
