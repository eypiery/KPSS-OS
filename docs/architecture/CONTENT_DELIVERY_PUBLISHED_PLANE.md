# Content Delivery — published-plane contract

Status: **contract of record for the Wave 6 result** (W11-CD, `WAVE11_EXECUTION_BRIEF.md` §4 "W11-CD", D-W11-8).
Source: the **committed** Wave 6 result only — W6 closed at `c705ba6` (`WAVE6_CLOSURE.md`, DEV_READY(6) PASS, CLOSED,
local qualification), evidence commit `2a25bff`. Nothing here adds behaviour: it formalizes what W6-C (schemas,
goldens), W6-A (store), W6-D (legacy routes), W6-E (resolver, rollback, outage) and W6-F (delivery routes, cache
policy) delivered. Every claim cites the W6 test that proves it; anything Wave 6 did not deliver is written as **TBD**
and is not a claim.

Abbreviations: `CA = services/content-api`, W6-C schema = `contracts/schema/shared/content-delivery.v1.json`
(`$defs` named below), goldens = `contracts/conformance/content-delivery.{manifest,artifacts}.v1.golden.json`.
Test files are under `CA/src/__tests__/` unless a path is given.

This document is machine-read: the route table in §1 (between the `w11-cd:route-inventory` markers) is parsed by
`CA/src/__tests__/w11-published-plane-contract.test.ts`, which requires it to equal the routes `createContentApp`
registers and validates every `delivery` route's response against the W6-C `$defs` named in its row. §8 is enforced by
`src/test/w11-content-filesystem-fence.test.ts`.

---

## 1. Route inventory

Planes:
- `delivery` — W6-F's version-keyed public delivery routes (`CA/src/routes/delivery.ts`, `DELIVERY_ROUTE_PATHS`);
- `legacy` — W6-D's public slug routes, bodies derived from the served `catalog` / `topic` artifacts (`CA/src/routes/content.ts`);
- `ops` — health and metadata;
- `internal` — service-authenticated, carries answer material (§5).

<!-- w11-cd:route-inventory:begin -->
| Method | Path | Plane | 200 body schema | 200 Cache-Control | Evidence (W6 tests) |
|---|---|---|---|---|---|
| GET | `/v1/content/manifest` | delivery | no single W6-C `$def` (TBD, §9); `entries[]` = `DeliveryManifestEntry`, `origin` = `DeliveryManifestOrigin`, `generationSequence` / `createdAt` = the `DeliveryManifest` fields, `studyContentRevision` = the `DeliveryManifestSources` field | `public, max-age=60, stale-while-revalidate=30`, ETag `"<generationId>"` | `delivery-routes` "W6-F manifest route"; `delivery-cache-headers` "manifest 200 / 304" |
| GET | `/v1/content/artifacts/:artifactKey` | delivery | by entry kind: `DeliveryCatalogArtifact`, `DeliveryTopicArtifact`, `KeContentVersionDeliveryArtifact` | `public, max-age=31536000, immutable`, ETag `"sha256-<artifactKey>"` | `delivery-routes` "W6-F artifact route"; `delivery-cache-headers` "artifact 200 → immutable + ETag" |
| GET | `/v1/content/content-versions/:contentVersionId` | delivery | `KeContentVersionDeliveryArtifact` | `public, max-age=60, stale-while-revalidate=30`, ETag `"sha256-<artifactKey>"` | `delivery-routes` "W6-F content-version lookup route"; `delivery-cache-headers` "content-version lookup 200 / 304" |
| GET | `/v1/content/version` | legacy | legacy DTO `ContentVersionDto`: the catalog artifact's `DeliveryContentVersion` plus the additive `generationId` | `public, max-age=60` + `x-content-generation` | `legacy-parity` "generationId: …"; `delivery-cache-headers` "legacy helper" |
| GET | `/v1/content/catalog` | legacy | legacy DTO `ContentCatalogSummaryDto` (a projection of `DeliveryCatalogArtifact`; no W6-C `$def` of its own) | `public, max-age=60` + `x-content-generation` | `store-serving` "legacy-route headers (T6)"; `legacy-parity`; `generation-library` "every legacy route is derivable" |
| GET | `/v1/subjects` | legacy | legacy DTO `ContentSubjectDto[]` (projection of `DeliveryCatalogArtifact`) | `public, max-age=60` + `x-content-generation` | `legacy-parity`; `generation-library` "every legacy route is derivable" |
| GET | `/v1/subjects/:slug/topics` | legacy | legacy DTO `ContentTopicSummaryDto[]` (projection of `DeliveryCatalogArtifact`) | `public, max-age=60` + `x-content-generation` | `legacy-parity`; `generation-library` "every legacy route is derivable" |
| GET | `/v1/topics/:slug` | legacy | legacy DTO `ContentTopicDetailDto`, field-for-field the `DeliveryTopicArtifact` of that slug | `public, max-age=60` + `x-content-generation` | `store-serving` "legacy-route headers (T6)"; `legacy-parity` |
| GET | `/v1/meta` | ops | legacy DTO `ContentMetaDto` (`contentVersion` as `/v1/content/version`) | not set by the cache policy (no W6 test asserts one; TBD) | `legacy-parity` "generationId: …"; `content-api` test 3 |
| GET | `/health/live` | ops | service-core health body | not set by the cache policy (TBD) | `content-api` test 1 |
| GET | `/health/ready` | ops | service-core readiness body (check `catalog`) | not set by the cache policy (TBD) | `store-serving` "a tampered artifact …"; `generation-rollback` "a missing generations root at startup still listens" |
| POST | `/v1/internal/game/question-sets` | internal | `GameQuestionSetResponse` (answer-bearing; service-auth only, §5) | not set by the cache policy (TBD) | `content-api` tests 8, 9, 12, 14; `legacy-parity` |
<!-- w11-cd:route-inventory:end -->

