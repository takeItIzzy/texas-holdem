---
name: long-running-coding-handoff
description: "Build and enforce a strict two-stage harness for long-running coding across many context windows. Initialize once with focused user intake and structured artifacts, then run repeated coding sessions from repository state with immutable feature scope (only selected feature passes may flip false-to-true), strong e2e verification, and scoped non-destructive git recovery. Use when tasks span multiple sessions and require hard guardrails against false completion, drift, weak verification, unsafe rollback, or low-quality handoff documentation."
---

# Long-Running Coding Handoff

Run a strict initializer-agent and coding-agent workflow for multi-session engineering tasks. Ask user questions only in initialization unless hard-blocked later.

## Required Artifacts

Create and maintain these files at repository root:
- `project-context.json`
- `feature_list.json`
- `claude-progress.txt`
- `init.sh`
- `scripts/validate_feature_list_edits.sh`

Treat missing or unreadable artifacts as a blocker.
Treat `scripts/validate_feature_list_edits.sh` as a repository-local runtime dependency.
Use this skill's bundled `scripts/validate_feature_list_edits.sh` as source-of-truth and install a fresh copy into repository-root `scripts/` during initialization.

Use templates and contracts from `references/handoff-artifacts.md`.
Resolve all `references/` and `scripts/` paths relative to this skill directory.

## Workflow
### Phase 1: Initializer Agent (one-time intake)
1. Ask only high-impact missing questions from `references/initializer-intake.md`.
2. Convert answers into explicit requirements with IDs.
3. Build a comprehensive `feature_list.json` that covers happy paths, edge cases, failure/recovery, and critical non-functional expectations.
4. Ensure all features start with `passes=false` and have stable feature IDs.
5. Set UI end-to-end tool order in `project-context.json.verification_profile.ui_e2e_tool_order` as:
- `playwright-mcp`
- `puppeteer-mcp`
- `chrome-devtools-mcp`
6. Build `project-context.json`, `feature_list.json`, `claude-progress.txt`, and `init.sh` at repository root.
7. Install validator script into repository root:
- Ensure repository-root `scripts/` exists.
- Copy bundled `scripts/validate_feature_list_edits.sh` from this skill directory into repository-root `scripts/validate_feature_list_edits.sh`.
- Run `bash scripts/validate_feature_list_edits.sh --self-check`; treat non-zero exit as initialization failure.
8. Initialize `init.sh` with real commands. Do not leave TODO markers or unresolved placeholders.
9. Execute `init.sh` once. If it fails, fix setup before handoff.
10. Create an initial git commit containing baseline setup, artifacts, and validator script.
11. End with explicit next-session instructions and the next candidate feature ID.
12. Stop immediately after completing initializer deliverables. Do not execute Phase 2 in the same session or context window; require a fresh coding-agent session for subsequent work.

### Phase 2: Coding Agent (repeatable autonomous sessions)
Do not ask user questions unless blocked by missing credentials, permissions, or external systems.

For every coding session, follow this exact protocol:
1. Reconstruct state:
- Run `pwd`.
- Read `project-context.json`, `feature_list.json`, `claude-progress.txt`, and `init.sh`.
- Run `git log --oneline -20`.
2. Gate baseline:
- Execute `init.sh` before any feature work.
- If baseline checks fail, repair baseline first and record the repair in `claude-progress.txt`.
3. Select work:
- Choose exactly one highest-priority feature with `passes=false`.
- Do not implement multiple features in one session.
4. Record git session base and scope:
- Run `git rev-parse HEAD` and store as `SESSION_BASE_COMMIT`.
- Define `SESSION_SCOPE_PATHS` as the minimal file/dir set intentionally edited for the selected feature.
- Exclude unrelated pre-existing dirty files from `SESSION_SCOPE_PATHS`.
5. Implement incrementally and keep repository merge-ready, orderly, and well-documented for the next fresh-session agent.
6. Verify from user perspective:
- Run automated end-to-end verification for the selected feature.
- For UI flows, browser automation is mandatory in this strict fallback order:
- `playwright-mcp`
- `puppeteer-mcp`
- `chrome-devtools-mcp`
- If one tool is unavailable or fails for environment reasons, record evidence in `claude-progress.txt` and move to the next tool in order.
- If all three tools are unavailable or unusable, stop as blocked and do not flip `passes`.
- Do not rely only on unit tests, static checks, or API spot checks.
7. Update artifacts:
- In `feature_list.json`, change only `passes` for the selected feature from `false` to `true` after successful verification.
- Use repository-root validator `scripts/validate_feature_list_edits.sh`. If missing or unreadable, stop and repair/re-run initialization before continuing.
- Run the immutability validator before commit:
- `bash scripts/validate_feature_list_edits.sh --after feature_list.json --feature-id SELECTED_FEATURE_ID`
- If validation fails, rollback unauthorized edits and do not commit.
- Append structured notes and evidence to `claude-progress.txt`.
8. Apply strict git discipline from `references/handoff-artifacts.md#coding-session-update-rules`:
- Use git commits for all durable progress.
- If verification fails after code edits, rollback only `SESSION_SCOPE_PATHS` to a known-good state before continuing.
- Keep selected-feature history reviewable (prefer one descriptive commit; avoid noisy WIP messages).
- If user requests squash/rebase history rewrite for the current scope, rewrite `claude-progress.txt` in the same session so progress evidence matches post-rewrite commits.
- During squash/rebase rewrite, replace superseded per-commit progress entries with one consolidated entry for the rewritten scope.
- Record final kept commit hash/message in the consolidated `claude-progress.txt` entry, and remove stale references to dropped commit hashes.
9. Commit with a descriptive message and leave selected-feature scope clean and reviewable for the next session.
10. If blocked, log blocker details and stop; do not flip `passes`.

