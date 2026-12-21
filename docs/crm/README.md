# Shmuel Digital CRM — development specification

Status: **development only**. No production database, Pages deployment or payments.

## Existing site
- Cloudflare Pages, static Hebrew RTL site with Pages Functions.
- Existing admin gate: `/admin`, `/api/admin`; cookie signed after password + TOTP.
- Existing `CONTENT` KV is CMS storage. `SUIVI_TRAFFIC` D1 is traffic analytics; **do not use either for CRM records**.

## MVP scope
1. Clients: lead / active / archived, name, business, email, phone, notes.
2. Orders: client association, title, description, workflow status, price in agorot.
3. Private Hebrew RTL workspace under `/gestion/`, API under `/api/crm/`.
4. Later: quotes, appointments, tasks, documents, payments.

## Security gate before any API goes live
- Current middleware protects only `/admin` and `/api/admin`. Adding static `/gestion/` before extending that gate would **expose the page**.
- Extend middleware to protect both `/gestion` and `/api/crm`, fail closed, and enforce server-side authorization on every CRM endpoint.
- Prefer dedicated CRM session and explicit role model, not simply relying on hidden URLs.
- Require same-origin and CSRF protection for mutations; use parameterized D1 queries.
- Validate all input; redact sensitive data from logs; set no-store and noindex.
- Ensure Pages preview environments have isolated D1 bindings and secrets.
- Do not expose client PII in public assets, source, preview logs or tests.

## Proposed Cloudflare bindings
`CRM_DB`: **new, separate D1 database**, not `SUIVI_TRAFFIC`.
Do not create or bind production resources until review.

## Data model
Migration `migrations/0001_crm.sql` defines clients and orders. IDs generated server-side as UUIDs; money stored in integer agorot. Never trust a client-supplied role or price without authorization.

## Next implementation checkpoints
- Add protected CRM routes and regression tests for hidden-admin behavior.
- Implement authenticated CRUD API for clients and orders with validation.
- Implement Hebrew RTL UI with loading, errors, search and status filters.
- Run Node tests and isolated D1 migration/integration tests.
- Open draft PR; no merge or production deployment without approval.
