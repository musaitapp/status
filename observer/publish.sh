#!/usr/bin/env bash
# publish.sh [run|note]: one check (or one note), published. The `state` branch always holds one commit
# without a parent, so the repository does not grow. A branch that cannot be read stops the script: its
# history is never replaced. When someone else published in the meantime, the work is done again on the new state.
set -euo pipefail
cd "$(dirname "$0")/.."

for attempt in 1 2 3; do
  dir="$(mktemp -d)"
  head="$(git ls-remote origin refs/heads/state | cut -f1)"
  if [ -n "$head" ]; then
    git fetch --quiet --depth 1 origin "$head"
    git show "$head:state.json" > "$dir/state.json"
  fi

  node "observer/${1:-run}.mjs" "$dir"

  tree="$(for name in README.md feed.xml state.json; do
    printf '100644 blob %s\t%s\n' "$(git hash-object -w "$dir/$name")" "$name"
  done | git mktree)"
  commit="$(git commit-tree "$tree" -m 'Current state')"
  if git push --quiet --force-with-lease="refs/heads/state:$head" origin "$commit:refs/heads/state"; then exit 0; fi
  echo "Not published (attempt $attempt)."
done
exit 1
