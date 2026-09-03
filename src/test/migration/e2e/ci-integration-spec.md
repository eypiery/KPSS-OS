# CI Integration Specification: Critical Journey E2E Harness (W0-G3)

**Owner:** Claude (owns `.github/workflows/**`)
**Origin:** Gemini (Wave 0 / Batch B) — spec.
**Status:** IMPLEMENTED. This document now describes the shipped behavior after the
W0-X3 remediation (fake-PASS removal, semantic strengthening, deterministic
fixture lifecycle). The authoritative wiring is
`.github/workflows/security-gate.yml` (job `critical-journeys-browser`).

---

## 1. Context & Objective

As defined in `MIGRATION_ROADMAP.md` §M10 and §M38:
> "Wave 0 exit gate: Critical-path E2E suite (the 24 canonical M38 journey gates) runs in CI and pre-cutover."

The canonical M38 journey list contains **exactly 24 distinct journey gates** (none collapsed):

1. `login` · 2. `create Preparation` · 3. `switch Preparation` · 4. `historical Preparation read` ·
5. `study session` · 6. `question answer` · 7. `SR review` · 8. `wrong answer` · 9. `Planner` ·
10. `dashboard` · 11. `lesson content` · 12. `practice question` · 13. `start Assessment` ·
14. `submit Assessment` · 15. `grading` · 16. `AI tutor` · 17. `AI-authorized tool mutation` ·
18. `Social` · 19. `Notification` · 20. `Game` · 21. `account suspension` · 22. `reactivation` ·
23. `deletion` · 24. `data export`

**14 are `CURRENTLY_RUNNABLE`** (login, study session, question answer, SR review, wrong answer,
Planner, dashboard, lesson content, practice question, AI tutor, Social, Game, deletion, data export).
**10 are `FUTURE_CONTEXT_REQUIRED`** (the rest).

---

## 2. Two separate concepts — MANIFEST validation vs EXECUTION (W0-X3 HIGH-1)

### A. Manifest validation (headless, fast, no infra)

```bash
npx vitest run src/test/migration/journey-harness.test.ts
```

Proves the **registry SHAPE only** via `validateJourneyManifest()`
(`src/test/migration/e2e/migration-e2e-runner.ts`): exactly 24 gates = 14 runnable + 10 future,
every canonical name once, every runnable gate maps to an `executableTestEntry` + `routePath`,
every future gate carries a substantive `blockerReason` and **no** executable entry.

**It cannot emit a per-journey PASS.** `executableTestEntry` existence is never execution evidence.
The old `runCriticalJourneysHarness()` (which marked a runnable gate `PASS` from that field's
presence) was removed.

### B. Execution evaluation (real browser evidence required)

```bash
npx playwright test e2e/migration-critical-journeys.spec.ts    # writes playwright-report/results.json
npx tsx scripts/assert-critical-journey-coverage.ts playwright-report/results.json
```

`parsePlaywrightJsonReport()` maps each `[CJ-*]`-tagged spec result onto its canonical gate;
`evaluateCriticalJourneyExecution(evidence)` produces the verdicts:

| Situation | Verdict |
|---|---|
| runnable gate, evidence `passed` | `PASS` |
| runnable gate, evidence `failed` / `timedOut` | `FAIL` |
| runnable gate, evidence `skipped` | `SKIPPED_CREDENTIALS_ABSENT` (never PASS) |
| runnable gate, **no** evidence | `NOT_EXECUTED` (never PASS) |
| `FUTURE_CONTEXT_REQUIRED` gate (evidence ignored) | `GATE_PENDING` |

`assert-critical-journey-coverage.ts` exits non-zero unless **all 14 runnable gates are `PASS`**
and **all 10 future gates are `GATE_PENDING`**.

---

## 3. Environment (the `critical-journeys-browser` job)

A **fail-closed preflight** step verifies every one of these is present and non-empty *before*
Playwright runs — a missing secret fails the job immediately (it never green-skips authenticated
journeys). Presence-only check; no value is printed.

| Variable | Purpose |
|---|---|
| `CI=true` | Playwright retries (2), no webServer reuse |
| `KPSS_TEST_ENV=true` | test-environment guard + the fixture globalSetup |
| `NEXT_PUBLIC_SUPABASE_URL` / `NEXT_PUBLIC_SUPABASE_ANON_KEY` / `SUPABASE_SERVICE_ROLE` / `DATABASE_URL` / `CRON_SECRET` / `OWNER_USER_ID` | `next dev` boot contract (`src/lib/env.ts`) — all point at the isolated TEST project |
| `E2E_TEST_EMAIL` / `E2E_TEST_PASSWORD` | the shared pre-seeded TEST learner login |
| `TEST_SUPABASE_URL` / `TEST_SUPABASE_ANON_KEY` / `TEST_SUPABASE_SERVICE_ROLE` / `TEST_DATABASE_URL` | consumed by `e2e/global-setup.ts` to provision the deterministic fixtures |

**There is NO permanent `E2E_DISPOSABLE_*` secret** — the disposable account-deletion user is
generated fresh per run by `globalSetup`.

Locally (no CI, no `KPSS_TEST_ENV`, no credentials) the whole authenticated block `test.skip`s
**once** at describe level; `globalSetup` skips provisioning gracefully. The CI preflight makes
that path impossible in CI.

