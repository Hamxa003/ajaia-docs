# AI workflow note

## Tools

Claude Code (Claude Opus 5.6) for planning, implementation, tests and drafting these documents.

## Where it sped things up

- Turning the brief into a phased plan with a cut order ([PLAN.md](PLAN.md))
- API routes, SQL, form and dialog components, and styling
- Test cases for permissions, bad files and tampered sessions

## What was changed or rejected

- **SQLite file storage**, the usual quick choice: it would not persist on serverless hosting.
- **MongoDB Atlas** was considered for its free tier and kept as a fallback, because sharing is
  relational.
- **HTML as the storage format**: replaced by validated JSON to avoid script injection.
- **A separate clean-up step for unsafe links in imports**: removed once the rule moved into the
  shared editor schema, so there is one definition instead of two.
- **Last write wins**: replaced by version checks, and later by merging with Yjs.

## How it was verified

- Automated tests run real SQL for permissions, conflicts and formatting round trips, and import
  real `.docx`, `.md` and `.txt` content.
- Type check and production build.
- The main flow was driven in a real browser: format, reload, share, import, conflict, lost
  connection, view-only and phone width.
- The production build was run against a real Postgres server, including simultaneous first requests
  and simultaneous saves.

**A bug this caught:** after "Replace with mine", the screen showed one title and the server kept
another, because only the unsaved part was sent. All unit tests were passing. It now sends everything
on screen.
