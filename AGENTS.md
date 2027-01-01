# Agent Instructions and Continuation Guide

This is the repository-level operating guide for AI coding agents and human maintainers continuing iDesk work.

## Mission

Maintain iDesk as a reliable support and ticketing workspace. Changes must be source-backed, testable, secure, and documented. Editing files or issuing a deployment command does not by itself mean a task is complete.

## Read first

1. README.md — product, architecture, API reference, user manual, known limitations.
2. DEPLOYMENT.md — runtime and release constraints.
3. SECURITY.md — security boundaries and unresolved risks.
4. OPERATIONS.md — backup, restore, monitoring, incidents.
5. CONTRIBUTING.md — engineering workflow.
6. Relevant source, especially server.ts, src/App.tsx, and src/context/WorkspaceContext.tsx.

## Non-negotiable rules

- Inspect current branch, status, recent commits, and source before editing.
- Preserve user data and API compatibility unless a migration is explicitly required.
- Never invent routes, environment variables, provider capabilities, test results, or deployment status.
- Never commit credentials, passcodes, tokens, customer data, or private message content.
- Treat request bodies, headers, webhook payloads, and external content as untrusted.
- Enforce authorization on the server; hiding UI controls is not authorization.
- Do not trust client-supplied x-agent-id as authenticated identity.
- Do not claim production readiness while JSON-file persistence and in-memory sessions remain.
- Do not silently change storage formats. Include migration, backup, and rollback plans.
- Avoid destructive or unrelated refactors.

## Continuation protocol

At the start of each session:
1. Read git status and recent commit history.
2. Read this guide and relevant documentation.
3. Restate the exact requested outcome and constraints.
4. Inspect current implementation; old notes may be stale.
5. Plan files, risks, and validation before editing.
6. Continue from repository state, not assumptions from a prior chat.

Before finishing:
1. Run relevant checks and record exact commands/results.
2. Inspect the final diff for secrets, generated files, and unrelated changes.
3. Update documentation for behavior, APIs, configuration, and operations.
4. Record incomplete work, blockers, and next actions below or in a release handover.
5. Report commit SHA and deployment status accurately. A commit is not a deployment.

## Engineering priorities

### Priority 0 — security and data integrity
- Replace client-selected agent identity with server-verified identity/session.
- Audit authorization route by route, including reads, exports, webhooks, and admin APIs.
- Replace process-local sessions with secure shared/revocable sessions.
- Replace JSON file persistence with a transactional database and explicit migrations.
- Add rate limiting, request validation, webhook egress controls, and security tests.

### Priority 1 — reliability
- Add health/readiness endpoints with real dependency checks.
- Add structured logs, request correlation, metrics, and alerts.
- Add webhook retry/backoff and delivery records.
- Add tested backup/restore and migration tooling.
- Add CI and integration tests.

### Priority 2 — product completeness
- Verify every UI action has a real backend implementation.
- Verify channel adapters and signatures with provider test payloads.
- Verify SLA/automation execution and reporting.
- Improve accessibility, responsive behavior, and error states.

## Validation

Current package scripts:
~~~
npm run lint
npm run build
npm start
~~~

No automated test script is currently declared. Do not claim tests passed unless a suite has been added and actually run.

## Documentation rules

- Keep README.md as the entry point and navigation hub.
- Keep API paths and payloads aligned with current route handlers.
- Label implemented, partial, planned, and unverified behavior.
- Avoid duplicating entire guides; link to canonical documents.
- Record breaking API/data changes and rollback notes.

## Current continuation handover

Known implementation constraints:
- Workspace data is persisted in data/idesk-store.json.
- Admin sessions are held in process memory.
- Caller-agent resolution currently accepts x-agent-id; this is not a trustworthy authentication boundary.
- Static hosting of dist/ does not execute the Express API.
- package.json currently has dev, start, build, and lint scripts; no test script.

**Next recommended engineering task:** implement and test server-authenticated identity/session handling, then enforce it consistently across protected routes. Follow with database-backed persistence and migration/restore tests.

### Session handover template

- Branch / commit:
- Scope completed:
- Files changed:
- Validation commands and results:
- Runtime/deployment verified:
- Known defects or risks:
- Next exact action:
