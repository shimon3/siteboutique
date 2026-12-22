# Shmuel Digital CRM

The first release is an owner-only pilot. Use synthetic records until authenticated access, deployment isolation, and the ongoing backup process have been confirmed. This does not add a public customer portal, payment, reminder, calendar integration, or notifications.

## What works

- Hebrew RTL workspace at `/gestion/`.
- Clients: list, search, create and edit, including notes. All records are loaded, in pages of 200.
- Orders: list, create for an existing client and edit (title, description, amount, status); update order status without replacing other fields. The client of an order cannot be changed. An order can be marked as paid with the number of the receipt issued in Kabla; with `KABLA_API_KEY` set, the owner can also issue the receipt in Kabla from the order and e-mail it. Prices are stored in integer agorot.
- Appointments: list, create, move and cancel. Cancellation preserves the appointment in history. The displayed times use Israel wall-clock time.
- Five migrations create the dedicated D1 schema. The CRM never uses the CMS `CONTENT` KV or the site analytics database.

## Access and data

The workspace and APIs require the dedicated `CRM_DB` binding and an existing owner MFA session. API writes require matching origin, the CRM header, and JSON. Private responses are not indexed or cached. Preview and production must remain on separate databases. Never copy preview records, private links, secrets or production customer information into the repository.

See [D1-TESTING.md](D1-TESTING.md) for completed and repeatable verification, and [MISE-EN-SERVICE.md](MISE-EN-SERVICE.md) for deployment and rollback.
