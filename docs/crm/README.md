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
- Middleware now protects `/gestion/` and `/api/crm/` in addition to the existing admin routes. These routes fail closed without a configured `CRM_DB` binding and a valid `admin-mfa` session.
- Keep middleware and API-handler authorization checks synchronized; both currently require a valid MFA admin session.
- Prefer dedicated CRM session and explicit role model, not simply relying on hidden URLs.
- Mutations require an explicit matching `Origin`, `x-crm: 1`, and JSON content type; use parameterized D1 queries.
- Validate all input; redact sensitive data from logs; set no-store and noindex.
- Ensure Pages preview environments have isolated D1 bindings and secrets.
- Do not expose client PII in public assets, source, preview logs or tests.

## Proposed Cloudflare bindings
`CRM_DB`: **new, separate D1 database**, not `SUIVI_TRAFFIC`.
Do not create or bind production resources until review.

## Data model
Migration `migrations/0001_crm.sql` defines clients and orders. IDs generated server-side as UUIDs; money stored in integer agorot. Never trust a client-supplied role or price without authorization.

## Implemented in draft PR #3
- Hidden MFA-protected CRM workspace at `/gestion/`.
- Authenticated list/create API for clients and orders, with input validation. **Update/delete are not yet implemented.**
- Hebrew RTL UI with client search, order list and creation dialogs.
- GitHub Actions tests for middleware, API, input validation and SQLite constraints.

## Outstanding release checks
- Test a disposable Cloudflare D1 binding in an isolated Pages environment, not the production database.
- Verify end-to-end MFA, database persistence, authorization and browser flows.
- Review backup/rollback strategy and production binding configuration.
- Keep PR #3 in draft; do not merge or deploy without approval.

See [D1-TESTING.md](D1-TESTING.md) for the isolated validation plan.
