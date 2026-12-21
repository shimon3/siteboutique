# CRM verification and recovery

## Completed before the private pilot

- In the isolated Pages preview, the owner tested login and exercised client creation, order creation and status changes, and appointment creation, rescheduling and cancellation on mobile.
- A complete synthetic client → order → appointment flow was verified in the preview D1 database. Cancellation retained history, and rescheduling did not create a duplicate.
- An isolated Cloudflare D1 restore of the synthetic snapshot preserved two clients, two orders, two appointments, their relationships, and cancellation history. The temporary restored copy was then replaced with a newly prepared empty destination.
- The empty destination was exported natively by Cloudflare and imported into local SQLite. The three empty tables and their integrity were verified. Recovery points were available on both databases. This does not establish a recurring backup of future customer data or a tested in-place production restore.
- The release rehearsal in CI covers a fresh SQLite startup, correct access, and suspending and re-enabling the CRM binding without losing rows.

## Repeat in local or isolated preview environments

Run `node --test tests/*.test.mjs` using Node 22+ and Python 3 with SQLite. The local tests use disposable databases. Keep production customer records and credentials out of tests.

For a read-only anonymous check of a dedicated preview URL:

```sh
CRM_TEST_URL=https://your-isolated-preview.example node scripts/crm-preview-smoke.mjs
```

The script requests the CRM page and three APIs without signing in. A 404 or the deliberately masked public homepage is acceptable; neither should disclose private HTML or JSON. This preview script refuses the production domain.

## Release boundary

On any planned pilot, freeze the exact commit, verify a separate blank destination, check anonymous access on the custom domain, then sign in as the owner and run a single synthetic flow. Complete the checks in [MISE-EN-SERVICE.md](MISE-EN-SERVICE.md) before adding real client information.
