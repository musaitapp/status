# müsait status

The public status page of [müsait](https://musait.app): <https://status.musait.app>

The same status as text, at an address that does not need the DNS of `musait.app`: <https://github.com/musaitapp/status/tree/state>

- `observer/` checks a fixed list of public addresses (`observer/checks.mjs`) with plain GET requests: no sign-in, nothing created, no dependencies.
- `.github/workflows/observe.yml` runs it every five minutes: one run makes six checks and has queued the next run before its first one. The schedule only restarts that chain, because GitHub may start a scheduled run late or not at all.
- The result is the `state` branch, always a single commit: `state.json` (the current state, the checks of the last 24 hours, daily totals of the last 90 days, incidents and announcements), `feed.xml` (Atom) and `README.md` (the text page).
- `docs/` is the page, served by GitHub Pages. It reads `state.json` in the browser.
- `.github/workflows/note.yml`, started by hand, adds a written note, a planned maintenance or an announcement.

A component is shown as down after two failed checks in a row, and as slow after two checks in a row that took longer than 4 seconds. When the newest check is older than 20 minutes, the page says that the information is not current. Blocked or unreadable answers are shown as "cannot be verified", never as an outage or as healthy.

This repository is generated. Changes made on `main` are overwritten by the next export.
