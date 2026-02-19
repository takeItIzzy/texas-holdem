#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

DOC_PATH="README.md"
STARTUP_TIMEOUT_SECONDS="${F020_STARTUP_TIMEOUT_SECONDS:-25}"
BACKEND_HEALTH_URL="${F020_BACKEND_HEALTH_URL:-http://127.0.0.1:4174/healthz}"
FRONTEND_HEALTH_URL="${F020_FRONTEND_HEALTH_URL:-http://127.0.0.1:5173/healthz}"

if [[ ! -f "$DOC_PATH" ]]; then
  echo "F-020 verification failed: missing $DOC_PATH" >&2
  exit 1
fi

required_doc_markers=(
  "local-only and not deployment-oriented"
  "npm install"
  "npm run dev"
  "Ctrl+C"
  "5173/tcp"
  "4174/tcp"
  "LAN"
)

for marker in "${required_doc_markers[@]}"; do
  if ! grep -Fq "$marker" "$DOC_PATH"; then
    echo "F-020 verification failed: $DOC_PATH missing marker '$marker'" >&2
    exit 1
  fi
done

DEV_LOG="$(mktemp -t f020-dev.XXXXXX.log)"
DEV_PID=""

cleanup() {
  if [[ -n "$DEV_PID" ]] && kill -0 "$DEV_PID" >/dev/null 2>&1; then
    kill -INT "$DEV_PID" >/dev/null 2>&1 || true
    wait "$DEV_PID" >/dev/null 2>&1 || true
  fi
  rm -f "$DEV_LOG"
}
trap cleanup EXIT

npm run dev >"$DEV_LOG" 2>&1 &
DEV_PID=$!

wait_for_health() {
  local url="$1"
  local label="$2"
  local deadline=$((SECONDS + STARTUP_TIMEOUT_SECONDS))

  while ((SECONDS < deadline)); do
    if curl -fsS "$url" >/dev/null 2>&1; then
      return 0
    fi
    sleep 0.4
  done

  echo "F-020 verification failed: timed out waiting for $label ($url)" >&2
  echo "Recent dev log output:" >&2
  tail -n 60 "$DEV_LOG" >&2 || true
  return 1
}

wait_for_health "$BACKEND_HEALTH_URL" "backend health endpoint"
wait_for_health "$FRONTEND_HEALTH_URL" "frontend health endpoint"

kill -INT "$DEV_PID" >/dev/null 2>&1 || true
if ! wait "$DEV_PID"; then
  exit_code=$?
  if [[ "$exit_code" -ne 130 ]]; then
    echo "F-020 verification failed: npm run dev exited with status $exit_code" >&2
    tail -n 60 "$DEV_LOG" >&2 || true
    exit "$exit_code"
  fi
fi
DEV_PID=""

echo "F-020 verification passed"
