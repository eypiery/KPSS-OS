# Wave 6 — DEV_READY Closure Record

Status date: 2026-11-18. Normative sources: `MIGRATION_ROADMAP.md` §M16 (Wave 6 — Publication / Content Delivery: the
serving-readiness gate and steps 1–5 + Rollback), §M15.4 (the Wave 5 authoring-authority cutover it gates), §M8.1
(`DEV_READY` / `EXTERNAL_CERTIFIED`). Execution sources: `WAVE6_EXECUTION_BRIEF.md` (corrections C1–C26, decisions
T1–T16, owner decisions D-W6-1 … D-W6-14, §7 window decisions R1-1 … R1-9, R2-1 … R2-8 and the R3 tail recorded by the
lead in §7 R3) and `CROSS_WAVE_SCHEDULE.md` (D-XW-1: gates and the evidence run on a mirror). This file records the
local qualification state of Wave 6 only; it adds no new rule and changes nothing in `PLATFORM_ARCHITECTURE.md` or the
normative text of `MIGRATION_ROADMAP.md`. Templates: `WAVE2_CLOSURE.md`, `WAVE3_CLOSURE.md`, `WAVE5_CLOSURE.md`.
Repository state recorded: evidence commit `2a25bffb1f2822b7e5dcb48686c01d489fecc0aa` (`main`; every Wave 6 slice
committed: R1 `c07a3bc` … `251ce71`, R2 `8c82f6c` … `80be9aa`, W6-X `48aae3c`, the W6-A pointer-swap fix `2a25bff`
of §7 R3-1). The W6-O commit that carries this record: see `WAVE6_EXECUTION_BRIEF.md` §7 R3 (the lead fills §7 after
committing).

> **Wave 6 status: `DEV_READY` — PASS, CLOSED (2026-11-18).** Closed on the local evidence of the single T16 evidence
> run at `2a25bff` (exit 0, 340 indexed entries, `porcelainAtStart` / `porcelainAtEnd` empty) and the W6-G real run
> (verdict PASS, `step5Declarable: true`, identity current; 8 items PASS, `assessment-secure-artifact-path`
> NOT_REQUIRED_IN_W6 under D-W6-3), approved under `W6-OWN-1` (decided 2026-11-18 by delegated owner authority). A
> local / hermetic qualification only, never `EXTERNAL_CERTIFIED(6)`: every gate in `DEFERRED_EXTERNAL_GATES.md` §4D
> stays `DEFERRED`. No authority moves: Knowledge Engine, Question Bank and Content Delivery stay `LEGACY_AUTHORITY`,
> `contexts.ts` keeps `targetProvisioned: false`, zero `TARGET_AUTHORITY` contexts stays asserted
> (`architecture-boundaries.test.ts`).
>
> **Step 5 is LOCAL ONLY (C13).** "Serving-readiness gate declared" is a local qualification: it does **not** unblock
> the §M15.4 authoring-authority cutover, which stays blocked on `EXTERNAL_CERTIFIED(5)` and `EXTERNAL_CERTIFIED(6)`,
> the Java port of the KE validation engine and its differential gate (table "Out of DEV_READY(6) scope").
>
> **Gate scope (C14, D-W6-5).** `content-api` serving (catalog, subjects, topic outlines, the game pool) and the
> Spring-published Knowledge Engine delivery artifacts, which are materialized, verified, parity-checked **and served**.
> Question Bank learner artifacts are materialized, verified and parity-checked but **not served** in Wave 6
> (D-W6-13: secure-only, every request for their keys answers 404), so the outage items cover them only as "the
> materialized set is unchanged". The lesson content bundled into Next (`/notlar`, 64 registry files; `/ders` cog01)
> never touches `content-api` and is an explicit known gap.

## Delegated owner decisions

