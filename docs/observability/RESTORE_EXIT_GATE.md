# Wave 0 — Restore Exit Gate (W0-G6 / W0-C6 Part 6)

**Roadmap requirement (§M10):** _"a validated restore of every current DB into a
scratch environment; documented RPO/RTO for the current posture."_

Statuses used below: `PASS` · `BLOCKED_EXTERNAL` · `DEFERRED_BY_ARCHITECTURE`.

---

## 1. Current logical databases (repo-verified — 9)

| # | id | Owner | Prod env var | TEST env var | Backup artifact today? |
|---|---|---|---|---|---|
| 1 | `core-db` | Core Next.js | `DATABASE_URL` | `TEST_DATABASE_URL` | **workflow + execution** — `.github/workflows/nightly-backup.yml` (`pg_dump --schema=public`, 30-day artifact) |
| 2 | `planner-db` | `services/planner-api` | `PLANNER_DATABASE_URL` | `TEST_PLANNER_DATABASE_URL` | **workflow only** — `service-db-backup.yml`; no artifact until `PLANNER_DATABASE_URL` secret set |
| 3 | `progress-db` | `services/progress-api` | `PROGRESS_DATABASE_URL` | `TEST_PROGRESS_DATABASE_URL` | **workflow only** — `service-db-backup.yml`; secret pending |
| 4 | `analytics-db` | `services/analytics-api` | `ANALYTICS_DATABASE_URL` | `TEST_ANALYTICS_DATABASE_URL` | **workflow only** — `service-db-backup.yml`; secret pending |
| 5 | `settings-db` | `services/settings-api` | `SETTINGS_DATABASE_URL` | `TEST_SETTINGS_DATABASE_URL` | **workflow only** — `service-db-backup.yml`; secret pending |
| 6 | `exams-db` | `services/exams-api` | `EXAMS_DATABASE_URL` | `TEST_EXAMS_DATABASE_URL` | **workflow only** — `service-db-backup.yml`; secret pending |
| 7 | `social-db` | `services/social-api` | `SOCIAL_DATABASE_URL` | `TEST_SOCIAL_DATABASE_URL` | **workflow only** — `service-db-backup.yml`; secret pending |
| 8 | `game-db` | `services/game-api` | `GAME_DATABASE_URL` | `TEST_GAME_DATABASE_URL` | **workflow only** — `service-db-backup.yml`; secret pending |
| 9 | `ai-db` | `services/ai-api` | `AI_DATABASE_URL` | `TEST_AI_DATABASE_URL` | **workflow only** — `service-db-backup.yml`; secret pending |

`.github/workflows/service-db-backup.yml` is a bounded matrix workflow (daily schedule +
manual dispatch, `postgres:17-bookworm` container, `fail-fast: false` so one DB's
failure stays visible). Each matrix leg: guard the secret → `pg_dump --no-owner
--no-privileges --format=plain --schema=public` → gzip → Red-Team C-01 auth/storage
guard → `manifest-<id>.json` (`{ logicalDbId, owningService, capturedAt, format,
dumpSha256, workflowRunId }`, **no** connection string) → 30-day artifact named
`kpss-<id>-backup-<UTC-timestamp>.sql.gz` (owner-identifiable, secret-free). It
performs **no restore and no mutation**. Execution remains **BLOCKED_EXTERNAL**
until the eight `<SVC>_DATABASE_URL` secrets are configured and the workflow runs.

---

## 2. What is proven today — `PASS` (structural)

The G6 harness (`src/test/migration/restore/**`, `src/test/migration/restore-harness.test.ts`)
runs in the unit suite and in `.github/workflows/restore-validation.yml`:

- **inventory integrity** — all 9 logical DBs, env bindings, critical tables, no credentials;
- **safety guards** — credential redaction, known-production-ref rejection, self-restore
  rejection, mandatory `KPSS_SCRATCH_RESTORE_CONFIRM=true`, scratch/test-indicator
  requirement on external targets;
- **dump safety (Red-Team C-01)** — a dump containing `auth.*` / `storage.*` session
  material is rejected;
- **bounded scratch restore** — every one of the 9 DBs is restored into an in-memory
  **PGlite** scratch instance and its critical tables verified;
- **fail-closed** — a dump with forbidden tables fails without crashing the harness.

