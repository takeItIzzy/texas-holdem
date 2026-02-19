# Initializer Intake

Use this checklist during the first session only. Ask the minimum set required to remove ambiguity.

## Ask User
1. What product outcome must be achieved first (MVP goal)?
2. Who is the primary user and what is the main use case?
3. What framework or stack is required or preferred (frontend/backend/runtime)?
4. What constraints are mandatory (deadline, security, compliance, dependency limits)?
5. What acceptance criteria define success for the first milestone?
6. What integrations or external services are required?
7. What non-functional requirements matter most (performance, reliability, accessibility)?
8. What deployment target is expected (local, container, cloud platform)?
9. What baseline smoke command is approved, and are any of these UI automation tools disallowed in this environment: Playwright MCP, Puppeteer MCP, chrome-devtools MCP?

## Analyze Answers
1. Build `framework_profile`:
- package manager
- run/test/build commands
- directory conventions
- required services
2. Build `verification_profile`:
- end-to-end automation tool
- baseline smoke command run by `init.sh`
- expected evidence format in `claude-progress.txt`
- enforce `ui_e2e_tool_order` as:
- `playwright-mcp`
- `puppeteer-mcp`
- `chrome-devtools-mcp`
- record any environment constraints that block a tool, with fallback expectations
3. Build comprehensive feature decomposition:
- split all requirements into end-to-end features
- include happy-path, edge-case, and error-recovery flows
- include critical non-functional checks as explicit verifiable features
4. Build requirement-to-feature coverage mapping:
- map each user requirement to one or more feature IDs
- require zero unmapped requirements before handoff
5. Prioritize:
- must-have first
- high-risk dependencies early
- minimize cross-feature coupling
6. Translate into artifact files:
- `project-context.json`
- `feature_list.json` with all `passes=false` and explicit requirement traceability
- `init.sh` baseline startup + automated end-to-end smoke test with concrete commands
- `claude-progress.txt` initial checkpoint
- repository-root `scripts/validate_feature_list_edits.sh` copied from this skill's bundled script and validated with `--self-check`
7. Encode test integrity constraints:
- state explicitly that existing tests and acceptance steps must not be weakened during coding
- require explicit user approval for any test or acceptance-step edits
8. Encode feature-list immutability constraints:
- apply `references/handoff-artifacts.md#feature-list-immutability-contract` as written
- require mandatory validator execution with `--feature-id` before commit
9. Encode strict git constraints:
- apply command templates from `references/handoff-artifacts.md#coding-session-update-rules`
- forbid repository-wide destructive rollback commands without explicit user approval

## Intake Guardrails
- Avoid open-ended brainstorming when concrete requirements are available.
- Convert vague language into explicit acceptance steps.
- Flag unknowns in `project-context.json` instead of guessing silently.
- Reject initialization if `feature_list.json` does not comprehensively cover target functionality.
- Reject initialization if e2e tool or smoke command is undefined.
- Reject initialization if required UI automation fallback order is missing from `project-context.json`.
- Reject initialization if `init.sh` still contains TODO markers or unresolved placeholders.
- Reject initialization if repository-root `scripts/validate_feature_list_edits.sh` is missing or fails `bash scripts/validate_feature_list_edits.sh --self-check`.
- End initializer session only after artifacts are executable and readable by a fresh agent.
