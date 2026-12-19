PROJECT: IMKAN WorkDrive V4.1
STATUS: PRODUCTION_CANDIDATE_PENDING_FINAL_GATES
DESIGN_AUTHORITY: IMKAN One Design Standards
FUNCTIONAL_REFERENCE: Zoho WorkDrive
MFA: OUT OF SCOPE / NOT IMPLEMENTED

LATEST DELIVERY: Settings/profile/session controls, Notifications UI, Admin UI, Favorites navigation, Google OAuth signed state, responsive IMKAN token-driven styles and EN/AR keys.

IMPLEMENTED: authentication lifecycle, Google OAuth, upload/storage abstraction, file/folder operations, move/copy, trash/recovery, bulk operations, Team Folders/ACL, sharing, favorites, recent/access history, search, preview, version history/restore, notifications, comments, quota, admin overview/users, EN/AR + RTL/LTR foundations.

RELEASE NOTE: Prior checkpoint gates passed through Phase 06b. Full fresh verification of this delivery remains mandatory before production certification because dependencies could not be fully installed in the current execution environment.

OPERATIONAL GATES: real transactional email provider, production object storage, HTTPS OAuth configuration, final build/test/E2E/security/load/backup/observability evidence.

UPDATE 2026-12-19 (branch fix/sessions-security-speed-dec19, base v2-release c6a4baf):
- v2-release is the working branch (main is stale, 2026-10-03). Post-Phase-06b work on v2-release: integration API keys (wdk_, scopes, root-folder confinement, admin UI), CORS fixes, quota read for integration keys, scoped child keys + outgoing webhooks + pagination. No open PRs at audit time.
- Sessions: rotation race fixed (single-flight + cross-tab Web Lock refresh, 60s previous-token grace via migration 20261219120000_session_rotation_grace, no session clear when another tab rotated, proactive refresh before page-open data calls, org-switch saves refresh token, session list keyed on refresh expiry).
- Security/HTTPS: Google OAuth no longer puts tokens in URL (90s single-use resume code in fragment); webhook SSRF validation at registration + delivery with redirect:'error'; Multer file-size limits; rate limiter trusts X-Forwarded-For only with TRUST_PROXY=1, added public-share + integration limits; backend CSP/HSTS-in-production/https redirect behind trusted proxy; frontend CSP + upgrade-insecure-requests + HSTS in production; API base URL must be https in production; backend refuses to boot in production with http public/API URLs; XSS colour/href allowlists in writer + charts.
- Speed: auth guard session+membership queries parallelised, lastSeenAt write throttled to 1/min/session, proactive refresh removes 401-then-retry on open, immutable caching for /_next/static, compression enabled.
- Verification (2026-12-19, this environment): frontend tests 214/218 (2 pre-existing failures in untouched workflow-access + team-folders), frontend production build PASS, new session/https logic tests 5/5, backend ssrf + security-middleware specs 7/7, integration-key mint spec PASS. NOT verified here: backend build/full jest + Prisma generate (engine download ECONNRESET in this environment), frontend typecheck has 118 pre-existing errors (ignoreBuildErrors still on), npm audit blocked by registry policy, lockfiles out of sync with package.json (npm ci fails: missing entries). Final fresh verification on a normal network remains mandatory before production.
- Owner production steps: set TRUST_PROXY=1 only behind the real TLS proxy; all public/API/OAuth URLs https; run migration 20261219120000; rotate any refresh tokens that may sit in old Google-callback URL logs; sync lockfiles (npm install) and re-run full gates.
