# Files / Workbench / Game: usability review 5

Findings, in order of weight (walked in the dev preview on the mock disk and mock host; no private code used).

1. The Game tab was one long page of equal buttons in a short drawer, with the least useful part (Tracked objects) first and
   the game binding second. A first-time user could not tell what to press or in what order.
2. The result of Check for changes was lost when the drawer showed another tab, and nothing outside the tab said whether the
   code was in sync. Hidden state: bound game, last check, last upload.
3. The standing report used the tool's words (standing, base, existing, units, remote-only, needs a person) and grouped by
   class, not by what to do.
4. Upload did not say what it would replace. After a run, verify was one more equal button; a failure gave no "what now".
5. The Game tab had no palette entry.
6. Jargon with no explanation: baseline, tracked. Dead end: Check disabled with nothing tracked, the reason far below.
7. Accessibility: new controls have names and carry state in words (step done/next, chip text), not colour alone.

Done: next-step line and five steps, check kept per project, status bar sync chip, report in plain words and three groups,
Open in editor and a plain consequence line on items that need a decision, pre-upload summary from the last check, verify
prompt and plain verify words, failure advice, palette entry "Show the Game tab". Not done: side-by-side diff (the three
columns already show the lines), undo of an upload (no rollback in gmpp), Keep mine as a stored choice (no place to keep it).
