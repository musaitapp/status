# müsait status

The public status page of [müsait](https://musait.app): <https://status.musait.app>

- `observer/` checks a fixed list of public addresses (`observer/checks.mjs`) with plain GET requests. No credentials, no dependencies.
- `.github/workflows/observe.yml` runs it on a five-minute schedule. GitHub may start a scheduled run late.
- The result is one file, `state.json`, on the `state` branch: the current state, the checks of the last 24 hours and daily totals of the last 90 days. The branch always holds a single commit.
- `docs/` is the page, served by GitHub Pages. It reads `state.json` in the browser.

A component is shown as down after two failed checks in a row. When the newest check is older than 20 minutes, the page says that the information is not current. Blocked or unreadable answers are shown as "cannot be verified", never as an outage or as healthy.

This repository is generated. Changes made here are overwritten by the next export.
