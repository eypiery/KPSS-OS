# KPSS-OS Current-State RPO / RTO Posture Assessment (W0-G6)

**Assessment Date:** 2026-09-02  
**Authority:** Wave 0 / Batch B Safety Baseline  
**Status:** Canonical Repository-Evidenced Posture  

---

## 1. Executive Summary

This document establishes the official Disaster Recovery (DR), Recovery Point Objective (RPO), and Recovery Time Objective (RTO) baseline for KPSS-OS as evidenced **strictly by repository artifacts and configuration**. 

External cloud provider SLAs, enterprise dashboard settings, and unevidenced features are strictly classified as **UNKNOWN** to avoid false operational confidence during migration.

```
+-----------------------------------------------------------------------------------+
| METRIC                       | REPOSITORY-PROVEN BASELINE | TARGET ARCHITECTURE   |
+-----------------------------------------------------------------------------------+
| Operational DB RPO           | <= 24 Hours                | <= 5 Minutes          |
| Storage Photos RPO           | <= 24 Hours                | <= 5 Minutes          |
| Recovery Time Objective (RTO)| 1 - 4 Hours (Manual)       | <= 1 Hour (Automated) |
| Automated Restore Validation | Implemented (W0-G6 Harness)| Continuous CI / Nightly|
| Provider PITR Status         | NOT ENABLED — Free plan    | Mandatory Verified    |
| Multi-AZ HA Status           | UNKNOWN (Unverified)       | Mandatory Multi-AZ    |
+-----------------------------------------------------------------------------------+
```

---

## 2. Repository-Proven Evidence (Verified Facts)

### 2.1 Backup Cadence & Schedule
- **Evidence Source:** `.github/workflows/nightly-backup.yml`
- **Cadence:** Nightly at `0 22 * * *` (22:00 UTC / 01:00 Europe/Istanbul, DST-exempt).
- **Trigger:** Automated cron schedule with manual `workflow_dispatch` override.
- **Inactivity Keep-Alive:** Workflow executes `psql "$DATABASE_URL" -c "select 1;"` to prevent Supabase 7-day inactivity project pause.

### 2.2 Backup Format, Scope & Security
- **Command:**
  ```bash
  pg_dump --no-owner --no-privileges --format=plain --schema=public "$DATABASE_URL" \
    | gzip -9 > "kpss-os-backup-${timestamp}.sql.gz"
  ```
- **Scope (Public Schema Only):** Dumps all core application tables: `profiles`, `user_settings`, `subjects`, `topics`, `user_topic_progress`, `study_sessions`, `sr_items`, `sr_reviews`, `wrong_answers`, `program_days`, `tasks`, `exams`, `exam_subject_results`, `exam_topic_results`, `workbook_cards`, and Knowledge Engine tables.
- **Explicit Exclusion of Auth & Storage Session Data (Red Team Invariant C-01):**
  `auth` (users, tokens, session cookies) and `storage` (session metadata) are deliberately excluded from the dump. The workflow contains an active assertion step (`zcat ... | grep -qE '^(CREATE TABLE|ALTER TABLE ONLY|COPY) "?(auth|storage)"?\.'`) that immediately fails the backup if auth/storage session data is detected.
- **Object Storage Synchronization:**
  A companion job (`sync-photos`) executes `scripts/sync-storage-photos.mjs` to synchronize the `wrong-answer-photos` Supabase storage bucket into an independent artifact (`kpss-os-photos-${{ github.run_id }}`).

### 2.3 Retention Policy
- **Evidence Source:** `.github/workflows/nightly-backup.yml` lines 63 and 98.
- **Retention Period:** Exactly **30 days** on GitHub Actions artifact storage.
- **Rolling Window:** Backups older than 30 days are purged automatically by GitHub.

---

## 3. Provider-Level Assumptions vs. UNKNOWN Facts

Under strict architectural governance, we distinguish between what is physically committed to Git versus external provider features:

