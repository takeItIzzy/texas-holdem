#!/usr/bin/env bash
set -euo pipefail

URL="http://127.0.0.1:${PORT:-4173}"

for _ in {1..25}; do
  if curl -sf "$URL/healthz" >/dev/null; then
    break
  fi
  sleep 0.4
done

curl -sf "$URL/healthz" | jq -e '.status == "ok"' >/dev/null
curl -sf "$URL/" | grep -q "德州扑克本地派对"

echo "baseline smoke passed"
