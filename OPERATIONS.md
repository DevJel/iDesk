# iDesk Operations Runbook

## Service overview

- Node.js process running server.ts.
- Default port 3000; configurable with PORT.
- Workspace file: data/idesk-store.json.
- Admin sessions: currently in process memory.
- Frontend build: dist/.

The process-local session model means restarts invalidate admin sessions. JSON persistence requires durable writable disk and is not safe for concurrent independent replicas.

## Routine checks

After deployment/restart:
1. Confirm process state and listening port.
2. Open the application and verify API connectivity.
3. Test admin login and logout.
4. Create a non-production ticket and verify it persists after restart.
5. Review logs for JSON parse, filesystem, webhook, and request errors.
6. Test outbound webhooks with a controlled receiver.

Do not configure monitoring against a health endpoint until one exists and its readiness semantics are verified.

## Backup

Before upgrades or risky changes:
- Stop writes or use a maintenance window.
- Copy data/idesk-store.json to encrypted, access-controlled backup storage.
- Record timestamp, deployed commit, and checksum.
- Keep retention aligned with the organization's data policy.
- Never commit backups to Git.

A raw copy during writes may be inconsistent. Use a controlled maintenance window until transactional database backups are available.

## Restore

1. Stop the application.
2. Preserve a copy of the current data file.
3. Restore the chosen backup to data/idesk-store.json.
4. Verify ownership and permissions.
5. Start the service and inspect logs.
6. Validate representative tickets, customers, agents, and audit records.
7. Record restore point and possible data-loss window.

Never overwrite the only copy of current data.

## Incident response

### Application unavailable
Check process state, platform events, port binding, disk capacity, and recent releases. Review startup/filesystem errors. Roll back to a known-good commit if the issue began after deployment.

### Workspace empty or unavailable
Do not initialize a fresh workspace over existing data. Verify the persistent volume is mounted at the expected application path and that data/idesk-store.json exists and is readable. Preserve the original file before recovery.

### Admin login/session failure
Check server-side ADMIN_ACCESS_PASSCODE configuration. Remember process restart clears in-memory sessions. Never request passcodes or bearer tokens from users. Rotate credentials if exposure is suspected.

### Webhook failure
Check destination URL, TLS, provider signature settings, and configured secrets. Review receiver status/logs. Current delivery code does not provide a documented durable retry queue; verify duplicate handling before replaying events.

## Security incident

Restrict access, preserve relevant logs without copying secrets or unnecessary customer data, rotate exposed credentials, identify affected records/time range, and assess backups before restore. Document containment, recovery, root cause, and follow-up actions.

## Release record

Record commit SHA, deployment timestamp, backup reference, non-secret configuration changes, smoke-test results, rollback target, known issues, and follow-up owner.
