# Walkthrough script (about 5 minutes)

Record the local app, or the live site once live editing is deployed there.

Have two windows open: Maya in a normal one, Omar in a private one. Sign both in first (README has the password).

1. **0:00 Intro.** "A small document editor. I went deep on editing, saving and access control, and
   kept everything else thin."
2. **0:20 Create.** As Maya: new document, rename, bold, heading, list. Point at the save status.
   Refresh to show it all came back.
3. **1:00 Import.** Import `samples/quarterly-report.docx`, then `samples/meeting-notes.md`. Show the
   notice that an image was left out.
4. **1:35 Share.** Share with Omar as editor. In Omar's window, show it in the list, marked "Can edit". Edit there.
5. **2:05 Change access.** Set Omar to "Can view". His editor becomes read-only within a few seconds.
6. **2:30 Live editing.** Set him back to editor, wait for his toolbar, then type in both windows at
   the same moment. Both texts appear in both windows. "Nobody's changes are thrown away."
7. **3:00 Version history.** As Maya, click the clock icon, preview the original and restore it. "Restoring adds a
   new version, so this can be undone too."
8. **3:25 Public link.** In Share, switch to Public and copy the link. Open it in a third browser where nobody is
   signed in: read-only, no account needed.
9. **3:45 Decisions.** Access rules in one file; one schema for browser, server and import; the same
   Postgres SQL locally and in production.
10. **4:15 Left out.** Email verification, password reset, live cursors, comments, images and tables, and why.
11. **4:30 AI.** What Claude Code did, what you changed, and the text that plain Yjs lost until the server put it back.
