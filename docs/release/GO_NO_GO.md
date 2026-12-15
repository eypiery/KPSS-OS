# KPSS-OS — Production Go / No-Go Checklist

> **Current Production Verdict:** **`NO_GO`**
> **Current Local Posture:** **`LOCAL_READY`** (local composition & verification only — subject to `FINAL_PHASE_EVIDENCE_INDEX.md` and `OA-1` `PARTIAL_LOCAL` carve-out for frozen real-auth journeys).
> **Binding Rule (`FINAL_PHASE_BRIEF.md` §6.2 / `DEFERRED_EXTERNAL_GATES.md` §8):** Local evidence is not external evidence; AI agents may sequence the §7 runbook but cannot approve spend, enter secrets, certify a gate, or approve a cutover.

---

## 1. Verdict Summary: `LOCAL_READY` vs `NO_GO`

- **`LOCAL_READY` (Local Engineering / `DEV_READY(F)` Scope):** Multi-service local topology, Drizzle/service migrations, unit/boundary/contract tests, secret hygiene, and publish readiness documentation are authored and locally verifiable without production spend.
- **`NO_GO` (Production Release Gate):** Production launch is **unconditionally `NO_GO`** until **all** blocking Owner Actions (`OA-1`, `OA-4`..`OA-12`), **all** blocking Final Phase external gates (`FP-EXT-*`), and **all** dependent wave external gates (`W0-EXT-*`..`W13-EXT-*`) are satisfied and independently certified.

---

## 2. Active & Structural NO-GO Triggers (`FINAL_PHASE_BRIEF.md` §6.2)

| Trigger | Current State | Owner / Gate |
|---|---|---|
| Hosted Supabase TEST project (`https://<ref>.supabase.co`) missing | **OPEN (`NO_GO`)** — frozen browser specs & C3 security gate are `BLOCKED` | `OA-1`, `W5-EXT-SUPABASE-TEST-PROJECT`, `FP-EXT-REAL-AUTH-JOURNEYS` |
| Launch shape `(a)` vs `(b)` unchosen | **OPEN (`NO_GO`)** | `OA-4` (`D-FP-15`) |
| Legal texts (*"Kullanım Koşulları ve Gizlilik Politikası"*) cited in `src/app/(auth)/giris/page.tsx:203` & `src/app/(auth)/kayit/page.tsx:222` are unpublished | **OPEN (`NO_GO`)** | `OA-5`, `FP-EXT-LEGAL` (`C12`) |
| Domain, DNS, TLS, and OAuth redirect allowlists unprovisioned | **OPEN (`NO_GO`)** | `OA-6`, `FP-EXT-DNS-TLS` |
| Production/staging hosting, 12+ DBs, relays/workers, secret store, observability backend unprovisioned | **OPEN (`NO_GO`)** | `OA-7`, `FP-EXT-STAGING-STACK` |
| Paid PITR (`§O37` `<= 5 min` RPO) & hosted CI billing unapproved (`CLOSED_KNOWN_UNAVAILABLE_PLAN_LIMITED` on Free plan) | **OPEN (`NO_GO`)** | `OA-8`, `FP-EXT-PROVIDER-DR`, `FP-EXT-HOSTED-CI` |
| Production secrets (`ENV_MANIFEST.md`) unentered outside repo | **OPEN (`NO_GO`)** | `OA-9` |
| Deferred external ledger certification & independent re-audit incomplete | **OPEN (`NO_GO`)** | `OA-10` |
| Current production deployment state & active Supabase project unconfirmed | **OPEN / TBD (`NO_GO`)** | `OA-11` |
| Public-signup readiness & `OWNER_USER_ID` runtime audit pending | **OPEN (`NO_GO` for real users)** | `OA-12` |
| `.env.example` tracking (`git add -f .env.example` required because `.gitignore:38` ignores `.env*`) | **PENDING FW3 COMMIT** — expanded safely on disk; must be force-added in FW3 commit | `D-FP-16` |
| Diagnostic route `src/app/globe-test/**` | **RESOLVED LOCALLY** (`FP-D6` removed `src/app/globe-test/page.tsx`; must stay absent on `HEAD`) | `E10` (`C11`) |
| Production secrets / JWTs / forbidden `NEXT_PUBLIC_*` in tracked files | **PASS_LOCAL** (enforced by `secret-hygiene.test.ts`, `env-manifest.test.ts`, `test:boundaries`) | `E6`, `E10` |