## Artifact Contract
- Treat `project-context.json` as source of truth for framework profile, architecture, commands, and constraints.
- Treat `feature_list.json` as source of truth for complete scope coverage and completion state.
- Treat `claude-progress.txt` as source of truth for cross-session handoff narrative.
- Keep `claude-progress.txt` synchronized with current git history; after squash/rebase history rewrites, update or consolidate affected progress entries before ending session.
- Treat `init.sh` as source of truth for startup and mandatory automated baseline verification flow. Read it before executing it each session.
- Treat repository-root `scripts/validate_feature_list_edits.sh` as mandatory runtime guardrail; repair initializer artifacts if it is missing.
- Keep `feature_list.json` immutable during coding except one selected feature `passes` flip from `false` to `true`.
- Follow the canonical immutability contract in `references/handoff-artifacts.md#feature-list-immutability-contract`.
- Follow command templates and rollback/squash rules in `references/handoff-artifacts.md#coding-session-update-rules`.
- Never delete or weaken acceptance steps to make a failing feature appear complete.
- Never delete, disable, or soften existing tests to force passing results.
- Treat `project-context.json.verification_profile.ui_e2e_tool_order` as mandatory UI verification order.

## Decision Rules
- Ask user questions in initializer phase only, unless hard-blocked later.
- Treat the phase boundary as a hard stop; never run Phase 1 and Phase 2 in one session.
- Prefer deterministic files (JSON, scripts, commit history) over free-form narrative.
- Prefer one-feature slices that can be implemented and verified in one session.
- Prefer repair/revert over stacking changes on broken baseline.
- Prefer scoped rollback over repository-wide destructive reset.
- Prefer fixing product code over modifying tests.
- Leave code and adjacent docs clear enough that the next agent can start a new feature without unrelated cleanup or reverse-engineering.
- Never discard unrelated pre-existing workspace changes when recovering from a bad implementation path.
- Reject "done" claims without automated end-to-end verification evidence.
- Reject "done" claims while required features remain with `passes=false`.
- Refuse to mark a feature passing if end-to-end verification did not run successfully.
- For UI features, reject completion if browser automation was not attempted in required fallback order.
- Reject completion if selected-feature scope has unintended dirty state at session end.

## Definition of Done (per feature)
Mark a feature as passing only when all are true:
1. End-to-end behavior matches acceptance steps.
2. Automated end-to-end verification has executed successfully with recorded evidence (UI: `playwright-mcp` -> `puppeteer-mcp` -> `chrome-devtools-mcp` fallback order).
3. Baseline verification from `init.sh` still passes after changes.
4. Critical path regressions are checked.
5. Existing tests and acceptance steps were not weakened; any test edits were explicitly user-approved.
6. `feature_list.json` drift gate passed via `scripts/validate_feature_list_edits.sh --after feature_list.json --feature-id SELECTED_FEATURE_ID`.
7. Code changes are committed with meaningful, reviewable history (prefer one clean feature commit and avoid noisy WIP messages).
8. Code and adjacent docs/comments are clear enough for a fresh agent to continue without unrelated cleanup.
9. `claude-progress.txt` captures what changed, evidence, and next candidate task.
10. If commit history was rewritten (squash/rebase), `claude-progress.txt` was rewritten in the same scope so all retained entries match current commits.

## References
- Intake question set and analysis method: `references/initializer-intake.md`
- Artifact schemas and templates: `references/handoff-artifacts.md`
- Edit guardrail validator: `scripts/validate_feature_list_edits.sh`