| Capability | Repository Evidence | Classified Status | Justification |
|---|---|---|---|
| **Point-in-Time Recovery (PITR)** | None | **KNOWN — NOT ENABLED (`PLAN_LIMITED`)** | No Supabase PITR retention configuration, WAL archiving scripts, or barman/pgBackRest configs are committed in Git. Provider console inspected 2026-09-06: both projects (`kpss-os` / `kqovzwfxnwrjhzqddpoc`, `kpss-os-test` / `phdjqdsylbouexulzbjj`) are on the Free plan and the PITR page reports *"Point in Time Recovery is a Pro Plan add-on"*. PITR is unavailable under the current plan; retention window N/A. Observed external fact, not a repo inference; no upgrade performed. **PITR-backed RPO is not applicable** — the ≤ 24h RPO in §4 is unchanged. This closes only the "provider PITR status unknown" gap, not G6 external. |
| **High Availability (HA) Standby** | None | **UNKNOWN** | No multi-AZ standby connection strings or patroni/pgbouncer failover configurations are present. |
| **Read Replicas** | `DATABASE_READ_URL` in `src/lib/env.ts` | **NOT IMPLEMENTED** | Code explicitly comments: *"Bugün gerçek bir replica YOK — bu yalnızca mimari sınırı hazırlar."* |
| **Cross-Region Replication** | None | **UNKNOWN** | GitHub Actions artifacts are hosted in default GitHub Actions regions. |

---

## 4. Calculated Current-State RPO & RTO

### 4.1 Recovery Point Objective (RPO): ≤ 24 Hours
- **Calculation:** Because the backup executes once every 24 hours at 22:00 UTC:
  - If catastrophic loss occurs at 22:01 UTC, data loss is near 0 hours.
  - If catastrophic loss occurs at 21:59 UTC, up to **23 hours and 59 minutes** of learner progress (completed tasks, study logs, SR reviews, exam scores) could be lost.
- **Classification:** Adequate for single-user pilot; unacceptable for multi-tenant production (Waves 1–13).

### 4.2 Recovery Time Objective (RTO): 1 to 4 Hours
- **Calculation:** Recovery requires the following manual steps:
  1. Incident detection and disaster declaration (15–30 min).
  2. Downloading the latest 30-day compressed artifact from GitHub Actions (5–10 min).
  3. Provisioning a fresh PostgreSQL database instance (15–30 min).
  4. Executing plain SQL schema and table restore via `psql` (10–30 min).
  5. Downloading photo backups and executing storage re-upload (15–45 min).
  6. Updating application connection strings and validating smoke tests (15–30 min).
- **Classification:** Tier-3 manual disaster recovery.

---

## 5. Wave 0 Restore Validation Capability (W0-G6)

To bridge the gap identified in `MIGRATION_ROADMAP.md` line 607 (*"no repository-visible restore-test evidence"*), Wave 0 introduces the **Automated Scratch Restore Validation Harness**:

1. **Inventory Auditing:** Catalogs all 9 current logical databases across Core and extracted services (`planner-db`, `progress-db`, `analytics-db`, `settings-db`, `exams-db`, `social-db`, `game-db`, `ai-db`).
2. **Deterministic In-Memory Verification:** Employs `@electric-sql/pglite` to instantiate an ephemeral, fully isolated scratch database during CI/test runs, proving dump restoration without network or external database dependencies.
3. **Hard Fail-Closed Safety Protection:**
   - Detects and rejects known production project references (`kqovzwfxnwrjhzqddpoc`).
   - Forbids restoration when source URL equals target URL.
   - Forbids restoration into `DATABASE_URL`.
   - Requires explicit operator opt-in (`KPSS_SCRATCH_RESTORE_CONFIRM=true`).
   - Redacts all credentials from logs and reports.
4. **Structural & Security Checks:**
   - Verifies all critical domain tables restore and can be queried.
   - Validates that no auth/storage session tables leaked into the backup dump (C-01 compliance).
