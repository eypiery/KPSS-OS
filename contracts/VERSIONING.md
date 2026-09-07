# Neutral contract versioning

Aligned with `PLATFORM_ARCHITECTURE.md` §C12 (contract versioning) and §M9.1
(compatibility during migration). This document defines only the **minimum
evolution convention** the JSON Schema representation needs for Wave 1. It does
**not** redesign M9.2 `EventEnvelope` semantics and does **not** introduce
global exactly-once semantics.

## Identity

| Concept | Where it lives |
|---|---|
| Contract identity | the module file name + its `$id`, e.g. `events/study-session-completed.v1.json` → `https://contracts.kpss-os.dev/events/study-session-completed/v1` |
| Contract kind | `x-contract.kind` — `event-envelope` \| `event` \| `command` \| `query` \| `shared` |
| Contract version | `x-contract.version` (integer major) + a `MAJOR.MINOR.PATCH` string on event envelopes' `version` field |
| Event semantic type | `x-contract.eventType` (for events) — the past-tense `<domain>.<aggregate>.<fact>` string; **does not change when the payload schema changes** (§C12.1) |

The generated `contracts/generated/manifest.json` is the machine-readable index
of all of the above and is regenerated with the types.

## Compatible change — NO version bump

Per the tolerant-reader rule (§C12.1):

- add an **optional** field (not in `required`);
- widen an enum only if all consumers already tolerate unknown members
  (prefer a new version if unsure);
- relax a constraint (`minLength`, `pattern`, …);
- add or clarify `description` / `$comment`.

Consumers **must** ignore unknown fields and tolerate absent optional fields. The
canonical schemas are deliberately open (`additionalProperties` is not set) so a
v1 validator still accepts a v1.1 document.

## Breaking change — NEW versioned file

- remove or rename a field, or make an optional field required;
- narrow or change the type of a field;
- remove an enum member;
- change an event's `eventType` string.

Procedure:

1. copy the module to `*.v2.json`, bump `x-contract.version` to `2` and the
   `$id` suffix to `/v2`;
2. keep `*.v1.json` until every consumer has migrated (it stays in the generated
   output and the manifest);
3. register the v2 module in `contracts/codegen/bundle.mjs` (`SCHEMA_MODULES`)
   and `contracts/schema/index.json`;
4. run `npm run contracts:generate`, update `neutral-parity.ts`, migrate
   consumers, then retire v1 in a later change.

Producers are **not** required to emit v1 and v2 forever — a deprecation window
plus producer-side adaptation is sufficient (§C12.1).

## Generated-target versioning

Generated files are never hand-edited and never versioned independently of the
schema — they are a pure function of `contracts/schema/` at a given commit.
`npm run contracts:check` fails CI if they drift. The package version of
`@kpss/contracts` is unaffected by contract evolution during Wave 1.

## Migration-window compatibility

During the transition (roadmap §M9.1): a Node consumer may hold **both** the
hand-written `@kpss/contracts` type and the generated neutral type. The
compile-time lock (`packages/contracts/src/neutral-parity.ts`) and the runtime
harness assert they stay structurally equivalent. The hand-written type remains
authoritative until a contract is explicitly cut over.
