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
  schema/                 CANONICAL SOURCE — JSON Schema, Draft 2020-12. Edit here.
    shared/               reusable primitives + envelope + shared aggregates
    events/               domain event contracts
    commands/             command request/response contracts
    queries/              query request/response contracts
    index.json            aggregate root the generators run against
  codegen/
    bundle.mjs            deterministic schema bundler (merges modules -> one doc)
    generate.mjs          deterministic multi-language generator
  generated/              GENERATED — DO NOT EDIT. Committed for drift detection.
    java/  kotlin/  go/    readiness targets for the Spring / Go foundations
    manifest.json          machine-readable contract + version index
  VERSIONING.md           contract evolution rules
```

The **TypeScript** target is generated into
`packages/contracts/src/generated/` and re-exported through `@kpss/contracts`
(namespace `generated`, or the `@kpss/contracts/generated` subpath) so Node keeps
one import surface.

## The neutral IDL: JSON Schema (Draft 2020-12)

Chosen from the roadmap's product-open candidate set (JSON Schema / Protobuf /
OpenAPI / AsyncAPI — M42). Rationale, in the words of the M42 decision-register
row:

- **Zero impedance with the current stack.** Every current service speaks
  JSON/HTTP and the `EventEnvelope` is already a plain JSON object. JSON Schema
  *is* the schema of that JSON — no wire-format change, no binary runtime.
- **Zero-cost, zero-lock, Windows-friendly toolchain.** Generation is pure npm
  (`json-schema-to-typescript` for TS, `quicktype-core` for Java/Kotlin/Go) — no
  `protoc`, no JVM, no `buf`, no schema registry, no SaaS. Deterministic given
  pinned versions.
- **Covers events *and* command/query** in one representation (OpenAPI is
  endpoint-shaped, AsyncAPI is message-only; Protobuf needs a compiler and a
  binary wire model).
- **Tolerant-reader evolution** (§C12) is native: additive optional fields, no
  version bump, consumers ignore unknown fields.
- **Keeps `@kpss/contracts` as a generated Node target** and supports structural
  parity testing against the current hand-written types during the transition.

Rejected: **Protobuf** (native `protoc`/`buf` toolchain, binary wire model
mismatches the JSON services, proto3 optionality erases required/optional
parity); **OpenAPI** (HTTP-endpoint shaped, awkward for events, still JSON Schema
underneath); **AsyncAPI** (message-only, needs a second spec for command/query,
weaker Java/Go model generation).

Full decision context: `docs/architecture/MIGRATION_ROADMAP.md` §M42 row
*"Contract representation"*.

## Commands

```
npm run contracts:generate   # regenerate every target from contracts/schema/
npm run contracts:check      # fail if committed output is stale (no writes)
```

`contracts:check` runs deterministically and never rewrites files. Run
`contracts:generate` and commit after any schema change.

## Parity + guarantees

- `packages/contracts/src/neutral-parity.ts` — compile-time lock: every generated
  TS type is structurally equivalent to (or compatible with) the legacy
  `@kpss/contracts` type it mirrors. Enforced by `npm run typecheck`.
- `packages/contracts/src/__tests__/neutral-contracts.test.ts` — runtime harness:
  schema validity, codegen freshness, double-generation determinism, data-level
  field-loss / required-optional / enum preservation, version-metadata
  preservation.
- Shadow consumer: `services/progress-api/src/routes/reviews.ts` compiles the
  generated response types alongside the authoritative hand-written ones (zero
  runtime effect, no authority change).

## What is NOT in scope here

M9.2 `EventEnvelope` enrichment (`correlation_id`, `causation_id`,
`aggregate_version`, `stream_sequence`, aggregate promotion, W3C trace
propagation), the outbox relay (M9.3), the work queue (M9.4), workload identity
(M9.5), and any Spring/Go runtime. The envelope schema here is the **current
compatibility shape only**.