---

## 3. Owner Actions Checklist (`OA-1`..`OA-12`)

| ID | Owner Action | Current Status | Blocking for Production? | Mapped Gate / Artifact |
|---|---|---|---|---|
| `OA-1` | Provision hosted `https://<ref>.supabase.co` TEST project (`TEST_*`, `E2E_TEST_*` in `.env.test.local` & GitHub Secrets) | **OPEN** | **YES (`NO_GO`)** | `W5-EXT-SUPABASE-TEST-PROJECT`, `FP-EXT-REAL-AUTH-JOURNEYS`, `E3` |
| `OA-2` | Approve `@axe-core/playwright` devDependency | **OPEN** | No (optional; `D-FP-9` subset active) | `e2e/final/a11y/a11y.spec.ts` |
| `OA-3` | Authorize Figma MCP (`/mcp`) | **OPEN** | No (optional; `DESIGN.md` used) | `D-FP-4` |
| `OA-4` | Choose launch shape `(a)` legacy-topology or `(b)` cutover (`D-FP-15`) | **OPEN** | **YES (`NO_GO`)** | `PUBLISH_READINESS.md` §3, §5 |
| `OA-5` | Supply Terms, Privacy Policy, KVKK aydınlatma metni, açık rıza & cookie texts (legal review) | **OPEN** | **YES (`NO_GO`)** | `FP-EXT-LEGAL` (`giris:203`, `kayit:222`) |
| `OA-6` | Provision production domain + DNS + TLS + Supabase site URL & OAuth redirect allowlist | **OPEN** | **YES (`NO_GO`)** | `FP-EXT-DNS-TLS` |
| `OA-7` | Provision hosting for Core, 11 Node services, relays/workers, Spring, 12+ DBs, object storage, secret store, observability (`§O42`) | **OPEN** | **YES (`NO_GO`)** | `FP-EXT-STAGING-STACK` |
| `OA-8` | Paid plan decisions: Supabase PITR (`§O37` `<= 5 min` RPO), hosted CI billing, Vercel plan | **OPEN** | **YES (`NO_GO`)** | `FP-EXT-PROVIDER-DR`, `FP-EXT-HOSTED-CI` |
| `OA-9` | Enter all production secrets outside the repo (every secret in `docs/release/ENV_MANIFEST.md`) | **OPEN** | **YES (`NO_GO`)** | `DEFERRED_EXTERNAL_GATES.md` §7 step 4 |
| `OA-10` | Execute & independently certify deferred ledger rows for chosen launch shape (ledger §7 steps 1–17, §8) | **OPEN** | **YES (`NO_GO`)** | `DEFERRED_EXTERNAL_GATES.md` |
| `OA-11` | Confirm current production deployment state & active Supabase project | **OPEN (TBD)** | **YES (`NO_GO`)** | Production baseline inventory |
| `OA-12` | Confirm public-signup readiness & retire/scope single-owner `OWNER_USER_ID` runtime traces | **OPEN** | **YES (`NO_GO` for real users)** | `src/lib/env.ts:32`, `src/db/seed/**`, `api/cron/nightly` |

---

## 4. Final Phase Deferred External Ledger Gates (`FINAL_PHASE_BRIEF.md` §6.1)

| Gate ID | Requirement | Blocking for Cutover / Launch | Current Status | Dependencies |
|---|---|---|---|---|
| `FP-EXT-HOSTED-CI` | Final campaign (5-width journeys, FP-X, SEC, DR) passes on hosted CI runner | **YES** | `DEFERRED` (`OA-8`) | `W0-EXT-E1` |
| `FP-EXT-REAL-AUTH-JOURNEYS` | All 24 M38 journeys verified against real Supabase Auth (`playwright.config.ts`) | **YES** | `DEFERRED` (`OA-1`) | `W5-EXT-SUPABASE-TEST-PROJECT`, `W0-EXT-E1` |
| `FP-EXT-STAGING-STACK` | Full composed product deployed on staging; E1 & E4 re-run there | **YES** | `DEFERRED` (`OA-7`) | `OA-7` |
| `FP-EXT-PERF-SLO` | `§O36` rolling-window SLIs measured from staging / prod-readonly | **YES** for `(b)`; RED baseline for `(a)` | `DEFERRED` | `W0-EXT-RED-BASELINE` |
| `FP-EXT-PROVIDER-DR` | Provider backups + external scratch restore of every DB meeting `§O37` (`<= 5 min` PITR) | **YES** | `DEFERRED` (`OA-8`) | `W0-EXT-G6-BACKUP`, `W0-EXT-G6-RESTORE`, `W*-EXT-RESTORE` |
| `FP-EXT-SECURITY-REVIEW` | External review of deployed surface (OAuth redirects, `CRON_SECRET`, route handlers, storage bucket) | **YES** with real users | `DEFERRED` | `OA-6`, `OA-9` |
| `FP-EXT-LEGAL` | `OA-5` legal texts published & linked; `§M40` KVKK export/deletion path live | **YES** with real users | `DEFERRED` (`OA-5`) | `OA-5`, `OA-12` |
| `FP-EXT-DNS-TLS` | Production domain, DNS, modern authenticated TLS, Supabase redirect URLs, OAuth callbacks | **YES** | `DEFERRED` (`OA-6`) | `OA-6` |
| `FP-EXT-REAL-DEVICE-A11Y` | Real mobile phone + screen reader verification on 32 routes incl. live MapTiler tiles | No (recorded) | `DEFERRED` | `OA-7`, `OA-9` |

