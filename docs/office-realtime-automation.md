# IMKAN Office — realtime scaling & automation scheduling

Honest architecture note for Writer/Sheet/Show collaboration. Written
2026-12-20 (phase 3c). What is implemented, what is not, and what the
owner must configure.

## Realtime transport

- Editors receive `document-saved`, `presence-changed` and
  `presence-cursor` events over SSE (`GET /office/files/:fileId/events`),
  with a 25s server heartbeat. Presence polling (4s) remains as fallback.
- The client stream reconnects with exponential backoff (0.5s → 15s) and
  de-duplicates by event id / operationId / revision, so a reconnect
  replay or a fan-out copy is applied once
  (`createRealtimeDedupe`, `frontend/src/office/collab/collab-logic.ts`).

### Single instance (default)

With no Redis configured, fan-out is an in-memory RxJS subject
(`InMemoryOfficeRealtimeBus`). This is correct for **one** backend
instance. With two instances behind a load balancer, an editor connected
to instance B would not see saves made through instance A until the next
presence poll / reload. Do not scale the backend horizontally without
Redis.

### Multi-instance (Redis adapter)

Redis exists in `docker-compose.yml` for local development, but no Redis
client library is bundled and production has no Redis configured yet.
The adapter therefore speaks RESP directly
(`backend/src/office/office-realtime.ts`, AUTH/SELECT/SUBSCRIBE/PUBLISH
only, `rediss://` TLS supported):

- Set `REDIS_URL=redis://…` (or `rediss://…`) on every backend instance,
  **or** `OFFICE_REALTIME_ADAPTER=redis` with
  `REDIS_HOST`/`REDIS_PORT`/`REDIS_PASSWORD`.
- Events are published to the `imkan:office:realtime` pub/sub channel.
  Each event carries a unique id and the origin instance id; subscribers
  drop their own origin (already delivered locally) and de-duplicate by
  id.
- If Redis is unreachable, the bus keeps delivering locally and
  reconnects with backoff (250ms → 5s), queueing up to 100 publishes.
  Realtime degrades to single-instance behaviour; it never errors the
  save path.
- Verified against a fake RESP server in
  `backend/src/office/office-realtime-ot.spec.ts` (cross-instance
  delivery once, duplicate suppression, reconnect). **Not** verified
  against a real Redis or a multi-instance deployment — owner step.

Presence itself is stored in the database (`officePresence`, 90s stale
window), so presence lists are already instance-independent; only the
push fan-out needed Redis.

## Conflict model (path-OT, not character OT)

Concurrent editing uses revision-ordered path patches
(engine `path-ot-v1`, `backend/src/office/office-ot-logic.ts`):

- Duplicate `opId` (retry/reconnect) is acknowledged with the original
  revision, never re-applied.
- Per-client `sequence` must strictly increase; replayed/out-of-order
  operations are rejected (`OFFICE_OPERATION_OUT_OF_ORDER`).
- Edits based on an older revision whose paths are disjoint from
  everything committed since commute and apply as-is.
- Overlapping paths (same block/cell/slide object, or parent/child)
  conflict (`OFFICE_OPERATION_CONFLICT`, `requiresRebase`) and surface in
  the conflict dialog. They are **never silently merged**.
- Reconnect catch-up: `GET /office/files/:fileId/operations?sinceRevision=N`
  returns operations after the client's revision, in order.

Limits: this is object-path OT over the native model, not
character-level OT/CRDT. Two people typing in the same paragraph will
conflict at block level and one rebases through the dialog; there is no
Google-Docs-style character merging. Duplicate detection scans the last
200 operations per file.

## Automation scheduling — documented limitation

Automation rules live **inside the document** (sanitized, max 50 rules).
There is no server-side scheduler for them:

- The existing workers (`workflow-worker`, `template-automation-worker`,
  `backup-worker`, `connection-health-worker`) serve WorkDrive workflows,
  template automation, backups and connection health. None enumerates
  Office documents, and scanning every document's JSON for due rules on a
  cron would need a dedicated index/table plus per-document locking —
  not built.
- Triggers `on-save`, `on-comment`, `on-approval` fire while an editor is
  open (approval completion is detected by 30s polling).
- Trigger `scheduled` (every 15m/1h/6h/1d/1w) runs by **due-check**:
  when an editor opens the document and every 30s while it stays open,
  rules whose interval has elapsed since creation/last run fire once
  (`dueScheduledRules` + `fireDueScheduledRules`). A rule that came due
  while the document was closed runs on next open, not at the exact
  scheduled minute. The Automate panel states this in ar/en.
- Execution is real (approval workflow / https webhook / file comment)
  and logged in the document; failures are logged, never faked.

To make scheduled rules fire with no editor open, the owner would need
to approve a backend job + a rules index table (fileId, ruleId, nextDueAt)
maintained on save, executed by a worker with the document owner's
permissions. That is future work, not present behaviour.
