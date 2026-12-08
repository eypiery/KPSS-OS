# Wave 7 — DEV_READY Closure Record

Status date: 2026-12-08. Normative sources: `MIGRATION_ROADMAP.md` §M17 (Wave 7 — Learning), §M18 (Learning data deep dive), §M19 (GLK migration), §M20 (Global SR migration), §M33 (reconciliation), §M42 (Decision Register), §M8.1 (`DEV_READY` / `EXTERNAL_CERTIFIED`). Execution sources: `WAVE7_EXECUTION_BRIEF.md` (corrections C1–C37, decisions T1–T22, owner decisions D-W7-1 … D-W7-29, §7 window decisions L-1 … L-9) and `CROSS_WAVE_SCHEDULE.md` (D-XW-1). This file records the local qualification state of Wave 7 only; it adds no new rule and changes nothing in `PLATFORM_ARCHITECTURE.md` or the normative text of `MIGRATION_ROADMAP.md`.

Repository state recorded: evidence commit `bbe306caeb45f938d86c9381d4deaa66b80773a4` (`main`, after `W7-X` commit).

> **Wave 7 status: `DEV_READY` — PASS, CLOSED (2026-12-08); real topic→concept re-keying carved out by `W7-OWN-1`, Preparation Readiness / historical-snapshot model by `W7-OWN-2`, pre-migration point-in-time query by `W7-OWN-3`, and domain-rule sign-offs by `W7-HUM-*`.** Closed on the local evidence of the single T16 evidence run (`EV7`) at `bbe306ca` (exit 0, 34 commands exit 0, 402 indexed entries, `porcelainAtStart` / `porcelainAtEnd` empty) and the `W7-G` real run (verdict `PASS`, `identity.current: true`, `failedItems: []`), approved under `W7-OWN-1` / `W7-OWN-2` / `W7-OWN-3` (decided 2026-12-08 by delegated owner authority). A local / hermetic qualification only, never `EXTERNAL_CERTIFIED(7)`: every gate in `DEFERRED_EXTERNAL_GATES.md` §4E stays `DEFERRED` or `BLOCKED`. No authority moves: `learning` stays `LEGACY_AUTHORITY`, `contexts.ts` keeps `targetProvisioned: false`, zero `TARGET_AUTHORITY` contexts stays asserted (`architecture-boundaries.test.ts`), and `progress-api` remains authoritative.
>
> **Synthetic mapping statement (`W7-OWN-1`, T1):** GLK (with `glk_contributor`), Global SR, concept-level `preparation_concept_progress`, and the SR merge are implemented and proven **only against a test-only synthetic sealed mapping** (`w7-synthetic-fixture`), never against real KPSS data.
>
> **Algorithm / rule status (§M42 / §M19 / §M17 / §M18.4):**
> - §M42 Global SR merge: `algorithm OPEN — default policy sr-merge-v1 implemented locally, W7-HUM-SR-MERGE-SIGNOFF pending` (recorded default only; awaits human domain sign-off).
> - §M19 / §M18.4 GLK aggregation & split: `glk-baseline-v1` is a recorded default only, never a validated domain decision; real-data execution awaits `W7-HUM-GLK-RULE-SIGNOFF` (C33, D-W7-10).
> - §M17.1 / §M18.4 concept-level `PreparationProgress`: `prep-concept-progress-v1` is a recorded default only, never a validated domain decision; real-data execution awaits `W7-HUM-PREP-CONCEPT-RULE-SIGNOFF` (C37, D-W7-29).
>
> **Flyway numbering note (C18):** `KE mirror-reset takes the next free Flyway number after V019 (Wave 7 C18)` (superseding WAVE6 C21's "V019 stays reserved" wording).

## Delegated owner decisions

| Id | Decision | Effect |
|---|---|---|
| `W7-OWN-1` | `DEV_READY(7)` closes as PASS, CLOSED on the local evidence of EV7 at `bbe306caeb45f938d86c9381d4deaa66b80773a4` (`evidence-index.json` sha256 `09bf7ba582f6fdd2a08cea5ad0ab325e677753348a82efbe5314e86e466453a5`) and W7-G gate JSON (`verdict: PASS`, sha256 `88eabef93674290f2522881d59d7b883d1f6b2f5d80eee747d283706c5c301a7`), with real topic→concept re-keying carved out (synthetic mapping only; covers D-W7-1, D-W7-3, D-W7-8, D-W7-9, D-W7-10, D-W7-15, and D-W7-29 via `ConceptResolutionPort.conceptFanIn` including an untouched N:1 fan-in topic). Decided 2026-12-08 by delegated owner authority. | Wave 7 status PASS, CLOSED (local qualification only). `learning` stays `LEGACY_AUTHORITY`, `contexts.ts` keeps `targetProvisioned: false`, zero `TARGET_AUTHORITY` contexts stays asserted; real re-keying waits for `W7-HUM-TOPIC-CONCEPT-MAPPING` (= `W3-OWN-2`). |
| `W7-OWN-2` | Carve out the Learning-owned Preparation Readiness model, its M13.4 sealed snapshot, readiness-tolerance check, and exam-scoped mastery half of `PreparationProgress` (C27, C28) as a later-wave obligation and `W7-EXT-CUTOVER` prerequisite; accept Wave 7 zero-change non-interference proof (`historical-snapshot-non-interference`, W7-X captures A/B/C) locally. Decided 2026-12-08 by delegated owner authority. | Zero-change non-interference is `PASS`; readiness snapshot, tolerance, and exam-scoped mastery rows are `CARVED_OUT` under `W7-OWN-2`. |
| `W7-OWN-3` | Carve out the §M19 pre-migration point-in-time global query row (C34): no Learning read path exists in Wave 7, and the first Learning read path must answer pre-migration point-in-time queries with `"insufficient historical evidence"`, never a fabricated value. Decided 2026-12-08 by delegated owner authority. | §M19 point-in-time row is `CARVED_OUT` under `W7-OWN-3`. |
| `D-W7-1` … `D-W7-29` | All tech-lead / delegated defaults in `WAVE7_EXECUTION_BRIEF.md` §5: single `learning_fact_stream` (D-W7-2); re-scoped `W3-OWN-5` (D-W7-3); revision-modeled evidence (D-W7-4); `platform_event_backbone` relay target off by default (D-W7-5); digests for free text & `mastery_components` (D-W7-6, D-W7-20, D-W7-27); UTC SR dates (D-W7-7); recorded defaults D-W7-8, D-W7-9, D-W7-10, and D-W7-29 (pending `W7-HUM-*` sign-offs); V019 migration (D-W7-11); `learning_unmapped` quarantine (D-W7-12); 104-topic set & `guncel` handling (D-W7-13, D-W7-16); cron mastery emission & parity (D-W7-14, D-W7-21); KE redirect `NOT_USABLE` (D-W7-15); cutover/rollback bounds (D-W7-17, D-W7-23); combined baseline route (D-W7-18); Preparation pins via `BaselineTarget` (D-W7-25); lossless open legacy values (D-W7-26); placement fixes (D-W7-28). Decided 2026-12-08 by delegated owner authority. | Applied in Wave 7 code and verified in EV7. |

## Exit criteria (§M17–§M20 / §M33)

Every row cites its exact `W7-G` gate item (`scripts/w7/learning-readiness-gate.ts`). All `PASS` / `DONE_LOCAL` items are backed by sha256-verified entries in `evidence-index.json` (`tests > 0`, `skipped = 0`, `failures = 0`).

| §M17–§M20 / §M33 item | Class | Evidence & W7-G Gate Item |
|---|---|---|
| W3-F Preparation fence unchanged while `learning` stays `LEGACY_AUTHORITY` | DONE_LOCAL | Gate item `w3f-fence-green`: `PASS`. Entries: `selected-preparation-contract` 45/0/0, `PreparationTransportFenceTest`. |
| M8 Governance: `learning` stays `LEGACY_AUTHORITY`, `targetProvisioned: false`, zero `TARGET_AUTHORITY` | DONE_LOCAL | Gate item `learning-legacy-authority`: `PASS`. Entry: `governance/governance-state.json`. |
| §M17.1 Learning schema & roles (`V019__provision_learning.sql`), migration history immutable | DONE_LOCAL | Gate item `v019-frozen`: `PASS`. Entries: `MigrationHistoryImmutabilityTest` 2/0/0, `LearningSchemaIT`, `LearningPrivilegeIT`. |
| §M17.1 / §M17.2 Spring Learning module (`Learning*IT`, `Wave7*AppIT`, arch & reconciler unit suites) | DONE_LOCAL | Gate item `spring-learning-suite`: `PASS`. All `platform-learning` (181 surefire / 65 failsafe) & `platform-app` (202 / 170) suites 0 failures, 0 errors, 0 skipped. |
| §M17.2 Learning fact & baseline contracts (`W7-C`, lossless digests, C20/C29/C31/C32) | DONE_LOCAL | Gate item `learning-fact-contracts`: `PASS`. Entries: `topic-progress-changed-contract` 14/0/0, `wrong-answer-changed-contract` 14/0/0, `sr-review-recorded-contract` 14/0/0, `study-session-state-changed-contract` 14/0/0, `sr-item-state-changed-contract` 14/0/0, `learning-text-digest` 17/0/0, `learning-baseline-snapshot` 15/0/0. |
| §M17.3 Baseline route + 3-stream watermark vector + caller ceiling (`W7-B`) | DONE_LOCAL | Gate item `baseline-snapshot-watermark`: `PASS`. Entries: `learning-legacy-values` 57/0/0, `learning-baseline-route` 15/0/0, `learning-baseline-ceiling` 14/0/0, `learning-baseline.live-pg` 5/0/0, `w7-progress-read-golden` 4/0/0, `w7-learner-home-unaffected` 1/0/0, `w7-learning-read-path-inventory` 5/0/0, `learning-baseline-caller-ceiling` 6/0/0. |
| §M17.2 In-transaction `learning_fact_stream` producer facts across all 5 datasets (`W7-P`) | DONE_LOCAL | Gate item `producer-facts-in-transaction`: `PASS`. Entries: `learning-fact-producer` 24/0/0, `learning-fact-legacy-values` 4/0/0, `learning-write-path-scan` 3/0/0, `learning-fact-producer.live-pg` 8/0/0. |
| §M17.2 `progress-api` platform backbone relay, off by default (`W7-T`) | DONE_LOCAL | Gate item `platform-relay`: `PASS`. Entries: `platform-outbox-relay` 20/0/0, `platform-relay-config` 10/0/0, `platform-outbox-relay.live-pg` 10/0/0. |
| §M19 / §M20 Recorded default domain rules & differential corpus (`W7-D1`, `W7-D2`, not validated domain sign-offs) | DONE_LOCAL | Gate item `domain-rules-recorded-defaults`: `PASS` (for recorded defaults only). Entries: `learning-glk-baseline` 9/0/0, `learning-prep-concept-progress` 8/0/0, `legacy-formula-fixture-parity` 3/0/0, `learning-differential-corpus` 10/0/0, `learning-sr-merge` 8/0/0. |
| §M17.3 Restartable backfill at captured watermarks (parked=0, skipped=0, quarantined=0, 6/6 seeded) | DONE_LOCAL | Gate item `backfill-complete`: `PASS`. Entries: `LearningBackfillIT`, `Wave7CompositionAppIT`, `w7x/x-report.json`. |
| §M18.5 / §M33 Mirror, topic-completion, mastery (exact + post-cron formula), and TS reconciliation parity (`W7-K`, `W7-X`) | DONE_LOCAL | Gate item `shadow-live-parity`: `PASS`. Entries: `w7-learning-reconciliation-independent` 9/0/0, `w7-learning-shadow-e2e` 10/0/0, `w7x/k-live-clean.json` (`CLEAN`, `compared = 6`), `w7x/k-injected-drift.json` (`MISMATCH`). |
| §M18.5 / §M33 Evidence completeness (`LiveEvidenceSet` set equality, zero missing / zero fabricated) | DONE_LOCAL | Gate item `evidence-completeness`: `PASS`. Verified in `w7x/k-live-clean.json` & `LearningParityReconcilerTest`. |
| §M18.5 / §M33 Stream sequence gap-free — consumed `learning_fact_stream` applied sequence (`C36`) | DONE_LOCAL | Gate item `applied-sequence-gap-free`: `PASS`. Verified in `w7x/k-live-clean.json` + negative control `w7x/k-sequence-gap.json` (`INCIDENT`, `SEQUENCE_GAP`). |
| §M18.5 / §M33 Stream sequence — Spring Learning own `aggregate_version` stream (`C36`) | CARVED_OUT | Gate item `spring-own-stream-aggregate-version`: `CARVED_OUT` → `W7-EXT-CUTOVER` (no `learning.platform_outbox` or `learning.*` fact exists in Wave 7). |
| §M18.5 / §M33 Historical snapshot — zero-change non-interference across backfill & control set (`C27`, `W7-OWN-2`) | DONE_LOCAL | Gate item `historical-snapshot-non-interference`: `PASS`. W7-X captures B ≡ A for all 6 learners, C ≡ A for control learners and all Spring Preparation routes, active learner-home changed. |
| §M19 / §M13.4 Learning-owned Preparation Readiness sealed snapshot (`C27`, `W7-OWN-2`) | CARVED_OUT | Gate item `readiness-sealed-snapshot`: `CARVED_OUT` → `W7-OWN-2` / `W7-EXT-CUTOVER`. |
| §M18.5 / §M17.2 Preparation readiness within tolerance (`C28`, `W7-OWN-2`) | CARVED_OUT | Gate item `readiness-tolerance`: `CARVED_OUT` → `W7-OWN-2` (completion half checked via `shadow-live-parity`). |
| §M17.1 `PreparationProgress` exam-scoped mastery (`C28`, `W7-OWN-2`) | CARVED_OUT | Gate item `prep-progress-exam-scoped-mastery`: `CARVED_OUT` → `W7-OWN-2` (topic-level `preparation_progress` holds completion only). |
| §M19 Pre-migration point-in-time global query `"insufficient historical evidence"` (`C34`, `W7-OWN-3`) | CARVED_OUT | Gate item `point-in-time-insufficient-history`: `CARVED_OUT` → `W7-OWN-3` (vacuous in Wave 7; no Learning read path exists). |
| §M17.3 / §M32 Parked-learner counts (`NO_BASELINE`, `ELIGIBILITY_NOT_ESTABLISHED`) | INFORMATIONAL | Gate item `parked-learners`: `INFORMATIONAL` → `W7-EXT-CUTOVER` (`NO_BASELINE = 0`, `ELIGIBILITY_NOT_ESTABLISHED = 0` in EV7; production requires zero). |
| §M18.4 Concept section refuses without sealed ready mapping (`BLOCKED_MAPPING`) | DONE_LOCAL | Gate item `concept-section-blocked-without-readiness`: `PASS`. Entries: `w7x/k-blocked-no-seal.json`, `w7x/k-blocked-not-ready.json`. |
| §M20.3 / §M18.5 Global SR due-set parity — synthetic mapping only (`W7-OWN-1`) | DONE_LOCAL | Gate item `global-sr-due-set-synthetic`: `DONE_LOCAL` → `W7-OWN-1` (`w7x/k-fixture-a-clean.json`, `TEST_PROFILE`). |
| §M17.1 Concept-level `PreparationProgress` (`preparation_concept_progress`) — synthetic mapping incl. untouched N:1 fan-in topic (`W7-OWN-1`, D-W7-29) | DONE_LOCAL | Gate item `concept-progress-synthetic`: `DONE_LOCAL` → `W7-OWN-1` (`untouchedFanInCase`: `kultur-sanat-spor`, `is_completed = false`). |
| §M19 Record which legacy topics contributed (`glk_contributor`) — synthetic mapping only (`W7-OWN-1`) | DONE_LOCAL | Gate item `glk-contributors-synthetic`: `DONE_LOCAL` → `W7-OWN-1` (`w7x/k-fixture-a-clean.json`). |
| §M20.3 / §M18.5 Global SR due-set parity — real KPSS mapping | CARVED_OUT | Gate item `global-sr-due-set-real`: `CARVED_OUT` → `W7-OWN-1` (`W7-HUM-TOPIC-CONCEPT-MAPPING`). |
| §M17.1 Concept-level `PreparationProgress` — real KPSS mapping | CARVED_OUT | Gate item `concept-progress-real`: `CARVED_OUT` → `W7-OWN-1` (`W7-HUM-TOPIC-CONCEPT-MAPPING`). |
| §M19 Record which legacy topics contributed (`glk_contributor`) — real KPSS mapping | CARVED_OUT | Gate item `glk-contributors-real`: `CARVED_OUT` → `W7-OWN-1` (`W7-HUM-TOPIC-CONCEPT-MAPPING`). |
| §M18.4 Real topic→concept mapping exercise (`W7-OWN-1` / `W3-OWN-2`) | CARVED_OUT | Gate item `real-topic-concept-mapping`: `CARVED_OUT` → `W7-OWN-1` (`W7-HUM-TOPIC-CONCEPT-MAPPING`, worksheet only). |
| KE concept redirect-following at re-key time (`D-W7-15`) | CARVED_OUT | Gate item `ke-redirect-following`: `CARVED_OUT` → `W7-OWN-1` (redirected concept is `NOT_USABLE` in Wave 7). |
| §M19 / §M18.4 GLK many:1 aggregation & 1:N split rule sign-off (`C33`, D-W7-10) | CARVED_OUT | Gate item `glk-aggregation-split-rule`: `CARVED_OUT` → `W7-HUM-GLK-RULE-SIGNOFF` (`glk-baseline-v1` is a recorded default only, never a validated domain decision). |
| §M17.1 / §M18.4 Concept-level completion rule sign-off (`C37`, D-W7-29) | CARVED_OUT | Gate item `prep-concept-progress-rule`: `CARVED_OUT` → `W7-HUM-PREP-CONCEPT-RULE-SIGNOFF` (`prep-concept-progress-v1` is a recorded default only, never a validated domain decision). |
| §M20.2 / §M42 Global SR merge algorithm sign-off | CARVED_OUT | Gate item `sr-merge-algorithm`: `CARVED_OUT` → `W7-HUM-SR-MERGE-SIGNOFF` (`algorithm OPEN — default policy sr-merge-v1 implemented locally, W7-HUM-SR-MERGE-SIGNOFF pending`). |
| §M17.1 Learning Evidence `+ assessment outcomes` (`C8`) | CARVED_OUT | Gate item `learning-evidence-assessment-outcomes`: `CARVED_OUT` → `WAVE9-ATTEMPT-ENGINE`. |
| §M17.1 `PreparationConceptPriority` (optional, not provisioned in Wave 7) | CARVED_OUT | Gate item `preparation-concept-priority`: `CARVED_OUT` → `WAVE8-PLANNER`. |
| §M17.3 Shadow lag criteria (sustained clean window, threshold) | EXTERNAL | Gate item `shadow-lag-criteria`: `EXTERNAL` → `W7-EXT-DEPLOYED-SHADOW`. |
| §M17.4 Cutover stages (`TARGET_AUTHORITY` → `LEGACY_RETIRED`, BFF key forwarding) | EXTERNAL | Gate item `cutover-stages`: `EXTERNAL` → `W7-EXT-CUTOVER`. |
| §M17.5 / §M18.7 Old schema retirement | EXTERNAL | Gate item `old-schema-retirement`: `EXTERNAL` → `W7-EXT-CUTOVER`. |
| §M17.4 / §M35 Local progress writer-fence drill (`W7-N`) | DONE_LOCAL | Gate item `progress-writer-fence-drill`: `PASS`. Entry: `vitest/w7-progress-fence.json` 15/0/0. |
| §M17.4 / §M35 Writer fence on real DB with independent verification | EXTERNAL | Gate item `progress-writer-fence-production`: `EXTERNAL` → `W7-EXT-WRITER-FENCE`. |
| §M18.1 / §M18.4 Topic reference census & mapping worksheet tooling (`W7-N`) | DONE_LOCAL | Gate item `topic-reference-census-local`: `PASS`. Entries: `w7-topic-reference-census` 9/0/0, `w7-topic-concept-worksheet` 8/0/0. |
| §M18.1 / §M18.4 Topic reference census on production data | EXTERNAL | Gate item `topic-reference-census-production`: `EXTERNAL` → `W7-EXT-TOPIC-CENSUS`. |

## Gate results (EV7 and W7-G real run; local Windows mirror, PG17 — not external evidence)

| Field | Value |
|---|---|
| Evidence run (`EV7`) | `npx tsx scripts/w7/collect-evidence.ts --live-pg-url <PG17 lane URL>` on mirror `C:/Projects/.kpss-gate` (started `2026-12-08T09:20:14.249Z`, finished `2026-12-08T10:02:11.870Z` UTC); 34 commands, all `exitCode` 0; live PG17 lane `127.0.0.1:54371`. |
| `evidenceCommit` | `bbe306caeb45f938d86c9381d4deaa66b80773a4` |
| `porcelainAtStart` / `porcelainAtEnd` | `[]` / `[]` |
| `evidence-index.json` | Archived at `C:/Projects/_evidence/w7/w7-evidence/evidence-index.json`, sha256 `09bf7ba582f6fdd2a08cea5ad0ab325e677753348a82efbe5314e86e466453a5`, 402 entries (33 vitest JSON, 34 logs, 1 `governance-state.json`, 1 `x-report.json`, 6 parity JSON reports, 6 `*.needs-human-sample.json` artifacts, 163 surefire XML, 158 failsafe XML). |
| `W7-G` gate JSON | Archived at `C:/Projects/_evidence/w7/w7-learning-readiness-gate.json`, sha256 `88eabef93674290f2522881d59d7b883d1f6b2f5d80eee747d283706c5c301a7`: `gate: w7-learning-readiness` v1, verdict `PASS`, `failedItems: []`, `identity.current: true`, `postEvidenceDiff` containing only the 8 `W7-O` files, `docs.findings: []`. |
| Spring (`node scripts/spring.mjs test`) | `BUILD SUCCESS`, 10 reactor projects (9 modules). Surefire / failsafe counts (0 failures, 0 errors, 0 skipped): foundation 117 / 70; account 210 / 348; curriculum 162 / 82; exam-catalog 31 / 24; preparation 132 / 85; knowledge-engine 214 / 116; question-bank 60 / 65; learning 181 / 65; app 202 / 170. |
| W7-X artifacts (`w7x/`) | `x-report.json` (`5fa379b07e077c190006f7ecacc5847bde30e652b78acba9943f3aa18aafda95`), `k-live-clean.json` (`9407a6a248b7bef4b561e143cc81816241b1536f850aa700c7b4ed213a63c875`), `k-fixture-a-clean.json` (`9407a6a248b7bef4b561e143cc81816241b1536f850aa700c7b4ed213a63c875`), `k-blocked-no-seal.json` (`589feb01a670950ad7f38ebf2b12c7707ed04a4ead235e20f46bf0cc55bf1628`), `k-blocked-not-ready.json` (`9d675bdacd4d31c6d9ddd9606d6c3d28f608382a60514ccc789697a166cbebd0`), `k-injected-drift.json` (`3d2ca3e84d3dd0d8cece26774dc9bfbe2a16006504ddfa08d7ede2179f737ae0`), `k-sequence-gap.json` (`420b52c4a2640384404e138eddfd194c84365d822fbdadb3b36779920c2746cd`). |

## Governance metadata (changed by W7-O inside W7-G AST-masked regions only)

- `scripts/check-core-runtime-boundaries.ts`: updated `migrationGovernance.learning.notes` only (`LEGACY_AUTHORITY` and `currentAuthority: "progress-api"` unchanged; `LOCAL / DEV only`, `non-authoritative`, `DEV_READY(7) is PASS, CLOSED (WAVE7_CLOSURE.md) as a local qualification only`, `no stage is EXTERNAL_CERTIFIED`, carved out under `W7-OWN-1`/`-2`/`-3` and `W7-HUM-*`).
- `src/test/architecture-boundaries.test.ts`: extended `keeps the Wave 2 / 3 / 5 / 6 / 7 governance notes truthful` to cover wave `7` / `learning` / `W7-OWN-1` without modifying any sibling `it`.
- `src/lib/migration/contexts.ts`: comment note only (`targetProvisioned` unchanged at `false` across all entries).

## Slice commits

| Slice | Commits |
|---|---|
| W7-A Learning module, V019, ports/stores | `7e92bfe6` |
| W7-D1/D2 pure Learning domain + TS mirrors | `cb6305db` |
| W7-B baseline route, `learning_fact_stream` DDL, golden | `6bc78af4` |
| W7-C contracts & digests | `7f927ebf` |
| W7-P in-transaction producer facts | `3270d18b` |
| W7-K independent TS reconciliation & Java parity | `110fbe2e`, `08e803b4` |
| W7-E/F/H Learning stores, shadow consumer, composition | `08e803b4` |
| W7-T platform backbone relay | `bec98938` |
| W7-N writer-fence drill, census, worksheet | `a844ecdd` |
| W7-G evidence collector, gate, V019 pin | `00abfdc2` |
| W7-X cross-runtime Learning shadow e2e | `bbe306ca` |
| W7-O closure (this record, §4E, roadmap notes, W3-OWN-5, 3 registry rows) | `HEAD` after EV7 (`bbe306ca`) |

## What is NOT certified (`EXTERNAL_CERTIFIED(7)`)

`DEFERRED_EXTERNAL_GATES.md` §4E: `W7-EXT-HOSTED-CI`, `W7-EXT-DEPLOYED-SHADOW`, `W7-EXT-PROD-BACKFILL`, `W7-EXT-SNAPSHOT-VOLUME`, `W7-EXT-TOPIC-CENSUS`, `W7-EXT-WRITER-FENCE`, `W7-EXT-RESTORE`, `W7-EXT-SERVICE-IDENTITY`, `W7-EXT-CUTOVER`; plus `NEEDS_HUMAN`: `W7-HUM-TOPIC-CONCEPT-MAPPING`, `W7-HUM-SR-MERGE-SIGNOFF`, `W7-HUM-GLK-RULE-SIGNOFF`, `W7-HUM-PREP-CONCEPT-RULE-SIGNOFF`, `W7-HUM-GUNCEL-KE-SUBJECT`.
