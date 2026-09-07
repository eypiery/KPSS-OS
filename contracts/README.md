# `contracts/` — language-neutral cross-runtime contract pipeline

Roadmap item: **M9.1 — Language-neutral contracts** / **M11 Wave 1 deliverable 1**
(`docs/architecture/MIGRATION_ROADMAP.md`). Status: **resolved for Wave 1 local
implementation** (§M8.1 `DEV_READY`). No production authority moves here.

## Why this exists

`@kpss/contracts` is a TypeScript package. That is fine **for Node** but a
TypeScript import cannot be the cross-runtime source of truth once Spring (Java/
Kotlin) and Go contexts exist (`PLATFORM_ARCHITECTURE.md` §RTM20, §C9). This
directory holds the **canonical, language-neutral definition** of the contracts
that cross a runtime boundary, plus a deterministic generator that produces typed
targets for every runtime the roadmap names.

```
contracts/
  schema/                          CANONICAL SOURCE — JSON Schema, Draft 2020-12. Edit here.
    shared/ events/ commands/ queries/
    index.json                     aggregate root; every resource MUST be reachable from it
  codegen/
    registry.mjs                   discovery + $id ↔ path validation + coverage (M1)
    resolve.mjs                    standards-compliant Draft-2020-12 graph resolution (ajv 2020, no bundler)
    bundle.mjs                     hardened bundler → one local #/$defs/ document (fail-closed)
    ir.mjs                         bundle → language-agnostic intermediate representation
    emit.mjs                       IR → Java / Kotlin / Go (deterministic, dependency-free)
    generate.mjs                   orchestrator + `--check` (stale / missing / ORPHAN detection)
  generated/                       GENERATED — DO NOT EDIT. Committed for drift + orphan detection.
    java/dev/kpssos/contracts/generated/*.java   one public type per file (valid Java layout)
    kotlin/Contracts.kt   go/contracts.go   manifest.json
  VERSIONING.md                    contract evolution + envelope-major rules
```

The **TypeScript** target is generated into `packages/contracts/src/generated/`
(via `json-schema-to-typescript`) and re-exported through `@kpss/contracts`
(namespace `generated`, or the `@kpss/contracts/generated` subpath).

## Resource identity (standards-resolvable)

Every schema resource has a canonical `$id`:

```
https://contracts.kpss-os.dev/schema/<path relative to contracts/schema/>
```

Cross-resource references use that **absolute canonical URI** plus a
`#/$defs/<Name>` fragment. This makes the whole graph resolvable by a plain
Draft 2020-12 resolver (`resolve.mjs` proves it with ajv 2020, offline, no
custom bundler). `registry.mjs` derives the expected `$id` from each file's path
and fails closed on any mismatch, so an unregistered or misplaced schema cannot
enter the pipeline, and the discovered set must exactly equal the set reachable
from `index.json` (no orphan schema, no dangling reference).

The bundler (`bundle.mjs`) is a mechanical convenience only — it fails closed on
a foreign/unregistered resource, an unknown resource, an unknown `$defs` name, a
duplicate `$defs` name, and it preserves Draft-2020-12 `$ref`-sibling
**conjunctive** semantics (a sibling never overrides its referenced target; an
inlined scalar may carry only annotation siblings).

## The neutral IDL: JSON Schema (Draft 2020-12)

Chosen from the roadmap's product-open candidate set (JSON Schema / Protobuf /
OpenAPI / AsyncAPI — M42):

- **Zero impedance with the current stack.** Every current service speaks
  JSON/HTTP and the `EventEnvelope` is already a plain JSON object.
- **Zero-cost, zero-lock, Windows-friendly toolchain.** `json-schema-to-typescript`
  for TS + a small in-repo IR-driven emitter for Java/Kotlin/Go — no `protoc`,
  no JVM, no `buf`, no schema registry, no SaaS. Deterministic given pinned
  versions.
- **Covers events *and* command/query** in one representation.
- **Tolerant-reader evolution** (§C12) is native.

Rejected: **Protobuf** (native toolchain, binary wire model, proto3 optionality
erases required/optional parity); **OpenAPI** (HTTP-endpoint shaped, awkward for
events); **AsyncAPI** (message-only, needs a second spec, weaker Java/Go models).
Full context: `docs/architecture/MIGRATION_ROADMAP.md` §M42.

## Commands

```
npm run contracts:generate   # clean + rebuild every target from contracts/schema/
npm run contracts:check      # fail on stale / missing / ORPHAN output; ZERO writes
```

## Parity + guarantees