---

## 5. Production Go / No-Go Sign-Off Matrix (`FINAL_PHASE_BRIEF.md` §6.2)

**`GO` requires ALL of the following rows to be `PASS` / `CERTIFIED`:**

| # | Gate / Requirement | Mapping (Evidence / OA / Ledger) | Current Status |
|---|---|---|---|
| 1 | `DEV_READY(F) = PASS` (`§5`, requires `OA-1`) and `FP-QA` closed with independent sign-off | `E1`–`E12`, `FINAL_PHASE_EVIDENCE_INDEX.md`, `OA-1`, `FP-QA` | **BLOCKED (`OA-1`)** |
| 2 | Launch shape chosen; for shape `(b)` per context: all dependent gates `CERTIFIED`, `§M34` met, `§M35` fence verified, `§M36` rollback tested, `§M33` reconciliation clean, `§M8.1` satisfied | `OA-4`, `W2-EXT-*`..`W13-EXT-*` | **OPEN (`NO_GO`)** |
| 3 | For both shapes `(a)` and `(b)`: staging stack, provider DR (`§O37`), DNS/TLS, hosted CI, real-auth journeys, G6 backup/restore, RED baseline `CERTIFIED`; hosting, secrets, prod state confirmed | `FP-EXT-STAGING-STACK`, `FP-EXT-PROVIDER-DR`, `FP-EXT-DNS-TLS`, `FP-EXT-HOSTED-CI`, `FP-EXT-REAL-AUTH-JOURNEYS`, `W0-EXT-G6-BACKUP`, `W0-EXT-G6-RESTORE`, `W0-EXT-RED-BASELINE`, `OA-6`, `OA-7`, `OA-9`, `OA-11` | **OPEN (`NO_GO`)** |
| 4 | Real users: legal & security review `CERTIFIED`; `§M40` deletion & data-export journeys `PASS` against real Supabase Auth; `OWNER_USER_ID` audited | `FP-EXT-LEGAL`, `FP-EXT-SECURITY-REVIEW`, `OA-5`, `OA-12`, `CJ-ACCOUNT-DELETION`, `CJ-ACCOUNT-DATA-EXPORT` | **OPEN (`NO_GO`)** |
| 5 | `§O38` error-budget policy configured per capability in observability backend (`§O42`); migration critical signals wired | `OA-7`, `W0-EXT-RED-BASELINE`, `src/lib/migration/signals.ts` | **OPEN (`NO_GO`)** |
| 6 | `vercel.json` cron disposition recorded: nightly cron kept in shape `(a)`, or reduced to dispatcher trigger only after `§M31` / `§M27` | `OA-4`, `vercel.json`, `W13-EXT-CRON-DISPATCHER` | **OPEN (`NO_GO`)** |
| 7 | Zero NO-GO invariants breached (`migration.isolation.failures == 0`, `delete_resurrection.violations == 0`, zero `§O34`/`§O36` `-inv` violations, zero open critical/high security findings, no `globe-test`, no secrets in Git) | `E4`, `E6`, `E10`, `src/test/final/secret-hygiene.test.ts`, `src/test/final/env-manifest.test.ts` | **PASS_LOCAL** (external pending `OA-1`/`OA-10`) |

**Final Determination:** **`NO_GO`** — Do not deploy or route real user traffic until items 1–7 are verified and signed off by the Owner.
