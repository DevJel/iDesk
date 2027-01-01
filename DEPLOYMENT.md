# iDesk Deployment Guide

## Deployment model

iDesk currently has two runtime parts: a Vite-built React frontend (output: dist/) and an Express API started from server.ts. It also persists workspace data to data/idesk-store.json and stores admin sessions in process memory.

**A static upload of dist/ is not a complete deployment.** Static hosting does not execute Express, provide its API routes, or preserve server-side workspace data. Deploy the Node service separately and configure the frontend to reach its HTTPS API origin, or use a Node-capable host that serves both.

The current persistence/session design is for controlled single-process use. Do not scale horizontally or use ephemeral serverless filesystems until storage and sessions are migrated.

## Requirements

- Node.js 18+ (prefer a supported LTS release).
- Persistent writable storage for data/.
- HTTPS termination and a process supervisor.
- Environment variables configured by the hosting platform.
- A consistent package manager and committed lockfile.

## Build and run

~~~
npm install
npm run lint
npm run build
npm start
~~~

Development: npm run dev. The server listens on 0.0.0.0 and uses PORT, default 3000. Current package scripts are dev, start, build, and lint; no test script is declared.

## Environment

Configure values server-side. The repository .env.example lists:
- PORT — HTTP listening port.
- NODE_ENV — set production for production runtime.
- ADMIN_ACCESS_PASSCODE — optional admin passcode.
- META_VERIFY_TOKEN and META_APP_SECRET — Meta webhook verification/signature settings.
- WHATSAPP_ACCESS_TOKEN and WHATSAPP_PHONE_NUMBER_ID — WhatsApp Business Cloud API.
- MESSENGER_PAGE_ACCESS_TOKEN — Messenger.
- INSTAGRAM_ACCESS_TOKEN — Instagram.
- EMAIL_WEBHOOK_SECRET — inbound email webhook shared secret.

The current package does not declare dotenv. Do not assume a local .env file is automatically loaded; use platform environment settings or add and verify a dotenv loader intentionally. Never expose secrets through frontend-prefixed variables or commit real values.

## Persistent storage

The server writes data/idesk-store.json beneath the application directory. Attach a durable volume at that path, ensure the service account can write to it, restrict permissions, and back it up before releases. Test restore into a separate environment. Ephemeral filesystems are unsuitable. Multiple replicas can overwrite data and do not share in-memory sessions.

## Network and proxy

- Serve HTTPS only.
- Proxy to the Node process without exposing internal ports.
- Set request-size and timeout limits.
- Restrict CORS to trusted origins if cross-origin requests are enabled; verify the deployed server configuration.
- Apply rate limits to authentication and inbound webhook routes.
- Redact tokens, passcodes, customer content, and authorization headers from logs.

## Release procedure

1. Review branch, commit, and diff.
2. Install from the committed lockfile.
3. Run npm run lint and npm run build.
4. Smoke-test API and user workflows in staging.
5. Back up the data file.
6. Deploy the exact tested commit.
7. Verify login, ticket CRUD/replies, customer workflows, restart persistence, and webhook handling.
8. Monitor errors and roll back if critical flows fail.

## Platform notes

Static Pages hosting can serve dist/ but cannot run the Express server. The repository does not currently include a verified Workers/Pages Functions adapter or production database binding. A complete deployment needs a separate Node API service or an intentionally implemented serverless adapter.

No Dockerfile or provider-specific deployment manifest is currently documented as part of the repository root. Do not invent deployment commands for a platform before verifying its configuration.

## Acceptance checklist

- [ ] Correct commit and branch deployed.
- [ ] Supported Node runtime and HTTPS.
- [ ] Required secrets configured server-side.
- [ ] Persistent data volume survives restart.
- [ ] Admin setup/login/logout tested.
- [ ] Ticket/customer workflows tested.
- [ ] Webhook signatures tested with provider payloads.
- [ ] Backup and restore tested.
- [ ] Monitoring and rollback target ready.

A successful build is not a production sign-off.
