# Handoff Artifacts

Create these files at repository root during initialization.

## Table of Contents
- [`project-context.json` template](#project-contextjson-template)
- [`feature_list.json` template](#feature_listjson-template)
- [Validator Bootstrap Contract](#validator-bootstrap-contract)
- [Feature List Immutability Contract](#feature-list-immutability-contract)
- [Feature Coverage Requirements](#feature-coverage-requirements)
- [`claude-progress.txt` template](#claude-progresstxt-template)
- [`init.sh` template](#initsh-template)
- [Coding-Agent Usage of `init.sh`](#coding-agent-usage-of-initsh)
- [Coding Session Update Rules](#coding-session-update-rules)

## `project-context.json` template
```json
{
  "project_name": "",
  "goal": "",
  "framework_profile": {
    "frontend": {
      "framework": "",
      "package_manager": "",
      "dev_command": "",
      "test_command": "",
      "build_command": ""
    },
    "backend": {
      "framework": "",
      "dev_command": "",
      "test_command": ""
    }
  },
  "verification_profile": {
    "e2e_tool": "",
    "baseline_smoke_command": "",
    "feature_verification_expectation": "",
    "ui_e2e_tool_order": [
      "playwright-mcp",
      "puppeteer-mcp",
      "chrome-devtools-mcp"
    ]
  },
  "constraints": [],
  "definition_of_done": [],
  "critical_paths": [],
  "external_dependencies": [],
  "open_questions": []
}
```

## `feature_list.json` template
Keep strict structure. Build this file to comprehensively cover full target functionality. See `Feature List Immutability Contract` below for coding-session edit policy. Do not remove, disable, or weaken tests to force features to pass.

```json
[
  {
    "id": "F-001",
    "priority": "P0",
    "category": "functional",
    "source_requirements": [
      "R-001"
    ],
    "description": "",
    "steps": [
      ""
    ],
    "verification": {
      "type": "e2e-automation",
      "tool": "",
      "status": "not-run"
    },
    "passes": false,
    "dependencies": []
  }
]
```

## Validator Bootstrap Contract
Install a repository-local validator during initialization so coding sessions do not depend on external skill paths at runtime.

Required behavior:
1. Resolve bundled source file `scripts/validate_feature_list_edits.sh` relative to this skill directory.
2. Copy that source into repository-root `scripts/validate_feature_list_edits.sh` (overwrite if present to avoid stale versions).
3. Ensure the copied file is executable/readable by the coding agent.
4. Verify installation with:
```bash
bash scripts/validate_feature_list_edits.sh --self-check
```
5. Treat non-zero exit or missing file as initialization failure.

## Feature List Immutability Contract
During coding sessions, treat `feature_list.json` as immutable except one selected feature `passes` flip from `false` to `true` after successful end-to-end verification:
1. Do not add, remove, or reorder entries.
2. Do not edit non-`passes` fields (`description`, `steps`, `priority`, `source_requirements`, `verification`, `dependencies`, and any additional metadata).
3. Do not change `passes` from `true` to `false`.
4. Change exactly one selected feature `passes` from `false` to `true` per session.
5. Run repository-local validator and require success before committing any `feature_list.json` change:
```bash
bash scripts/validate_feature_list_edits.sh --after feature_list.json --feature-id F-001
```
6. If validator fails, rollback unauthorized edits and do not commit.
7. If requirements change, stop coding and request a new initialization pass instead of editing `feature_list.json` in-place.

## Feature Coverage Requirements
1. Cover all target goals from user requirements with no known gaps.
2. Include happy-path flows, failure flows, and recovery flows.
3. Include critical non-functional expectations as verifiable items when applicable.
4. Keep requirement traceability through `source_requirements`.

## `claude-progress.txt` template
Append one block per coding session.

```text
# Session YYYY-MM-DD HH:MM
Goal:
- 

Current baseline check:
- init.sh: pass/fail
- smoke test: pass/fail

Work completed:
- 

Verification evidence:
- commands:
- key outputs:

Files changed:
- 

Git commit:
- <hash> <message>

Next candidate features:
- F-xxx

Open risks/blockers:
- 
```

## `init.sh` template
Use deterministic startup and mandatory automated baseline end-to-end checks.

```bash
#!/usr/bin/env bash
set -euo pipefail

# Start from repository root.
ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$ROOT_DIR"

# Replace placeholders during initialization.
DEV_COMMAND="__SET_DEV_COMMAND__"
SMOKE_E2E_COMMAND="__SET_SMOKE_E2E_COMMAND__"

if [[ "$DEV_COMMAND" == __SET_* || "$SMOKE_E2E_COMMAND" == __SET_* ]]; then
  echo "init.sh is not initialized with concrete commands" >&2
  exit 1
fi

eval "$DEV_COMMAND" &
DEV_PID=$!
trap 'kill "$DEV_PID"' EXIT

# Optional: wait for readiness before smoke test.
# HEALTHCHECK_COMMAND="curl -sf http://127.0.0.1:3000/healthz"
# until eval "$HEALTHCHECK_COMMAND"; do sleep 1; done

eval "$SMOKE_E2E_COMMAND"
```

## Coding-Agent Usage of `init.sh`
1. Read `init.sh` at session start to understand startup and verification behavior.
2. Execute `init.sh` before implementing any feature.
3. If `init.sh` fails, fix baseline first and do not continue feature development.

## Coding Session Update Rules
1. Read all handoff artifacts and `init.sh` before coding.
2. Execute `init.sh` and pass baseline checks before feature work.
3. Select one highest-priority `passes=false` feature.
4. Keep implementation and adjacent docs/comments orderly so a fresh agent can continue without unrelated cleanup.
5. Keep test integrity: do not remove, skip, or weaken tests to manufacture passing outcomes.
6. For UI features, run mandatory browser automation in this order: `playwright-mcp`, then `puppeteer-mcp`, then `chrome-devtools-mcp`.
7. If one UI tool is unavailable, record evidence and proceed to the next tool in the required order.
8. If all three UI tools are unavailable, stop as blocked; do not flip `passes`.
9. Flip only that feature's `passes` from `false` to `true` when verification is complete.
10. Require repository-root `scripts/validate_feature_list_edits.sh` to exist and run with `--feature-id` for the selected feature; require `OK` output before commit. If missing or broken, stop and repair initializer artifacts before continuing.
11. Enforce strict git workflow: commit durable progress, rollback bad paths to known-good state, and leave reviewable history (prefer one clean feature commit).
Use command templates:
```bash
# Session base
SESSION_BASE_COMMIT="$(git rev-parse HEAD)"

# Selected-feature scope only (fill with paths intentionally edited this session)
SESSION_SCOPE_PATHS=("path/to/file1" "path/to/dir2")

# Rollback wrong uncommitted edits only in selected-feature scope
git restore --staged --worktree -- "${SESSION_SCOPE_PATHS[@]}"

# Rollback wrong local-only session commits without discarding unrelated changes
git reset --keep "$SESSION_BASE_COMMIT"

# Optional: squash noisy local-only commits into one final feature commit
git reset --soft "$SESSION_BASE_COMMIT"
git commit -m "F-001: concise feature outcome"
```
If commits were already shared, use `git revert <commit>` rather than rewriting published history.
Never use repository-wide destructive rollback commands (`git restore --staged --worktree .`, `git reset --hard`) without explicit user approval.
12. Append progress block and commit with selected-feature scope clean and no unintended drift.
13. If blocked or verification fails, do not flip `passes`; record blocker evidence in `claude-progress.txt`.
