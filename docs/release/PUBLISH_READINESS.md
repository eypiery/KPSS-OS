# KPSS-OS — Publish Readiness & Production Transition Runbook

> **Status Distinction:** **`LOCAL_READY`** (local Final Phase composition & qualification) **!= Production Launch (`NO_GO`)**.
> **Current Production Verdict:** **`NO_GO`** — zero production deployment, authority transfer, writer fencing, or legacy retirement is authorized until all blocking Owner Actions (`OA-1`, `OA-4`..`OA-12`) and deferred external gates (`FP-EXT-*`, `W0-EXT-*`..`W13-EXT-*`) are satisfied and independently certified.
> **Binding Disclaimer (`FINAL_PHASE_BRIEF.md` §6.2 / `DEFERRED_EXTERNAL_GATES.md` §8):** Local evidence is not external evidence; AI agents may sequence the §7 runbook technically, but cannot approve spend, enter secrets, certify a gate, or approve a cutover.

---

## 1. Local Qualification (`LOCAL_READY`) vs Production Launch (`NO_GO`)

| Dimension | `LOCAL_READY` (`DEV_READY(F)`) | Production Launch (`GO` / `NO_GO`) |
|---|---|---|
| **Topology** | Pre-retirement `LEGACY_AUTHORITY` across all 17 contexts; local Docker/host stack (`docker-compose.services.yml` + `docker-compose.final.yml` + `scripts/final/stack.mjs`) | Provisioned cloud/provider topology (`OA-7`) with DNS/TLS (`OA-6`) and explicit Owner launch-shape choice (`OA-4`) |
| **Identity Authority** | Local loopback identity stub (`scripts/final/identity-stub.ts`, `LOCAL_IDENTITY_STUB`) when `OA-1` is open | Real hosted Supabase Auth (`OA-1` TEST project + `OA-9` prod Supabase project) |
| **Database & DR Posture** | Local PG17 containers + synthetic/local `pg_dump` restore drill (`FP-DR`) | Provider-managed PostgreSQL with PITR / WAL archiving meeting `§O37` (`OA-8` + `FP-EXT-PROVIDER-DR`) |
| **Legal & Public Signup** | `(auth)/kayit` route exists; auth pages cite unpublished terms/privacy (`giris/page.tsx:203`, `kayit/page.tsx:222`) | Owner-supplied legal texts (`OA-5`, `FP-EXT-LEGAL`) + `OWNER_USER_ID` multi-user audit (`OA-12`) |
| **Current Verdict** | **`LOCAL_READY`** (subject to `FINAL_PHASE_EVIDENCE_INDEX.md` & `OA-1` `PARTIAL` carve-out) | **`NO_GO`** (blocked on `OA-1`, `OA-4`..`OA-12`, and `FP-EXT-*`) |

---

## 2. Production Topology & Per-Component Hosting Footprint (`OA-7`)

The full platform topology requires provisioning and isolated secret injection (`OA-9`, no universal `.env`) across the following components:

