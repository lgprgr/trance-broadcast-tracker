#!/usr/bin/env bash
# Both workflows verify the JSON exactly as Pages will serve it.
set -euo pipefail
if [[ "$1" -ef data ]]; then
  echo "Choose a staging directory separate from the source data." >&2
  exit 1
fi
mkdir -p "$1"
for name in shows episodes stats; do
  jq -c . "data/$name.json" > "$1/$name.json"
done
node scripts/stage-report.mjs "$1"
node scripts/check-data.mjs "$@"
