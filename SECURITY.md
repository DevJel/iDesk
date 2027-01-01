# Security Policy

## Reporting a vulnerability

Do not publish exploit details, credentials, customer records, or active attack traces in a public issue. Report suspected vulnerabilities privately to repository maintainers through an available private security reporting channel. Include impact, affected commit/version, reproduction conditions, and safe evidence. Do not access or alter another user's data.

## Data handled

iDesk may handle customer contact details, support conversations, internal notes, agent identities, and administrative settings. Treat these as confidential and minimize collection, access, retention, and logging.

## Known implementation risks

1. **Agent identity:** caller resolution reads x-agent-id. A client-controlled header is not proof of identity and must not authorize privileged actions.
2. **Session storage:** admin sessions are in process memory and are not shared across replicas or restarts.
3. **Persistence:** workspace data is stored in a local JSON file, without transactional concurrency controls.
4. **Authorization coverage:** every route, including reads, exports, webhook, and administrative endpoints, requires a route-by-route audit.
5. **Webhook egress:** private/loopback URL checks exist, but DNS rebinding, redirects, and evolving network ranges require additional controls and tests.
6. **Inbound webhooks:** provider signatures and shared secrets must be configured and tested. Optional/unconfigured verification must not be mistaken for production security.
7. **Abuse controls:** rate limiting, brute-force protection, payload limits, and alerting must be verified.

These are known risks, not claims that an exploit has occurred.

## Required controls

- HTTPS for user and provider traffic.
- Secrets held in the hosting provider's secret manager.
- Strong, unique admin credentials and rotation after exposure.
- Server-verified identity and server-side permission checks on every protected route.
- Secure, expiring, revocable sessions.
- CSRF protection when cookie authentication is used.
- Input validation and size bounds for IDs, strings, arrays, URLs, and webhook payloads.
- Mandatory provider signature verification in production.
- Rate limits and request body limits.
- Redaction of credentials and sensitive content from logs.
- Encrypted backups and restricted access to persistent data.
- Dependency updates and vulnerability review.
- Defined retention and deletion policies for customer data.

## Secret handling

Never commit real .env files, private keys, API tokens, passcodes, session cookies, or production data. The committed .env.example contains placeholders only. If a secret is exposed, revoke or rotate it immediately; deleting it from the latest commit is not sufficient.

## Review checklist

- [ ] Every protected route authenticates a server-verified principal.
- [ ] Every protected route checks required permission.
- [ ] Client headers cannot impersonate agents.
- [ ] Admin sessions expire and revoke safely.
- [ ] Webhook signatures are mandatory in production.
- [ ] SSRF protections cover DNS resolution and redirects.
- [ ] Rate limits and payload limits are active.
- [ ] Audit logs omit secrets.
- [ ] Backup access and restore are tested.
- [ ] Dependency and build checks pass.