| Id | Decision | Effect |
|---|---|---|
| `W6-OWN-1` | `DEV_READY(6)` closes as PASS, CLOSED on the local evidence of the T16 evidence run at `2a25bffb1f2822b7e5dcb48686c01d489fecc0aa` (`evidence-index.json` sha256 `f7a0c5e48b68937564a6a79b0f5febfc31cf87a74cb5bbcfe049785fcafb9301`) and the W6-G gate JSON (verdict PASS, sha256 `fd5a30058a5ecd71e1f99f66aab5dc8f48ed209fa0eca58228746f1cd51a688a`), recording D-W6-3 (the Assessment secure-artifact path is NOT REQUIRED in Wave 6: no Wave 6 surface serves assessment attempts; evidence = the Wave 5 secure plane plus W6-Q's cross-runtime grading parity and fail-closed characterization; materialization and transport stay Wave 9) and D-W6-13 (learner question artifacts stay server-only in Wave 6), with step 5 LOCAL ONLY, the authority cutover outside the closure and every external item deferred to `DEFERRED_EXTERNAL_GATES.md` §4D. Decided 2026-11-18 by delegated owner authority. | Wave 6 status PASS, CLOSED (local qualification only). Nothing is relaxed: states stay `LEGACY_AUTHORITY`, `contexts.ts` keeps `targetProvisioned: false`, zero `TARGET_AUTHORITY` contexts stays asserted. |
| D-W6-1 … D-W6-14 | The brief's defaults (`WAVE6_EXECUTION_BRIEF.md` §5): immutable file generations + atomic pointer, no delivery DB (1); Spring internal GET routes per source, caller `content-api`, off by default (2); Assessment secure-artifact path NOT REQUIRED (3); `internal-game` byte-identical on the g0 secure pool (4); gate scope (5); KE block-type policy and `meta_content` plane rule (6); no `delivery_ready` event (7); legacy `revision` unchanged, `generationId` additive (8); rollback hold (9); no `content-delivery` entry in `MIGRATION_CONTEXTS` (10); start before `DEV_READY(5)` recorded (11); no Wave 3 event rename (12); learner question artifacts server-only (13); `W5-OWN-1` as the Wave 5 approval id (14). Decided 2026-11-13 by delegated owner authority. | Implemented as listed in the exit table. |

## Exit criteria (§M16 serving-readiness gate, steps 1–5 and Rollback)

Each row cites its W6-G gate-JSON item (`scripts/w6/serving-readiness-gate.ts`, `W6_GATE_ITEMS`). Steps 1 and 3 and
Rollback have their own items; step 2 is the "delivery-ready materialization" item and step 4 the "keeps serving
during an outage" item. Every item requires each named evidence entry present in `evidence-index.json` with
`tests > 0`, `skipped = 0`, `failures = 0` (for a JUnit case: present and passed); W6-G refuses missing, stale,
unindexed, skipped or pending evidence. Counts below are `tests / skipped / failures` as recorded in the index (every
indexed sha256 re-verified against the archived files, 0 mismatches).

| §M16 item | Class | Evidence |
|---|---|---|
| Readiness: an immutable published-version contract exists | DONE_LOCAL | Gate item `immutable-published-version-contract`: PASS. Code: W6-C `c07a3bc` (`content-delivery.v1`, `knowledge-engine-delivery.v1`, the two owner-fetch read contracts, conformance goldens; the 6 stale `x-contract.source` texts of C20 corrected); Wave 5 immutability (`V016` / `V017` triggers and grants). Entries: vitest `content-delivery-contracts` 21 / 0 / 0, `publication-read-contracts` 13 / 0 / 0; failsafe `KnowledgeEnginePrivilegeIT` 15 / 0 / 0, `QuestionBankPrivilegeIT` 16 / 0 / 0; surefire `MigrationHistoryImmutabilityTest` 2 / 0 / 0. |
| Step 1 — `content-api` reads an immutable published-content read model (real form, C1: serves from the hash-verified generation store; its runtime imports no `@kpss/study-content` data barrel and holds no DB variable) | DONE_LOCAL | Gate item `step-1-generation-read-model`: PASS. Code: W6-A `00cbf85` (store library, baked g0 `services/content-api/generations/000000/`, legacy-output golden captured from the unmodified app) and `2a25bff` (pointer swap waits for a Windows sharing violation, §7 R3-1), W6-D `88c73a9` (legacy routes from the store, data-free `@kpss/study-content/pool` subpath, container start fix C26), W6-E `16bf7e1` (resolver, no-DB fence). Entries: vitest `no-study-content-data-import` 3 / 0 / 0, `store-serving` 7 / 0 / 0, `content-api-no-db-fence` 9 / 0 / 0. |
| Step 2 — a delivery process materializes delivery-ready artifacts + the manifest pointer from the published events (readiness: delivery-ready materialization exists) | DONE_LOCAL | Gate item `delivery-ready-materialization`: PASS. Code: W6-R `d5447f5` (KE / QB publication relays, off by default; R1-6 / R1-9 backbone-pool fix), W6-K `cb0a3aa` (pure `ke-delivery-v1` projection, TS mirror), W6-S `7ae342a` + W6-T `cf2589f` (off-by-default owner-fetch routes, caller `content-api`), W6-M `8c82f6c` (one-shot materializer, DELIVERY_READY rule v1 T5, incidents halt with exit 3), W6-X1 `e391544` (real relay → backbone → routes → materializer pipeline). Entries: vitest `delivery-ready` 10 / 0 / 0, `delivery-materializer` 16 / 0 / 0, `platform-backbone-reader` 8 / 0 / 0, `platform-backbone-reader.live-pg` 4 / 0 / 0 (`numPendingTests = 0`, lane `127.0.0.1:54371` as recorded in the index); failsafe `WaveSixPipelineHarnessIT` 1 / 0 / 0 (`thePublicationPipelineMaterializesServesAndPicksUpARealAuthoredPublish`). |
| Step 3 — `content-api` serves by version key; the manifest is a small mutable Class-B pointer; cache-forever on the artifact key (C8: `sha256` of the JCS artifact bytes, never `content_hash` or `revision`) | DONE_LOCAL | Gate item `step-3-version-keyed-serving`: PASS. Code: W6-F `ea39634` (delivery routes, one cache-policy module T6, secure keys 404), W6-D `88c73a9` (legacy-route `max-age=60` + `x-content-generation`). Entries: vitest `delivery-routes` 15 / 0 / 0, `delivery-cache-headers` 11 / 0 / 0, `store-serving` 7 / 0 / 0 with the legacy-route header case "W6-D store serving: legacy-route headers (T6) /v1/content/catalog and /v1/topics/:slug: Cache-Control public, max-age=60 and x-content-generation = the served generationId" passed. No real CDN or object storage (`W6-EXT-CDN-OBJECT-STORAGE`, C15). |
| Readiness: Content Delivery serves without a live authoring DB | DONE_LOCAL | Gate item `serves-without-live-authoring-db`: PASS. Entries: vitest `content-api-no-db-fence` 9 / 0 / 0, `delivery-outage` 2 / 0 / 0; failsafe `WaveSixAuthoringOutageIT` 3 / 0 / 0 with `authoringOutageKeepsServing` passed. |
| Step 4 — kill Core KE / Spring KE → `content-api` keeps serving delivery-ready versions (readiness: already-ready content keeps serving during an authoring outage) | DONE_LOCAL | Gate item `keeps-serving-during-outage`: PASS. Code: W6-X0 `cab334e` (killable TCP proxy, driver), W6-X `48aae3c` (`WaveSixAuthoringOutageIT`: outage with negative control and bite, stall). "Kill Core KE" = `content-api` reads no Core variable (C12). Entries: vitest `delivery-outage` 2 / 0 / 0; failsafe `WaveSixAuthoringOutageIT` 3 / 0 / 0 with `authoringOutageKeepsServing` and `authoringStallKeepsServing` passed; captures A ≡ B: `outage-capture-A.json` / `outage-capture-B.json` both sha256 `e10f8476bd9894451e08f6c74dabe6bdb6231a5f37bfca35863f831a5364e2ec`, `stall-capture-A.json` / `stall-capture-B.json` both sha256 `a219c4d6bcfca40d054e4e3bfee872f29a8521432a399de4b0125b09b77c25a8`. QB learner artifacts: only "materialized set unchanged" (D-W6-13). |
| Readiness: the Assessment secure-artifact path exists where required | NOT_REQUIRED_IN_W6 (D-W6-3) | Gate item `assessment-secure-artifact-path`: NOT_REQUIRED_IN_W6, reason as emitted in the gate JSON (table below). No Assessment grading consumer exists in Wave 6 (C10). Evidence: W6-Q `251ce71` failsafe `QuestionBankPublicationParityIT` 1 / 0 / 0, `SecureArtifactCrossRuntimeIT` 1 / 0 / 0, `SecurePlaneOutageIT` 1 / 0 / 0. Characterization (R1-8): reconnect after an outage ≈ 2.5 s (learner plane) / ≈ 4.9 s (`derive()`). Materialization and transport of secure grading artifacts: Wave 9. |
| Readiness: publication output parity has been validated (C11: (a) KE authoring parity, (b) QB vs the served pool, (c) delivery parity + legacy byte parity after `LEGACY_NORMALIZATION`) | DONE_LOCAL | Gate item `publication-output-parity`: PASS. (a) the W5-I e2e `src/test/w5-ke-shadow-e2e.test.ts` re-run unskipped in the evidence run: entry `vitest/w5-ke-shadow-e2e.json` (sha256 `0f2a5850226610b82a7c5a543e9c59a751d0da3de7b18b8fd70ac98639116dd2`) 5 / 0 / 0, `numPendingTests = 0`, the test "…the unwired shadow consumer drains every fact and the operator parity report over the full corpus is CLEAN" passed, and its log entry `vitest/w5-ke-shadow-e2e.log` (sha256 `55765f1455dd73bcc5469543dc29d78eaaac83b1892568cd36a18d1f24160b77`) holds no `[w5-ke-shadow-e2e] SKIPPED` (C18); (b) W6-Q failsafe `QuestionBankPublicationParityIT` 1 / 0 / 0 and vitest `w6-qb-publication-parity-revision` 2 / 0 / 0; (c) W6-P `390d83f` `delivery-parity.json` (sha256 `b4cc5c38c34ee420a7c4ca935028688f8bd384db5c0cebe1e465190f347e0243`, written by W6-X's driver `parity` step) status CLEAN: generation 1, 559 manifest entries, 732 published events (6 KE content versions, 487 question versions), 491 READY materialized, 2 held, 66 baseline, 0 findings, 0 known differences; vitest `legacy-parity` 4 / 0 / 0; projection ≡ source: surefire `DeliveryLeakContractTest` 6 / 0 / 0, vitest `knowledge-engine-delivery` 10 / 0 / 0, failsafe `ContentVersionDeliveryQueryIT` 9 / 0 / 0. |
| Rollback — `content-api` reverts to the previous generation (repoint + hold, T8) | DONE_LOCAL | Gate item `rollback-previous-generation`: PASS. Code: W6-E `16bf7e1` (`delivery-generation-cli rollback` re-verifies the target, sets `pinned`; the materializer refuses with exit 4 until `unpin`). Entries: vitest `generation-rollback` 9 / 0 / 0, `generation-cli` 12 / 0 / 0; failsafe `WaveSixAuthoringOutageIT` 3 / 0 / 0 with `materializerDownAndRollback` passed; `rollback-capture-A.json`, `rollback-capture-held.json` and `rollback-capture-after-rollback.json` all sha256 `f0596dede2e3b5dc77dca27225d37b942f7c4e50f0b6fc8bc9dbb5284757de4a`. No artifact or generation is deleted in Wave 6 (GC deferred). |
| Step 5 — serving-readiness gate declared (steps 1–4 pass, the Assessment path where required, publication parity) | LOCAL ONLY (C13) | W6-G gate JSON verdict PASS, `step5Declarable: true`, `failedItems: []`. Declared as a **local qualification only**: it does not unblock the §M15.4 cutover (C13, table below). |

### Out of DEV_READY(6) scope

| Item | Class | Note |
|---|---|---|
| §M15.4 authoring-authority cutover (new KE mutations route to Spring, Core KE read-only then retired, writer fencing §M35, `profiles.ke_role` → Spring KE grant, `TARGET_AUTHORITY` for KE / QB) | BLOCKED (EXTERNAL_CERTIFIED(5)/(6) + Java validation port) | §M8.1: `DEV_READY` never authorizes `TARGET_AUTHORITY` (C13). Also needs the TS ↔ Java validation differential gate. Production gate: `W6-EXT-KE-AUTHORITY-CUTOVER` (`DEFERRED_EXTERNAL_GATES.md` §4D). |
| Serving QB learner artifacts to any learner surface | DEFERRED (owner decision, D-W6-13) | Materialized secure-only, verified and parity-checked; no public route; revisit with a service-authenticated route or a rewritten test-13 invariant in the same change. |
| Lesson content bundled into Next (`/notlar`, cog01 `/ders`) | KNOWN GAP (D-W6-5) | Never touches `content-api`; no learner UI switches source in Wave 6 (findings W5-F2 / W5-F5 below). |
| Secure grading artifact materialization and transport | DEFERRED (Wave 9) | D-W6-3; the Wave 5 secure plane is derive-on-read and does not survive an authoring outage (C10). |
| CDN, object storage, multi-instance generation hosting, deployed pipeline | DEFERRED (`W6-EXT-CDN-OBJECT-STORAGE`, `W6-EXT-DEPLOYED-DELIVERY-PIPELINE`) | One writable root per instance; ephemeral containers lose materialized generations (g0 is baked; risk 10). |
| Curriculum / topic binding of the manifest key `(artifactKind, logicalKey)` | TBD (C9) | No data source links KE pages / blocks to topics. |
| Learner edges on delivered assessments | TBD (C7) | `ke-delivery-v1` projects every assessment with `edges: []`; needs an edge snapshot in the published body or versioned edge state (owner decision later). |
| As-of-publish resolution of tracking page-block pins | TBD (C7) | Wave 6 resolves at the owner route's fetch time and freezes the set (known difference `TRACKING_RESOLVED_AT_MATERIALIZATION`); needs a global KE publish order. |
| `content_delivery.*.delivery_ready` event; generation garbage collection | DEFERRED (D-W6-7, T8) | DELIVERY_READY = a READY manifest entry; nothing is deleted. |

## Gate results (evidence run T16 and W6-G real run; local, Windows checkout + mirror, Docker running — not a provider / cloud / hosted-CI claim)

| Field | Value |
|---|---|
| Evidence run | `npx tsx scripts/w6/collect-evidence.ts --live-pg-url <PG17 lane URL>` on the mirror `C:/Projects/.kpss-gate` (D-XW-1, §7 R2-2), started `2026-11-18T01:50:22.676Z`, finished `2026-11-18T02:23:24.707Z` (UTC; 04:50–05:23 Istanbul); 29 commands, every `exitCode` 0; live-PG lane recorded as host:port `127.0.0.1:54371` (`livePgHostPort` of the `platform-backbone-reader.live-pg` entry; never credentials) |
| `evidenceCommit` | `2a25bffb1f2822b7e5dcb48686c01d489fecc0aa` |
| `porcelainAtStart` / `porcelainAtEnd` (nothing outside `docs/**`) | `[]` / `[]` |
| `evidence-index.json` | produced at `C:/Projects/.kpss-gate/services/spring-platform/platform-app/target/w6-evidence/evidence-index.json` (git-ignored, never committed); archived read-only with every indexed file at `C:/Projects/_evidence/w6/w6-evidence/evidence-index.json`, sha256 `f7a0c5e48b68937564a6a79b0f5febfc31cf87a74cb5bbcfe049785fcafb9301`, 340 entries (28 vitest JSON, 29 logs, 131 surefire XML, 144 failsafe XML, 1 `delivery-parity.json`, 7 capture artifacts); every indexed sha256 re-verified against the archive at W6-O finalization, 0 mismatches |
| W6-G gate JSON | `C:/Projects/_evidence/w6/w6-serving-readiness-gate.json`, sha256 `fd5a30058a5ecd71e1f99f66aab5dc8f48ed209fa0eca58228746f1cd51a688a`: gate `w6-serving-readiness` v1, verdict PASS, `step5Declarable: true`, `failedItems: []`, `indexSha256` = the index sha256 above, `evidenceCommit` = `headCommit` = `2a25bff…`, `identity.current: true` (no reasons), `postEvidenceDiff: []`; produced by `npx tsx scripts/w6/serving-readiness-gate.ts --index <index> --out <gate JSON>` |
| Spring (`node scripts/spring.mjs test` as the evidence run's `spring-test` command; log `spring/spring-test.log`) | BUILD SUCCESS, 10 reactor projects (parent + 9 modules: Wave 7's `platform-learning`, W7-A `7e92bfe`, is part of the reactor at the evidence commit), total time 30:46 min. Surefire / failsafe `Tests run`, every one with Failures 0, Errors 0, Skipped 0: foundation 117 / 70; account 210 / 348; curriculum 141 / 82; exam-catalog 31 / 24; preparation 132 / 85; knowledge-engine 214 / 116; question-bank 60 / 65; learning 89 / 20; app 182 / 155. |
| Post-evidence diff (`git diff --name-only <evidenceCommit> HEAD`) | At the W6-G real run: `[]` (HEAD = `evidenceCommit`). At the W6-O commit: see `WAVE6_EXECUTION_BRIEF.md` §7 R3 (the lead records it after committing). W6-O's own diff holds only `docs/**` and the three W6-O registry files; before hand-off the W6-G AST-masked equality check (`maskBoundaryScript`, `maskArchitectureBoundariesTest`, `maskContexts`) printed HEAD and the W6-O working tree byte-identical for all three (W6-G identity rule; WAVE7 §3.1 computes it on committed history). |

| Gate item (`W6_GATE_ITEMS`) | Status | Reason (as emitted) |
|---|---|---|
| `immutable-published-version-contract` | PASS | every named entry is indexed, sha256-verified and passed (tests > 0, skipped = 0, failures = 0) |
| `step-1-generation-read-model` | PASS | every named entry is indexed, sha256-verified and passed (tests > 0, skipped = 0, failures = 0) |
| `delivery-ready-materialization` | PASS | every named entry is indexed, sha256-verified and passed (tests > 0, skipped = 0, failures = 0) |
| `step-3-version-keyed-serving` | PASS | every named entry is indexed, sha256-verified and passed (tests > 0, skipped = 0, failures = 0) |
| `serves-without-live-authoring-db` | PASS | every named entry is indexed, sha256-verified and passed (tests > 0, skipped = 0, failures = 0) |
| `assessment-secure-artifact-path` | NOT_REQUIRED_IN_W6 | D-W6-3: not required in Wave 6 (C10) — no Wave 6 surface serves assessment attempts; evidence = the Wave 5 secure plane plus W6-Q's cross-runtime grading parity and fail-closed characterization; materialization / transport stay Wave 9. |
| `keeps-serving-during-outage` | PASS | every named entry is indexed, sha256-verified and passed (tests > 0, skipped = 0, failures = 0) |
| `publication-output-parity` | PASS | every named entry is indexed, sha256-verified and passed (tests > 0, skipped = 0, failures = 0) |
| `rollback-previous-generation` | PASS | every named entry is indexed, sha256-verified and passed (tests > 0, skipped = 0, failures = 0) |

### Earlier window gates and runs (not gate evidence; T16 makes only the evidence run count)

- R1 window gate: recorded in `WAVE6_EXECUTION_BRIEF.md` §7 R1-1 … R1-9 (commit `ce87bfd`).
- R2 window gate on the mirror (§7 R2-4, commit `b021419`): typecheck, lint, contracts, boundaries, curriculum and the
  KE manifest / corpus checks green; full vitest 4938 passed, 3 failed (the A5 fence, fixed in R2-3, and two 30 s
  load-only timeouts — `content-drift` test 6 and the `generation-rollback` startup case — green alone, 62/62); KE
  integration 340 passed with only the two Supabase-Auth suites environment-blocked (W5-F7); Spring 9 reactor projects
  BUILD SUCCESS (36 min). §3.4a item 7: HEAD `content-api.test.ts` against the refactored routes = 13/14, only test 12
  (`DELIVERY_ROUTES`) differs, as expected.
- First T16 run at `2376f11`: failed only `generation-writer` (a Windows `EPERM` rename of the pointer under load);
  fixed in `2a25bff` and the evidence run repeated at `2a25bff` (lead record §7 R3-1). The failed run's files are not
  archived and are not evidence.
- W6-O closing gates (§4 W6-O) at the W6-O commit and the independent QA verdict: see `WAVE6_EXECUTION_BRIEF.md` §7 R3
  (the lead records them after committing). Spring = satisfied by the evidence run because the W6-O diff holds no
  `.java`, `.sql` or `pom.xml` (WAVE7 §3.1).

## Governance metadata (changed by W6-O, inside the W6-G AST-masked regions only)

- `scripts/check-core-runtime-boundaries.ts`: only the `currentAuthority` and `notes` values of the
  `knowledge-engine`, `question-bank` and `content-delivery` `migrationGovernance` entries (moved from W5-O, C17). All
  three keep `LEGACY_AUTHORITY`. `knowledge-engine` names the Core KE tables in Core schema `public` (the old text
  said "Core knowledge_engine schema"); `content-delivery` drops "with live Core Knowledge Engine dependency" (C1 / C2);
  the notes use the Wave 2 / 3 style (`LOCAL / DEV only`, non-authoritative) and state `DEV_READY(5) is PASS, CLOSED
  (WAVE5_CLOSURE.md) as a local qualification only` (KE, QB) and `DEV_READY(6) is PASS, CLOSED (WAVE6_CLOSURE.md) as a
  local qualification only (closure approved under W6-OWN-1, decided 2026-11-18 by delegated owner authority)`
  (content-delivery); the token `EXTERNAL_CERTIFIED` appears only as "no stage is EXTERNAL_CERTIFIED".
- `src/test/architecture-boundaries.test.ts`: only the closure-coupling `it` (C23), generalised in place and retitled
  "keeps the Wave 2 / 3 / 5 / 6 governance notes truthful: …" (still matching the W6-G locator
  `^keeps the Wave .* governance notes truthful`): waves `2 | 3 | 5 | 6`, approvals `{2: W2-OWN-4, 3: W3-OWN-5, 5:
  W5-OWN-1, 6: W6-OWN-1}`, decided-row date `\d{4}-\d{2}-\d{2}`, `DEV_READY\(\d\)` in the PASS / CLOSED negative
  regexes, rows knowledge-engine → 5, question-bank → 5, content-delivery → 6, plus pins on the corrected
  `currentAuthority` texts and the D-W6-13 note. A generalised guard refuses, for every governed record (Waves 2, 3, 5,
  6) that says PASS, any NOT MET / PENDING_REVIEW exit-row class and any leftover draft evidence placeholder (the double-angle `EV:` marker), and is
  bite-checked on each record with a synthetic NOT MET row, a synthetic PENDING_REVIEW row and a synthetic placeholder.
  The M8 `describe`, its title and every sibling `it` (incl. the zero-`TARGET_AUTHORITY` assertion) are unchanged.
- `src/lib/migration/contexts.ts`: header comment only (local qualifications flip no entry; `content-delivery`
  deliberately unregistered, D-W6-10; `core:knowledge_engine` names Core schema `public`). No entry changes.

## Window decisions folded in (`WAVE6_EXECUTION_BRIEF.md` §7)

| Decision | Where it lands in this record |
|---|---|
| R1-1 (W5-O hand-off: §M13.3 `knowledge_engine.concept`, §M2.1 service count) | Finding F19 (fixed in the roadmap). |
| R1-2 (store layout `<root>/<6-digit sequence>/`, pointer `<root>/CURRENT.json`, root `services/content-api/generations/`) | Step 1 / step 3 rows (implemented as decided). |
| R1-3 (one pinned golden substring hit) | Finding F14. |
| R1-4 (`DeliveryManifestEntry.artifactKey` is a `sha256` or `null`; HELD ⇒ non-empty `heldReason`) | Step 2 row: a NOT_DELIVERABLE owner answer is a held entry with no body to address (T5); the evidence run's delivery parity report lists 2 such held entries. |
| R1-5 (TRACKING pin within its MAJOR, fail closed when older; tie → ambiguous) | Finding F10. |
| R1-6 (backbone pool defect; `envelope` column is the wire form; fail-safe WARN when a required URL is missing) | Findings F6, F7. |
| R1-7 (`getArtifact` returns only READY-entry artifacts; the single-writer lock is held by W6-M / W6-E) | Step 2 / Rollback rows (implemented as decided). |
| R1-8 (`SecurePlaneOutageIT` characterization) | Assessment row and finding F13. |
| R1-9 (W6-R-fix accepted) | Finding F6. |
| R2-1 (W6-P / W6-G pulled into R2; cap 8 agents) | Slice commits. |
| R2-2 (D-XW-1: window gate and evidence run on the mirror `C:/Projects/.kpss-gate`; commits after a byte-compare) | Gate results ("Evidence run"). |
| R2-3 (A5 fence gap) | Finding F8. |
| R2-4 (R2 window gate) | "Earlier window gates"; finding F9. |
| R2-5 (`routes/index.ts` committed whole in D's commit; root `content:start` stale) | Finding F5 (TBD). |
| R2-6 (materializer exit codes: held lock 5, missing root / pointer 6, corrupt current generation = incident exit 3; config errors name the variable, never its value) | Step 2 row (fail-closed behaviour as decided). |
| R2-7 (owner-route errors use the canonical Spring `ApiError`: 422 `NOT_DELIVERABLE`, 500 `INTEGRITY_FAILURE` / `LEARNER_ARTIFACT_REFUSED`, 503 on datastore failure, `no-store`) | Step 2 row (owner-fetch routes as decided). |
| R2-8 (proxy identifies clients by `application_name`; `kill()` is terminal) | Step 4 row (outage precondition: no `content-api` connection to authoring). |
| R3 (evidence run, W6-G real run, W6-O commit, closing gates, QA) | Gate results; `2a25bff` in the step 1 row and the slice commits; finding F20. Values that exist only at or after the W6-O commit: `WAVE6_EXECUTION_BRIEF.md` §7 R3. |

## Findings log (carried forward; none is fixed by Wave 6 unless stated)

| # | Finding | Source | Disposition |
|---|---|---|---|
| F1 | `sectionTitle` in the `internal-game` payload reveals the answer for 19 or more pool items. | W5-F1 | Not fixed: `internal-game` stays byte-identical on the g0 `secure_game_pool` artifact (D-W6-4, T7). |
| F2 | `internal-game` lets a credentialed caller enumerate the whole answer-bearing pool by repeated scope requests. | W5-F3 | Not fixed (D-W6-4). |
| F3 | cog01 (`/ders`) carries `correctIndex` with every answer at index 0; `lessons-data.ts` header still says the `/notlar` registry "was never merged" and nothing syncs `/notlar` into `lessons-data.ts`. | W5-F2, W5-F5 | Not fixed; bundled in Next, outside `content-api` (D-W6-5 known gap). |
| F4 | `game_sessions.items` stores answer keys at rest, and game-api discards `contentVersion`, so a session cannot name the generation that produced its items: rollback is safe for serving but untraceable for history. | W5-F4, risk 15 | Not fixed (pre-existing). |
| F5 | The root `content:start` script (`node services/content-api/dist/index.js`) and the `content-api` workspace `start` script (`node dist/index.js`) name a file the build does not produce: with `rootDir: "../.."` (W6-D, C26 fix) the emit is `dist/services/content-api/src/index.js`, and outside the image the emitted `@kpss/*` imports resolve to `.ts` workspace sources Node cannot load (only the image rewrites the workspace entry points). The Docker `CMD` is correct. Already stale at HEAD before W6-D (§7 R2-5). | §7 R2-5 | TBD: root `package.json` is a Node governance registry file with no Wave 6 holder and `services/content-api/package.json` belongs to W6-M's registry row; a later slice that holds them fixes both (owner TBD). |
| F6 | `OutboxConfig.backboneDataSource` was a plain `HikariDataSource` `@Bean`, so the backbone pool became the runtime pool whenever the backbone URL was set. | §7 R1-6(a), R1-9 | **Fixed** in Wave 6 (`defaultCandidate = false` + `@Qualifier`, bite-checked `BackboneDataSourceIsNotTheRuntimePoolIT`). |
| F7 | `canonical_envelope` stores explicit JSON nulls for unset optionals; the schema-valid wire form is the `envelope` column. | §7 R1-6(b) | Accepted: every Wave 6 consumer reads `envelope`; no producer change. |
| F8 | The Wave 6 spec named only `PreparationTransportStructureTest` as the closed Spring controller list; `src/test/preparation-baseline-fence.test.ts` A5 pins it too. | §7 R2-3 | Fixed at the R2 gate (both read-only, off-by-default controllers added with comments, committed with W6-T). |
| F9 | Two vitest cases time out at 30 s under whole-suite load (`content-drift` test 6, the `generation-rollback` startup case) and pass alone. | §7 R2-4 | Load-only; recorded, assertions unchanged. In the evidence run (one command per suite) `content-drift` and `generation-rollback` exited 0. |
| F10 | A tracking page-block pin resolves at the owner route's fetch time, not as of the page CV's publication, so materialization is not reproducible from the published set alone; a TRACKING pin follows the latest CV only within its MAJOR and fails closed when older than the pin. | C7, §7 R1-5 | Accepted for Wave 6 (out-of-scope table). |
| F11 | `ke-delivery-v1` holds `question_type`, `worked_example` and `common_mistake` blocks as NOT_DELIVERABLE until an allow-list is ratified; `quiz` is delivered only through its allow-list projection. | T9, D-W6-6 | Accepted; wider deliverability needs Content Spec evidence (TBD). The evidence run's parity report (status CLEAN) lists two held KE content versions — one `NOT_DELIVERABLE … QUIZ_PROJECTION_REJECTED` and one `PAGE_BLOCK_NOT_READY` on that block version — as held entries, not findings. |
| F12 | Router-level 404s for unmatched paths come from service-core's dispatcher and carry no `Cache-Control` (no service-core owner in Wave 6). | T6 | Accepted (not stored by a shared cache under the default policy). |
| F13 | `SecurePlaneOutageIT` alters cluster-wide QB roles on the shared Testcontainers PG17 (safe only while failsafe runs ITs sequentially in one JVM); reconnect after an outage ≈ 2.5 s / ≈ 4.9 s. | §7 R1-8 | Characterization, not a defect; must be isolated if IT parallelism changes. |
| F14 | `w6-legacy-output-golden.test.ts` allows exactly one pinned substring hit (`a^(1/2).`, MAT-09 item #6), which sits in a public section rule already served at HEAD. | §7 R1-3 | Accepted; any change to that rule text is a later content slice. |
| F15 | The DB-connection ownership audit sees only `process.env.X` (injected-env reads invisible); the materializer's backbone access is additionally fenced by a content-api package scope test (W6-E). | C22, W5-F23 | Open for the other services; recorded. |
| F16 | Flyway `V019`, reserved by the Wave 6 brief (C21) for the deferred KE mirror reset, is now taken by Wave 7 (`V019__provision_learning.sql`, W7-A `7e92bfe`; WAVE7 C18: a lower number added after a higher one never runs). Wave 6 itself took no Flyway or Core migration. | C21, WAVE7 C18 | The KE mirror reset (W5-F15) takes the next free number when it lands. |
| F17 | No real Knowledge Engine content or publish history exists; KE delivery is proven on the reduced W5-F baseline fixtures and the W5-I synthetic corpus only. | Risk 11 | `W6-EXT-REAL-PUBLICATION-PARITY`. |
| F18 | The Supabase TEST project is still missing; the two Supabase-Auth KE suites stay environment-blocked. | W5-F7, §7 R2-4 | `W5-EXT-SUPABASE-TEST-PROJECT` (§4C). |
| F19 | Roadmap facts: §M13.3 placed the Core concept table in a `knowledge_engine` schema (it is `public.concept`; the Spring mirror is schema `knowledge_engine`); §M2.1 said "9 Node/TS services" and omitted `read-api`. | §7 R1-1 | **Fixed** in `MIGRATION_ROADMAP.md` by W6-O (factual only, marked "fact corrected 2026-11-18"). The §M2.1 runtime row ("Zero `.java` … in the tree") predates the Spring platform; it is a Phase-15 snapshot statement and is not edited here. |
| F20 | The W6-A atomic pointer swap failed with a Windows `EPERM` rename under evidence-run load (first T16 run at `2376f11`, `generation-writer` only); the swap now waits up to 15 s for a Windows sharing violation and the swap test uses a realistic reader cadence. Only the local Windows run is evidenced. | §7 R3-1 | **Fixed** in `2a25bff`; the evidence run at `2a25bff` passed `generation-writer` (exit 0). Multi-instance / deployed pointer semantics stay `W6-EXT-CDN-OBJECT-STORAGE` / `W6-EXT-DEPLOYED-DELIVERY-PIPELINE`. |

## Slice commits

| Slice | Commits |
|---|---|
| W6-C contracts registry | `c07a3bc` |
| W6-A generation library, g0, legacy golden (+ R3 pointer-swap fix) | `00cbf85`, `2a25bff` |
| W6-K KE delivery projection | `cb0a3aa` |
| W6-R publication relays (+ R-fix) | `d5447f5` |
| W6-Q QB publication parity, secure plane | `251ce71` |
| W6-M materializer + governance allowance | `8c82f6c` |
| W6-F delivery routes, cache policy | `ea39634` |
| W6-D store-backed legacy routes, C26 fix | `88c73a9` |
| W6-E resolver, rollback CLI, outage, no-DB fence | `16bf7e1` |
| W6-S KE delivery route | `7ae342a` |
| W6-T QB learner-artifact route | `cf2589f` |
| W6-X0 killable proxy, driver | `cab334e` |
| W6-X1 pipeline harness IT | `e391544` |
| W6-P delivery parity | `390d83f` |
| W6-G gate aggregator, evidence collector | `80be9aa` |
| W6-X outage / rollback IT, driver `parity` step | `48aae3c` |
| Window records | `ce87bfd` (R1), `b021419` (R2), R3: see `WAVE6_EXECUTION_BRIEF.md` §7 R3 |
| W6-O closure (this record, `DEFERRED_EXTERNAL_GATES.md` §4D, roadmap notes, the three registry rows) | see `WAVE6_EXECUTION_BRIEF.md` §7 R3 (committed by the lead) |

## Owner actions

| Id | Action | State |
|---|---|---|
| `W6-OWN-1` | May `DEV_READY(6)` close as PASS, CLOSED on the evidence-run evidence above, with step 5 LOCAL ONLY and the authority cutover outside the closure? | Yes: decided 2026-11-18 by delegated owner authority, on the W6-G gate JSON verdict PASS at evidence commit `2a25bff` (local qualification only; nothing external is claimed). |

Still a human owner task from Wave 3: `W3-OWN-2`, the reviewed topic→concept mapping exercise (needs real KE concepts,
`W5-EXT-REAL-CORE-SNAPSHOT`).

## Remaining work

- The authority cutover and its prerequisites ("Out of DEV_READY(6) scope").
- Findings F1–F5 and F10–F19 as dispositioned above.
- Everything external in `DEFERRED_EXTERNAL_GATES.md` §4D (and §4C for Wave 5).
- The lead's §7 R3 record (W6-O commit, post-evidence diff at that commit, closing gate results, independent QA).

## What is NOT certified (`EXTERNAL_CERTIFIED(6)`)

`DEFERRED_EXTERNAL_GATES.md` §4D: `W6-EXT-HOSTED-CI`, `W6-EXT-DEPLOYED-DELIVERY-PIPELINE`, `W6-EXT-CDN-OBJECT-STORAGE`,
`W6-EXT-STAGING-OUTAGE-DRILL`, `W6-EXT-REAL-PUBLICATION-PARITY`, `W6-EXT-SERVICE-IDENTITY`,
`W6-EXT-KE-AUTHORITY-CUTOVER`. Each is `blockingForDevelopment: NO` and `blockingForProductionCutover: YES`. Nothing in
this record is, or may be read as, external evidence.

## History

- Draft (2026-11-18, W6-O, Wave 6 R3 tail / SW3): written while W6-X was in its window gate and before the evidence
  run; status PARTIAL, every evidence value a placeholder. `WAVE5_CLOSURE.md` is unchanged: Wave 5 closed PASS, CLOSED
  at Gate 0, so the PARTIAL flip of §4 W6-O does not apply.
- Final (2026-11-18, W6-O finalize): every placeholder filled from the archived evidence index, its indexed files and
  the W6-G gate JSON (values that exist only at or after the W6-O commit point to `WAVE6_EXECUTION_BRIEF.md` §7 R3);
  status PASS, CLOSED; `W6-OWN-1` decided 2026-11-18 by delegated owner authority; the `content-delivery` boundary
  note states the closure.