| Component | Runtime / Tech | Database / Store | Hosting & Scaling Posture (`OA-7`) |
|---|---|---|---|
| **Core BFF & Web** | Next.js 15 (`vercel.json` region `fra1`) | `core-db` (`DATABASE_URL`, optional `DATABASE_READ_URL`) | Serverless/edge web tier; region `fra1`; single cron `/api/cron/nightly` (`0 22 * * *`) |
| **11 Node APIs** | Node/TS (`game`, `ai`, `social`, `content`, `progress`, `analytics`, `exams`, `settings`, `planner`, `read-api-server`, `notifications-api`) | 10 dedicated logical Postgres DBs (`<SVC>_DATABASE_URL`); `content-api` is DB-free (serves immutable generations) | Stateless horizontally scalable HTTP containers; Stage-1 `*_SERVICE_AUTH_CALLERS_JSON` per workload |
| **Outbox Relays & Workers (8 processes)** | 6 outbox relays (`analytics`, `exams`, `game`, `planner`, `progress`, `social`), `read-api-worker`, `notifications-worker` / `notifications-consumer` | `event_backbone` (`EVENT_BACKBONE_DATABASE_URL`) + `platform_event_backbone` (`PLATFORM_EVENT_BACKBONE_DATABASE_URL`) | Long-lived worker processes decoupled from HTTP API autoscaling |
| **Spring Platform** | `services/spring-platform` (`platform-app` JVM) | `spring-db` (`KPSS_PLATFORM_DB_URL`) + dedicated `KPSS_PLATFORM_MIGRATION_DB_*` + per-context operator roles | Long-lived JVM service; Flyway migration runner; context modules gated via `KPSS_PLATFORM_*_DATASOURCE_JDBC_URL` |
| **Go Realtime Game** | `services/realtime-game` (stdlib Go) | Stateless + checkpoint/journal disk (no DB access; `forbidden_env.go`) | **Deferred (`DEFERRED_WITH_CONTRACT`, `D-FP-11` / `§M44`)** — `game-api` Node sessions remain authoritative at launch |
| **Identity & Storage** | Hosted Supabase Auth + Object Storage | `auth.users`, `wrong-answer-photos` bucket | Separate `TEST` (`OA-1`) and `PROD` (`OA-9`) Supabase projects; OAuth callbacks (`google`, `facebook`, `apple`) allowlisted (`OA-6`) |
| **Observability (`§O42`)** | OpenTelemetry / OTLP export (`W3C Trace Context`) | Vendor-neutral OTLP backend | **Hard rule (`§O42`):** Telemetry is never business truth and observability backends are never in the synchronous request-correctness path |

---

## 3. `vercel.json` Cron & Launch Shape Policy (`OA-4`, `D-FP-15`)

`vercel.json` configures region `fra1` and one scheduled cron job: `GET /api/cron/nightly` at `0 22 * * *` (22:00 UTC / 01:00 Europe/Istanbul), authenticated by `CRON_SECRET`.

- **Launch Shape (a) — Legacy-Topology Launch:**
  - All 17 bounded contexts remain `LEGACY_AUTHORITY`.
  - All Wave 2–13 target flags/relays stay OFF or shadow-only; `MIGRATION_ROUTING_STATES` remains unset.
  - `vercel.json` nightly cron (`/api/cron/nightly`) stays active.
  - Note: `OWNER_USER_ID` single-owner traces (`src/db/seed/**`, `src/app/api/cron/nightly/route.ts`) must be audited/retired (`OA-12`) before opening to public users.
- **Launch Shape (b) — Cutover Launch (`TARGET_AUTHORITY`):**
  - Permitted **only per context** after every dependent `W*-EXT-*` and `FP-EXT-*` gate is `CERTIFIED`, `§M34` cutover gates pass, `§M35` writer fencing is independently verified, `§M36` rollback is tested, and `§M33` reconciliation is clean (`§M8.1`).
  - `/api/cron/nightly` is reduced to a bounded dispatcher trigger only after `§M31` / `§M27` (`W13-EXT-CRON-DISPATCHER`).

---

## 4. `§O37` Backup & RPO/RTO Posture (`OA-8`)

| Metric | Current Proven Posture (`RPO_RTO_POSTURE.md` / `RESTORE_EXIT_GATE.md`) | Target `§O37` Requirement | Gap & Remediation |
|---|---|---|---|
| **Core DB RPO** | `<= 24h` (nightly `pg_dump --schema=public` via `.github/workflows/nightly-backup.yml`, 30-day artifact; auth/storage excluded per Red-Team C-01) | Critical authoritative: **`<= 5 min`** (PITR / WAL archiving) | Supabase Free plan lacks PITR (`CLOSED_KNOWN_UNAVAILABLE_PLAN_LIMITED`, `DEFERRED_EXTERNAL_GATES.md` §6). Requires paid PITR / managed WAL (`OA-8` + `FP-EXT-PROVIDER-DR`). |
| **8+ Node Service DBs RPO** | **Undefined externally** until `<SVC>_DATABASE_URL` secrets are set for `.github/workflows/service-db-backup.yml` (local `FP-DR` drill proves restore procedure only) | Critical `<= 5 min` / less-critical `<= 1 h` | Provision DBs (`OA-7`), configure backup secrets (`OA-9`), certify `W0-EXT-G6-BACKUP` & `W0-EXT-G6-RESTORE`. |
| **RTO** | `1–4h` manual (`Tier-3` manual `psql` + storage re-upload) | Critical: `<= 1h` zone / `<= 4h` region | Managed HA / automated restore runbook (`OA-7`, `OA-8`, `FP-EXT-PROVIDER-DR`). |
| **Local `FP-DR` Scope** | `scripts/final/dr-drill.ts` verifies `LOCAL_PROCEDURE_TIME` across all topology DBs | Never substitutes for provider RPO/RTO | External scratch restore (`W0-EXT-G6-RESTORE` + `FP-EXT-PROVIDER-DR`) remains mandatory. |