- Exactly these routes are registered; the three `delivery` rows are exactly `DELIVERY_ROUTE_PATHS` and no
  question-version route exists (D-W6-13) — `delivery-routes` "no question-version route exists (D-W6-13): exactly the
  three delivery routes are registered"; every registered route is classified — `content-api` test 12.
- `legacy` bodies are byte-identical to the pre-Wave-6 app after `LEGACY_NORMALIZATION` — `legacy-parity`,
  `w6-legacy-output-golden`.
- Only a **READY public** entry is ever served by a delivery route; the manifest projection lists only those entries
  (no secure entry, no HELD entry, no backbone cursor) — `delivery-routes` "the public projection lists exactly the
  READY public entries".

## 2. Immutability and identity

- `artifactKey` = lowercase hex sha256 of the UTF-8 RFC 8785 (JCS) canonical JSON of the artifact body (W6-C
  `DeliverySha256Hex`, T2). Every served artifact body hashes to its key — `delivery-routes` "every READY public
  artifact key → 200 with body sha256(JCS) = key"; every g0 file name = sha256(JCS(content)) — `generation-library`
  "every artifact file name = sha256(JCS(content))"; the golden keys hash in TS — `packages/contracts/src/__tests__/content-delivery-contracts.test.ts`.
- `manifestKey` = sha256(JCS(manifest)); `generationId` = `"g" + generationSequence + "-" + manifestKey[0:12]` —
  `generation-library` "g0 identity: … generationId = g0-<manifestKey[0:12]>".
- The legacy study-content `revision` and the source `contentHash` are provenance, never a cache key (W6-C
  `DeliveryContentVersion`, `DeliveryManifestSources`; C8) — the ETags in §4 are built from `artifactKey` and
  `generationId` only (`delivery-cache-headers`).
- Artifacts are put-if-absent: the same body twice writes one file; the same key with other bytes is refused
  (`ARTIFACT_HASH_CONFLICT`) — `generation-writer` "W6-A writer: put-if-absent artifacts".
- A sealed generation is never overwritten (`GENERATION_EXISTS`, also under a racing writer); a seal is staging →
  rename — `generation-writer` "W6-A writer: sealing".
- Any byte defect fails the load closed (`ARTIFACT_HASH_MISMATCH`, `MANIFEST_KEY_MISMATCH`, `VISIBILITY_VIOLATION`, …);
  a loaded view is immutable — `generation-library` "W6-A store: load fails closed on any defect".
