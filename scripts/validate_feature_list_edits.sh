#!/usr/bin/env bash
set -euo pipefail

usage() {
  cat <<'EOF'
Usage: validate_feature_list_edits.sh --after PATH [--before PATH] --feature-id F-001
       validate_feature_list_edits.sh --self-check

Validate coding-session edits to feature_list.json.

Policy:
- Keep list length/order/IDs unchanged.
- Keep every non-"passes" field unchanged.
- Change exactly one feature passes from false to true.
- Require --feature-id and enforce that feature as the only allowed passes change.
- Use --self-check to validate runtime dependencies (git + jq).
EOF
}

error() {
  echo "ERROR: $*" >&2
  exit 1
}

require_cmd() {
  command -v "$1" >/dev/null 2>&1 || error "Required command not found: $1"
}

json_type_check() {
  local label="$1"
  local path="$2"

  jq -e 'type == "array"' "$path" >/dev/null || error "$label must be a JSON array"
  jq -e 'all(.[]; type == "object")' "$path" >/dev/null || error "$label entries must be JSON objects"
  jq -e 'all(.[]; has("id") and (.id | type == "string") and (.id | length > 0))' "$path" >/dev/null \
    || error "$label entries must have non-empty string id"
  jq -e '([.[].id] | length) == ([.[].id] | unique | length)' "$path" >/dev/null \
    || error "$label has duplicate feature IDs"
  jq -e 'all(.[]; has("passes") and (.passes | type == "boolean"))' "$path" >/dev/null \
    || error "$label entries must have boolean passes"
}

to_abs_path() {
  local input="$1"
  local dir
  dir="$(cd "$(dirname "$input")" && pwd -P)"
  echo "$dir/$(basename "$input")"
}

AFTER_PATH=""
BEFORE_PATH=""
FEATURE_ID=""
SELF_CHECK="false"

while [[ $# -gt 0 ]]; do
  case "$1" in
    --after)
      [[ $# -ge 2 ]] || error "Missing value for --after"
      AFTER_PATH="$2"
      shift 2
      ;;
    --before)
      [[ $# -ge 2 ]] || error "Missing value for --before"
      BEFORE_PATH="$2"
      shift 2
      ;;
    --feature-id)
      [[ $# -ge 2 ]] || error "Missing value for --feature-id"
      FEATURE_ID="$2"
      shift 2
      ;;
    -h|--help)
      usage
      exit 0
      ;;
    --self-check)
      SELF_CHECK="true"
      shift
      ;;
    *)
      error "Unknown argument: $1"
      ;;
  esac
done

if [[ "$SELF_CHECK" == "true" ]]; then
  require_cmd git
  require_cmd jq
  echo "OK: runtime dependencies available (git, jq)"
  exit 0
fi

[[ -n "$AFTER_PATH" ]] || error "--after is required"
[[ -n "$FEATURE_ID" ]] || error "--feature-id is required"
[[ -f "$AFTER_PATH" ]] || error "--after path not found: $AFTER_PATH"

require_cmd git
require_cmd jq

AFTER_ABS="$(to_abs_path "$AFTER_PATH")"

if [[ -n "$BEFORE_PATH" ]]; then
  [[ -f "$BEFORE_PATH" ]] || error "--before path not found: $BEFORE_PATH"
  BEFORE_FILE="$BEFORE_PATH"
else
  ROOT_DIR="$(git rev-parse --show-toplevel 2>/dev/null || true)"
  [[ -n "$ROOT_DIR" ]] || error "Not in a git repository"

  ROOT_ABS="$(cd "$ROOT_DIR" && pwd -P)"
  if [[ "$AFTER_ABS" == "$ROOT_ABS/"* ]]; then
    REL_PATH="${AFTER_ABS#"$ROOT_ABS/"}"
  else
    REL_PATH="$AFTER_PATH"
  fi

  BEFORE_FILE="$(mktemp)"
  trap 'rm -f "$BEFORE_FILE"' EXIT
  git show "HEAD:$REL_PATH" >"$BEFORE_FILE" 2>/dev/null \
    || error "Unable to read HEAD:$REL_PATH. Provide --before for first-run validation."
fi

# Validate JSON structure and required fields.
jq -e '.' "$BEFORE_FILE" >/dev/null || error "Invalid JSON in before file"
jq -e '.' "$AFTER_PATH" >/dev/null || error "Invalid JSON in $AFTER_PATH"
json_type_check "before" "$BEFORE_FILE"
json_type_check "after" "$AFTER_PATH"

BEFORE_LEN="$(jq 'length' "$BEFORE_FILE")"
AFTER_LEN="$(jq 'length' "$AFTER_PATH")"
[[ "$BEFORE_LEN" == "$AFTER_LEN" ]] || error "Feature list length changed"

BEFORE_IDS="$(jq -c '[.[].id]' "$BEFORE_FILE")"
AFTER_IDS="$(jq -c '[.[].id]' "$AFTER_PATH")"
[[ "$BEFORE_IDS" == "$AFTER_IDS" ]] || error "Feature order or IDs changed"

BEFORE_NO_PASSES="$(jq -S -c 'map(del(.passes))' "$BEFORE_FILE")"
AFTER_NO_PASSES="$(jq -S -c 'map(del(.passes))' "$AFTER_PATH")"
[[ "$BEFORE_NO_PASSES" == "$AFTER_NO_PASSES" ]] \
  || error "Non-passes fields changed. Only 'passes' is mutable during coding."

CHANGES_JSON="$(
  jq -c -n \
    --slurpfile before "$BEFORE_FILE" \
    --slurpfile after "$AFTER_PATH" \
    '[range(0; ($before[0] | length)) as $i
      | {
          id: $after[0][$i].id,
          old: $before[0][$i].passes,
          new: $after[0][$i].passes
        }
      | select(.old != .new)]'
)"

CHANGES_COUNT="$(jq 'length' <<<"$CHANGES_JSON")"
[[ "$CHANGES_COUNT" == "1" ]] \
  || error "Expected exactly one passes change (false -> true), but found $CHANGES_COUNT"

CHANGED_ID="$(jq -r '.[0].id' <<<"$CHANGES_JSON")"
OLD_VALUE="$(jq -r '.[0].old' <<<"$CHANGES_JSON")"
NEW_VALUE="$(jq -r '.[0].new' <<<"$CHANGES_JSON")"

[[ "$CHANGED_ID" == "$FEATURE_ID" ]] \
  || error "Changed feature ID $CHANGED_ID does not match --feature-id $FEATURE_ID"
[[ "$OLD_VALUE" == "false" && "$NEW_VALUE" == "true" ]] \
  || error "Invalid passes transition for $CHANGED_ID: $OLD_VALUE -> $NEW_VALUE. Only false -> true is allowed."

echo "OK: only $CHANGED_ID.passes changed from false to true"