---

## 5. `§M36` Rollback Posture per Launch Shape

Per `PLATFORM_ARCHITECTURE.md` `§M36` and `MIGRATION_ROADMAP.md`, rollback is **traffic-fallback-only within a bounded window** or **forward-fix** — never an unverified reverse dual-write or stale-writer resurrection:

- **Under Launch Shape (a) (Legacy-Topology):**
  - **Core / Read Model (`read-api`):** Set `LEARNER_HOME_TILES=` (empty string) to fall back all 9 LearnerHome tiles to pre-cutover service fan-out (`src/lib/learner-home/flags.ts`); disable `READ_API_AI_LEARNER_CONTEXT_ENABLED` if projection issues occur.
  - **AI Orchestration:** Unset `AI_COACH_ORCHESTRATION_IN_AI_API` (`0`/`false`) to fall back to Core orchestration (`src/lib/api-edge/ai-client.ts`).
  - **Preparation Adapter:** Set `SELECTED_PREPARATION_ADAPTER=off` (`src/lib/preparation/selected-preparation.ts`).
  - **Content Delivery (`content-api`):** Atomically repoint `CURRENT.json` to the previous immutable generation (`g0` or last verified generation) and hold materializer (`services/content-api`).
  - **Deployment Rollback:** Re-deploy previous immutable Next.js / Node container artifact (`N/N+1` schema compatibility).
- **Under Launch Shape (b) (Cutover Contexts):**
  - Engage `MIGRATION_KILL_SWITCH` (`*` or specific `<context>`) within the pre-approved `§M36` observation window to force traffic back to legacy **only while target writes have not diverged irreversibly** (`src/lib/migration/kill-switch.ts`).
  - Once `§M35` writer fencing has sealed legacy writes and target authority has diverged, **forward-fix** on the target authority is mandatory; legacy writers must never be re-enabled without a full reconciliation plan.

---

## 6. Ledger §7 Paid Transition Runbook Mapped to `OA-*`

When funding and Owner approvals are granted, execution follows `docs/architecture/DEFERRED_EXTERNAL_GATES.md` §7 in strict sequence:

| Ledger §7 Step | Action | Owner Action (`OA-*`) / Gate Mapping |
|---|---|---|
| 1 | Re-audit `DEFERRED_EXTERNAL_GATES.md` & local `DEV_READY(F)` evidence index | `OA-10` |
| 2 | Provision only required external resources (Supabase TEST + PROD, hosting, DBs, storage, OTLP) | `OA-1`, `OA-6`, `OA-7`, `OA-8` |
| 3 | Obtain canonical PostgreSQL connection URLs (`DATABASE_URL`, `<SVC>_DATABASE_URL`, `KPSS_PLATFORM_DB_URL`) | `OA-7` |
| 4 | Enter all production/TEST secrets outside Git (secret store + GitHub Secrets; `ENV_MANIFEST.md` names only) | `OA-1`, `OA-9` |
| 5 | Run repo-native schema migrations (`db:migrate`, `migrate-service-db.ts`, Spring Flyway) | `OA-7`, `OA-10` |
| 6 | Execute wave-specific backfill/tail/reconciliation (snapshot -> watermark -> backfill -> live tail -> reconciliation) | `OA-4`, `OA-10` |
| 7 | Generate persistent DB backup artifacts (`nightly-backup.yml` + `service-db-backup.yml`) | `OA-8`, `OA-9` -> `W0-EXT-G6-BACKUP` |
| 8 | Restore real artifacts into safe external scratch DBs & verify parity | `OA-8` -> `W0-EXT-G6-RESTORE`, `FP-EXT-PROVIDER-DR` |
| 9 | Capture real deployed operational RED baseline (`§O36`) | `OA-7` -> `W0-EXT-RED-BASELINE`, `FP-EXT-PERF-SLO` |
| 10 | Run hosted CI + real-auth Playwright journeys + C3 security gate (`security-gate.yml`) | `OA-1`, `OA-8` -> `W0-EXT-E1`, `FP-EXT-HOSTED-CI`, `FP-EXT-REAL-AUTH-JOURNEYS` |
| 11–13 | Attach external evidence, perform independent re-audit, certify gates (`CERTIFIED` only on real external evidence) | `OA-10` (`FP-EXT-SECURITY-REVIEW`, `FP-EXT-LEGAL` via `OA-5`) |
| 14–17 | Only under OA-4 shape `(b)` after all dependent gates certify: `§M34` cutover, `§M35` writer fencing, stabilization, `§M39` credential revocation | `OA-4`, `OA-10` -> `W*-EXT-CUTOVER` |

---

## 7. Complete Owner Actions Inventory (`OA-1`..`OA-12`)

| ID | Owner Action | Status | Impact if Open |
|---|---|---|---|
| `OA-1` | Create hosted `https://<ref>.supabase.co` TEST project (`TEST_*`, `E2E_TEST_*` in `.env.test.local` & GitHub Secrets) | **OPEN** | `E3 = BLOCKED`, `DEV_READY(F) = PARTIAL`, `NO_GO` |
| `OA-2` | Approve `@axe-core/playwright` devDependency (optional) | **OPEN** | In-house `D-FP-9` a11y subset runs; automated axe skipped |
| `OA-3` | Authorize Figma MCP (`/mcp`) (optional) | **OPEN** | Figma skipped; `DESIGN.md` + tokens used |
| `OA-4` | Select launch shape `(a)` legacy-topology or `(b)` cutover (`D-FP-15`) | **OPEN** | **`NO_GO`** (no launch without explicit Owner selection) |
| `OA-5` | Supply Terms, Privacy Policy, KVKK aydınlatma metni, açık rıza & cookie texts (legal review) | **OPEN** | **`NO_GO`** (`C12`, `FP-EXT-LEGAL` blocked) |
| `OA-6` | Provision production domain + DNS + TLS + Supabase site URL & OAuth redirect allowlist (`google`, `facebook`, `apple`) | **OPEN** | **`NO_GO`** (`FP-EXT-DNS-TLS` blocked) |
| `OA-7` | Provision hosting for Core, 11 Node APIs, relays/workers, Spring, 12+ DBs, object storage, secret store, observability (`§O42`) | **OPEN** | **`NO_GO`** (`FP-EXT-STAGING-STACK` blocked) |
| `OA-8` | Paid plan decisions: Supabase PITR (`§O37` `<= 5 min` critical RPO), hosted CI billing, Vercel plan | **OPEN** | **`NO_GO`** (`FP-EXT-PROVIDER-DR` & `FP-EXT-HOSTED-CI` blocked) |
| `OA-9` | Enter all production secrets outside the repo (every secret in `docs/release/ENV_MANIFEST.md`) | **OPEN** | **`NO_GO`** |
| `OA-10` | Execute & independently re-audit deferred ledger rows for chosen launch shape (ledger §7 steps 1–17, §8) | **OPEN** | **`NO_GO`** |
| `OA-11` | Confirm current production deployment state & active Supabase project | **OPEN (TBD)** | **`NO_GO`** |
| `OA-12` | Confirm public-signup readiness & retire/scope single-owner `OWNER_USER_ID` runtime traces | **OPEN** | **`NO_GO`** for real users |
