#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

DOC_PATH="README.md"
FRONTEND_SOURCE="frontend/src/dev-preview.ts"
BACKEND_HEALTH_URL="${F026_BACKEND_HEALTH_URL:-http://127.0.0.1:4174/healthz}"
STARTUP_TIMEOUT_SECONDS="${F026_STARTUP_TIMEOUT_SECONDS:-25}"

if [[ ! -f "$DOC_PATH" ]]; then
  echo "F-026 verification failed: missing $DOC_PATH" >&2
  exit 1
fi

required_doc_markers=(
  "[backend-observe]"
  "Host diagnostics"
  "npm run verify:f026"
)

for marker in "${required_doc_markers[@]}"; do
  if ! grep -Fq "$marker" "$DOC_PATH"; then
    echo "F-026 verification failed: $DOC_PATH missing marker '$marker'" >&2
    exit 1
  fi
done

if [[ ! -f "$FRONTEND_SOURCE" ]]; then
  echo "F-026 verification failed: missing $FRONTEND_SOURCE" >&2
  exit 1
fi

required_frontend_markers=(
  "data-testid=\"host-diagnostics-card\""
  "SAFE_ERROR_MESSAGE_BY_CODE"
  "recordHostDiagnostic"
)

for marker in "${required_frontend_markers[@]}"; do
  if ! grep -Fq "$marker" "$FRONTEND_SOURCE"; then
    echo "F-026 verification failed: $FRONTEND_SOURCE missing marker '$marker'" >&2
    exit 1
  fi
done

BACKEND_LOG="$(mktemp -t f026-backend.XXXXXX.log)"
BACKEND_PID=""

cleanup() {
  if [[ -n "$BACKEND_PID" ]] && kill -0 "$BACKEND_PID" >/dev/null 2>&1; then
    kill -INT "$BACKEND_PID" >/dev/null 2>&1 || true
    wait "$BACKEND_PID" >/dev/null 2>&1 || true
  fi
  rm -f "$BACKEND_LOG"
}
trap cleanup EXIT

npm run dev --workspace backend >"$BACKEND_LOG" 2>&1 &
BACKEND_PID=$!

wait_for_health() {
  local url="$1"
  local deadline=$((SECONDS + STARTUP_TIMEOUT_SECONDS))

  while ((SECONDS < deadline)); do
    if curl -fsS "$url" >/dev/null 2>&1; then
      return 0
    fi
    sleep 0.4
  done

  echo "F-026 verification failed: timed out waiting for backend health ($url)" >&2
  tail -n 80 "$BACKEND_LOG" >&2 || true
  return 1
}

wait_for_health "$BACKEND_HEALTH_URL"

CREATE_PAYLOAD="$(curl -fsS -X POST "http://127.0.0.1:4174/api/rooms" -H "Content-Type: application/json" -d '{"displayName":"ObsHost"}')"
ROOM_CODE="$(printf '%s' "$CREATE_PAYLOAD" | jq -r '.roomCode')"
HOST_PLAYER_ID="$(printf '%s' "$CREATE_PAYLOAD" | jq -r '.hostPlayerId')"

if [[ -z "$ROOM_CODE" || "$ROOM_CODE" == "null" || -z "$HOST_PLAYER_ID" || "$HOST_PLAYER_ID" == "null" ]]; then
  echo "F-026 verification failed: room create response missing roomCode/hostPlayerId" >&2
  tail -n 80 "$BACKEND_LOG" >&2 || true
  exit 1
fi

curl -fsS -X POST "http://127.0.0.1:4174/api/rooms/join" \
  -H "Content-Type: application/json" \
  -d "{\"displayName\":\"ObsPlayer\",\"roomCode\":\"$ROOM_CODE\"}" >/dev/null

curl -fsS -X POST "http://127.0.0.1:4174/api/rooms/start" \
  -H "Content-Type: application/json" \
  -d "{\"roomCode\":\"$ROOM_CODE\",\"actorPlayerId\":\"$HOST_PLAYER_ID\"}" >/dev/null

curl -fsS -X POST "http://127.0.0.1:4174/api/rooms/dissolve" \
  -H "Content-Type: application/json" \
  -d "{\"roomCode\":\"$ROOM_CODE\",\"actorPlayerId\":\"$HOST_PLAYER_ID\"}" >/dev/null

sleep 0.5

required_log_markers=(
  "[backend-observe]"
  "\"event\":\"room_created\""
  "\"event\":\"room_joined\""
  "\"event\":\"room_roster_event\""
  "\"eventType\":\"start\""
  "\"event\":\"room_closed_event\""
  "\"requestId\""
  "\"roomCode\":\"$ROOM_CODE\""
)

for marker in "${required_log_markers[@]}"; do
  if ! grep -Fq "$marker" "$BACKEND_LOG"; then
    echo "F-026 verification failed: backend log missing marker '$marker'" >&2
    tail -n 120 "$BACKEND_LOG" >&2 || true
    exit 1
  fi
done

echo "F-026 verification passed"
