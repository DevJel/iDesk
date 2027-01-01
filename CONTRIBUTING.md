# Contributing to iDesk

Changes should preserve data integrity, enforce server-side authorization, and keep product behavior and documentation aligned.

## Setup

Requirements: Node.js 18+ and the package manager matching the committed lockfile.

~~~
npm install
npm run dev
~~~

The Express server defaults to port 3000 and accepts PORT as an override.

## Workflow

1. Read AGENTS.md, README.md, and relevant security/deployment guidance.
2. Inspect the current implementation and Git diff.
3. Identify API compatibility, authorization, and data migration implications.
4. Create a focused branch from current main.
5. Implement the smallest complete change.
6. Validate input and enforce authorization at the server boundary.
7. Add tests for success, invalid input, unauthorized access, and failure paths.
8. Update API, user, deployment, and security docs as appropriate.
9. Run npm run lint and npm run build.
10. Review the diff for secrets, unrelated changes, and generated artifacts.

## Commit style

Use descriptive conventional-style messages:
- feat(tickets): add bulk assignment validation
- fix(auth): reject expired admin sessions
- docs: clarify API deployment requirements
- test(rbac): cover viewer write restrictions

## Pull request checklist

- [ ] Scope and rationale are clear.
- [ ] No secrets or customer data are included.
- [ ] Server-side authorization is enforced.
- [ ] Input and error handling are covered.
- [ ] Tests/build checks were actually run and results recorded.
- [ ] Data migrations include backup and rollback guidance.
- [ ] Documentation reflects actual behavior.
- [ ] Deployment impact is explained.