- An artifact keeps its key and bytes across generations (shared immutable artifacts) — `delivery-routes` "the manifest
  ETag changes on a switch … and on a rollback".
- No artifact or generation is deleted in Wave 6 (garbage collection: **TBD**, §9).

## 3. Pointer semantics

- One root per content-api instance: `<root>/CURRENT.json` (W6-C `DeliveryPointer`) names the served sealed generation
  `<root>/<generationSequence, 6 digits>/` (`manifest.json`, `artifacts/<key>.json` public, `secure/<key>.json`
  server-only) — `generation-library` "BAKED_GENERATIONS_DIR resolves to the directory that holds the committed
  CURRENT.json"; `g0-schema-conformance` (pointer + manifest validate against W6-C).
- The pointer is swapped by write-temp + atomic rename and records `previousManifestKey`; concurrent readers only ever
  see a whole valid pointer; an invalid pointer is refused and the old one stays — `generation-writer` "W6-A writer:
  atomic pointer swap" (Windows sharing-violation wait: `2a25bff`, `WAVE6_CLOSURE.md` F20).
- The served view changes only to a **verified** generation: the resolver loads and verifies the pointed generation,
  swaps in a verified repoint, refuses a corrupt candidate (counted, logged without content) and keeps serving the last
  good one; a pin-only pointer change is adopted without reloading — `generation-rollback` "W6-E generation resolver
  (rollback = repoint)".
