# @kpss/read-api — Read API & Operational Projections (W4-B substrate)

The Node capability **"Read API & Operational Projections"** (PLATFORM_ARCHITECTURE §R4) as a distinct
service, separate from `analytics-api` (the sealed Insights context), from Progress and from the BFF.

**Slice W4-B delivers only the source-agnostic _consumer-side reliability substrate_** that every real
operational projection needs before it may exist. It is **local, hermetic and non-authoritative**, proven
with a **test-only** projector. It is a library: there is **no HTTP server, no worker loop, no process
entrypoint and no production subscription** here.

## What it is

| Piece | Where | Responsibility |
|---|---|---|
| Own L4 store | `src/db/migrate.ts` | Four tables of separate responsibility in the capability's **own** PostgreSQL database (`READ_API_DATABASE_URL`, zero fallback). A durable operational store — not a cache. |
| Checkpoints | `projection_checkpoints` | One row per `(projection_name, projection_version, source_name, source_stream)`: applied watermark, highest seen, `WARMING / LIVE / GAP / QUARANTINED`, `last_applied_at`, `as_of`. |
| Gap buffer | `projection_gap_buffer` | Durable buffer of ordered events that arrived ahead of the next expected sequence (or before a baseline). Keyed by sequence. |
| Quarantine | `projection_quarantine` | Consumer-owned poison isolation + re-drive state. Unroutable poison keeps sanitized metadata only. |
| Fence | `projection_subject_fence` | **Local** anti-resurrection fence (_not_ the Account Lifecycle tombstone). |
| Apply engine | `src/projection/apply-engine.ts` | `applyOrderedEvent`, `attachSnapshotAtWatermark`, `quarantineUnroutableEvent`, `redriveQuarantinedEvent`. |
| Source binding | `src/projection/ordered-source.ts` | Declares an **ordered** source (producer-owned monotonic sequence). Anything else is `UNSUPPORTED_ORDERING_MODEL`. |
| Purge | `src/projection/subject-fence.ts` | `fenceAndPurgeUser` + the structural `L4_TABLE_INVENTORY`. |
| Freshness | `src/projection/observability.ts` | `getProjectionStats` (low-cardinality) and `getStreamFreshness` (keyed). |
| Backbone adapter | `src/backbone/*` | `BackboneReader` (explicit subscription, receipts = transport acks only) and `consumeBatchOnce` (**ack strictly after the L4 commit**). |

## The rules it enforces

- **Ordered streams only.** A source must carry a producer-owned monotonic sequence. There is **no
  generic consumer inbox**: `seq <= last_applied_sequence` is a duplicate, `seq == last + 1` is applied
  once, `seq > last + 1` is durably buffered and **never applied across the gap** (only that stream
  pauses). Correctness never comes from `published_at`, `event_id`, arrival or scan order.
- **One L4 transaction.** Fence check → checkpoint row lock → classification → projector effect (same
  transaction handle, in a savepoint with a bounded retry) → checkpoint/watermark advance → buffer drain
  commit or roll back together.
- **Ack after commit.** The backbone receipt is written only after the L4 transaction has committed.
  A crash before the commit redelivers; after the commit but before the ack it redelivers into a
  `DUPLICATE`; after a quarantine commit it redelivers into `ALREADY_QUARANTINED`.
- **Poison isolation.** A poisoned event blocks only its own stream (`QUARANTINED`, later events are
  buffered). An unroutable one is quarantined by event id without stream, user or payload and blocks
  nothing. No numeric retry bound is hard-coded: the caller passes a `RetryPolicy`.
- **Projection version from day one.** `(projection_name, projection_version)` is part of every
  identity, so `v_old` and `v_next` coexist.
- **Snapshot + tail.** `attachSnapshotAtWatermark` applies a caller-supplied baseline callback in the
  same transaction, sets `last_applied_sequence = W`, drops buffered events `<= W` and drains the tail.
  No snapshot is ever fetched here.
- **Purge.** `fenceAndPurgeUser` takes an exclusive per-user advisory guard (applies take the shared
  one), persists the fence, deletes the user's checkpoints / buffer / quarantine / registered
  projection data, and no late event can recreate any of it.

## What it deliberately does NOT contain (later, separately authorized slices)

No `LearnerHomeReadModel`, no real Progress / `study.session.changed` projection, no source binding, no
runner or worker loop, no snapshot HTTP client, no Preparation lookup / baseline resolution /
`preparation_id`, no BFF route, no dashboard serving, no routing flag / comparison mode / RYW overlay,
no rebuild workflow, no user-roster enumeration, no new neutral contract, no Spring migration.
`src/__tests__/scope-fence.test.ts` fails if any of that appears.

## Configuration

| Variable | Use |
|---|---|
| `READ_API_DATABASE_URL` | The L4 store. **Required, no fallback.** Must be a distinct logical database. |
| `EVENT_BACKBONE_DATABASE_URL` | The event-backbone **transport** database (consumption only). **Required to consume, no fallback.** |
| `TEST_READ_API_DATABASE_URL` | Local disposable PostgreSQL for the live test lane. |

```bash
npm run db:migrate --workspace @kpss/read-api   # idempotent, forward-only, Node migration
```

## Tests

```bash
# hermetic (embedded PGlite) — the live concurrency lane is reported SKIPPED
npx vitest run services/read-api

# live lane — a LOCAL DISPOSABLE PostgreSQL only (two distinct logical databases)
TEST_READ_API_DATABASE_URL=postgres://…/read_api_test \
EVENT_BACKBONE_DATABASE_URL=postgres://…/backbone_test \
npx vitest run services/read-api --no-file-parallelism
```

The embedded engine is a single connection and cannot prove concurrency; the A–J matrix in
`live-concurrency.test.ts` forces its interleavings on real PostgreSQL by holding transactions open.
