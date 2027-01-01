# iDesk — Customer Support & Ticketing Workspace

> A React and TypeScript customer-support workspace with ticket operations, customer records, agent administration, SLA workflows, knowledge-base content, automation configuration, and omnichannel intake.

**Repository:** [DevJel/iDesk](https://github.com/DevJel/iDesk)  
**Default branch:** `main`  
**Application type:** Web application with a React frontend and an Express API server.

---

## Contents

- [1. Product overview](#1-product-overview)
- [2. Feature catalogue](#2-feature-catalogue)
- [3. Technology and repository architecture](#3-technology-and-repository-architecture)
- [4. Architecture diagrams](#4-architecture-diagrams)
- [5. Getting started](#5-getting-started)
- [6. Runtime configuration and persistence](#6-runtime-configuration-and-persistence)
- [7. API reference](#7-api-reference)
- [8. Authentication and authorization](#8-authentication-and-authorization)
- [9. Data model](#9-data-model)
- [10. Operational workflows](#10-operational-workflows)
- [11. Application user manual](#11-application-user-manual)
- [12. Integration and webhook guide](#12-integration-and-webhook-guide)
- [13. Security, privacy and production-readiness](#13-security-privacy-and-production-readiness)
- [14. Testing and quality assurance](#14-testing-and-quality-assurance)
- [15. Deployment notes](#15-deployment-notes)
- [16. Troubleshooting](#16-troubleshooting)
- [17. Engineering case study](#17-engineering-case-study)
- [18. Roadmap](#18-roadmap)

---

## Root documentation and maintainer guides

The following repository-root documents provide the operational and engineering details that complement this README:

| Document | Purpose |
|---|---|
| [DEPLOYMENT.md](./DEPLOYMENT.md) | Runtime requirements, environment configuration, persistent storage, hosting model, release and acceptance checklist |
| [AGENTS.md](./AGENTS.md) | AI coding-agent instructions, continuation protocol, engineering priorities, and handover template |
| [CONTRIBUTING.md](./CONTRIBUTING.md) | Local setup, change workflow, validation, commit conventions, and pull-request checklist |
| [OPERATIONS.md](./OPERATIONS.md) | Routine operations, backup/restore, troubleshooting, and incident response |
| [SECURITY.md](./SECURITY.md) | Security reporting, known implementation risks, required controls, and review checklist |

**Terminology:** use *AI coding agent instructions* for AGENTS.md and *continuation handover* for the repeatable process of resuming engineering work across sessions. A handover records verified repository state, completed scope, test evidence, unresolved risks, and the next action; it is not a substitute for source inspection.

---

## 1. Product overview

iDesk is designed as a unified support operations workspace. It brings customer conversations, ticket lifecycle management, agent operations, service-level targets, internal knowledge, and administrative controls into one interface.

The product is intended to help a support team:

1. Capture a request from a supported channel.
2. Associate the request with a customer and account.
3. Create or update a ticket with classification, priority, and ownership.
4. Route and work the ticket through its lifecycle.
5. Track service-level commitments and operational activity.
6. Communicate progress and retain a useful history.
7. Measure support activity through dashboard and reporting views.

### Product principles

- **One operational record:** conversations and work should be traceable to a ticket.
- **Role-aware access:** administrative actions should be restricted by permission.
- **Consistent workflows:** ticket, customer, agent, and SLA operations should use predictable APIs.
- **Auditable administration:** sensitive workforce and security changes should leave an audit trail.
- **Integration-ready:** inbound channels and outbound webhooks should be isolated behind backend interfaces.
- **Responsive experience:** the workspace should remain usable on desktop, tablet, and mobile layouts.

### Current implementation boundary

This repository contains a React/Vite frontend and an Express/TypeScript server implementation. The server code currently includes JSON-file persistence and in-memory admin sessions. These are useful for development and single-process demonstrations, but are not a substitute for a production database or a horizontally scalable session store.

Do not interpret a successful frontend build or static hosting upload as proof that the API, persistence, authentication, or integrations are production-operational.

---

## 2. Feature catalogue

The following catalogue describes features represented in the application and backend source. Individual integrations still require valid provider credentials and deployment configuration.

### 2.1 Support workspace and ticket operations

- Ticket creation and ticket record updates.
- Ticket assignment and ownership workflows.
- Ticket replies and conversation history.
- Ticket status, priority, channel, classification, and tags.
- Ticket merge and related-ticket workflows where exposed by the UI.
- Customer association using customer identifiers and contact details.
- Ticket activity and notification records.
- SLA evaluation and overdue-ticket reporting.
- Webhook events for ticket creation, updates, replies, and SLA breaches.

**Typical ticket lifecycle**

`New → Open → Pending / On hold → Resolved → Closed`

Actual status labels and transition rules should be checked against the UI and the current server implementation before external automation depends on them.

### 2.2 Customer and account management

Customer records provide the identity and contact context for support work. Account records group customers or represent the organization they belong to.

Customer information may include:

- Name and email address.
- Phone and channel handles.
- Account association.
- Customer tier and location.
- Time zone and internal notes.
- Creation metadata.

The backend can create a customer automatically when an inbound channel message cannot be matched to an existing customer. Channel-specific handles can be used to match subsequent messages.

### 2.3 Knowledge base

- Article records with title and content fields.
- Article helpfulness voting.
- Helpful and not-helpful counters.
- Knowledge content available to support workflows.

Article quality, publication status, visibility, and public access should be governed by the deployed UI and access policy. Do not publish confidential internal material through a public knowledge endpoint.

### 2.4 Agent and workforce administration

Administrative functionality represented in the backend includes:

- Agent provisioning and profile updates.
- Role assignment and active/suspended state.
- Email uniqueness checks.
- Department membership.
- Skills and workload limits.
- Team creation and membership.
- Shift creation, update, activation, and removal.
- Routing-mode configuration.
- Protection against deleting, demoting, or suspending the last active administrator.
- Protection against deleting the currently authenticated agent.

### 2.5 Roles and permissions

The backend exposes a role-permission matrix. Permission keys are validated against the server's supported permission list. The Admin role retains core governance permissions to reduce accidental administrative lockout.

Permission checks must be enforced server-side. Hiding a button in the frontend is not authorization.

### 2.6 SLA and automation configuration

- SLA policy records.
- SLA evaluation endpoint.
- Breach notifications and webhook dispatch.
- Automation rule records.
- Macro records.
- Saved view records.

The existence of configuration CRUD does not by itself prove that every configured automation or macro has an execution engine. Confirm the relevant worker/handler before relying on a rule for business-critical processing.

### 2.7 Webhooks and omnichannel intake

The server includes webhook configuration and test functionality, with URL validation intended to block localhost and private-network targets. Supported webhook event names in the current implementation include:

- `ticket.created`
- `ticket.updated`
- `ticket.replied`
- `sla.breached`

Inbound conversation handling includes channel labels for Email, WhatsApp, Messenger, and Instagram. Provider-specific production integrations require verified webhook signatures, provider credentials, subscription setup, and delivery/retry handling.

### 2.8 Administration and audit

- Admin passcode setup and login.
- Admin session creation and logout.
- Admin overview metrics.
- Security policy settings.
- Role and permission administration.
- Admin audit history.
- Server activity log.

---

## 3. Technology and repository architecture

### Frontend

- React 19
- TypeScript
- Vite 8
- Tailwind CSS 4
- Reusable UI components and SVG iconography

### Backend

- Node.js runtime
- Express
- TypeScript
- JSON-file-backed workspace store in the current implementation
- In-memory admin session map in the current implementation
- HTTP fetch for outbound webhook delivery

### Repository orientation

The following paths are referenced by the current project structure and implementation:

| Path | Responsibility |
|---|---|
| `index.html` | Browser entry document / exported build artifact |
| `src/main.tsx` | React application bootstrap |
| `src/App.tsx` | Application shell and route/view composition |
| `src/context/WorkspaceContext.tsx` | Frontend workspace state and API coordination |
| `server.ts` | Express server, workspace persistence, API routes, admin and integration logic |
| `package.json` | Dependencies and npm scripts |
| `vite.config.ts` | Vite build and development configuration |
| `data/idesk-store.json` | Local JSON store path used by the server implementation, when present at runtime |

Use the actual source tree and package scripts as the source of truth if paths or commands change.

### Responsibility boundaries

- The frontend renders views, collects input, and calls backend APIs.
- The backend validates requests, applies business rules, mutates records, and returns JSON responses.
- The persistence layer stores workspace state.
- Integration handlers normalize inbound messages and dispatch outbound events.
- The authorization layer checks the caller's identity and permission before protected mutations.

---

## 4. Architecture diagrams

### 4.1 High-level application architecture

```mermaid
flowchart TB
    U[Support agent / administrator] --> UI[React + TypeScript UI]
    UI --> CTX[Workspace context and API client]
    CTX --> API[Express REST API]
    API --> AUTH[Authentication and permission checks]
    API --> DOMAIN[Ticket, customer, agent and SLA logic]
    DOMAIN --> STORE[(Workspace JSON store)]
    DOMAIN --> LOG[Activity and admin audit records]
    DOMAIN --> HOOK[Outbound webhook dispatcher]
    EXT[Email / WhatsApp / Messenger / Instagram providers] --> IN[Inbound channel normalization]
    IN --> DOMAIN
    HOOK --> EXT
```

### 4.2 Ticket intake and processing

```mermaid
sequenceDiagram
    participant C as Customer / Channel
    participant I as Inbound handler
    participant S as iDesk server
    participant D as Workspace store
    participant A as Support agent
    participant W as Webhook receiver

    C->>I: Submit message
    I->>S: Normalized sender, channel and message
    S->>D: Find or create customer
    S->>D: Find or create ticket
    S->>W: ticket.created event (when configured)
    S-->>I: Ticket result
    A->>S: Read and update ticket
    S->>D: Persist ticket and activity
    S->>W: ticket.updated / ticket.replied event
    S-->>A: Updated ticket response
```

### 4.3 Admin authentication and authorization

```mermaid
flowchart TD
    R[Incoming API request] --> P{Protected route?}
    P -- No --> H[Route handler]
    P -- Yes --> T[Read bearer session token]
    T --> V{Valid session?}
    V -- No --> E[401 / access denied]
    V -- Yes --> Q{Required permission?}
    Q -- No --> F[403 / forbidden]
    Q -- Yes --> H
    H --> M[Validate payload and business rules]
    M --> DB[Persist changes]
    DB --> AU[Write audit/activity record]
    AU --> OK[Return JSON response]
```

This is the intended authorization flow. Review every route in the current source before treating the diagram as proof that all endpoints enforce it.

### 4.4 Data relationship overview

```mermaid
erDiagram
    ACCOUNT ||--o{ CUSTOMER : groups
    CUSTOMER ||--o{ TICKET : submits
    DEPARTMENT ||--o{ AGENT : assigns
    DEPARTMENT ||--o{ TICKET : categorizes
    AGENT ||--o{ TICKET : owns
    TEAM }o--o{ AGENT : includes
    AGENT ||--o{ SHIFT : scheduled_for
    TICKET ||--o{ NOTIFICATION : produces
    TICKET ||--o{ ACTIVITY : records
    SLA_POLICY }o--o{ TICKET : evaluates
    ARTICLE ||--o{ ARTICLE_VOTE : receives
    WEBHOOK ||--o{ WEBHOOK_DELIVERY : sends
```

The diagram is a conceptual relationship map, not a claim that the current JSON store enforces relational foreign keys.

### 4.5 Deployment evolution

```mermaid
flowchart LR
    subgraph Current["Current repository implementation"]
      FE[React / Vite]
      EX[Express / Node server]
      JS[(JSON file)]
      MEM[(In-memory sessions)]
      FE --> EX
      EX --> JS
      EX --> MEM
    end
    subgraph Target["Recommended production architecture"]
      CF[Cloudflare Pages or Workers]
      WR[Workers API]
      D1[(Cloudflare D1)]
      R2[(Cloudflare R2)]
      KV[(Durable session / rate-limit store)]
      Q[Queue / scheduled processing]
      CF --> WR
      WR --> D1
      WR --> R2
      WR --> KV
      WR --> Q
    end
```

The target architecture is a recommendation and is not implemented merely by reading this document.

---

## 5. Getting started

### Prerequisites

- Node.js version compatible with the versions declared in `package.json`.
- npm (or the package manager specified by the lockfile).
- Git.

### Install dependencies

```bash
git clone https://github.com/DevJel/iDesk.git
cd iDesk
npm install
```

### Inspect available scripts

```bash
npm run
```

Run the scripts actually defined in `package.json`. Do not assume a script exists based on a conventional name.

Typical development commands, if present in the package scripts, may look like:

```bash
npm run dev
npm run build
npm run preview
```

The Express server may have a separate start or development command. Check `package.json` for the exact command and expected environment.

### Development checklist

1. Install dependencies.
2. Review environment variables and local data-store path.
3. Start the frontend and backend using the repository scripts.
4. Confirm the frontend API base URL points to the intended backend.
5. Test a read-only endpoint before creating records.
6. Test authentication and role permissions with non-production data.
7. Run the production build and inspect errors.

---

## 6. Runtime configuration and persistence

### Environment configuration

The current backend reads an admin passcode from the process environment using:

| Variable | Purpose | Guidance |
|---|---|---|
| `ADMIN_ACCESS_PASSCODE` | Admin passcode managed by server environment configuration | Store as a deployment secret; never commit its value |

Other integration variables must be discovered from the relevant provider code and deployment configuration. This README intentionally does not invent variable names or credential formats.

### Current persistence behavior

The current server loads workspace state from a JSON file and schedules or performs writes when records change. This has important constraints:

- The file must be writable by the runtime.
- Multiple server instances can overwrite each other's updates.
- Concurrent writes need careful coordination.
- File storage may be ephemeral in serverless or container deployments.
- Backups, migrations, indexing, and transactional integrity are limited.
- Large workspaces can make full-file reads and writes increasingly expensive.

**Do not use the JSON store as the sole production source of truth for a multi-instance service.**

### Recommended production data design

| Data | Recommended storage |
|---|---|
| Agents, roles, teams, departments | D1 relational tables |
| Customers and accounts | D1 relational tables |
| Tickets and ticket messages | D1 relational tables |
| SLA policies and audit events | D1 relational tables |
| Attachments and exported files | R2 |
| Session and rate-limit state | Durable server-side store with expiry |
| Deferred notifications and integration retries | Queue |
| Scheduled SLA checks | Cron Trigger / scheduled Worker |

A migration should include schema versioning, idempotent data import, record-count reconciliation, rollback strategy, and backup validation.

---

## 7. API reference

### 7.1 General conventions

The API uses JSON request and response bodies. Successful resource responses commonly use:

```json
{
  "data": {}
}
```

Error responses commonly use:

```json
{
  "error": "Human-readable error description"
}
```

Common HTTP status meanings:

| Status | Meaning |
|---|---|
| 200 | Request completed |
| 201 | Resource created |
| 400 | Invalid or incomplete request |
| 401 | Authentication required or invalid |
| 403 | Authenticated caller lacks permission |
| 404 | Resource not found |
| 409 | Conflict with current state |
| 502 | Upstream integration failure |

The API prefix in the current server is `/api`, except for the backwards-compatible `/actions` endpoint.

### 7.2 Workspace entity CRUD

The server uses a shared CRUD registration helper for these resources:

| Resource | Collection | Required create field | Routes |
|---|---|---|---|
| Customers | `customers` | `name` | `GET/POST /api/customers`, `PATCH/DELETE /api/customers/:id` |
| Accounts | `accounts` | `name` | `GET/POST /api/accounts`, `PATCH/DELETE /api/accounts/:id` |
| Articles | `articles` | `title` | `GET/POST /api/articles`, `PATCH/DELETE /api/articles/:id` |
| Tasks | `tasks` | `title` | `GET/POST /api/tasks`, `PATCH/DELETE /api/tasks/:id` |
| Calls | `calls` | `customerId` | `GET/POST /api/calls`, `PATCH/DELETE /api/calls/:id` |
| Events | `events` | `title` | `GET/POST /api/events`, `PATCH/DELETE /api/events/:id` |
| Departments | `departments` | `name` | `GET/POST /api/departments`, `PATCH/DELETE /api/departments/:id` |
| SLA policies | `slaPolicies` | `name` | `GET/POST /api/sla-policies`, `PATCH/DELETE /api/sla-policies/:id` |
| Automations | `automations` | `name` | `GET/POST /api/automations`, `PATCH/DELETE /api/automations/:id` |
| Macros | `macros` | `name` | `GET/POST /api/macros`, `PATCH/DELETE /api/macros/:id` |
| Saved views | `savedViews` | `name` | `GET/POST /api/views`, `PATCH/DELETE /api/views/:id` |

For generic create operations, the server accepts a JSON object containing the required field and optional resource properties. A supplied safe `id` may be used; otherwise the server generates an identifier. Patch operations merge allowed request fields into the existing record and update its timestamp. Delete operations return a deleted indicator.

Department writes require the `manageDepartments` permission. SLA policy writes require `manageSla`. Automation and macro writes require `manageAutomations`. Other generic resources must be reviewed for route-level access policy before exposure to untrusted clients.

### 7.3 Article voting

**POST `/api/articles/:id/vote`**

Request:

```json
{ "helpful": true }
```

The server increments either `helpfulYes` or `helpfulNo` and returns the updated article. Unknown article identifiers return 404.

### 7.4 Blueprint transitions

- **GET `/api/blueprint`** — returns configured blueprint transition records.
- **PUT `/api/blueprint`** — replaces the transition array; request body must be a JSON array.

Example:

```json
[
  { "from": "New", "to": "Open", "label": "Start work" },
  { "from": "Open", "to": "Resolved", "label": "Resolve" }
]
```

The example illustrates the expected array shape only; confirm the frontend's actual transition schema before using it.

### 7.5 Webhooks

- **GET `/api/webhooks`** — list webhook configuration.
- **POST `/api/webhooks`** — create or replace a webhook configuration; requires `manageApiWebhooks`.
- **DELETE `/api/webhooks/:id`** — remove a webhook; requires `manageApiWebhooks`.
- **POST `/api/webhooks/:id/test`** — send a test POST; requires `manageApiWebhooks`.

Create request example:

```json
{
  "name": "Support event receiver",
  "url": "https://example.com/hooks/idesk",
  "events": ["ticket.created", "ticket.updated"],
  "active": true
}
```

Allowed event names are `ticket.created`, `ticket.updated`, `ticket.replied`, and `sla.breached`. The server validates public HTTP(S) URLs and blocks localhost/private IP targets. The test endpoint records the last HTTP status and trigger timestamp. Production hardening should also address DNS rebinding, redirect behavior, payload signing, delivery retries, replay protection, and secret rotation.

### 7.6 SLA evaluation

**POST `/api/sla/check`**

Runs the server-side SLA check, updates affected ticket/notification state, and returns a summary including the check time and breached count. When breaches are found, the server dispatches the `sla.breached` webhook event.

Use a scheduler for automated checks; do not depend on a browser tab remaining open.

### 7.7 Admin authentication

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/api/admin/auth/status` | Check whether environment passcode or stored admin credential is configured and whether the supplied session is valid |
| POST | `/api/admin/auth/setup` | Configure an initial passcode when environment configuration is absent and setup is permitted |
| POST | `/api/admin/auth/login` | Verify passcode and create an admin session |
| POST | `/api/admin/auth/logout` | Revoke the supplied bearer session |

Login request:

```json
{ "passcode": "replace-with-a-secret" }
```

Successful setup/login returns a token and expiry timestamp. Send the token on protected requests using:

```http
Authorization: Bearer <session-token>
Content-Type: application/json
```

Never place a real passcode or session token in source control, screenshots, issue reports, or this README.

### 7.8 Admin overview and security

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/api/admin/overview` | Agent, team, shift, audit and lock overview |
| GET | `/api/admin/security` | Read workspace security settings |
| PUT | `/api/admin/security` | Update security policy; requires `manageSecurity` |
| GET | `/api/admin/audit` | Read admin audit records; requires `viewAdminAudit` |
| GET | `/api/activity-log` | Read recent server activity entries |

Security settings represented in the backend include session timeout, MFA requirement flag, strong-password enforcement flag, allowed email domains, public portal enablement, auto-assignment strategy, default concurrent-ticket limit, retention days, audit logging, and agent export permission. A configuration flag is not proof that an enforcement mechanism is fully implemented; verify each control in the relevant authentication and route code.

### 7.9 RBAC

- **GET `/api/rbac/roles`** — returns the role-permission map.
- **PUT `/api/rbac/roles`** — replaces the validated permission map; requires `manageRbac`.

The payload may be the role map directly or wrapped in `rolePermissions`. Each supported role must include a permission object. The backend normalizes every recognized permission to a boolean and forces core Admin governance permissions on.

### 7.10 Agents

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/api/agents` | List agents |
| POST | `/api/agents` | Provision an agent; requires `manageAgents` |
| PATCH | `/api/agents/:id` | Update agent profile/role/status; requires `manageAgents` |
| DELETE | `/api/agents/:id` | Delete agent; requires `manageAgents` |

Agent creation requires a valid name and email and a recognized role. Email addresses must be unique. Department identifiers are filtered against known departments. Skills and workload settings are bounded by server-side limits.

The backend prevents removal or suspension of the last active Admin and prevents an Admin from deleting their own currently active agent record.

### 7.11 Teams and shifts

**Teams**

- `GET /api/teams`
- `POST /api/teams`
- `PATCH /api/teams/:id`
- `DELETE /api/teams/:id`

Team writes require `manageWorkforce`. Team records include a name, department, optional lead, description, member IDs, routing mode, and maximum capacity per agent.

**Shifts**

- `GET /api/workforce/shifts`
- `POST /api/workforce/shifts`
- `PATCH /api/workforce/shifts/:id`
- `DELETE /api/workforce/shifts/:id`

Shift writes require `manageWorkforce`. A new shift requires a label and agent ID. Shift data can include days, start/end times, time zone, shift type, ticket limit, and active state.

### 7.12 Backwards-compatible action endpoint

**POST `/actions`**

This legacy endpoint accepts an action name and collection arguments. The current implementation includes record operations:

- `records.list`
- `records.create`
- `records.replace`
- `records.delete`

Example list request:

```json
{
  "action": "records.list",
  "args": {
    "collection": "example",
    "limit": 100
  }
}
```

Example create request:

```json
{
  "action": "records.create",
  "args": {
    "collection": "example",
    "value": { "label": "Example record" }
  }
}
```

This compatibility API should be reviewed and restricted before production use. Do not expose arbitrary collection mutation to unauthenticated callers.

### 7.13 Ticket and conversation endpoints

The server contains ticket and inbound-conversation logic in addition to the endpoint groups listed above. Consult the current `server.ts` route declarations and the frontend API calls for the exact ticket route names, payload schemas, and supported filters. This README does not invent undocumented route paths.

### 7.14 API usage example

```bash
curl -H "Authorization: Bearer $IDESK_TOKEN" \
  -H "Accept: application/json" \
  https://your-api.example.com/api/agents
```

Use a non-production environment when testing write operations.

---

## 8. Authentication and authorization

### Admin passcode flow

1. The client checks `/api/admin/auth/status`.
2. If no admin credential exists and setup is permitted, an authorized setup flow may configure one.
3. The server hashes the passcode using a salt and verifies subsequent login attempts against the stored hash.
4. Successful login creates a random bearer token and expiry.
5. Protected handlers validate the session and required permission.
6. Logout removes the session token from the active session map.

### Important current limitations

- Admin sessions are in-memory and are lost when the process restarts.
- Session state is not shared across multiple server instances.
- The current code uses an admin passcode flow; it should not be represented as complete end-user identity management or MFA.
- Environment-managed passcodes should be stored in the hosting platform's secret manager.
- Every endpoint that reads or mutates private workspace data must be reviewed for authentication and authorization.
- Client-supplied identity headers must never be accepted as proof of identity.

### Production requirements

Before real customer data is processed:

- Use a robust identity/session design with secure cookie or bearer-token handling.
- Enforce authorization centrally and consistently.
- Add CSRF protections when cookie authentication is used.
- Add login throttling and abuse monitoring.
- Use secure password hashing and credential rotation.
- Enforce HTTPS.
- Apply least-privilege permissions.
- Record security-sensitive changes in an immutable or tamper-resistant audit system.
- Test authorization bypasses for every route and HTTP method.

---

## 9. Data model

The JSON workspace snapshot groups application collections. The logical model includes:

| Collection | Purpose |
|---|---|
| `tickets` | Support cases and their current state |
| `customers` | Customer identity and contact information |
| `accounts` | Customer organizations/accounts |
| `agents` | Support users and workforce profiles |
| `departments` | Organizational support groups |
| `teams` | Agent team definitions |
| `shifts` | Workforce schedules |
| `articles` | Knowledge-base content |
| `tasks` | Internal work items |
| `calls` | Call activity |
| `events` | Calendar/event records |
| `slaPolicies` | SLA configuration |
| `automations` | Automation configuration |
| `macros` | Reusable response/action templates |
| `savedViews` | Saved filters or views |
| `webhooks` | Outbound integration configuration |
| `notifications` | User-facing notification records |
| `blueprint` | Workflow transition configuration |
| `adminAudit` | Administrative audit events |

### Data integrity expectations

- IDs should be stable and unique.
- Email addresses should be normalized before comparison.
- Related IDs should reference existing records.
- Delete operations should define how dependent records are handled.
- Timestamps should use ISO 8601 UTC values.
- Sensitive values should never be stored in ordinary customer/ticket fields.
- Data retention should be enforced by backend jobs, not just UI settings.

---

## 10. Operational workflows

### 10.1 Create and resolve a ticket

1. Receive a request from the portal or an integrated channel.
2. Validate and normalize the message.
3. Find the customer by verified contact or channel handle.
4. Create a customer record if no safe match exists.
5. Create a ticket with subject, description, channel, priority, classification, department, and tags.
6. Assign the ticket according to team policy.
7. Agent reviews and responds.
8. Persist the reply and activity event.
9. Evaluate SLA state.
10. Resolve and close according to the support policy.

### 10.2 Provision an agent

1. Admin opens agent management.
2. Admin supplies name, unique email, role, department, and optional skills.
3. Server validates required fields and role.
4. Server checks email uniqueness and department references.
5. Server creates the agent record.
6. Server writes an audit event.
7. The new agent should complete the actual identity onboarding flow before accessing protected data.

### 10.3 Configure a webhook

1. Admin supplies a descriptive name and public HTTPS endpoint.
2. Server validates the URL.
3. Admin selects supported events.
4. Server stores the configuration.
5. Admin sends a test event.
6. Receiver validates the request and responds.
7. Admin reviews delivery status.

### 10.4 SLA breach handling

1. A scheduled process calls the SLA check.
2. Server evaluates open ticket records against policy.
3. Breached records are updated and notifications are generated.
4. A `sla.breached` event is dispatched when applicable.
5. Support leads review the breach and remediation activity.

---

## 11. Application user manual

### 11.1 First-time access

- Open the deployed iDesk URL.
- Use the account or access flow configured by the deployment owner.
- Do not share administrator credentials.
- If an admin passcode setup screen appears, follow the organization's secure onboarding instructions.
- If access fails, capture the error message and request an administrator to inspect server logs.

### 11.2 Dashboard

Use the dashboard to understand the current support workload and navigate to the areas that need attention. Confirm the selected date range and filters before interpreting totals.

Recommended daily review:

- Newly created tickets.
- Unassigned and high-priority tickets.
- Tickets nearing SLA deadlines.
- Overdue tickets.
- Agent availability and workload.
- Recent changes and integration failures.

### 11.3 Ticket handling

For each ticket:

1. Read the full customer message and conversation history.
2. Confirm customer identity and account.
3. Check category, priority, department, and tags.
4. Assign the appropriate agent or team.
5. Reply with a clear, relevant response.
6. Add internal notes only where the UI provides a private-note function.
7. Update status and next action.
8. Verify that the change was saved.

Do not place passwords, payment-card data, identity documents, or other unnecessary sensitive information in ticket notes.

### 11.4 Customer records

Search for an existing customer before creating a duplicate. Keep email, phone, and channel identifiers accurate. Use notes for relevant support context only and follow the organization's retention policy.

### 11.5 Knowledge articles

Create articles with a clear title, audience, concise steps, and review owner. Do not publish internal procedures, credentials, private customer details, or security-sensitive instructions to a public audience.

### 11.6 Agent and team administration

Only authorized administrators should create agents, change roles, suspend users, or manage teams. Confirm department and team membership before saving. Review the last-active-Admin safeguards and never share an Admin account among multiple people.

### 11.7 SLA and automation

Treat SLA policies as operational commitments. Validate business hours, time zones, priority mapping, pause conditions, and escalation ownership before enabling a policy. Test automation against sample records before relying on it.

### 11.8 Webhook administration

Use HTTPS endpoints controlled by trusted parties. Keep endpoint secrets outside the URL. Monitor failures and avoid sending sensitive ticket content unless the receiving system is approved to process it.

### 11.9 Sign out and session safety

Sign out on shared devices. Do not assume a session persists after server restart or that the current in-memory session implementation supports multiple backend instances.

---

## 12. Integration and webhook guide

### Event envelope recommendation

The current implementation sends event-specific JSON payloads. For new integrations, standardize on an envelope such as:

```json
{
  "id": "evt_unique_identifier",
  "event": "ticket.created",
  "occurredAt": "2027-01-01T00:00:00.000Z",
  "data": {
    "ticketId": "ticket_identifier"
  }
}
```

This is a recommended contract for future consistency, not a guarantee that every current event already uses this exact envelope.

### Receiver requirements

A production receiver should:

- Require HTTPS.
- Verify an HMAC signature or equivalent shared-secret proof.
- Validate timestamp and reject stale replays.
- Deduplicate by event ID.
- Process idempotently.
- Return a fast 2xx response after durable acceptance.
- Retry transient failures with exponential backoff and jitter.
- Send permanently failing events to a dead-letter queue.
- Avoid logging secrets or full sensitive payloads.

### Omnichannel integration requirements

Email, WhatsApp, Messenger, and Instagram integrations should each implement:

- Provider signature verification.
- Sender identity normalization.
- Message and attachment validation.
- Duplicate event protection.
- Rate-limit and abuse handling.
- Retry-safe processing.
- Provider-specific response behavior.
- Clear channel attribution on the ticket.

A channel label or generic inbound handler does not mean a provider account is already connected.

---

## 13. Security, privacy and production-readiness

### Current risks to address

The repository's current server implementation has development-oriented characteristics that must be resolved before production:

1. JSON-file persistence is not transaction-safe or suitable for multi-instance scaling.
2. In-memory admin sessions are not durable or shared across instances.
3. Route-by-route authorization needs a complete audit; some workspace read and write routes may not enforce the same protection as administrative routes.
4. The legacy `/actions` endpoint requires strict access control and collection allow-listing.
5. Outbound webhook validation should be strengthened against DNS rebinding and redirect-based SSRF.
6. Webhook delivery needs signing, retry, idempotency, and dead-letter handling.
7. Provider integrations need signature verification and secure credential storage.
8. Security settings should only be exposed when their corresponding enforcement is implemented.
9. Audit logs and operational logs must redact credentials and sensitive personal data.
10. CORS, request size limits, schema validation, rate limits, and security headers should be explicitly configured.

### Production release gate

Do not declare the system production-ready until all of the following are verified:

- [ ] Every private API route requires authenticated identity.
- [ ] Every write route enforces the correct permission.
- [ ] No client-controlled header can impersonate an agent.
- [ ] Admin sessions survive supported deployments safely and expire correctly.
- [ ] Login attempts are rate-limited.
- [ ] Database migrations and backups are tested.
- [ ] Concurrent writes do not lose data.
- [ ] Attachments are private by default and access-controlled.
- [ ] Webhook signatures, retries, and replay protection work.
- [ ] Provider webhooks verify signatures.
- [ ] Secrets are held in a secret manager.
- [ ] Logs redact secrets and unnecessary personal data.
- [ ] Automated tests cover authorization and business rules.
- [ ] Deployment health checks and rollback procedures are documented.
- [ ] Monitoring and alerting cover API, database, queue, and integration failures.

---

## 14. Testing and quality assurance

### Recommended test layers

| Layer | What to test |
|---|---|
| Static checks | TypeScript, lint, formatting |
| Unit tests | Validators, permission checks, routing and SLA calculations |
| API tests | Status codes, payload validation, CRUD and error handling |
| Authorization tests | Anonymous, wrong-role, expired-session and cross-user requests |
| Integration tests | Webhook signature, retries, duplicate delivery and provider callbacks |
| Persistence tests | Restart recovery, concurrent writes, migration and backup restore |
| UI tests | Login, navigation, ticket lifecycle, responsive layouts |
| End-to-end tests | Customer request through ticket resolution |
| Security tests | SSRF, injection, IDOR, CSRF, rate limits and secret leakage |

### Minimum regression scenarios

1. A valid customer request creates one ticket.
2. A repeated provider event does not create duplicate tickets.
3. An unknown customer is created with safe normalized data.
4. An agent without permission cannot update admin settings.
5. An expired or invalid session cannot access protected records.
6. A non-admin cannot change roles.
7. The last active Admin cannot be deleted or suspended.
8. An invalid webhook URL is rejected.
9. A webhook timeout is reported without crashing the API.
10. An SLA breach is recorded and dispatched only once per defined breach policy.

### Build and test

Run the actual scripts from `package.json`:

```bash
npm run
```

Then run the repository's configured typecheck, lint, test, and build scripts. If a test script does not exist, add one rather than reporting an unexecuted test as passing.

---

## 15. Deployment notes

### Current Express deployment

The current Express server requires a Node-compatible runtime with writable storage for its JSON store. A static-only hosting target cannot execute this backend.

A deployment must configure:

- Node runtime and supported version.
- Build and start commands from `package.json`.
- Environment secrets.
- Persistent writable storage if using the current JSON implementation.
- API origin and frontend API base URL.
- HTTPS and CORS allow-list.
- Health monitoring and logs.

### Cloudflare deployment consideration

The React frontend can be built for static hosting, but the current Express server and filesystem persistence cannot be assumed to run unchanged in Cloudflare Pages or Workers.

A Cloudflare production migration should:

1. Keep the React frontend and adapt its API client.
2. Port backend route handlers to Workers-compatible handlers.
3. Replace JSON-file persistence with D1.
4. Move attachments to R2.
5. Add queues for asynchronous provider and webhook processing.
6. Add scheduled triggers for SLA checks and retention jobs.
7. Implement durable session and rate-limit state.
8. Configure secrets and bindings in the correct Cloudflare environment.
9. Add staging and production migration workflows.
10. Verify all endpoints against the deployed environment.

### Release procedure

1. Run checks locally or in CI.
2. Deploy to staging.
3. Apply backward-compatible database migrations.
4. Run smoke and authorization tests.
5. Verify provider callbacks and webhook delivery.
6. Confirm monitoring and rollback readiness.
7. Promote to production.
8. Re-run critical smoke tests.

---

## 16. Troubleshooting

| Symptom | Likely area to inspect |
|---|---|
| Frontend loads but data is empty | API base URL, server availability, workspace initialization |
| API returns 401 | Missing, invalid, or expired bearer token |
| API returns 403 | Role or permission configuration |
| API returns 404 | Incorrect route or unknown resource ID |
| Changes disappear after restart | JSON persistence path, file permissions, ephemeral filesystem |
| Admin login stops working after restart | In-memory session behavior; authenticate again |
| Webhook test fails | DNS, TLS, receiver response, timeout, URL validation |
| Duplicate tickets appear | Provider retries and missing idempotency |
| SLA does not run automatically | Scheduler/cron configuration |
| Static deployment has no API | Backend was not deployed or API base URL is incorrect |

### Diagnostic checklist

- Check browser developer tools for request URL, response status, and CORS errors.
- Check backend logs for request failures and persistence errors.
- Confirm the deployed environment has the expected secrets.
- Confirm the frontend and API are deployed from compatible commits.
- Never paste credentials or full customer records into public issues.

---

## 17. Engineering case study

### 17.1 Problem statement

Customer-support teams often work across disconnected inboxes, spreadsheets, messaging platforms, and internal assignment tools. This fragments customer history and makes ownership, response targets, and operational reporting difficult to maintain.

iDesk addresses this problem by organizing support work around a shared ticket record and connecting it to customer identity, agent ownership, department, SLA policy, and activity history.

### 17.2 Solution approach

The application separates the user interface from server-side business logic:

- React provides the workspace and interactive support views.
- Express exposes API endpoints and applies validation.
- Workspace collections represent support and workforce entities.
- Inbound channel handling normalizes messages into ticket workflows.
- Webhook dispatch exposes selected lifecycle events to external systems.
- Admin controls manage roles, workforce, security policy, and audit records.

### 17.3 Key engineering decisions

| Decision | Benefit | Trade-off / follow-up |
|---|---|---|
| Shared entity CRUD helper | Consistent CRUD behavior and reduced repetition | Resource-specific validation and authorization still need review |
| Central workspace collections | Simple initial data model | JSON persistence limits concurrency and scale |
| Permission-key RBAC | Flexible role governance | Must be enforced consistently on every API route |
| Normalized inbound channel flow | Reuses customer and ticket creation logic | Provider-specific verification and idempotency remain essential |
| Webhook event dispatch | Enables external integrations | Requires retries, signatures, replay controls and delivery observability |
| Admin audit records | Improves accountability | Production audit storage should be durable and tamper-resistant |

### 17.4 Reliability considerations

A support platform must remain reliable when a provider retries a message, a webhook receiver is offline, an agent's session expires, or two agents update the same ticket. These scenarios require idempotency keys, optimistic concurrency or transactions, durable queues, explicit session expiry, and conflict-aware UI behavior.

The current JSON-backed implementation is a useful development baseline but does not fully solve these distributed-systems concerns.

### 17.5 Security considerations

The trust boundary is the server, not the browser. The server must derive the caller identity from a verified session, validate all input, authorize every operation, and avoid trusting client-supplied agent identifiers. External webhook URLs and payloads are untrusted inputs and must be validated before network access or persistence.

### 17.6 Future scale architecture

For a production deployment, use relational storage for ticket and identity records, object storage for attachments, a queue for integrations and notifications, and scheduled workers for SLA and retention tasks. Add structured telemetry for request latency, error rates, webhook delivery, queue depth, and SLA evaluation.

### 17.7 Success criteria

The platform should be considered operationally successful when:

- Support agents can manage the complete ticket lifecycle without losing history.
- Customer identity is consistently associated with incoming requests.
- Authorization tests demonstrate that users cannot exceed their permissions.
- Ticket updates and provider callbacks are idempotent.
- SLA checks execute on schedule and generate traceable actions.
- Data can be backed up and restored within defined objectives.
- Integration failures are observable and recoverable.
- Deployments can be rolled back without data corruption.

---

## 18. Roadmap

### Foundation and security

- [ ] Complete endpoint inventory and route authorization matrix.
- [ ] Enforce verified identity for all private APIs.
- [ ] Replace in-memory sessions with durable session management.
- [ ] Add request schemas, rate limiting, and security regression tests.
- [ ] Restrict and/or retire legacy generic collection mutation.

### Data and reliability

- [ ] Migrate JSON collections to D1 or another transactional database.
- [ ] Add schema migrations and data reconciliation.
- [ ] Add R2 attachment handling and access controls.
- [ ] Add queue-based webhook and notification processing.
- [ ] Add retry, dead-letter, and idempotency mechanisms.

### Product completion

- [ ] Verify every UI action maps to a working API.
- [ ] Complete agent onboarding and account lifecycle.
- [ ] Verify automation and macro execution semantics.
- [ ] Complete reporting definitions and filters.
- [ ] Add accessible responsive and end-to-end UI tests.

### Operations

- [ ] Add CI build, typecheck, lint, and test workflows.
- [ ] Add staging and production deployment pipelines.
- [ ] Add health checks, metrics, alerts, and structured logs.
- [ ] Document backup, restore, incident response, and rollback.
- [ ] Run a production security review.

---

## Documentation maintenance

This README is the central product overview, engineering reference, API guide, and operator manual. Keep it synchronized with source changes.

When adding or changing an endpoint, update:

1. HTTP method and path.
2. Authentication and required permission.
3. Request and response schema.
4. Validation and error behavior.
5. Persistence and side effects.
6. Webhook or notification effects.
7. Unit, API, and authorization tests.
8. Mermaid diagrams when architecture or data flow changes.

**Accuracy note:** This document distinguishes existing source-level behavior from recommended production architecture. A documented recommendation is not evidence that the feature has already been implemented, tested, or deployed.
