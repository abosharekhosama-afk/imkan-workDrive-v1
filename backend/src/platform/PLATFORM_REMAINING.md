# Platform remaining backend (usage, ops, impersonation, payments)

Migration: `prisma/migrations/20261221230000_platform_remaining_ops`
(additive only; **not applied** by this change — owner applies after
review, then regenerates the Prisma client; code uses dynamic delegates
until then, same pattern as support/billing).

## API surface

- Operations console: `/platform/operations/*` (usage, alerts,
  abuse-signals, impersonation, security, feature-flags, announcements,
  health, backup, jobs, maintenance, gateway, billing-summary,
  invoices, tax-rates). Role matrix in `platform-roles.ts`; every write
  is audited in its transaction.
- Customer: `GET /billing/announcements|feature-flags|usage|invoices`,
  `POST /billing/checkout` (disabled until a provider is configured),
  `POST /billing/impersonation/:id/consent` (org-owner approval),
  `POST /billing/webhooks/:provider` (public, HMAC-signed, idempotent).
- Attachments: support/transfer bytes live in private object storage
  (`platform_private/{orgId}/{support|transfer}/{id}` on the existing
  S3-compatible R2 / local driver). Downloads keep the ownership check;
  `.../signed-url` issues a short-lived signed URL after that check.
  Legacy inline `contentBase64` rows remain readable.

## Safe impersonation claim mechanism

1. Staff requests with a mandatory reason (READ_ONLY default, WRITE
   needs platform-owner approval), max 60 minutes, optional ticket link.
2. A **different** owner/admin approves, or the org owner consents.
   Approval window: 15 minutes. Org owner is notified at request,
   start and end. Nothing is accessible before approval.
3. The requester starts: a JWT for the target membership is minted with
   an `imp` claim `{sid, staffUserId, orgId, targetUserId, mode}` and a
   backing `sessions` row whose id is the impersonation id. No refresh
   token is issued.
4. `JwtAuthGuard` re-validates the claim against
   `impersonation_sessions` on **every** request (status ACTIVE,
   expiry, staff/org/target match, mode). READ_ONLY rejects writes;
   password/billing/platform paths and DELETE stay forbidden in WRITE.
5. End/revoke/expire revokes the backing session row; the uncached imp
   check kills access immediately.

## Environment (owner inputs — all empty by default)

| Variable | Effect |
| --- | --- |
| `PAYMENT_PROVIDER` | Provider code once chosen. Unset = gateway disabled, checkout/refund fail with `PAYMENT_PROVIDER_NOT_CONFIGURED`. |
| `PAYMENT_WEBHOOK_SECRET` | Enables HMAC webhook verification (generic shell) for that provider. |
| `PAYMENT_PROVIDER_API_KEY` | Reserved for the concrete provider implementation; not used until it exists. |
| `PLATFORM_MFA_ENCRYPTION_KEY` | Encrypts TOTP secrets at rest (AES-256-GCM). Falls back to a JWT_SECRET-derived key; rotating either invalidates enrolled MFA. |
| `PLATFORM_MFA_ENFORCEMENT=on` | Enrolled staff must send `x-platform-mfa-token` (issued by MFA verify, 12h) on platform routes. Off by default for rollout. |
| `MALWARE_SCAN_WEBHOOK_URL` | Optional scan engine endpoint. Unset = attachments honestly report `NOT_SCANNED`. |

Bank transfer details, tax rates/settings and annual discount remain
owner-configured data (PlatformSetting / tax_rates start empty); no
values are invented in code.

## Honest limits

- No concrete payment provider is implemented (none chosen); webhook
  signature/idempotency, refunds/disputes records, dunning and invoice
  logic are provider-agnostic and ready for it.
- Manual backup trigger records a `platform_job_runs` request for the
  backup worker/org admin; it does not claim a backup ran.
- Usage hooks wired: integration-key API requests, AI provider tokens,
  support tickets, plus the record API and daily aggregation/alerts/
  abuse scan. Upload/download byte hooks are available via
  `recordUsageEvent` for the file paths to adopt.
- Dunning/renewal sweep is callable (`POST
  /platform/operations/billing-summary/dunning/run`); scheduling it
  (cron/worker) is a deployment step.