This validates the *mechanism* and the *safety envelope*. It uses **synthetic**
dump content, not a real backup artifact.

---

## 3. What is NOT proven — `BLOCKED_EXTERNAL`

### 3a. Real backup-artifact → scratch restore

Only `core-db` has a backup workflow. A real restore drill needs, per DB:

1. a real `pg_dump --no-owner --no-privileges --format=plain --schema=public` artifact
   (for `core-db`: the latest `kpss-os-backup-*.sql.gz` from `nightly-backup.yml`);
2. an **empty scratch** Postgres reachable via a `*_SCRATCH_DATABASE_URL` whose host /
   database name contains `scratch` or `test` (the guard rejects anything else), and
   whose project ref is **not** a known production ref;
3. `KPSS_SCRATCH_RESTORE_CONFIRM=true`.

**Safe command (per DB, run by an operator with scratch credentials — NEVER against prod):**

```bash
# 1. obtain the artifact (core-db example)
gh run download --name kpss-os-backup-<timestamp>.sql.gz --repo <owner>/KPSS-OS
gunzip kpss-os-backup-<timestamp>.sql.gz

# 2. restore into an EMPTY scratch DB
psql "$CORE_SCRATCH_DATABASE_URL" -v ON_ERROR_STOP=1 -f kpss-os-backup-<timestamp>.sql

# 3. verify critical tables (see CURRENT_LOGICAL_DATABASES[*].criticalTables)
psql "$CORE_SCRATCH_DATABASE_URL" -c "\dt public.*"
```

**Expected result artifact:** a per-DB record `{ dbId, restoredAt, tablesPresent[],
rowCountByCriticalTable{}, durationMs, dumpSha256 }` — the shape the harness already
produces for the synthetic path (`RestoreValidationResult`), captured for real.

**Backup workflow for the 8 service DBs:** now exists as
`.github/workflows/service-db-backup.yml` (W0-C6 Part C). It still produces no
artifact until the eight `<SVC>_DATABASE_URL` GitHub secrets are configured.

### 3b. Provider PITR

**`KNOWN` — provider console evidence captured 2026-09-06.** Supabase PITR is a
project-tier setting and is not derivable from repository state, so the Supabase
Dashboard was inspected manually for both existing projects on 2026-09-06:

| Supabase project | project ref | region | plan posture | PITR | Retention window |
|---|---|---|---|---|---|
| `kpss-os` | `kqovzwfxnwrjhzqddpoc` | `eu-central-1` | Free | **NOT ENABLED — `PLAN_LIMITED`** | N/A |
| `kpss-os-test` | `phdjqdsylbouexulzbjj` | `eu-central-1` | Free | **NOT ENABLED — `PLAN_LIMITED`** | N/A |

Both projects' PITR pages report *"Point in Time Recovery is a Pro Plan add-on"*
and *"Starts at $100/month"*. PITR is therefore **unavailable under the current
Free plan posture** on both projects; retention window is **N/A**.

This is an **observed external infrastructure fact, not a repository inference**.
**No paid upgrade was performed** and none is recommended here. Recorded evidence
shape per project: `{ project, projectRef, region, plan: "Free", pitrEnabled:
false, pitrAvailability: "PLAN_LIMITED", retentionWindow: "N/A", observedAt:
"2026-09-06", source: "Supabase Dashboard (manual)" }`.

**Scope of this evidence:** it closes **only** the *"provider PITR status
unknown"* evidence gap — provider PITR status is now KNOWN. It does **not** close
G6 external. G6 external still requires:

- real persistent service-DB backup artifacts (§3a — the eight
  `<SVC>_DATABASE_URL` secrets remain unset, so `service-db-backup.yml` produces
  no artifact), and
- real artifact → safe external scratch restore evidence (§3a).

Because PITR is unavailable, **PITR-backed RPO is not applicable** under the
current posture; the RPO/RTO figures in §4 stay conservative and unchanged.

---

## 4. Documented current RPO / RTO posture

See `src/test/migration/restore/RPO_RTO_POSTURE.md` (G6). Summary: `core-db` has a
nightly logical backup (RPO ≤ 24h for application data); the 8 service DBs have **no**
current backup path (RPO = **undefined** until 3a is built). Target RPO/RTO classes
are §O37 and are Wave-1+ DR work.