- The manifest is the Class-B (mutable) representation: its ETag is the served `generationId`, so it changes on every
  switch and on rollback (back to the earlier generation's own ETag) — `delivery-routes` "W6-F switch and rollback".
- The baked g0 (`CA/generations/000000`, git-tracked, origin `STUDY_CONTENT_BASELINE`) is reproducible and
  drift-guarded — `generation-library` "W6-A g0: committed, reproducible, drift-guarded".
- Multi-instance / deployed pointer semantics, CDN and object storage: **TBD** (`W6-EXT-CDN-OBJECT-STORAGE`,
  `W6-EXT-DEPLOYED-DELIVERY-PIPELINE`).

## 4. Cache policy

One pure module, `CA/src/delivery/http/cache-policy.ts` (T6):

| Response | `Cache-Control` | Validator | Evidence |
|---|---|---|---|
| artifact 200 / 304 (Class D) | `public, max-age=31536000, immutable` | ETag `"sha256-<artifactKey>"` | `delivery-cache-headers` "artifact 200 → immutable + ETag; 304 → same Cache-Control + ETag, no body" |
| manifest 200 / 304 (Class B) | `public, max-age=60, stale-while-revalidate=30` | ETag `"<generationId>"` | `delivery-cache-headers` "manifest 200 / 304" |
| content-version lookup 200 / 304 (Class B) | `public, max-age=60, stale-while-revalidate=30` | ETag `"sha256-<artifactKey>"` | `delivery-cache-headers` "content-version lookup 200 / 304" |
| `If-None-Match` matching the ETag | `304`, same `Cache-Control` + ETag, no body (weak comparison over a list, `*`; a malformed member never matches) | — | `delivery-cache-headers` "If-None-Match: weak comparison …"; `delivery-routes` "W6-F manifest route" |
| every handler-produced 404 / 503 | `no-store` (never `public`, never `immutable`, never an ETag) | none | `delivery-cache-headers` "handler-produced 404s …", "current() null → 503 no-store", "no 404 / 503 seen in this file was ever public or immutable"; `store-serving` "a handler-produced legacy 404 … is no-store" |
| legacy slug routes 200 | `public, max-age=60` + `x-content-generation: <generationId>` | none | `store-serving` "legacy-route headers (T6)"; `delivery-cache-headers` "legacy helper" |
| router-level 404 (unmatched path) | **no** `Cache-Control` (service-core dispatcher; accepted, `WAVE6_CLOSURE.md` F12) | none | `delivery-cache-headers` "a router-level 404 … carries NO Cache-Control header"; `store-serving` |

A handler-returned 404 body is byte-identical to the thrown `createNotFoundError` body after C11 rule 3 —
`delivery-cache-headers` "a handler-returned 404 is byte-identical …". Real CDN behaviour: **TBD**
(`W6-EXT-CDN-OBJECT-STORAGE`).

## 5. Answer-material boundary

- Visibility is fixed per kind: `secure_game_pool` and `learner_question` are always `secure` (stored under
  `secure/`), `catalog`, `topic`, `ke_content_version` always `public` (W6-C `DeliveryVisibility`,
  `DeliveryManifestEntry`; D-W6-13). A public secure-kind entry is refused by the schema and at seal —
  `packages/contracts/src/__tests__/content-delivery-contracts.test.ts`; `generation-writer` "a public learner_question
  / secure_game_pool entry is refused at seal (D-W6-13)"; `generation-library` "the schema bites".
- Every public delivery route answers a secure, HELD, unknown or malformed key with **the same** 404 `no-store` (never
  403, no oracle) — `delivery-routes` "secure (secure_game_pool, learner_question), held, random and malformed keys →
  the SAME 404 no-store"; the content-version lookup resolves READY public `ke_content_version` entries only —
  `delivery-routes` "held, learner-question, secure-pool, unknown and non-canonical ids → 404 no-store".
- No public route serves learner questions in Wave 6 (no question-version route, D-W6-13) — `delivery-routes` "no
  question-version route exists".
- What the public routes serve is scan-clean (answer-key ban, leak-canary sentinel, pool secret values), and the scan
  bites — `delivery-leak-scan`; `content-api` tests 13 and 15; public g0 artifacts — `generation-library` "public
  artifacts pass the recursive key + value leak scan".
- `/v1/internal/game/question-sets` is the only route that returns answer material; it is the only POST and the only
  `/internal/` route, and it is **service-auth only** (a request without the service credential → 403 `FORBIDDEN`) —
  `content-api` tests 9, 12 and 14. It serves the `secure_game_pool` artifact in-process; the pool key answers 404 on
  every public route — `delivery-routes` "the g0 secure_game_pool key → 404 no-store".
- Known, not fixed (pre-existing, D-W6-4): `sectionTitle` in the internal-game payload can reveal answers, and a
  credentialed caller can enumerate the pool (`WAVE6_CLOSURE.md` F1, F2). Deployed service identity: **TBD**
  (`W6-EXT-SERVICE-IDENTITY`).

## 6. Rollback

- Rollback = repoint + hold (T8): `delivery-generation-cli rollback` re-verifies every artifact of the target, repoints
  `CURRENT.json` and sets `pinned: true`; a target that fails verification → exit 3 with the pointer unchanged; `pin` /
  `unpin` change only `pinned`; the baked root is never written — `generation-cli` "rollback: …", "rollback --to: …",
  "rollback to a previous generation that fails verification → 3, pointer unchanged", "pin / unpin: …", "never writes
  the baked (git-tracked) root".
- While pinned the materializer seals nothing (exit 4) until `unpin` — `delivery-materializer` "pinned → exit 4
  (rollback hold)", "a pinned root → exit 4 before any backbone connection".
- After a rollback the served responses are byte-equal to the earlier generation's — `generation-rollback` "pointer →
  g1 serves g1; rollback → g0 byte-equal to the earlier g0 responses"; failsafe `WaveSixAuthoringOutageIT`
  `materializerDownAndRollback` (`WAVE6_CLOSURE.md` rollback row).
- Rollback is safe for serving but untraceable for game history (game-api discards `contentVersion`; `WAVE6_CLOSURE.md`
  F4): **TBD** (pre-existing finding).

## 7. Outage behaviour

- content-api holds no database variable and its serving import graph reaches no database / Supabase client and no
  materializer — `content-api-no-db-fence`.
- With every database / platform dependency pointed at a dead port, the real entry module answers `/health/ready` and
  all 75 public paths 200 from the baked generation — `delivery-outage`; authoring outage and stall keep serving —
  failsafe `WaveSixAuthoringOutageIT` `authoringOutageKeepsServing`, `authoringStallKeepsServing`.
- No servable generation (missing root, missing pointer, corrupt generation, or `current()` null) → every content
  route answers 503 `no-store` and readiness is not ok — never 200, never an empty manifest or catalog —
  `store-serving` "W6-D store serving: fail closed"; `delivery-routes` "current() null → every delivery route answers
  503 no-store"; `generation-rollback` "missing root, missing pointer or corrupt generation at startup → nothing
  servable".
- A corrupt candidate generation is refused while the last good one keeps serving byte-equal — `generation-rollback`.
- The materializer with its source down → exit 5, nothing written, the served generation stays loadable and ready —
  `delivery-materializer` "source down → exit 5 …".
- Staging outage drill and deployed pipeline: **TBD** (`W6-EXT-STAGING-OUTAGE-DRILL`,
  `W6-EXT-DEPLOYED-DELIVERY-PIPELINE`).

## 8. Core filesystem path (`/notlar`) — fenced, not moved (D-W11-8)

Core's "Çalışma Notlarım" pages read `docs/content` from the filesystem, outside this plane. Wave 11 does not move them
(`W11-OWN-6`: moving `/notlar` to content-api needs a content / UX decision). `src/test/w11-content-filesystem-fence.test.ts`
pins both sets over Core runtime files (`src/**/*.{ts,tsx}`, excluding `**/__tests__/**`, `**/*.test.{ts,tsx}`,
`src/test/**`, `src/db/seed/**`):

- **readers** — files that import `fs`, `node:fs`, `fs/promises` or `node:fs/promises` (any import form) **and**, with
  comments ignored (TypeScript scanner), hold the segment pair `docs`/`content` in a string literal (`"docs/content"`)
  or as adjacent string arguments of a `path.join` / `path.resolve` call. Pinned set: exactly `src/lib/study-notes.ts`.
- **delivery consumers** — files importing `@/lib/study-notes` or a relative path resolving to it. Pinned set: exactly
  `src/app/(app)/notlar/data.ts`, `src/app/(app)/notlar/[ders]/data.ts`, `src/app/(app)/notlar/[ders]/[konu]/data.ts`.

A new reader or a fourth importer fails the fence; a change to either set is a decision for `W11-OWN-6`.

## 9. TBD (not delivered by Wave 6; not claims)

| Item | Note |
|---|---|
| A W6-C schema of the public manifest **envelope** | `GET /v1/content/manifest` returns the `PublicDeliveryManifest` projection (`CA/src/routes/delivery.ts`); W6-C defines its parts (`DeliveryManifestEntry`, `DeliveryManifestOrigin`, the `DeliveryManifest` / `DeliveryManifestSources` fields) but no `$def` for the envelope. The W11-CD test validates it by composing those parts. A registered schema needs a contract-registry holder. |
| Cache headers of `/v1/meta`, `/health/*` and the internal route | Not set by the cache policy and not asserted by any W6 test. |
| Router-level 404 `Cache-Control` | Accepted as is (F12); needs a service-core owner. |
| Public learner-question delivery | Server-only in Wave 6 (D-W6-13). |
| Curriculum / topic binding of `(artifactKind, logicalKey)` for KE content | C9. |
| Learner edges on delivered assessments; as-of-publish resolution of tracking page-block pins | C7 (`ke-delivery-v1` emits `edges: []`; pins resolve at fetch time, F10). |
| Wider KE block deliverability (`question_type`, `worked_example`, `common_mistake`) | Held NOT_DELIVERABLE until an allow-list is ratified (F11). |
| Garbage collection of artifacts / generations | Nothing is deleted in Wave 6. |
| CDN, object storage, multi-instance hosting, deployed pipeline, staging outage drill, deployed service identity, real publication parity | `W6-EXT-CDN-OBJECT-STORAGE`, `W6-EXT-DEPLOYED-DELIVERY-PIPELINE`, `W6-EXT-STAGING-OUTAGE-DRILL`, `W6-EXT-SERVICE-IDENTITY`, `W6-EXT-REAL-PUBLICATION-PARITY` (`DEFERRED_EXTERNAL_GATES.md` §4D). |
| Game session → generation traceability | F4 (pre-existing). |
| Moving `/notlar` onto this plane | `W11-OWN-6` (§8). |
