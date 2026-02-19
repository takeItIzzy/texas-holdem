#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

for workspace in frontend backend shared; do
  jq -e --arg workspace "$workspace" '.workspaces | index($workspace) != null' package.json >/dev/null
  test -f "$workspace/package.json"
done

npm run test
npm run build

echo "F-001 verification passed"
