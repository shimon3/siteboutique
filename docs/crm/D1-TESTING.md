# CRM D1 validation — isolated development only

Do not run commands against the production Pages project or existing D1 database.
The CRM uses a separate binding named `CRM_DB`; it must never point to the existing `SUIVI_TRAFFIC` database.

## Safe local validation (no Cloudflare account changes)

1. Install dependencies for a local development workstation: Node.js 22+, Python 3 (with sqlite3).
2. Run `node --test tests/*.test.mjs` from the repository root. The SQLite integration test uses a temporary database and removes it afterward.
3. For a local Cloudflare D1 simulation, use a separately configured Wrangler development environment with `CRM_DB` bound to a disposable local database. **Do not use `--remote`**.
4. Apply `migrations/0001_crm.sql` only to that disposable local database, then test the Pages Functions locally with test-only admin credentials.
5. Verify unauthorized requests to `/gestion/` and `/api/crm/clients` return 404; authorized requests work only when `CRM_DB` is present. POST requires `x-crm: 1` and same-origin headers.
6. Verify no real customer records, production secrets, or production cookies are copied into the test environment.

## Read-only preview access smoke test

Once a **separate, isolated** Pages preview URL exists, run:

```sh
CRM_TEST_URL=https://your-isolated-preview.example node scripts/crm-preview-smoke.mjs
```

The script sends only anonymous GET requests to `/gestion/`, `/api/crm/clients` and the order and appointment APIs, expecting HTTP 404 or the public landing page used for masking. It refuses the production `shmueldigital.com` hostname and non-HTTPS URLs. It does **not** create a database, deploy, authenticate, or write records. Use a dedicated preview hostname, never a production alias.

## What is already covered

- GitHub Actions Node suite with authenticated API mocks and local SQLite constraints.
- No remote D1 integration has been executed.
- No production D1 binding has been created or modified.

## Release gate

Before deployment: verify environment isolation, migration rollback/backups, admin MFA and CSRF in a realistic Pages preview, D1 persistence, and permissions. Review PR #3 and obtain explicit approval before deployment.

## Appointments in the isolated Preview

Apply `migrations/0002_crm_appointments.sql` after 0001 only to the verified Preview CRM database. It creates a separate table; existing client and order records are not modified. The CRM uses calendar dates and wall-clock times in Israel (Asia/Jerusalem), as entered. No invitations, reminders or calendar integrations are triggered. In the Hebrew Preview workspace, select פגישות, create an appointment for a synthetic client and confirm the date and time still appear after reloading.

Apply `0003_crm_appointment_cancellations.sql` once to the same isolated database before testing cancellation. An existing appointment stays active until explicitly cancelled. Cancellation does not delete it or send a message. Confirm the same entry moves into היסטוריית ביטולים and cannot be rescheduled after cancellation.
