#!/usr/bin/env bash
# Both workflows verify the JSON exactly as Pages will serve it.
set -euo pipefail
if [[ "$1" -ef data || -e "$1/stats.json" || -e "$1/episodes.json" ]]; then
  echo "Choose a fresh staging directory separate from the source data." >&2
  exit 1
fi
mkdir -p "$1"
node scripts/stage-report.mjs "$1"
node scripts/check-data.mjs "$@"
