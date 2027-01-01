# iDesk Deployment Guide

## Deployment model

iDesk currently has two runtime parts: a Vite-built React frontend (output: `dist/`) and an Express API started from `server.ts`. It persists workspace data to `data/idesk-store.json`; some session state is held in process memory.

**A static upload of `dist/` is not a complete deployment.** Static hosting does not execute Express, provide its API routes, or preserve server-side workspace data. Deploy the Node service on a Node-capable host with durable storage, or implement and verify a serverless adapter and database before using a serverless platform.

## Requirements

- Node.js 18+ (prefer a supported LTS release).
- Persistent writable storage for `data/`.
- HTTPS termination and a process supervisor.
- Environment variables configured by the hosting platform.
- A consistent package manager and committed lockfile.

## Build and run

```sh
npm install
npm run lint
npm run build
npm start
```

Development: `npm run dev`. The server listens on `0.0.0.0` and uses `PORT`, default `3000`. Current package scripts are `dev`, `start`, `build`, and `lint`; no test script is declared.

## Required and optional environment variables

All values below are server-side only. Never use a `VITE_*` prefix for secrets, put populated values in source control, or send secrets to the browser.

| Variable | Required? | Purpose / setup |
|---|---|---|
| `NODE_ENV` | Production: yes | Set to `production` for production behavior. |
| `PORT` | Host-dependent | Listening port; use the port assigned by the hosting platform, otherwise defaults to `3000`. |
| `ADMIN_ACCESS_PASSCODE` | Recommended | Strong, unique passphrase for the Admin passcode gate. Keep separate from Super Admin login credentials. |
| `SUPER_ADMIN_USERNAME` | If using env bootstrap | Super Admin username. |
| `SUPER_ADMIN_PASSWORD` | If using env bootstrap | Strong, unique Super Admin password. Never reuse the Admin passcode. |
| `SUPER_ADMIN_EMAIL` | If using env bootstrap | Super Admin account email. |
| `SUPER_ADMIN_NAME` | If using env bootstrap | Super Admin display name. |
| `GEMINI_API_KEY` | Optional | Server-side Gemini access for AI-assisted features. |
| `META_VERIFY_TOKEN` | If Meta webhooks are enabled | Private verification string configured identically in the Meta webhook subscription. |
| `META_APP_SECRET` | If Meta signature validation is enabled | Meta app secret used to validate signed webhook requests. |
| `WHATSAPP_ACCESS_TOKEN` | If WhatsApp is enabled | WhatsApp Business Cloud API access token. |
| `WHATSAPP_PHONE_NUMBER_ID` | If WhatsApp is enabled | Phone-number ID from the WhatsApp Business account. |
| `MESSENGER_PAGE_ACCESS_TOKEN` | If Messenger is enabled | Facebook Page access token. |
| `INSTAGRAM_ACCESS_TOKEN` | If Instagram is enabled | Instagram messaging access token. |
| `EMAIL_WEBHOOK_SECRET` | If inbound email webhook is enabled | Shared secret expected in the `x-email-webhook-secret` request header. |

The repository's `.env.example` is the blank template for these names. The application package does not declare `dotenv`; do not assume a local `.env` file is loaded automatically. Use the hosting provider's environment/secret manager, or deliberately add and test a dotenv loader for local development.

### Secret generation and handling

- Generate independent random values for `ADMIN_ACCESS_PASSCODE`, `SUPER_ADMIN_PASSWORD`, `META_VERIFY_TOKEN`, and `EMAIL_WEBHOOK_SECRET`; do not use sample values from documentation.
- Use a password manager or a cryptographically secure generator. For example, generate a 32-byte random value locally with `openssl rand -hex 32` for webhook verification/shared secrets.
- Store provider-issued API tokens exactly as issued; do not regenerate them locally.
- Grant the smallest provider permissions needed and rotate credentials after suspected exposure or staff changes.
- Do not paste secret values into chat, GitHub issues, commits, screenshots, or frontend configuration.
- Keep separate credentials for development, staging, and production.

### Super Admin bootstrap behavior

The current server calls `syncEnvSuperAdmin()` during startup. When both `SUPER_ADMIN_USERNAME` and `SUPER_ADMIN_PASSWORD` are set, it validates the username, creates or synchronizes the Super Admin agent and password credential, and persists the change. The username must be 3–48 characters using lowercase letters, digits, periods, underscores, or hyphens. Email defaults to `<username>@work.jelvan.pro` if `SUPER_ADMIN_EMAIL` is absent or invalid; the display name defaults to `Super Admin`.

Set all four variables together, then restart the Node service. Use the app's actual Super Admin login flow to verify access. Changing `SUPER_ADMIN_PASSWORD` updates the stored credential at startup. Do not publish or guess a default username/password.

## Persistent storage and runtime limitations

The server writes `data/idesk-store.json` beneath the application directory. Attach a durable writable volume at `data/`, ensure the service account can write to it, restrict filesystem permissions, and back it up before releases. Test restore into a separate environment.

The current JSON-file store and in-memory session map are designed for a controlled single-process deployment. Do not scale horizontally or use ephemeral serverless filesystems until storage and sessions are migrated to shared durable services. A restart may invalidate in-memory sessions.

## Network and security

- Serve HTTPS only.
- Proxy to the Node process without exposing internal ports.
- Set request-size and timeout limits.
- Restrict CORS to trusted origins if cross-origin requests are enabled; verify the deployed server configuration.
- Apply rate limits to authentication and inbound webhook routes.
- Validate provider webhook signatures and reject replayed/invalid events.
- Redact tokens, passcodes, customer content, and authorization headers from logs.
- Do not expose the Express API directly to the public internet without the required authentication, authorization, and abuse protections.

## Release procedure

1. Review branch, commit, and diff.
2. Install from the committed lockfile.
3. Run `npm run lint` and `npm run build`.
4. Smoke-test API and user workflows in staging.
5. Back up the data file.
6. Deploy the exact tested commit.
7. Verify login, ticket CRUD/replies, customer workflows, restart persistence, and webhook handling.
8. Monitor errors and roll back if critical flows fail.

## Platform notes

Static Pages hosting can serve `dist/` but cannot run the Express server. The repository does not currently include a verified Workers/Pages Functions adapter or production database binding. A complete deployment needs a separate Node API service or an intentionally implemented serverless adapter.

No Dockerfile or provider-specific deployment manifest is documented as part of this deployment guide. Do not invent deployment commands for a platform before verifying its configuration.

## Acceptance checklist

- [ ] Correct commit and branch deployed.
- [ ] Supported Node runtime and HTTPS.
- [ ] Required secrets configured server-side.
- [ ] Persistent data volume survives restart.
- [ ] Admin setup/login/logout tested.
- [ ] Super Admin bootstrap/login verified if enabled.
- [ ] Ticket/customer workflows tested.
- [ ] Webhook signatures tested with provider payloads.
- [ ] Backup and restore tested.
- [ ] Monitoring and rollback target ready.

A successful build is not a production sign-off.
