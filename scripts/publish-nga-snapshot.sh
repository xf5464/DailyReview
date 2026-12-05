#!/usr/bin/env bash
set -euo pipefail
git config user.name 'github-actions[bot]'
git config user.email '41898282+github-actions[bot]@users.noreply.github.com'
publish=false
if ! git diff --quiet -- scripts/data/nga-daily.json; then publish=true; fi
git add scripts/data/nga-daily.json scripts/data/nga-backfill-state.json
if ! git diff --cached --quiet; then
  git commit -m 'chore: refresh NGA daily activity'
  for attempt in 1 2 3; do
    git pull --rebase origin main
    if git push origin HEAD:main; then break; fi
    if [ "$attempt" = 3 ]; then exit 1; fi
  done
  if [ "$publish" = true ]; then
    gh workflow run deploy-pages.yml --repo "$GITHUB_REPOSITORY" --ref main
  fi
fi
