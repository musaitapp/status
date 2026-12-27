#!/usr/bin/env bash
# One check, published. The `state` branch always holds one commit without a parent, so the
# repository does not grow. A branch that cannot be read stops the run: its history is never replaced.
set -euo pipefail
cd "$(dirname "$0")/.."
file="$(mktemp -d)/state.json"

head="$(git ls-remote origin refs/heads/state | cut -f1)"
if [ -n "$head" ]; then
  git fetch --quiet --depth 1 origin "$head"
  git show "$head:state.json" > "$file"
fi

node observer/run.mjs "$file"

blob="$(git hash-object -w "$file")"
tree="$(printf '100644 blob %s\tstate.json\n' "$blob" | git mktree)"
commit="$(git commit-tree "$tree" -m 'Current state')"
git push --quiet --force-with-lease="refs/heads/state:$head" origin "$commit:refs/heads/state"