---

## 4. Deterministic fixture lifecycle (W0-X3 FINAL G3)

`playwright.config.ts` wires `e2e/global-setup.ts` / `e2e/global-teardown.ts`
(`e2e/support/critical-journey-fixtures.ts` + `critical-journey-ports.ts`).

`globalSetup` (fail-closed against the isolated TEST project — production deny-list enforced):

1. mints a run id `x3-e2e-<timestamp>-<random>`;
2. **disposable account-deletion user** — fresh Supabase TEST auth user, per run, never the shared learner;
3. **run-owned due SR item** — one `sr_items` row for the E2E learner, `next_review_date = app_today()-1`, on a topic with no existing active `konu` item;
4. **run-owned Planner task** — one `tasks` row on today's `program_days`, unique title marker, status `bekliyor`;
5. **pinned practice-question lesson** — resolves `/notlar/cografya/COG-01-turkiyenin-cografi-konumu` (fail-closed if that lesson no longer carries an interactive question);
6. writes the run-scoped contract to `test-results/critical-journey-fixtures.json` (**gitignored**, mode 0600; the disposable password lives only here, redacted in all logs, deleted at teardown).

The four journeys `CJ-LEARN-SR-REVIEW`, `CJ-PLAN-DAILY-PROGRAM`, `CJ-CONTENT-PRACTICE-QUESTION`,
`CJ-ACCOUNT-DELETION` consume this contract and contain **no prerequisite-based `test.skip`**.

`globalTeardown` deletes **only** the exact run-owned ids/markers (never a broad
`DELETE WHERE user_id = ...`); a leftover disposable user is reported loudly and fails the hook.

---

## 5. Failure semantics

1. **Preflight** — any missing required secret → job fails before Playwright.
2. **`globalSetup`** — isolated TEST env unavailable, TEST url resolves to production, or any of
   the four fixtures cannot be provisioned → `globalSetup` throws → the whole browser run aborts
   (no partial green).
3. **14 runnable gates** — any real Playwright `failed` / `timedOut`, or any gate left
   `NOT_EXECUTED` / `SKIPPED_CREDENTIALS_ABSENT`, → `assert-critical-journey-coverage.ts` exits
   non-zero → CI fails.
4. **10 future gates** — always `GATE_PENDING`. Never `PASS`, never a fake-green test. Evidence
   that lies about a future gate is ignored. A wave cutover check whose prerequisite journeys are
   still `GATE_PENDING` fails.
5. **Timeouts** — `next dev` boot 60 s; per-action 30 s.

---

## 6. Wave Cutover Progression Matrix (24 Canonical Gates)

| Wave | Context Cutting Over | Newly Mandatory Canonical Gate(s) |
|---|---|---|
| **Wave 0** | Safety Baseline | 14 currently runnable gates must pass |
| **Wave 2** | Account Lifecycle | `login`, `deletion`, `data export`, plus `account suspension` and `reactivation` become mandatory |
| **Wave 3** | Preparation & Catalog | `create Preparation`, `switch Preparation`, `historical Preparation read` become mandatory |
| **Wave 4** | Read / Projections | `dashboard` |
| **Wave 6** | Content Delivery | `lesson content`, `practice question` |
| **Wave 7** | Learning | `study session`, `question answer`, `SR review`, `wrong answer` |
| **Wave 8** | Planner | `Planner` |
| **Wave 9** | Assessment | `start Assessment`, `submit Assessment`, `grading` become mandatory |
| **Wave 10** | AI Platform | `AI tutor`, `AI-authorized tool mutation` becomes mandatory |
| **Wave 11** | Social & Notifications | `Social`, `Notification` becomes mandatory |
| **Wave 12** | Game Core / Realtime | `Game` |

---

## 7. Actual workflow

The critical-journey gate is **implemented** in `.github/workflows/security-gate.yml`, job
`critical-journeys-browser` (same-repo events only). Step order:

1. `checkout` → `setup-node@22` → `npm ci`
2. **Preflight** — fail-closed required-secret presence check (§3)
3. **Verify journey MANIFEST** — `npx vitest run src/test/migration/journey-harness.test.ts` (structural, §2A)
4. `npx playwright install --with-deps chromium`
5. **Browser execution + deterministic fixtures** — `npx playwright test e2e/migration-critical-journeys.spec.ts`
   (globalSetup provisions §4; json reporter writes `playwright-report/results.json`)
6. **Assert EXECUTION coverage** — `npx tsx scripts/assert-critical-journey-coverage.ts playwright-report/results.json` (§2B, `if: always()`)
7. **Upload Playwright report** — `playwright-report/`, retention 14 days (`if: always()`)

The fast manifest gate also runs on every push/PR in `.github/workflows/ci.yml`
(job `critical-journey-manifest` + inside `npm test`), with no secrets and no browser.

---

## 8. External evidence still outstanding

A real GitHub Actions run of `critical-journeys-browser` with the isolated TEST secrets configured
(preflight green → globalSetup provisions → 14/14 runnable gates `PASS`, 10 `GATE_PENDING`) is the
remaining external proof. Until then the coverage assertion reports the runnable gates as
`NOT_EXECUTED` — which is the honest state, never a fabricated PASS.
