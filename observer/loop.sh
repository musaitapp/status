#!/usr/bin/env bash
# ROUNDS checks, five minutes apart. A check that cannot be published does not end the run; the run fails when the
# last one failed or when müsait's own watcher was silent. The issue is what e-mails the people who watch this
# repository: GitHub reports a failed run only to whoever started it, and most runs are started by the run before.
set -uo pipefail
cd "$(dirname "$0")/.." || exit 1
title='Watcher is silent'
interval="${INTERVAL:-300}"
start="$(date +%s)"
published=0
watcher=0

open_issue() {
  gh api "repos/$GITHUB_REPOSITORY/issues?state=open&creator=github-actions%5Bbot%5D&per_page=100" \
    --jq "[.[] | select(.title == \"$title\")][0].number // empty"
}

for round in $(seq 1 "$ROUNDS"); do
  if observer/publish.sh; then published=0; else published=1; echo '::error::The check was not published.'; fi
  if [ -n "${WATCH_URL:-}" ]; then
    if node observer/watcher.mjs; then
      if number="$(open_issue)" && [ -n "$number" ]; then
        gh issue close "$number" --repo "$GITHUB_REPOSITORY" --comment 'The watcher works again.'
      fi
    else
      watcher=1
      if number="$(open_issue)" && [ -z "$number" ]; then
        gh issue create --repo "$GITHUB_REPOSITORY" --title "$title" \
          --body 'The internal watcher has not reported for more than 10 minutes. The checks of the status page go on.'
      fi
    fi
  fi
  left=$((start + round * interval - $(date +%s)))
  if [ "$left" -gt 0 ]; then sleep "$left"; fi
done
[ "$published" = 0 ] && [ "$watcher" = 0 ]
