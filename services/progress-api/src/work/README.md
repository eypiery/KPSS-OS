# Durable work queue + durable workflow (M9.4)

Subordinate operational note for `MIGRATION_ROADMAP.md` §M9.4 /
`PLATFORM_ARCHITECTURE.md` §J. Changes nothing canonical.

## What this is

The **reusable, provider-neutral durable work-queue + durable-workflow
capability** required before any domain-authority cutover (§M9.4). The Progress
service is the **pilot instance** — it already owns a sealed logical DB
(`kpss_progress_db`) and M9.3 stood up its local PostgreSQL infrastructure — but
this establishes a **per-logical-DB pattern**, exactly like the M9.3 outbox/relay.

- `work-queue.ts` — the runtime-neutral capability boundary (interface, state
  machine, bounded retry policy, error taxonomy). **No DB dependency.**
- `postgres-work-queue.ts` — a PostgreSQL adapter. `FOR UPDATE SKIP LOCKED` +
  bounded batch (§J16/§J30 "good current pattern", not a lock). Runs against a
  domain's **own** `postgres.Sql`.
- `work-runner.ts` — a reusable worker loop. It **never opens a transaction**;
  the handler always runs OUTSIDE the short claim transaction.
- `workflow-store.ts` / `postgres-workflow-store.ts` — the smallest durable
  workflow capability ("coordinator + state store", §J14). `transitionAndEnqueue`
  is the load-bearing primitive: workflow-state transition **and** next-work
  enqueue in **one domain-owned DB transaction** (§J22, no 2PC).
- `work-schema.ts` — idempotent DDL (`applyDurableWorkSchema`), run from the
  domain's own migration runner.
- `work-observability.ts` / `work-admin.ts` — queue/workflow lag, DLQ list,
  explicit redrive, inspect. Internal library — **no UI, no admin HTTP endpoint.**
- `canary.ts` — the M11 exit-gate canaries (idempotent background job,
  restart-surviving multi-step workflow, poison isolation).

## Reuse in another domain

```ts
import { applyDurableWorkSchema } from ".../work/work-schema.js";
import { PostgresWorkQueue } from ".../work/postgres-work-queue.js";
// run applyDurableWorkSchema(tx) inside THAT domain's migration runner,
// against THAT domain's own postgres.Sql — never this one.
```

There is **NO central work database**, **NO cross-domain job authority**, **NO
cross-domain FK**. Each domain's workers use that domain's own queue (§J4:
shared infrastructure provides primitives, never domain business state).

## Guarantees

- **AT-LEAST-ONCE** delivery to one logical handler group. Handlers **MUST**
  tolerate re-execution (a crash after the side effect but before ACK replays
  the work). **No exactly-once execution, no "exactly-once outcome", no 2PC.**
- **Leases** are fenced by a per-claim `lease_token` (a stale worker whose lease
  expired and was reclaimed can never complete / fail / renew the new lease).
  Lease expiry is measured by **database time** (`now()`), never a worker clock.
- **Retry** is durable — attempt count + a persisted future `available_at`;
  a process restart cannot erase the schedule. Bounded exponential backoff.
- **DLQ** is durable queryable state (`state = 'DEAD_LETTER'`), never deleted,
  never auto-retried. **Redrive is explicit** and fails closed on wrong state.
- **Poison isolation** — a repeatedly failing item's `available_at` moves into
  the future on each retry, so later ready work is never starved.

## Not in M9.4

No M40 user-deletion workflow, no Wave-4 projection-rebuild workflow, no M18
Preparation-completion workflow, no Learning/Planner worker migration, no
scheduler/dispatcher, no domain cutover. The current Vercel nightly cron keeps
its authority unchanged. Provider/product choice stays open (M42).

## Run the pilot worker

```
PROGRESS_DATABASE_URL=... npm --workspace @kpss/progress-api run work
```

Separate process from the M9.3 relay (`run relay`) and consumer (`run consumer`).
