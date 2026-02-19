#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$ROOT_DIR"

DEV_COMMAND="npm run dev:stub"
SMOKE_E2E_COMMAND="bash scripts/smoke_baseline.sh"

if [[ "$DEV_COMMAND" == __SET_* || "$SMOKE_E2E_COMMAND" == __SET_* ]]; then
  echo "init.sh is not initialized with concrete commands" >&2
  exit 1
fi

eval "$DEV_COMMAND" &
DEV_PID=$!
cleanup() {
  if kill -0 "$DEV_PID" >/dev/null 2>&1; then
    kill "$DEV_PID" >/dev/null 2>&1 || true
  fi
}
trap cleanup EXIT

sleep 0.4

eval "$SMOKE_E2E_COMMAND"
