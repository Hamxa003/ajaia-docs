# AI workflow note

## Tools

Claude Code (Claude Opus 5.6) for planning, implementation, tests and drafting these documents.

## Where it sped things up

- Turning the brief into a phased plan with a cut order ([PLAN.md](PLAN.md))
- API routes, SQL, form and dialog components, and styling
- Test cases for permissions, bad files and tampered sessions
- Later additions, one at a time: public links, version history, accounts and live editing

## What was changed or rejected

- **SQLite file storage**, the usual quick choice: it would not persist on serverless hosting.
- **MongoDB Atlas** was considered for its free tier and kept as a fallback, because sharing is
  relational.
- **HTML as the storage format**: replaced by validated JSON to avoid script injection.
- **A separate clean-up step for unsafe links in imports**: removed once the rule moved into the
  shared editor schema, so there is one definition instead of two.
- **Last write wins**: replaced by version checks, which made one of two people choose whose text to keep,
  and later by merging with Yjs.
- **One-click demo sign-in**: replaced by real accounts with hashed passwords. The demo users remain.
- **Yjs used as it comes**: it lost text typed in a block that someone else was reformatting, so the server
  finds such text and puts it back.

## How it was verified

- 74 automated tests run real SQL for accounts, permissions, version history and formatting round trips, and
  import real `.docx`, `.md` and `.txt` content.
- The live editing tests simulate several open tabs, with random simultaneous edits, and check that no typed
  text is lost.
- Type check and production build.
- The first version's main flow was driven in a real browser: format, reload, share, import, conflict, lost
  connection, view-only and phone width.
- For the current version, a script drove the production build in Chrome: import, share, public link, view-only,
  two people typing at once, and version history. The screenshots come from that run.
- The first version's production build was run against a real Postgres server, including simultaneous first requests
  and simultaneous saves.

**A bug this caught, in the first version:** after "Replace with mine", the screen showed one title and the server kept
another, because only the unsaved part was sent. All unit tests were passing. The fix was
to send everything on screen. Live editing has since removed that choice altogether.