- `packages/contracts/src/neutral-parity.ts` — compile-time lock: every generated
  TS type is structurally equivalent to (or compatible with) the legacy type it
  mirrors, plus fail-closed proofs. Enforced by `npm run typecheck`.
- `packages/contracts/src/__tests__/neutral-contracts.test.ts` — runtime harness:
  standards resolution, foreign-ref rejection, `$ref`-sibling conjunction,
  registry coverage, orphan/stale/missing detection, double-generation
  determinism, data-level field-loss / required-optional / enum-wire
  preservation, contract-major ↔ envelope-semver-major enforcement, real
  `study.session.completed` outbox-payload conformance,
  `study.session.completed` **v1 (historical Core) / v2 (authoritative Progress
  producer)** coexistence, and Java/Kotlin/Go semantic gates (with an
  opportunistic native compile that skips when the toolchain is absent).
- `src/db/__tests__/domain-outbox.integration.test.ts (28b)` — validates the
  ACTUAL persisted `domain_outbox` row against the canonical schema when a TEST
  DB is available.
- Shadow consumer: `services/progress-api/src/routes/reviews.ts`.

## Truthfulness note (Codex H2)

`progress.submitSrReview` does **NOT** claim retry/idempotency safety. The
current `progress-api` route re-applies on every call (no request key, no
`(sr_item_id, day)` uniqueness). `x-contract.retrySafety` says so explicitly. A
dedicated idempotency mechanism is future work and is not owned by M9.1.

## M9.2 — event envelope normalization

`shared/event-envelope.v1.json` is the canonical §C9 envelope. The M9.1 seven
fields stay as the **tolerant-reader base** (`EventEnvelope` — a legacy envelope
still validates); the M9.2 metadata is added **compatibly** as optional-additive
(§C12.1): `correlationId`, `causationId` (`string | null`), `aggregateType`,
`aggregateId`, `aggregateVersion` (= §C10 `stream_sequence` — the same
producer-assigned signal, present **only** for a genuinely ordered stream, never
fabricated), `traceparent`, `tracestate`. `EnrichedEventEnvelope` is the shape a
**new** producer emits (lineage + aggregate identity always present).

**Two intentionally-distinct correlation domains (rolling migration):**

| Shape | `correlationId` domain | scalar |
|---|---|---|
| `EventEnvelope` (tolerant base) / `NormalizedEventEnvelope` | any non-empty (non-whitespace) string — exactly the pre-M9.2 `traceId` acceptance | `LegacyCompatibleCorrelationId` |
| `EnrichedEventEnvelope` (new producer) | strict bounded `LineageId` — `^[A-Za-z0-9_-]{1,64}$` (§O10) | `LineageId` |

This is why `upgradeLegacyEventEnvelope` can copy a historical `traceId` such as
`"legacy:trace:123"` **verbatim** into `correlationId` and the result still
validates, while a new producer's `correlationId` is held to the strict domain.

- Legacy-upgrade rule (`packages/contracts/src/events.ts` `upgradeLegacyEventEnvelope`):
  `correlationId = correlationId ?? traceId` **character-for-character** (never
  sanitized / truncated / hashed / normalized); `causationId = causationId ?? null`;
  aggregate / sequence / trace context are **never** invented. Output is
  re-validated against the tolerant contract.
- **`createEnrichedEventEnvelope`** — the STRICT new-producer factory:
  `aggregateType` + `aggregateId` are mandatory parameters, `correlationId` must
  resolve to a strict `LineageId` (no `traceId` fallback), `causationId` must be
  an explicit valid `LineageId` or `null` and never `== eventId` / `== correlationId`,
  `traceparent` / `aggregateVersion` are validated. Throws otherwise.
- `createEventEnvelope` is the TOLERANT / compatibility / test factory only —
  **not** strict new-producer enforcement.
- `EventPublisher.publish` / `publishBatch` accept **only** `EnrichedEventEnvelope`
  (compile-time). Consumer readers stay tolerant.
- W3C `traceparent`: `trace.ts` `parseTraceparent` and the `W3CTraceparent` JSON
  Schema enforce the **same** domain (parity-tested): lowercase hex only (not
  lower-cased into validity), no `ff` version, no all-zero trace-id / parent-id,
  no trailing fields on version `00`, trailing fields allowed on future versions.
- **Not** in M9.2: any event transport, the outbox relay (M9.3), a broker
  client, a consumer worker, or a `domain_outbox` schema change.

## What is NOT in scope here

The outbox relay (M9.3), the work queue (M9.4), workload identity (M9.5), and any
Spring/Go runtime.
