# Final Phase: execution brief (tech-lead synthesis, draft 2026-11-20, rev 2 after critic review)

> Companion to roadmap §M8.1 (DEV_READY / EXTERNAL_CERTIFIED), §M27 (Wave 13 hard dependency), §M34–§M36 (cutover, fencing, rollback), §M37 (15 test layers), §M38 (24 critical journeys + critical signals), §M39 (security / audit), §M40 (deletion / export), §M43 (no invented thresholds) and §M44 (completion definition). Targets: `PLATFORM_ARCHITECTURE.md` §O36 (SLOs, L6715), §O37 (RPO/RTO, L6742), §O38 (error budgets). Design rules: the Owner's global design workflow, **Mode B (product / app)**.
>
> Source: three read-only scouts, the lead's own checks and a critic pass (39 items, all verified; outcome in §7 "Critic review record") at **main `5781e903`** (2026-11-20; Waves 7–11 mid-flight, Wave 6 closed). Citations are `file:line` at that commit. §1 corrects the roadmap; where they differ, this brief wins. Owner decisions are closed with recommended defaults in §2 (delegated authority, same as WAVE6/WAVE7 §5). Every step that needs a real Owner act (install, account, spend, secret, legal text, launch) is an **Owner action (OA-\*)**. These are listed and never assumed or executed.
>
> **Binding working mode** (unchanged from WAVE6/WAVE7 §3.4a and CROSS_WAVE_SCHEDULE):
> - Claude-only agents; one shared checkout `C:/Projects/KPSS-OS`; **no git worktrees**. The gate mirror `C:/Projects/.kpss-gate` is the only copy and is used for gates and evidence runs only (D-XW-1).
> - Agents never run git write commands. The lead commits per slice, by path, after a green mirror gate.
> - Strict per-slice file ownership (§3.5); shared registry files have one writer per window (§3.2).
> - Everything new is **off by default** (env flag or opt-in script). Nothing new that needs a running stack runs in `npm test` / `npm run dev` unless asked (D-FP-18).
> - External / paid gates are deferred and listed (§6), never faked. Unknown = TBD, recorded, never invented.
> - Every gate failure goes to an independent **triage → fix → verify** agent chain; the fix touches only the red slice's files.
> - Live PG17 lanes (mirror cluster port 54371, which also hosts `platform_event_backbone`) run one file at a time. Maven ≤ 2 concurrent across all waves (`mvn-locked.mjs`).
>
> **Speed:** **2 coding windows (FW1, FW2) + a tail (FW3: evidence, QA, closure)** against Wave 5's 8 windows per wave. That is **4× by window count**, the same counting rule as WAVE12 ("≤ 2 windows + tail") and WAVE13 ("2 planned + tail"). FP-D0, FP-A1 and FP-A2 may start authoring earlier in any slot that stays free under the cross-wave cap (pre-window, §3.4). A spill or a red re-gate may add a third coding window (2.7×). This is recorded in §7 if it happens, and the plan never assumes it.

---

## 0. Summary and what is real today

**What the Final Phase delivers (DEV_READY(F), local only):**
1. **Final local test campaign (FP-A1/A2/A3, J, J3, X, DR, SEC, PERF, JR, EV):**
   - The whole product composed locally: 11 Node services, their relays and workers, the read-api worker, an event-backbone DB, a Supabase-shaped Core DB, Spring `platform-app` long-running, a local identity stub, and Next.js Core built with `next build && next start`. Go is included only if Wave 12 shipped it.
   - Every §M37 layer is mapped to a real local result or a ledger-listed DEFERRED row (§5.1).
   - The 24 §M38 journeys are re-classified against what Waves 7–12 actually built.
   - The campaign also covers a cross-runtime composed e2e, a restore drill for every logical DB, a security sweep, and local performance measurements against §O36 (§5.2).
   - All results go into one **evidence index**.
2. **Learner UI polish (FP-R1, D0, D1–D6, QA), Mode B.**
   - Research (Mobbin, UI UX Pro Max) → `docs/design/DESIGN.md` + tokens.
   - Re-skin of the 32 learner page routes that exist (30 in `(app)`, 2 in `(auth)`) and their route-local components.
   - impeccable + Emil review → Playwright QA at **375 / 430 / 768 / 1440 / 1920** → DevTools performance trace.
   - Turkish copy and `lang="tr"`. Presentation only: no data, action or API edits.
3. **Publish readiness (FP-P, O):**
   - A complete env manifest, a corrected README, and a publish runbook in which every external or paid step is an Owner action.
   - A **go/no-go checklist** that maps every item to evidence, an Owner action or a non-certified ledger row. Nothing is deployed.
4. `FINAL_PHASE_CLOSURE.md` (WAVE6_CLOSURE format), a new `DEFERRED_EXTERNAL_GATES.md` section, and §M37/§M44 status notes in the roadmap.

**What DEV_READY(F) can never mean (§M8.1, §M27):** production deployment, `TARGET_AUTHORITY`, writer fencing, legacy retirement, or §M44 "TARGET MIGRATION COMPLETE". Under §M27, Wave 13 can do no more than analysis, retirement-plan drafting and non-destructive dry-run tooling until every context is EXTERNAL_CERTIFIED and cut over in production. So **the Final Phase tests the pre-retirement topology**:
- all 17 governance contexts stay `LEGACY_AUTHORITY`;
- legacy write paths, `x-service-auth`, the dual-read adapters and the `vercel.json` cron all still exist.

The campaign says so in every report and never asserts a flip.

**What DEV_READY(F) can reach without OA-1 (read this first):** the frozen browser journey specs `test.skip` without a real Supabase TEST project (§0 "Browser tests"). Until OA-1 is done with a **hosted** TEST project, E3 is `BLOCKED` and **DEV_READY(F) is at best PARTIAL** (§5). The stub-mode journey copies (FP-J3) are local evidence beside E3. They never turn E3 into PASS.

**What is real at `5781e903` (verified):**

| Area | Reality |
|---|---|
| Roadmap / briefs | The roadmap ends at §M45. The §M7 graph (L383–405) ends at W13. There is no post-W13 phase, go/no-go, design phase or deploy runbook; only ledger §7 (L1072, paid runbook 1–17) and §8 are publish-shaped. `docs/architecture/` has no `WAVE12_*` / `WAVE13_*` brief. **Drafts exist outside the repo:** `C:/Projects/_tools/plans/WAVE12_EXECUTION_BRIEF.md` and `WAVE13_EXECUTION_BRIEF.md`. This brief reads them as draft inputs (window anchors, registry holders, the W13 census ratchet) and re-checks them at G0-0/G0-1 against whatever version is committed. |
| Runtimes | `services/` has 11 Node/TS services: ai, analytics, content, exams, game, **notifications** (W11), planner, progress, read, settings, social. It also has `spring-platform` (Maven multi-module: platform-account, app, assessment, curriculum, exam-catalog, foundation, knowledge-engine, learning, planner, preparation, question-bank). **No `go.mod`** exists anywhere. Root `package.json` has `*:dev/build/start` scripts for 9 services; **notifications-api and read-api have none**. Relay entry points `npm run relay -w` exist for analytics, exams, game, planner, progress and social, and `npm run worker -w @kpss/notifications-api` exists. |
| Local stack | `docker-compose.services.yml` has the game, ai, social, progress, analytics, exams, settings, planner, read-api and notifications DBs and APIs. It also has content-api (no DB), `read-api-worker` (opt-in profile) and read-api via `dockerfile_inline` (L433). **Missing from compose:** (1) the **Core DB**; (2) the **event-backbone DB** and **every relay** (L177–181, L235–238, L383–386: "not added"); `read-api-worker` takes `EVENT_BACKBONE_DATABASE_URL` and `KPSS_PLATFORM_API_BASE_URL` from the shell (L464–482); (3) the **notifications worker**, which is never started by the app (`services/notifications-api/src/app.ts:7`); (4) **Spring**. `scripts/spring.mjs` has no long-running mode: `container` = `container-smoke.sh`, which builds, runs and SIGTERM-smokes. Per-context datasources (account, KE, QB, learning, planner, assessment) are off by default and need operator-provisioned roles (`container-smoke.sh:78`, `kpss_account_lifecycle_app`, …). **No script brings the whole product up.** Playwright's `webServer` is `npm run dev` (Core only). |
| Core DB | Core reads and writes app data through Drizzle under RLS (`src/db/rls-client.ts:51-52`: `request.jwt.claims` + `set local role authenticated`). Its **55** migrations `src/db/migrations/*.sql` need Supabase objects: `auth.users` / `auth.uid()` (0001, 0002, 0014, …) and `storage.buckets/objects` (0008). `scripts/migrate-test-db.ts` applies only `0050_ai_coach_foundation.sql`, and only to a `resolveTestEnvironment` TEST project (L5–17). **No tooling bootstraps a local PG17 as a Supabase-shaped Core DB.** `src/db/seed/index.ts` (`db:seed`) exists; whether it runs on such a DB is TBD (G0-4). |
| Browser tests | `playwright.config.ts`: testDir `e2e/`, projects `chromium` and `mobile-375`, JSON reporter `playwright-report/results.json`, fail-closed `globalSetup`. `e2e/global-setup.ts:54` → `assertIsolatedTestEnv` → `resolveTestEnvironmentFromEnv`, which requires `TEST_SUPABASE_URL` in the form `https://<ref>.supabase.co` (`src/db/__tests__/test-env.ts:50-51`; a CLI URL like `http://127.0.0.1:54321` fails it). The fixtures call `auth.admin.createUser/deleteUser/getUserById` and read `auth.users` (`e2e/support/critical-journey-ports.ts:180-205`). `login`, `quick-log`, `exam-analysis` and the authenticated block of `migration-critical-journeys` (L134) **`test.skip` without `E2E_TEST_EMAIL/PASSWORD`**. All of these files are frozen (§3.5). |
| Auth environment | The Supabase TEST project is gone (`W5-EXT-SUPABASE-TEST-PROJECT`, `localStatus BLOCKED`, ledger §4C.5 L817). So the browser journeys, `test:security-gate` (`run-security-gate.mjs` → `cross-user-isolation.integration.test.ts`, needs `TEST_*`) and the two KE Supabase-Auth suites are **environment-blocked**. Services verify bearer JWTs in `packages/service-core/src/auth-verifier.ts`, which accepts `localJwks` (L58) besides the remote JWKS (L60). Core's Supabase client surface (non-test `src/**`): `auth.getClaims` (`src/lib/supabase/{server,middleware}.ts`, `src/lib/api-edge/game-client.ts`), `getUser`, `getSession`, `signInWithPassword` (`giris/actions.ts:41`, `src/actions/settings.ts:117`), `signUp` (`kayit/actions.ts:45`), `updateUser` and `signOut({scope:"others"})` (`settings.ts:125,137`), `signOut`, `exchangeCodeForSession` (`src/app/auth/callback/route.ts:17`), `verifyOtp` (`auth/confirm`), `signInWithOAuth` (`auth/oauth`), `auth.admin.deleteUser` (`src/application/account.ts:25`, CJ-ACCOUNT-DELETION), `storage.from(...).upload/remove/createSignedUrl` (`src/actions/wrong-answer-photo.ts:97,129,149`). There is no PostgREST use (`.from(`/`.rpc(` on a Supabase client: none). No `supabase/` CLI dir. |
| Journey registry | `src/test/migration/e2e/journey-registry.ts` has 24 entries. 14 are `CURRENTLY_RUNNABLE` (all `verificationMode: "e2e_browser"`, including `CJ-GAME-SESSION` at L381–389). 10 are `FUTURE_CONTEXT_REQUIRED` (`future_gate`): PREP-CREATE/SWITCH/HISTORICAL-READ, ASSESS-START/SUBMIT/GRADING, AI-TOOL-MUTATION, NOTIFICATION-DELIVERY ("User Notification Dispatch, Read Status & Delivery", L364) and ACCOUNT-SUSPENSION/REACTIVATION. `migration-e2e-runner.ts:54-58` hard-codes 14/10. `types.ts:34-37` declares a third mode `api_integration`; **no entry and no coverage mapper uses it** (`scripts/assert-critical-journey-coverage.ts` maps Playwright JSON only). |
| Missing execution paths | Spring Preparation exposes **GET only**: `MigratedBaselinePreparationController.java:55`, `SelectedPreparationController.java:67`. No create or switch API exists, and W7–W11 add none. Account standing is enforced **only** inside `platform-account` (`AccountStanding*`). No Node service, `packages/service-core`, `src/lib` or `src/middleware.ts` checks standing. notifications-api has **no user route** (`app.ts:5`, D-W11-3). |
| DR | `src/test/migration/restore/{restore-harness,safety-guards,database-inventory}.ts`; `RPO_RTO_POSTURE.md` (current: RPO ≤ 24 h, RTO 1–4 h manual; PITR `PLAN_LIMITED`, Free plan); `docs/observability/RESTORE_EXIT_GATE.md`; workflows `nightly-backup`, `service-db-backup`, `restore-validation`. |
| Security / governance scanners | `test:boundaries` (`scripts/check-core-runtime-boundaries.ts`) and `src/test/architecture-boundaries.test.ts`. `getDbAuditFiles` (L887–903) scans every non-test `.ts`/`.tsx` under `src/{actions,app,application,db,lib,repositories}`, `services/` and **`scripts/`** (excluding `__tests__/` and `*.test.ts`; `.mjs` is not scanned, L655). `auditDbConnectionAccess` (L727) flags any `*DATABASE_URL` read outside an owner's `allowedPathPrefixes` (L488+) unless it is listed in `dbConnectionAccessExceptions` (L599). The NEXT_PUBLIC check reads `.env.example` and `.env.test.local` when present (L1336; `architecture-boundaries.test.ts:1020`). Draft WAVE13 adds the **auth census ratchet** `scripts/w13/auth-census.baseline.json` (WAVE13 draft L134, L272): any new `x-service-auth`, `service_role|SERVICE_ROLE` or `x-user-id` in non-test `.ts` under `services/`, `src/` (not `src/test/**`), `packages/` or `scripts/` fails unless it is added to the baseline in the adding slice's registration commit. |
| Test collection | `vitest.config.ts:26` collects only `src/**/*.test.ts`, `packages/**/*.test.ts` and `services/**/*.test.ts`, excluding `*.integration.test.ts`. A test under `scripts/**/__tests__/` **never runs**. Script tests live in `src/test/` (precedent `src/test/w7-learning-readiness-gate.test.ts`). |
| Gate helper | There is no `gates2.sh`. The binding helper is `C:/Projects/_tools/kpss/gate.sh`. It always runs Maven (L13, `mvn-locked.mjs -B verify`), has no TS-only mode, never runs `next build`, and runs live-PG files against `127.0.0.1:54371` one at a time. |
| Performance | No Lighthouse, web-vitals or load tooling in the repo. `scripts/capture-red-baseline.ts` + `docs/observability/RED_BASELINE.md` exist; the real baseline is `W0-EXT-RED-BASELINE`. |
| CI | `.github/workflows/`: `ci.yml` (jobs `validate`, `critical-journey-manifest`), `nightly-backup`, `restore-validation`, `security-gate`, `service-db-backup`. Hosted CI billing is deferred (`W0-EXT-E1`, `W4/W5/W6-EXT-HOSTED-CI`). |
| Learner UI | 33 `page.tsx`: 30 under `(app)`, `(auth)/giris`, `(auth)/kayit`, and `src/app/globe-test/page.tsx` (a self-declared temporary diagnostic page, L4–15; mentioned in comments only in `src/features/cog01/_lib/map-pool.ts:5` and `teaching-scenes.ts:4`). Route-local `.tsx` counts: `notlar` 89 (interactive lessons `notlar/lesson/**` on `src/features/{cog01,trk01..04}`, 55 `.tsx`), `sosyal` 11, `oyun` 10, `koc` 8, `gunluk` 5, `analiz` 4, `ayarlar` 4, `program` 3, `denemeler` 2, `yanlislar` 2, `tekrarlar` 1. Shared: `components/ui/` (15 shadcn primitives), `shell/` (5 modules + 3 tests), `dashboard/` (2), `auth/`, `command-palette.tsx`, `providers.tsx`; `globals.css` 864 lines. Geist + Geist_Mono via `next/font` (`layout.tsx:2-14`), `lang="tr"` (L51). 14 loading/error/not-found files (partial coverage). Lesson maps fetch MapTiler styles with `NEXT_PUBLIC_MAPTILER_API_KEY` (`src/features/cog01/_lib/map-styles.ts:1-7`), an external call. `(app)/layout.tsx` is a planner-client importer pinned by `src/test/w8-planner-call-inventory.test.ts:124` and audited by `daily-metrics-noncron-boundary.test.ts:35`. **No `DESIGN.md`**, no Storybook, no a11y lane. |
| Publish | `vercel.json`: `fra1`, one cron `/api/cron/nightly` `0 22 * * *`. Route handlers: `api/cron/nightly`, `api/ai-coach/ask` (W10-B), `auth/{callback,confirm,oauth/[provider]}`; OAuth providers `google`, `facebook`, `apple` (`src/lib/auth/oauth.ts:3`). **`.env.example` is not tracked:** `git ls-files .env.example` is empty and `.gitignore:38` ignores `.env*`. The local untracked copy has 4 names (`READ_API_BASE_URL`, `READ_API_SERVICE_SECRET`, `LEARNER_HOME_COMPARE`, `CAUSAL_HIGHWATER_SECRET`), and the mirror and a fresh clone have none. `src/lib/env.ts:9-32` requires `NEXT_PUBLIC_SUPABASE_URL/ANON_KEY`, `SUPABASE_SERVICE_ROLE`, `DATABASE_URL`, `CRON_SECRET` and `OWNER_USER_ID`. `README.md` links a missing `KPSS_OS_Architecture_v2.0.md` and says registration is closed although `(auth)/kayit` exists. Both auth pages cite "Kullanım Koşulları ve Gizlilik Politikası" (`giris:195`, `kayit:199`); **no such page exists**. |

---

## 1. Corrections to the roadmap (this brief wins)

- **C1 (§M7, §M45):** there is no post-Wave-13 phase. This brief adds it as a standalone phase "F". It adds no §M section; FP-O writes only status notes (§M37, §M44) and the factual fixes below.
- **C2–C4 (§M2.1):**
  - "zero .java/.kt/.go" is false for Java (`services/spring-platform/`); Go is still absent.
  - "10 Node/TS services" is really 11 + Spring.
  - The package list omits `packages/external-integrations`.
  - The "581 lines" figure is stale; FP-O drops it.
- **C5 (§M2.6 Tests row "against a real Supabase TEST project"):** that project is gone (§4C.5). The row is reworded to point at the ledger and at D-FP-1.
- **C6 (§M44 is binary):** locally, each §M44 item can only be `PASS_LOCAL`, `PARTIAL_LOCAL` or `EXTERNAL_ONLY`. FP-O records a §M44 status table in the closure and never ticks a roadmap checkbox.
- **C7 (§M37 row 11 "cutover tests in a non-prod environment", row 12 fencing):** under §M27, the only local form is a **dry-run rehearsal** of the §M34 procedure against local DBs, with no `TARGET_AUTHORITY` registry write. It is recorded as `PARTIAL_LOCAL` at best.
- **C8 (§M38 "before/after every cutover"):** the Final Phase runs the journey set once, on the pre-retirement topology. "After cutover" is EXTERNAL.
- **C9 (`README.md`):** the canonical link and setup steps are stale (§0). FP-P fixes them.
- **C10 (journey harness):** `api_integration` is declared but unused. A journey with no learner UI can become runnable only through that mode, and the coverage mapper must learn to read a vitest JSON result for it (FP-JR). Such a journey needs a real API path; Preparation create/switch has none (§0).
- **C11 (`globe-test`):** a temporary diagnostic route ships in `src/app`. It is a publish blocker; FP-D6 removes it.
- **C12 (auth copy):** the auth pages reference terms and a privacy policy that do not exist. Legal content is OA-5 and is never invented.

---

## 2. Tech-lead decisions (Owner decisions closed with the recommended default)

- **D-FP-1 Auth environment for browser runs.**
  - **Facts:** the 14 `CURRENTLY_RUNNABLE` journeys live in frozen specs that skip without real TEST credentials. Their global setup requires a hosted `https://<ref>.supabase.co` TEST project and the GoTrue admin API (§0). Skipped means `NOT_EXECUTED`.
  - **Rule 1:** under any local auth environment, those frozen specs produce no evidence. E3 is `BLOCKED` until **OA-1 (hosted TEST project)**. A Supabase CLI install does **not** unblock them, because its loopback URL fails `test-env.ts:50-51`.
  - **Rule 2:** for local evidence, the Final Phase builds a **local identity stub** (`scripts/final/identity-stub.ts`, FP-A2). It is loopback-only and starts only with `KPSS_FINAL_LOCAL=1`. It serves exactly the Supabase Auth + Storage surface listed in §0 (re-confirmed at G0-4, never guessed): the token/password grant, user, signup, update-user, logout, verify, the admin user endpoints, the three storage calls, and the JWKS for `getClaims`. It **refuses** OAuth and code exchange with a typed `NOT_SUPPORTED_UNDER_STUB`. It signs ES256 JWTs with a throwaway key whose JWKS reaches the services through the existing `localJwks` / JWKS-URL seam. It writes its users into the shim's `auth.users` table (FP-A2).
  - **Rule 3:** FP-J3 re-expresses the 14 runnable journeys as stub-mode copies (`e2e/final/journeys/runnable-*.spec.ts`; the frozen specs stay unchanged). Every result under the stub carries `authEnvironment: "LOCAL_IDENTITY_STUB"` and counts **at most `PARTIAL_LOCAL`**. Journeys that depend on real Supabase behaviour (password policy and grant, OAuth, the email OTP flow, deletion through GoTrue) are `BLOCKED` under the stub.
  - **Rule 4:** the KE Supabase-Auth suites and the C3 cross-user gate stay `BLOCKED` until OA-1. They are never run against the stub and called green.
- **D-FP-2 Playwright config.**
  - A new `playwright.final.config.ts` (FP-A3). `playwright.config.ts`, `e2e/global-*.ts` and the four existing specs are **not edited**.
  - Projects: `w375` (375×812), `w430` (430×932), `w768` (768×1024), `w1440` (1440×900) and `w1920` (1920×1080), all Chromium, with testDir `e2e/final/{visual,a11y,vitals}`. A separate `journeys` project (Desktop Chrome) has testDir **`e2e/final/journeys` only**, so `e2e/*.spec.ts` is never included.
  - `globalSetup` = `e2e/final/support/global-setup.final.ts`: it refuses to run without `KPSS_FINAL_LOCAL=1` and creates the two stub learners through the stub admin API. Heights are viewport choices, not budgets.
  - `webServer` = `next start` on the FP-A1-built app. Reports go to `playwright-report/final/`. `api.maptiler.com` is blocked by `page.route` in every project (D-FP-9).
- **D-FP-3 No new dependencies by default.**
  - Load, percentile, contrast and keyboard checks are written in-repo.
  - `@axe-core/playwright` (free, MIT) is requested as **OA-2**. If approved, the lead adds it in the FW1 registration commit and FP-A3 wires it into `e2e/final/a11y/a11y.spec.ts`. Otherwise the in-house subset (D-FP-9) is the gate, and the closure records "automated axe scan: not run (OA-2 open)".
  - Storybook and Chromatic are not added. Mode B step 9 says "if the project warrants", and the closure records them as not warranted for a final polish pass.
- **D-FP-4 Figma.** The Figma MCP needs `/mcp` authorization (**OA-3**, optional). Default: skip Figma. `DESIGN.md` + coded tokens are the system of record, and the closure records Mode B step 5 as "skipped, reason OA-3 open".
- **D-FP-5 Design direction.** The lead picks one direction from FP-R1's research. The Owner is shown the finished state and never asked to choose between options (Owner rule). The Mode A three-direction gate does not apply (Mode B product UI). The anti-generic gate still applies before final QA.
- **D-FP-6 Typography.** Geist-everywhere is reviewed against the "one typeface everywhere" forbidden default. FP-D0 decides between two options and records why in `DESIGN.md`: keep Geist for UI and add a distinct display/numeric face, or replace Geist. Constraints: `next/font` only (no new package), full Turkish glyph coverage (ı İ ğ Ğ ş Ş ç Ç ö Ö ü Ü) checked by a test, and tabular numerals for scores and nets.
- **D-FP-7 Polish is presentation-only.**
  - **Allowed:** FP-D slices may edit `page.tsx`, `layout.tsx`, `loading.tsx`, `error.tsx`, `not-found.tsx`, route-local `.tsx` components and CSS.
  - **Forbidden:** `data.ts`, `actions.ts`, `dashboard-data.ts`, `src/actions/**`, `src/app/api/**`, `src/app/auth/**`, `src/application/**`, `src/lib/**`, `src/db/**` and `services/**`.
  - **Fence:** `scripts/final/presentation-fence.ts` (FP-A3) enforces two checks against the base commit in each touched file:
    - **(a) imports:** the set of import specifiers from `@/lib/**`, `@/application/**`, `@/actions/**`, `@/db/**` and `./data` / `./actions` stays exactly equal.
    - **(b) call sites:** the multiset of call expressions whose callee resolves to a binding imported from those specifiers stays exactly equal, keyed by (callee name, argument count, enclosing function name). A `form action={…}` / `formAction` reference to such a binding counts as a call site.
  - **Server-side expressions:** in `page.tsx` and `(app)/layout.tsx`, the statements of the server component body before the first `return` are not edited at all (byte-equal after whitespace normalization). `w8-planner-call-inventory.test.ts` and `daily-metrics-noncron-boundary.test.ts` must stay green and unmodified.
  - **Also protected:** the W11-CD pin on `@/lib/study-notes` importers and the W10 AI importer allowlist.
- **D-FP-8 Interactive lessons.**
  - `src/app/(app)/notlar/lesson/**` is owned by FP-D3 for **token consumption, focus visibility and reduced-motion fixes only**. No layout re-skin; the fence applies.
  - `src/features/**` (MapLibre / GSAP teaching scenes) is frozen.
  - If the a11y lane (D-FP-9) finds a failure whose cause is inside `src/features/**`, the lead opens a fix slice **FP-D3F**. Its scope is limited to the named files and to `aria-*`, `tabIndex`, focus `className` and `prefers-reduced-motion` guards. Its gate: no logic diff (the fence's call-site check on the named files), lesson tests and the W10/W11 pins green, and the lane re-run on those routes.
  - Any failure FP-D3F cannot fix within that limit stays a recorded finding `FP-F-LESSON-A11Y-*`, and E9 is then PARTIAL.
  - Lesson routes are still screenshotted at 5 widths.
- **D-FP-9 In-house a11y subset (always runs)**, on every route at `w375` and `w1440`:
  - one `h1` and no skipped heading level;
  - every interactive element has an accessible name;
  - Tab shows a visible focus ring (the computed outline / box-shadow changes) and reaches the primary action;
  - touch targets ≥ 24×24 px at `w375` (WCAG 2.2 2.5.8; 44 px is reported, not gated);
  - under `prefers-reduced-motion: reduce`, no CSS animation > 0.01 s runs unless it is whitelisted in `DESIGN.md`;
  - **text contrast** ≥ 4.5:1 for body text and ≥ 3:1 for UI / large text. The background is resolved by walking ancestors to the first element with an opaque solid `background-color` and no `background-image`, with every ancestor at `opacity: 1` and no `backdrop-filter`. If the walk meets a gradient, image, canvas (MapLibre), video, partial opacity or a blend mode first, the result is **`UNDETERMINED`**, listed in the report and counted as neither PASS nor FAIL (an `UNDETERMINED` count > 0 is shown in E9). Foreground alpha < 1 is composited before the ratio is computed.
  - **External calls:** `api.maptiler.com` is aborted in local lanes and `NEXT_PUBLIC_MAPTILER_API_KEY` is empty in the stack env, so map areas render without tiles. Map pages carry the note "map tiles blocked (external MapTiler call)" in the visual and a11y reports.
- **D-FP-10 Performance numbers.**
  - Every threshold in `scripts/final/budgets.ts` cites its source: a §O36 row id or the Owner design rule (LCP ≤ 2.5 s, INP ≤ 200 ms, CLS ≤ 0.1). Local results are labelled `INDICATIVE_LOCAL`.
  - Core page TTFB under `next start` is a **`PROXY`** for §O36 #2 ("server-side owner request p95"), and the report says so.
  - A local miss is a finding (PARTIAL), not a fake pass. A local hit never satisfies the rolling-window SLO, which is EXTERNAL (§O36 windows are 7 d / 28 d).
  - The row-by-row disposition is §5.2.
- **D-FP-11 Wave 12 scope.**
  - If Wave 12 closes as "Go deferred with a documented contract" (§M44 item 3 permits it), the campaign tests the Node `game-api` path plus the W11 `FinalizeGameSession` contract (duplicate finalize = one effect, §M37 row 9, §O36 11-inv) and records Go as `DEFERRED_WITH_CONTRACT`.
  - If Wave 12 ships a local Go server, FP-X adds its session to the composed stack under the same rules.
  - Coding needs only the `W12-HUM-GO` / `GO-DEPS` answers, which are known before SW10. The final value is read from W12-O's closure before FW2 commits.
  - `CJ-GAME-SESSION` stays `CURRENTLY_RUNNABLE` (Node path) either way.
- **D-FP-12 Wave 13 dry-run tooling is consumed, not rebuilt.** FP-SEC runs whatever §M27 final-enforcement dry-run checks Wave 13 delivers (report-only) and records their inventories, including the W13-C census. It writes its own checks only for the gaps G0-6 lists.
- **D-FP-13 Gate shape.**
  - FW1/FW2 touch no Spring **sources** or contracts, but their **lanes** use Maven: `final:stack up` builds `platform-app` once through `spring.mjs build`, and FP-X runs the Java `*ShadowE2EDriver` ITs. Both go through `mvn-locked.mjs` and count against the global 2-slot Maven cap. W12-C and a conditional W13-K may hold slots in overlapping windows; the lead checks `mvn-locks` before a stack lane.
  - **Window gate** = `C:/Projects/_tools/kpss/gate-ts.sh` (created by the lead at G0-8, outside the repo) when `git diff --name-only` for the window has no path under `services/spring-platform/**` or `contracts/**`. It is `gate.sh` without the L13 Maven step, plus `npx next build`. Otherwise the full `gate.sh` + `npx next build` runs.
  - **FW3** always runs full `gate.sh` + `npx next build` on the mirror.
- **D-FP-14 Ledger letter.** D-XW-2 fixes §4E W7, §4F W8, §4G W9, §4H W11 and §4I W10. W12 and W13 take the next free letters (expected §4J / §4K). The Final Phase takes the next free letter after them, assigned by FP-O at closure (expected §4L; not reserved here).
- **D-FP-15 Launch shape is the Owner's (OA-4), never assumed.**
  - **(a) Legacy-topology launch:** current topology, every Wave 2–13 target context off or shadow-only, no authority move.
  - **(b) Cutover launch:** contexts move to `TARGET_AUTHORITY`, with every dependent gate CERTIFIED, the §M34 procedure, verified fencing (§M35), tested rollback (§M36) and stabilization before any §M27 step.
  - Recommended: (a) first, then (b) per context as its gates certify. This is a recommendation, not a decision.
- **D-FP-16 Publish blockers fixed locally.**
  - Removing `globe-test` (FP-D6), the README and `.env.example` truth (FP-P), and an env manifest (FP-P) are local doc/code fixes.
  - `.env.example` is committed by the lead with **`git add -f .env.example`**: the only force-add in the phase, recorded in §7. `.gitignore` is not edited.
  - Terms / privacy / KVKK pages are **not** written; the copy is OA-5. FP-D6 leaves the existing sentence unchanged, and FP-P lists it as a no-go item until the Owner supplies the texts.
- **D-FP-17 Env names and governance scanners (binding; the D-W12-13 precedent).**
  - **(1) No `DATABASE_URL` names in scanned files.** No identifier, property name or string literal ending in `DATABASE_URL` appears in any `.ts`/`.tsx` under `scripts/final/**`. Stack and DR connection strings come from CLI arguments, from the parsed compose files, from `stack.mjs env --json` output, or from names starting `FINAL_` that do not end in `DATABASE_URL`. Anything that must write real service env names (the per-process env of the stack) lives in `.mjs` (`stack.mjs`, `stack-topology.mjs`, `core-db-bootstrap.mjs`), which `getAllTsFiles` does not scan. Tests that need real names live under `src/test/final/**`, which neither the DB audit nor the census scans.
  - **(2) The census ratchet.** Any new census hit (`x-service-auth`, `service_role|SERVICE_ROLE`, `x-user-id`) in a scanned `.ts` is added to `scripts/w13/auth-census.baseline.json` with `reason` and `m27Row` in the adding slice's registration commit (WAVE13 rule). FP-A2's stub is the expected hit: it checks the `service_role` claim on admin endpoints. Holders: §3.2.
  - **(3) The Node governance registry stays untouched.** If G0-7 or a gate shows a needed hit anyway, the slice changes its code (rules 1–2). It never takes a governance hunk.
- **D-FP-18 Test placement and opt-in.**
  - Script unit tests live in `src/test/final/scripts/*.test.ts`. They are collected by `npm test` and need no stack.
  - Every test that needs the running stack lives under `src/test/final/**`, is wrapped in `describe.skipIf(process.env.KPSS_FINAL_STACK !== "1")`, and fails in `beforeAll` when `KPSS_FINAL_STACK_REQUIRED=1` and the stack is unreachable. A skip is never evidence (`NOT_EXECUTED`).
  - These files are not named `*.live-pg.test.ts`, so `gate.sh`'s live-PG loop never picks them up.
  - Playwright specs under `e2e/final/**` run only through `playwright.final.config.ts`.
- **D-FP-19 Cap rule (one rule for the whole phase).**
  - Every agent that writes inside the checkout, runs a lane, reviews a slice or fixes a slice takes a slot under the **cap of 8 across all waves** (WAVE13 Gate 0 item 3; WAVE12 SW6 precedent). This includes the FW2 per-slice impeccable reviewers, triage and fix agents, and the FW3 QA reviewers.
  - **The only exemption:** read-only riders that write only under `C:/Projects/_tools/plans/final/**` and run no lane (FP-R1, the FP-P draft). The lead records this exemption as **D-XW-5** in CROSS_WAVE_SCHEDULE at G0-0. If the lead does not adopt it, the riders wait for freed slots (e.g. the SW8 reserve slot).
- **D-FP-20 Commit bar.** No Final Phase non-doc commit lands before **both**:
  - W12-O + its final gates + QA, and
  - W13-O + its final gates + QA.

  Whatever status those closures record is read at G0-1. This keeps every W12/W13 `[evidenceCommit, O-commit]` interval clean (draft WAVE13 §4 W13-O: `git diff --name-only <evidenceCommit> HEAD` may list only `docs/**` / `*.md`). Doc-only FP commits are not planned before then.
- **D-FP-21 Final-stack topology (what FP-A1/A2 compose; nothing in `services/**` or Spring sources changes).**
  - Compose services (+ `read-api-worker` with its two shell inputs supplied).
  - **New override services** in `docker-compose.final.yml`: `core-db` (PG17, Supabase shim, FP-A2), `event-backbone-db` (PG17, its own port, **not** the mirror's 54371 cluster) and `spring-db` (PG17 with `kpss_platform` and the per-context operator roles provisioned as `container-smoke.sh` does).
  - **Host processes started by `stack.mjs`:** the 6 relays (`npm run relay -w` analytics, exams, game, planner, progress, social), the notifications worker (`npm run worker -w @kpss/notifications-api`), Spring `platform-app` long-running from the jar built once (per-context datasources on, env per `application*.yml`), the identity stub, and Core `next build && next start`.
  - The relay and worker list is re-confirmed against W7–W12 closures at G0-3.
  - Ports: one declared block that collides with neither `docker-compose.services.yml`, 54371 nor 3000.

**Owner actions (never executed by agents; each is a go/no-go input):**

| Id | Action | Default until done |
|---|---|---|
| OA-1 | Real auth: create a free **hosted** Supabase TEST project and put the `TEST_*` and `E2E_TEST_*` names in `.env.test.local`. A Supabase CLI install alone does **not** unblock the frozen journeys (`test-env.ts:50-51` requires `https://<ref>.supabase.co`). | identity stub; E3 BLOCKED; DEV_READY(F) at best PARTIAL; C3 gate + KE auth suites BLOCKED |
| OA-2 | Approve devDependency `@axe-core/playwright` | in-house a11y subset only |
| OA-3 | Authorize the Figma MCP (`/mcp`) | Figma step skipped with reason |
| OA-4 | Choose launch shape (a) or (b) (D-FP-15) | no launch |
| OA-5 | Supply terms, privacy policy, KVKK aydınlatma metni, açık rıza and cookie texts (legal review) | no-go |
| OA-6 | Domain + DNS | no-go |
| OA-7 | Choose and provision hosting for 11 Node services + relays/workers + read-api worker + Spring + 10 service DBs + `platform_event_backbone` + object storage/CDN; secret store; observability backend (§O42: never in the request path) | no-go |
| OA-8 | Paid plan decisions: Supabase PITR (needed for §O37 ≤ 5 min critical RPO; the Free plan has none), hosted CI billing, Vercel plan | §O37 gap recorded |
| OA-9 | Production secrets entered outside the repo (all names in the FP-P env manifest; OAuth apps for google/facebook/apple; MapTiler; NVIDIA NIM; `CRON_SECRET`; every `*_SERVICE_AUTH_CALLERS_JSON`) | no-go |
| OA-10 | Certify the deferred ledger rows the chosen launch shape depends on (ledger §7 steps 1–17, with independent re-audit, §8) | no-go |
| OA-11 | Confirm the current production state (is Core deployed today? which Supabase project serves it?) | TBD in the packet |
| OA-12 | Public-signup readiness: confirm the product is opened to real users. Single-owner traces: `OWNER_USER_ID` is still a required env (`src/lib/env.ts:32`) and is used by the seed; FP-P lists every runtime use. | no-go for (a) with real users |

---

## 3. Order, dependencies, windows, ownership

### 3.1 Gate 0 (results recorded in §7)

**Before any FP agent authors in the checkout:**
- **G0-0 CROSS_WAVE_SCHEDULE amendments (lead, docs):**
  - **D-XW-4** is recorded under "Lead decisions recorded" ("a later wave may code before the previous wave's evidence run; only commit order is kept"). Today the section holds only D-XW-1 and the SW1 deviation (L61–63), so this brief cites D-XW-4 as binding only from that record on.
  - The **SW10 (W12 R2, 5 or 8 agents) vs W13 R1 (8 agents)** conflict is resolved: both drafts start "when the SW9 coders finish", which is up to 16 agents against a cap of 8. The resolution is recorded.
  - The D-FP-19 rider exemption is adopted as **D-XW-5**, or rejected.
- **G0-1 Two separate preconditions:**
  - **Coding** needs the `W12-HUM-GO`/`GO-DEPS` answers (D-FP-11) and a read of the committed WAVE12 and WAVE13 briefs' §3.2 and §3.5. Any W12/W13 claim on a Final Phase path moves that path's authoring until after that slice's commit.
  - **Commits** need DEV_READY(11) PASS, W12 closed (PASS, or PARTIAL with Go deferred per D-FP-11) and W13 closed, each with its final gates and QA (D-FP-20). A PARTIAL W12/W13 closure is carried into the FP closure as a reason.
- **G0-2 Journey-registry holders:** W7-O, W8-O, W9-O, W10-O, W11-O, **W12-O** (`CJ-GAME-SESSION` notes, draft WAVE12 §3.2 L98) and any W13 registry writer are committed. W13 is expected to have none (draft WAVE13 does not list `journey-registry.ts`). The entries held by W10-K (AI), W11-O (NOTIFICATION `blockerReason`) and W12-O are free, and §4E–§4K exist in the ledger.
- **G0-3 Re-baseline at the FW1 base commit:** the §0 table (services, compose services, relays/workers per W7–W12 closures, page list, `globals.css` length, registry counts, Core migration count, census counts). Any change is folded into §7 before agents start.

**Spikes and checks (lead, read-only, before FW1 coding; G0-4 may run in a pre-window slot):**
- **G0-4 Identity + Core DB spike:**
  - **(a) Supabase surface.** Re-run the Supabase surface census over **all** non-test `src/**` and `packages/service-core`, not only `src/lib/supabase/**`: `supabase.auth.*`, `.auth.admin.*`, `supabase.storage.*`, `createClient(`, `createServerClient(` and `createBrowserClient(`. The §0 list is the expected result. Each call is classified `STUB_IMPLEMENTS | NOT_SUPPORTED_UNDER_STUB` with the journeys it affects. The storage calls (`wrong-answer-photo.ts`) are owned by FP-A2: either the stub implements the three calls over a scratch directory, or the photo flow is recorded `NOT_SUPPORTED_UNDER_STUB` with an owner and a reason.
  - **(b) Core DB bootstrap.** On a **scratch PG17** (the declared FP port, never 54371 and never the mirror), apply a hand-written shim (schemas `auth` and `storage`, roles `anon` / `authenticated` / `service_role`, `auth.users`, `auth.uid()` reading `request.jwt.claims`, `auth.jwt()` if referenced, `storage.buckets/objects`), then all 55 `src/db/migrations/*.sql` in order. List every failing statement. **`scripts/migrate-test-db.ts` is not used:** it applies only 0050, and only to a hosted TEST project.
  - **(c) Seed.** Check whether `db:seed` (`src/db/seed/index.ts`) runs on the result, and which fixture rows the 10 dynamic routes need.
  - **Fallback.** If (b) or (c) needs more than a shim (an unresolvable Supabase dependency), D-FP-1 falls back to "stub-mode journeys (FP-J3) + authenticated visual/a11y QA BLOCKED pending OA-1". FW2 visual QA then covers only the 2 unauthenticated routes, and **E8 and E9 are BLOCKED** (§5). This is recorded.
- **G0-5 Pre-classification of the 10 FUTURE journeys** (from code and wave closures, not hope):
  - **Expected to stay FUTURE:** PREP-CREATE and PREP-SWITCH (no create/switch API, §0); ACCOUNT-SUSPENSION/REACTIVATION (standing enforced only in `platform-account`; Core and the services never check it, so "rejected everywhere" is false by construction); AI-TOOL-MUTATION (W10-T gateway, no tools registered); NOTIFICATION-DELIVERY (its name includes "Read Status", and notifications-api has no user route, D-W11-3).
  - **Candidates:** PREP-HISTORICAL-READ, only if the migrated-baseline GET's semantics match the journey definition; ASSESS-START/SUBMIT/GRADING through the W9 transport behind its flag.
  - The output is FP-JR's flip list. FP-J writes probes for the candidates and **pins** for the expected-FUTURE set. A pin asserts the gap that keeps the journey FUTURE, so the blocker reason is evidence-backed; it is not an assertion of behaviour that does not exist.
- **G0-6** List the §M27 final-enforcement dry-run checks Wave 13 delivers, and the gaps (D-FP-12).
- **G0-7 Enforce, not just check, D-FP-17:**
  - The lead runs `getDbAuditFiles` and the W13 census on a dry tree containing the planned FP file names.
  - Confirms `scripts/final/**/*.ts` will be scanned and `src/test/final/**`, `e2e/final/**` and `.mjs` will not.
  - Confirms W13-A's widened detector (injected `env.X` reads) still matches only names ending in `DATABASE_URL`.
  - Records the expected census additions (FP-A2 stub).
- **G0-8 Gate helpers.**
  - Mirror helpers accept the final scripts (the D-XW-1 parameterization covers new paths).
  - The lead creates `C:/Projects/_tools/kpss/gate-ts.sh` (D-FP-13), outside the repo, and dry-runs it once on the mirror.
- **G0-9** `scripts/w13/auth-census.baseline.json` exists at the FW1 base (W13-C committed), and its update rule is the one in D-FP-17.
- **G0-10** The `docker-compose.services.yml` read for FP-A1's override is the version after **W12-O's commit** (W12-O holds compose in its governance registry, draft WAVE12 §3.2 L96). If W12-O changes it, the override is re-checked before FW1's stack smoke.

### 3.2 Shared registry files (mutex: one writer per window, edited only in a registration commit)

| File | Holder | Window | Rule |
|---|---|---|---|
| Root `package.json` (scripts) + `package-lock.json` | **lead** (registration commits) | FW1 last code commit; FW2 last code commit; FW3 FP-EV tool commit | No FP agent opens `package.json`. Lanes call `node scripts/final/stack.mjs …`, `npx tsx scripts/final/….ts` and `npx playwright test -c playwright.final.config.ts` directly until registered. The lead writes each hunk only after W13-H's and W12-O's commits (D-FP-20 guarantees this). FW1: `final:stack`, `test:final:visual`, `test:final:a11y` (+ the axe devDep and lockfile if OA-2). FW2: `test:final:e2e`, `test:final:dr`, `test:final:perf`. FW3: `test:final:index`, in FP-EV's tool commit. Each script is registered in the same commit as, or after, its file (W10-A1 precedent). |
| `scripts/w13/auth-census.baseline.json` | FP-A2 (FW1); lead on behalf of any FW2/FW3 slice | FW1 / FW2 / FW3 | Added rows only, each with `reason` + `m27Row`. The expected FW2/FW3 additions are none, because the census does not scan `src/test/**` or `e2e/**`. |
| `src/test/migration/e2e/journey-registry.ts`, `migration-e2e-runner.ts`, `types.ts`, `src/test/migration/journey-harness.test.ts`, `scripts/assert-critical-journey-coverage.ts` | FP-JR | FW2 | After G0-2; never edited by any other slice. `CJ-GAME-SESSION` status is unchanged; its notes are touched only if W12-O's closure requires it (D-FP-11). |
| `src/app/globals.css`, `src/components/ui/**`, `src/components/shell/**`, `src/components/providers.tsx`, `src/app/layout.tsx`, `src/app/(app)/layout.tsx` | FP-D0 | pre-window/FW1 | The design registry. D1–D6 consume tokens and never edit these files. A token need found later goes to the lead, who batches it into one FP-D0 follow-up commit before the FW2 gate. `(app)/layout.tsx` is under D-FP-7's server-expression rule. |
| `MIGRATION_ROADMAP.md`, `DEFERRED_EXTERNAL_GATES.md` | FP-O | FW3 | Status notes + C-fixes; a new ledger section only. |
| `README.md`, `.env.example` (force-added by the lead, D-FP-16) | FP-P | FW3 (drafted as a rider) | `.env.example` is read by `test:boundaries` (NEXT_PUBLIC check), so FP-P's commit is gated by the boundaries gate. |
| Node governance registry (`check-core-runtime-boundaries.ts`, `architecture-boundaries.test.ts`, `src/lib/migration/contexts.ts`, `docker-compose.services.yml`, `scripts/migrate-service-db.ts`), Spring, contracts, `playwright.config.ts`, `vercel.json`, `.github/workflows/**`, `.gitignore` | **nobody** | n/a | Untouched. D-FP-17 makes this hold, and G0-7 enforces it. |

### 3.3 Dependency graph

```
G0-0 (D-XW-4/5, SW10 vs W13 R1) ─► G0-1 coding precondition ─► pre-window {D0, A1, A2 authoring in any free slot}
SW10 coders done ∧ W13 R1 coders done ─► FW1 { A1, A2, A3, D0, D1, D2, D3, D4 }  (author-only while W12/W13 tails use the mirror)
FW1: A1 ─► A2 ─► A3 smoke (lane L0) ─► D0..D4 visual/a11y (lane L2)  [intra-window seam, lead-run]
W12-O + W13-O + their final gates/QA (D-FP-20) ─► FW1 commits
FW1 coders done ─► FW2 { J, J3, X, DR, SEC, PERF, D5, D6 } + freed slots { JR, per-slice reviewers, fix agents }
FW2 stack lanes (L1 → L2 → L3 → L4, §3.4) ─► FW2 commits
FW2 commits ─► FW3: FP-P commit ─► FP-EV tool commit ─► gate ─► evidenceCommit ─► lanes ─► index ─► FP-QA ─► triage/fix/verify + partial re-run ─► FP-O
FP-R1, FP-P draft (riders, start at G0-0 if D-XW-5 is adopted)
```

**Hard edges:**
- A1 → A2 → A3 (stack → stub + Core DB → browser harness).
- A1–A3 → J, J3, X, DR, SEC, PERF and every visual/a11y lane. This is why those slices are in FW2.
- D0 → D1–D6 (tokens; D1–D4 code against D0's working-tree token API in FW1, the W12-S/W13-G seam pattern).
- J → JR (journey statuses); JR → EV.
- D1–D6 → EV (selectors and screenshots are final before the evidence run).
- G0-2 → JR; W12-O + W13-O → every FP non-doc commit (D-FP-20).

**Soft edges:**
- `docker-compose.final.yml` is verified only after W12-O's commit (G0-10).
- The lead's package.json hunks come after W13-H and W12-O (§3.2).

### 3.4 Windows (2 coding + tail) and concurrency with Waves 7–13

| Window | Agents (cap 8 across all waves, D-FP-19) | Starts | Heavy step | Commit order |
|---|---|---|---|---|
| **Riders** | FP-R1 design research, FP-P publish docs draft (exempt only under D-XW-5; they write only under `C:/Projects/_tools/plans/final/`) | at G0-0 | none | outputs imported by FP-D0 and FP-P |
| **Pre-window (optional)** | FP-D0, FP-A1, FP-A2: authoring only, each in a slot that stays free after the G0-0 resolution (e.g. the SW8 reserve slot, or slack left in SW10 / W13 R1, such as SW10 running 5 without Go) | when such a slot exists and G0-1's coding precondition holds | none (no stack, no Maven, no live-PG, no full vitest) | none |
| **FW1** | FP-A1, A2, A3, D0, D1, D2, D3, D4 (8) | **the later of (SW10 coders done, W13 R1 coders done)**. While the W12 tail (EV12 → W12-V → W12-O → QA) and the W13 tail (EV13 → W13-G → W13-O → QA) use the mirror and Docker ports: author-only | gate-ts on the mirror (D-FP-13) + lanes L0, L2 (lead-run, §3.4b) | after D-FP-20: A1 → A2 (+census) → A3 → D0 → **lead registration (FW1 scripts)** → D1 → D2 → D3 → D4 |
| **FW2** | FP-J, J3, X, DR, SEC, PERF, D5, D6 (8); freed slots: FP-JR (after J), the per-slice impeccable reviewers (one design reviewer agent per checkpoint, reviewing the batch), and fix agents | when FW1 coders finish (author-only over the FW1 gate) | gate-ts + lanes L1 → L2 → L3 → L4 (§3.4b) | D0 follow-up (if any) → SEC → DR → PERF → X → J → J3 → **lead registration (FW2 scripts)** → JR → D5 → D6 |
| **FW3 (tail)** | FP-P (1) + FP-EV (lead + 1), then FP-QA (2 independent reviewers), then fix agents, then FP-O (1) | after FW2 commits | full `gate.sh` + `next build` + the whole campaign at `evidenceCommit` (§3.4b) | FP-P → FP-EV tool (+`test:final:index`) → gate → **evidenceCommit** → index (docs only) → QA findings → fixes (red slices only) + partial re-run → FP-O |

**Concurrency with Waves 7–13 (explicit):**
- **Today** (`5781e903`, with W7-G, W10-C/T and W10-A2/B committed), the 8 coding slots belong to CROSS_WAVE SW5–SW9. The Final Phase takes **no checkout slot** before the pre-window; only the exempt riders run.
- **Waves 12/13:** draft WAVE12 SW10 and draft WAVE13 R1 both start when SW9's coders finish. G0-0 resolves who goes first, and FW1 is anchored to whichever ends later.
- **Overlap:** under D-XW-4, FW1 authoring overlaps the W12/W13 tails, and FW2 authoring overlaps FW1's gate and lanes. Commits stay in wave order (D-FP-20).

### 3.4b Lane schedule (one stack instance at a time; lead-run)

- **Rules:**
  - One local stack runs at a time. The mirror and the checkout never run stacks at once.
  - No live-PG lane (54371) runs during a stack session.
  - PERF runs **last and alone**: no other lane or agent traffic on the machine.
  - Agents self-check with typecheck, lint, unit tests and the presentation fence only. They do **not** run `next build`, `next start` or Playwright in the shared checkout, because `.next/`, port 3000, `playwright-report/` and `test-results/` are shared.
  - The lead runs every browser lane on the mirror, filtered to HEAD + the slices under test.
- **Lanes:**
  - **L0 smoke:** `final:stack up` → every `/health/ready` = 200 and Core `/giris` = 200 → `down`. The Spring jar is built once per Spring-touching commit, otherwise reused.
  - **L1 shared stack session:** FP-X (composed + failure injection) → FP-J → FP-J3 → FP-SEC isolation. A2's bootstrap re-seeds between suites.
  - **L2 browser:** `test:final:visual` (5 widths) + `test:final:a11y` (2 widths) on one `next start`, filtered to the slices under test. One batched run per checkpoint, not one per agent.
  - **L3 DR:** after the writers are stopped.
  - **L4 PERF:** alone.
- **Estimates (assumed; TBD until measured, recorded in §7):**

| Phase | Steps (estimates) | Total |
|---|---|---|
| FW1 | coding 2–2.5 h (A build-out is the long pole); gate-ts ≈ 45 min; L0 ≈ 15 min; L2 for D0–D4 ≈ 40 min | ≈ 4 h |
| FW2 | coding ≈ 2 h; gate-ts ≈ 45 min; L1 ≈ 60 min; L2 (D5/D6 + re-checks) ≈ 25 min; L3 ≈ 30 min (per-DB, TBD); L4 ≈ 45 min (≥ 200 samples × 32 routes + the other §O36 rows) | ≈ 5 h |
| FW3 | FP-P + EV tool ≈ 45 min; full gate + `next build` ≈ 90 min (`gate.sh` prints its wall time); L0–L4 ≈ 3 h; index ≈ 10 min; QA ≈ 60 min; fixes + partial re-run ≈ 30–60 min; O ≈ 15 min | ≈ 7 h |

  That is **≈ 15–16 h after Gate 0**, partly overlapped with the W12/W13 tails. Each red gate adds ≈ 1 h.

### 3.4a Execution adaptation (binding; overrides conflicting wording in §2–§4)

1. Cap 8 across all waves (D-FP-19); only D-XW-5 riders are exempt.
2. A red slice is parked under its own spec and blocks others only on a hard edge (§3.3).
3. Screenshots go to `playwright-report/final/screens/<width>/<route-id>.png` (gitignored). The index stores sha256 hashes, not images.
4. Ports:
   - The final stack uses its own declared port block (D-FP-21) and never the mirror's live-PG cluster **127.0.0.1:54371**, which hosts `platform_event_backbone` for the live-PG lanes.
   - The DR scratch PG uses one port declared in `dr-drill.ts`.
   - The mirror and the checkout never run stacks at once.
5. Coders never approve their own work. FP-QA reviewers and per-slice reviewers are different agents (Owner rule).

### 3.5 File ownership (outside §3.2; exact files, no overlapping globs)

| Slice | Owns (new unless stated) |
|---|---|
| FP-R1 | `C:/Projects/_tools/plans/final/design-research/**` (outside the repo) |
| FP-P | rider: `C:/Projects/_tools/plans/final/publish/**`; FW3: `docs/release/{PUBLISH_READINESS,ENV_MANIFEST,GO_NO_GO}.md`, `src/test/final/env-manifest.test.ts`; §3.2 `README.md`, `.env.example` |
| FP-D0 | `docs/design/DESIGN.md`, `docs/design/tokens.md`; the §3.2 design registry files; `src/components/command-palette.tsx`; `src/components/ui/__tests__/{tokens-contract,turkish-glyphs}.test.ts` |
| FP-A1 | `scripts/final/{stack.mjs,stack-topology.mjs}`, `docker-compose.final.yml`, `src/test/final/scripts/stack.test.ts` |
| FP-A2 | `scripts/final/identity-stub.ts`, `scripts/final/core-db-shim.sql`, `scripts/final/core-db-bootstrap.mjs`, `scripts/final/seed-final.mjs`, `src/test/final/scripts/{identity-stub,core-db-bootstrap}.test.ts`; §3.2 census baseline (FW1) |
| FP-A3 | `playwright.final.config.ts`; `e2e/final/support/{global-setup.final,login,routes,screenshot,a11y}.ts`; `e2e/final/visual/visual.spec.ts`; `e2e/final/a11y/a11y.spec.ts`; `scripts/final/{presentation-fence,flags}.ts`; `src/test/final/scripts/{presentation-fence,flags}.test.ts` |
| FP-J | `src/test/final/journeys/{prep,account,assess,notification,ai-tool}.test.ts` |
| FP-J3 | `e2e/final/journeys/runnable-*.spec.ts` (one file per runnable journey) |
| FP-X | `src/test/final/{composed-stack-e2e,failure-injection}.test.ts`, `src/test/final/support/{stack-client,inject}.ts` |
| FP-DR | `scripts/final/dr-drill.ts`, `src/test/final/scripts/dr-drill.test.ts` |
| FP-SEC | `src/test/final/{cross-user-service-isolation,secret-hygiene,enforcement-inventory}.test.ts` |
| FP-PERF | `scripts/final/{perf-budget,budgets}.ts`, `src/test/final/scripts/perf-budget.test.ts`, `e2e/final/vitals/vitals.spec.ts` |
| FP-JR | §3.2 journey registry files |
| FP-D1 | `src/app/(app)/{analiz,denemeler,yanlislar,tekrarlar}/**` (presentation files only, D-FP-7) |
| FP-D2 | `src/app/(app)/{program,gunluk}/**`, `src/app/(app)/page.tsx`, `src/app/(app)/loading.tsx`, `src/components/dashboard/**` |
| FP-D3 | `src/app/(app)/notlar/**` (for `notlar/lesson/**`, only the D-FP-8 fix classes), `src/app/(app)/ders/**` |
| FP-D3F | lead-opened only (D-FP-8): the named `src/features/**` files |
| FP-D4 | `src/app/(app)/{koc,oyun}/**` |
| FP-D5 | `src/app/(app)/{sosyal,ayarlar}/**` |
| FP-D6 | `src/app/(auth)/**`, `src/app/{error,not-found}.tsx`, `src/components/auth/**`, deletion of `src/app/globe-test/**` |
| FP-EV | `scripts/final/collect-evidence.ts`, `src/test/final/scripts/collect-evidence.test.ts`, `docs/architecture/FINAL_PHASE_EVIDENCE_INDEX.md` |
| FP-QA / per-slice reviewers | none (read-only; findings go to §7 and the triage chain) |
| FP-O | `docs/architecture/FINAL_PHASE_CLOSURE.md`; §3.2 docs registry |

**Unchanged by everyone:**
- `services/**`, `packages/**`, `contracts/**`;
- `src/lib/**`, `src/application/**`, `src/actions/**`, `src/db/**`, `src/app/api/**`, `src/app/auth/**`, every `data.ts` / `actions.ts`;
- `src/features/**` (except FP-D3F's lead-opened files);
- `e2e/{login,quick-log,exam-analysis,migration-critical-journeys}.spec.ts`, `e2e/global-*.ts`, `e2e/support/**`, `playwright.config.ts`;
- `vercel.json`, `.github/**`, `.gitignore`, `docker-compose.services.yml`, `scripts/migrate-test-db.ts`;
- every per-wave e2e test (they are run, not edited).

### 3.6 Rollback (local)

Every Final Phase change is additive or presentation-only.
- Rollback = revert the slice commit by path. A lead registration commit is reverted together with the slices it registers.
- FP-D0 is reverted last because D1–D6 depend on its tokens; a D-slice revert never needs a D0 revert.
- The registry flip (FP-JR) reverts as one commit and restores 14/10.
- Deleting `globe-test` is restored by revert. The census baseline rows revert with FP-A2.
- No data, schema or flag defaults change. The Core shim DB, `event-backbone-db` and `spring-db` exist only in `docker-compose.final.yml`.

---

## 4. Slice specs

Format (WAVE6 §4): scope · files (§3.5) · tests with concrete assertions · gate · exit. "Lane" means a §3.4b lane run by the lead on the mirror. Every test path below is collected by `npm test` (D-FP-18); stack-dependent ones skip without `KPSS_FINAL_STACK=1`.

### FP-R1: Design research (rider)
- **Scope:** Mode B steps 1–3.
  - Inventory the 32 routes from code: purpose, primary action, data density, and which empty/error/loading states exist.
  - Mobbin: exam-prep and study flows (daily plan, SR review, mistake notebook, mock-exam analysis, progress analytics, coach chat, quiz game, social feed, settings, sign-in).
  - UI UX Pro Max: education palettes, Turkish-capable type pairings, recharts chart guidance, UX/a11y rules.
  - Output: an evidence pack + a `DESIGN.md` draft that fills every field the global rules require (concept through forbidden list).
- **Checks:** every referenced Mobbin screen has an id/link in the pack; no fetched design system is copied verbatim; the forbidden-defaults list is addressed point by point.
- **Exit:** the lead records the selected direction (D-FP-5) in §7.

### FP-P: Publish readiness docs (rider draft → FW3 commit)
- **Scope:**
  - **`ENV_MANIFEST.md`, re-baselined at the FW3 base commit** (the rider draft is stale input, since W7–W13 keep adding names): every env name read by Core, `services/*/src`, `packages/*/src`, Spring `application*.yml` `${NAME…}` placeholders (`KPSS_PLATFORM_*`), Go `os.Getenv("X")` under `services/realtime-game/**` if present, compose `${NAME}` and workflow `env` / `secrets.*`. For each: name, consumer, required/optional, local source, production source = OA-9, secret yes/no. Never values.
  - **`PUBLISH_READINESS.md`:** topology, per-component hosting need, ledger §7 order mapped to OA ids, §M36 rollback per launch shape, §O42 observability, §O37 vs current backup posture.
  - **`GO_NO_GO.md`:** §6.2.
  - **`README.md`:** canonical link → `PLATFORM_ARCHITECTURE.md` + `docs/architecture/README.md`; the multi-service local setup; drop "kayıt kapalı" unless OA-12 says so.
  - **`.env.example`:** every Core name, empty or `local-dev-only-*`; force-added by the lead (D-FP-16).
- **Tests (`src/test/final/env-manifest.test.ts`):**
  1. Every env read in non-test `src/**`, `services/*/src/**` and `packages/*/src/**` appears in `ENV_MANIFEST.md`. Detected forms: `process.env.X`, `process.env["X"]` / `process.env['X']`, and destructuring `const { X } = process.env`.
  2. Every `${NAME…}` placeholder in `services/spring-platform/**/src/main/resources/application*.yml`, and every `os.Getenv("X")` in Go if present, appears in the manifest.
  3. Env reads through helpers that the census cannot see (config loaders) are listed in a manifest "manual" section with `file:line`; the test asserts each such line still contains the name.
  4. Every manifest name appears in code, yml, compose or workflows (no invented names).
  5. `.env.example` exists in `git ls-files` and contains every Core-required name from `env.ts`.
  6. No value in `.env.example` matches the JWT / `sk-` / `postgres://user:pass@non-localhost` patterns.
- **Gate:** FW3 gate including `test:boundaries` (`.env.example` coupling).
- **Exit:** committed first in FW3; every go/no-go row links to evidence, an OA id or a ledger gate id.

### FP-D0: Design system foundation (pre-window / FW1)
- **Scope:**
  - Finalize `docs/design/DESIGN.md` from FP-R1 + D-FP-5/6.
  - Tokens in `globals.css`: colour light/dark, semantic success/warning/danger/info, chart-1..n tuned for recharts, spacing, radius, shadow, motion durations/easings, z-index.
  - Re-skin `components/ui/**` (15 primitives) and `components/shell/**` (nav, header, exam countdown, section theme).
  - Fonts in `layout.tsx`; a `@media (prefers-reduced-motion: reduce)` policy; a focus-visible ring token; `command-palette.tsx`; `providers.tsx` (presentation only).
- **Tests:**
  - The 3 shell tests stay green and unmodified, as do `w8-planner-call-inventory` and `daily-metrics-noncron-boundary`.
  - `tokens-contract.test.ts`:
    1. every `DESIGN.md` token exists in `globals.css` for light and dark;
    2. each declared text pair (foreground, muted, primary, destructive, semantic) is ≥ 4.5:1 and each UI pair (input border, ring) is ≥ 3:1, computed in-test from the oklch/hex values;
    3. the reduced-motion block sets motion-token durations ≤ 0.01 s;
    4. `lang="tr"` is kept.
  - `turkish-glyphs.test.ts`: the `next/font` config includes the `latin-ext` subset (ğ ş ı İ).
- **Gate:** FW1 gate-ts + presentation fence on `(app)/layout.tsx` + lane L2 on the shell at 5 widths (after A3): no horizontal scroll (`document.documentElement.scrollWidth <= innerWidth`) at any width.
- **Exit:** committed after A3 in FW1; the token API is frozen for D1–D6 from the moment D1–D4 start coding against it (changes only via the lead's batched follow-up).

### FP-A1: Stack, backbone, relays, Spring wiring (pre-window / FW1)
- **Scope:**
  - `stack.mjs up|down|status|env [--json] [--dry-run]` implements D-FP-21:
    - compose `-f docker-compose.services.yml -f docker-compose.final.yml` with the `read-api-worker` profile on;
    - `EVENT_BACKBONE_DATABASE_URL` and `KPSS_PLATFORM_API_BASE_URL` supplied to the worker;
    - the 6 relays and the notifications worker as host processes;
    - Spring `platform-app` long-running (jar built once through `spring.mjs build` under `mvn-locked`), with per-context datasources and the operator roles provisioned in `spring-db` as `container-smoke.sh` does;
    - game-api's `CONTENT_API_BASE_URL` wired (unset today → mock questions).
  - `stack-topology.mjs` is the single declared table of processes, ports and env per process, read by DR, X, PERF and EV.
- **Tests (`src/test/final/scripts/stack.test.ts`, no stack):**
  1. `env --dry-run --json` lists exactly the compose services + override services + relays + notifications worker + Spring + stub + Core.
  2. Every URL is loopback, and the command refuses a non-loopback value.
  3. No declared port equals 54371, 3000 or a port in `docker-compose.services.yml`.
  4. Every relay/worker command names an existing workspace script (`services/*/package.json`).
  5. The topology covers every DB in `database-inventory.ts` ∪ compose `*-db` ∪ the override DBs.
- **Gate:** FW1 gate-ts; lane L0 after A2/A3, on the mirror, after the W12/W13 tails release the ports.
- **Exit:** committed first in FW1.

### FP-A2: Identity stub + Supabase-shaped Core DB + seed (pre-window / FW1)
- **Scope:**
  - The stub (D-FP-1), exactly the G0-4 list.
  - `core-db-shim.sql`: roles, `auth` and `storage` schemas, `auth.uid()` / `auth.jwt()` as G0-4 found.
  - `core-db-bootstrap.mjs`: shim, then all `src/db/migrations/*.sql` in order, then the seed.
  - `seed-final.mjs`: two learners created through the stub (rows in `auth.users`), plus fixture rows behind the 10 dynamic routes, exported as a route-param map for A3's `routes.ts`.
  - Re-seed between L1 suites. The census baseline rows for the stub's `service_role` claim check (D-FP-17).
- **Tests (no stack):**
  - `identity-stub.test.ts`:
    1. refuses to start without `KPSS_FINAL_LOCAL=1`;
    2. refuses a non-loopback bind;
    3. its token verifies with service-core `AuthVerifier` given the stub JWKS and issuer `${stubUrl}/auth/v1`;
    4. a foreign-key token is rejected;
    5. an unknown endpoint → 404, and OAuth / code exchange → typed `NOT_SUPPORTED_UNDER_STUB`;
    6. every response carries `x-kpss-identity: LOCAL_IDENTITY_STUB`;
    7. admin endpoints reject a non-`service_role` token.
  - `core-db-bootstrap.test.ts` (static):
    1. every `auth.*` / `storage.*` object referenced in `src/db/migrations/*.sql` is created by the shim;
    2. the bootstrap applies every migration file exactly once, in name order;
    3. it refuses a non-loopback target and port 54371.
- **Gate:** FW1 gate-ts (census green with the new rows); lane L0.
- **Exit:** committed second in FW1.

### FP-A3: Browser harness, fence, flags (FW1)
- **Scope:**
  - `playwright.final.config.ts` (D-FP-2).
  - `e2e/final/support/*`: global setup, stub login, the 32-route list with the seeded params, screenshot helper, a11y helper.
  - `visual.spec.ts` and `a11y.spec.ts` (D-FP-9, + axe if OA-2).
  - `presentation-fence.ts` (D-FP-7, both checks).
  - `flags.ts`: the explicit "everything on locally" flag matrix (flag, `file:line` where it is read, final-stack value).
- **Tests (no stack):**
  - Fence:
    1. an added `@/lib/x` import fails;
    2. a JSX-only change passes;
    3. a `data.ts` touch fails;
    4. changing the argument count of an imported action call fails;
    5. adding a second call to an imported data function fails;
    6. editing a server-component statement before `return` in `page.tsx` fails.
  - Flags:
    1. each name occurs at its cited `file:line`;
    2. none defaults to on in source.
  - Routes:
    1. the route list equals the `page.tsx` set under `(app)` and `(auth)` (32), excluding `globe-test`;
    2. every dynamic segment has a seeded param.
  - Contrast helper: a gradient / image / canvas background → `UNDETERMINED`, never PASS.
- **Gate:** FW1 gate-ts; lane L0 + an L2 dry run on the shell.
- **Exit:** committed third in FW1.

### FP-J: Journey probes and pins (FW2; was J1 + J2)
- **Scope (per G0-5):**
  - **Candidates:** PREP-HISTORICAL-READ via the migrated-baseline GET (only if G0-5 confirms the semantics); ASSESS-START/SUBMIT/GRADING via the W9 transport (`api_integration`).
  - **Pins (journey stays FUTURE):**
    - PREP-CREATE/SWITCH: no create/switch route exists in Spring Preparation, found by mapping inventory.
    - ACCOUNT-SUSPENSION/REACTIVATION: a suspended principal is still served by Core and the Node services. This is recorded as the blocker reason, **not** asserted as desired behaviour.
    - AI-TOOL-MUTATION: with no tool registered, the gateway refuses any mutation with its typed denial, and no owner-DB row count changes.
    - NOTIFICATION-DELIVERY: a partial probe of Social action → `notification.created` → relay → backbone → notifications record → mock-channel delivery. The "Read Status" step has no route (D-W11-3), so the journey stays FUTURE with that reason.
- **Tests:**
  - start issues an attempt token, and no learner-visible JSON contains an answer-key field (§M44);
  - a duplicate submit with the same idempotency key → one durable result (§O36 4-inv);
  - grading = the fixture's expected score;
  - one notification record per `eventId` after a double relay replay; the first-attempt delay is recorded for PERF.
  - Report: `test-results/final/journeys-j.json`.
- **Exit:** each candidate has an execution entry FP-JR can register; each pinned journey has an evidence-backed `blockerReason`.

### FP-J3: Stub-mode copies of the 14 runnable journeys (FW2)
- **Scope:** one Playwright spec per `CURRENTLY_RUNNABLE` journey under the `journeys` project. Each re-expresses the frozen spec's flow and assertions; each test title cites the frozen spec and test it mirrors. Steps that need `NOT_SUPPORTED_UNDER_STUB` calls (OAuth, OTP confirm, GoTrue deletion) are `test.fixme` with the reason, and they map to `BLOCKED`.
- **Tests:** the frozen specs' assertions, under the stub. A coverage self-check: the set of mirrored test titles equals the frozen spec's runnable set.
- **Exit:** results labelled `LOCAL_IDENTITY_STUB`, at most `PARTIAL_LOCAL`. They are recorded beside E3 and never as E3 PASS (D-FP-1). They are also the regression check for D-slice selectors.

### FP-X: Composed cross-runtime e2e + failure injection (FW2)
- **Scope:** opt-in vitest over the running stack (D-FP-18). It also runs, unmodified, the per-wave e2e suites (W7/W8 shadow e2e, W9-X, W10-X, `w11-node-domains-e2e`) and the Java `*ShadowE2EDriver` ITs (Maven through `mvn-locked`, ≤ 2 global).
- **Tests:**
  - **Duplicates (§M37 row 9).** Per producer (account.registered, learning, planner, assessment, `notification.created`, `game.session.completed`, publication): produced count = consumer-receipt count, and each `event_id` is applied once. An injected backbone duplicate → no second effect. `FinalizeGameSession` twice with the same session + version → one `game_results` row and one outbox event (§O36 11-inv).
  - **Failure injection (§M37 row 8):**
    - relay stopped → a learning action still succeeds, and the event appears after restart (§O36 3-inv: no lost committed state);
    - backbone DB stopped → the study flow continues;
    - read-api stopped → the dashboard degrades per its documented fallback, with no 5xx page;
    - notifications worker stopped ("queue down") → the notification record persists and is delivered after restart;
    - Spring `platform-app` stopped ("Account Lifecycle down") → Core learning continues under `LEGACY_AUTHORITY`;
    - "DB failover" has no local failover topology → `DEFERRED_EXTERNAL`.
  - **Poison (row 10):** poison → DLQ, and redrive applies once.
  - Lag samples go to PERF.
- **Exit:** a JSON report per suite. Red → triage → fix → verify. A fix in another wave's files needs a lead-opened fix slice; otherwise it is a recorded finding.

### FP-DR: Restore drill, every logical DB (FW2)
- **Scope:** `dr-drill.ts` drills each DB in `stack-topology.mjs` (= `database-inventory.ts` ∪ compose `*-db` ∪ `core-db` ∪ `spring-db` ∪ `event-backbone-db`). Connection strings come from `stack.mjs env --json` / CLI args (D-FP-17). For each DB: `pg_dump` → scratch PG17 restore → compare schema (tables, columns, constraints), per-table row counts and a checksum over the 1 000 smallest PKs per table. Each restore is timed. Reuses `safety-guards.ts`.
- **Tests (`src/test/final/scripts/dr-drill.test.ts`):**
  1. refuses a non-loopback source/target;
  2. refuses target == source;
  3. the drilled set = the topology DB set (catches a missing `notifications-db` / `read-api-db` / `event-backbone-db`);
  4. a corrupted scratch row fails parity (negative control);
  5. timings are labelled `LOCAL_PROCEDURE_TIME`, "not provider RPO/RTO (§O37)";
  6. the source file contains no identifier ending in `DATABASE_URL`.
- **Exit:** a drill report with PASS per DB; §M37 row 13 = `PASS_LOCAL`. `W0-EXT-G6-*` and the per-wave RESTORE gates stay external.

### FP-SEC: Security sweep (FW2)
- **Scope:**
  - Run `test:boundaries`, `architecture-boundaries.test.ts`, the W13 dry-run enforcement checks and the census (D-FP-12), and the existing security gate (recorded BLOCKED until OA-1).
  - Add cross-user isolation at the service level with two stub users, and secret hygiene.
  - A read-only skill-based review (owasp-security / semgrep / security-review) producing findings → triage chain.
- **Tests:**
  - `cross-user-service-isolation.test.ts`: on every user-scoped Node route and Spring learner endpoint, user B's token on user A's resource → 403/404, never A's data (§M37 row 6 cross-user; `isolation.failures` = 0). No route accepts a request without a bearer. Cross-Preparation isolation is not executable (no second Preparation can be created, §0) → recorded `PARTIAL_LOCAL` with that reason in §5.1.
  - `secret-hygiene.test.ts`: no JWT, `sk-`, service-role key or non-localhost credentialed DB URL in tracked files; `.env*.local` gitignored; no `NEXT_PUBLIC_*` name carries a server secret (explicit allowlist: anon key, MapTiler key).
  - `enforcement-inventory.test.ts` (gaps only): a deterministic inventory of cross-context DB connections and any surface G0-6 lists as not covered by W13, asserted complete against a grep census, **not** zero (pre-retirement topology).
- **Exit:** a findings list with severities; 0 critical/high open at FW3, or each one parked with an Owner-visible reason.

### FP-PERF: Local performance budgets + web vitals (FW2)
- **Scope:**
  - `perf-budget.ts`: a fixed-concurrency Node `fetch` load (no dependency) for every row §5.2 marks `MEASURED`.
  - `vitals.spec.ts`: LCP, CLS (`PerformanceObserver`) and INP approximated from Event Timing, at `w375` (4× CPU throttle) and `w1440`.
  - It runs only in lane L4 (alone).
- **Tests (`src/test/final/scripts/perf-budget.test.ts`):**
  - percentile maths on known arrays (p95 of 1..100 = 95, nearest-rank, documented);
  - every budget has a `source` matching `/^§O36 #\d+(-[a-z]+)?|^design-rule:(LCP|INP|CLS)$/` and a `kind` of `MEASURED | PROXY`;
  - the report schema carries `label: "INDICATIVE_LOCAL"`, the commit and the sample count (≥ 200 per route; a smaller sample is `INSUFFICIENT_SAMPLE`, never PASS);
  - every §O36 row id appears in the report, with a value or with the §5.2 disposition.
- **Exit:** the report; misses are findings (D-FP-10).

### FP-JR: Journey registry re-classification (FW2, freed slot after FP-J)
- **Scope:**
  - From G0-5 + FP-J results, flip each journey that has a real execution entry to `CURRENTLY_RUNNABLE` (`api_integration`, `executableTestEntry` set).
  - Update the others' `blockerReason` with the pinned evidence (PREP-CREATE/SWITCH, ACCOUNT-*, AI-TOOL-MUTATION, NOTIFICATION-DELIVERY).
  - Leave `CJ-GAME-SESSION` status unchanged (D-FP-11).
  - Replace the hard-coded 14/10 with registry-derived counts plus a pinned pair.
  - Teach the coverage mapper to read vitest JSON (`test-results/final/*.json`) for `api_integration`, with the Playwright rule ("existing never counts as PASS"), and to tag results by `authEnvironment`.
- **Tests (`journey-harness.test.ts`):**
  - still exactly 24 entries matching `CANONICAL_M38_JOURNEY_NAMES`;
  - every `CURRENTLY_RUNNABLE` entry has a non-null `executableTestEntry` that exists on disk;
  - every `api_integration` entry maps to a vitest result;
  - a skipped or missing result maps to `NOT_EXECUTED`, never PASS (negative fixture);
  - a `LOCAL_IDENTITY_STUB` result never maps above `PARTIAL_LOCAL`;
  - the pinned runnable/future pair equals the registry counts.
- **Exit:** committed after the FW2 registration commit.

### FP-D1 … FP-D6: Screen-group re-skin (D1–D4 in FW1, D5–D6 in FW2)
- **Scope (each):**
  - Apply `DESIGN.md` to the owned routes: hierarchy, type, spacing rhythm, recharts themed via tokens, missing empty/loading/error states (a new `loading.tsx` / `error.tsx` is allowed in the owned folder), presentational Turkish microcopy (never copy in `data.ts`), touch targets, focus order.
  - Restrained motion (Mode B step 8), with existing `gsap`/CSS only.
  - D6 deletes `src/app/globe-test/**` after a grep shows no **import specifier or route reference** (`href`, `router.push`, `redirect(`, `fetch(`, `Link`) to `/globe-test` outside the folder. Mentions in comments (`map-pool.ts:5`, `teaching-scenes.ts:4`, frozen) are listed in §7 and do not block.
- **Tests (each, own routes):**
  1. `presentation-fence.ts` green (both checks);
  2. agent self-check: typecheck, lint, the unit tests of the owned folder;
  3. lead lane L2: 5 widths with no horizontal scroll, no viewport overflow, no clipped text (`scrollWidth > clientWidth` under `overflow:hidden`), and the primary action above the fold at `w375` on list pages;
  4. L2 a11y (D-FP-9) green, or `UNDETERMINED` listed;
  5. after FP-J3 lands, the J3 copies that touch these routes stay green (role/label/test-id selectors; a new `data-testid` is allowed). The frozen specs cannot run without OA-1 and are not a test here;
  6. D3: the W11-CD `@/lib/study-notes` importer test is green. D4: the W10 AI importer allowlist test is green. D2/D0: `w8-planner-call-inventory` and `daily-metrics-noncron-boundary` are green. D6: `next build` lists no `/globe-test`.
- **Gate:** the window gate. Per checkpoint, one independent design-reviewer agent (its own slot, D-FP-19) runs the impeccable review on the batch's L2 screenshots before the commits. A slice with an open impeccable "fail" is fixed by a separate fix agent, not by its coder.
- **Exit:** per-slice commit.

### FP-EV: Final evidence run (FW3)
- **Scope:**
  - **Tool commit:** `collect-evidence.ts` + its test + the lead's `test:final:index` hunk.
  - **Then, on the mirror at a porcelain-clean `evidenceCommit`:**
    1. full `gate.sh` + `npx next build`;
    2. L0;
    3. L1 (FP-X with the Java ITs, FP-J, FP-J3, FP-SEC isolation, the existing security gate → BLOCKED);
    4. `test:journeys` + coverage mapper;
    5. L2 (`journeys` excluded, 5 widths + a11y);
    6. L3 (DR);
    7. L4 (PERF alone);
    8. live-PG files one at a time (inside `gate.sh`);
    9. `test:final:index` → `FINAL_PHASE_EVIDENCE_INDEX.md` (docs-only commit).
- **Index row:** id, §M37 layer / §M38 journey / §O36 row / exit item, command, **row commit**, input path set, report path, sha256, `authEnvironment`, verdict `PASS_LOCAL | PARTIAL_LOCAL | BLOCKED | DEFERRED_EXTERNAL | NOT_EXECUTED | NOT_APPLICABLE`, reason.
- **Tests (`src/test/final/scripts/collect-evidence.test.ts`):**
  - the rows cover the 15 layers, the 24 journeys and every §O36 row id (set equality);
  - every PASS row's report exists with a matching sha256;
  - a missing report → `NOT_EXECUTED`;
  - for every row, `git diff --name-only <row commit> <final HEAD>` intersects none of the row's input paths;
  - `evidenceCommit` = mirror HEAD.
- **Re-run rule (after an FP-QA fix):** a fix commit C′ gets a new mirror gate-ts (or the full gate if it touches Spring/contracts) and `next build`. Only the rows whose input path set intersects `git diff --name-only evidenceCommit C′` re-run. For a presentation file that means that route's screenshots (5 widths), a11y, vitals and TTFB rows (L4 alone). Each re-run row carries C′ as its row commit. A registry-file change (§3.2) re-runs the whole campaign.
- **Exit:** the index commit (docs and JSON digests only).

### FP-QA: Independent review (FW3)
- **Scope:** two agents that did not code.
  - **(a) Design:** the impeccable audit / critique / polish findings on the 5-width screenshots, the Emil motion review (review-animations), and the **anti-generic gate** ("why could this still look AI-generated, templated, a shadcn demo?"). A real answer is a red finding.
  - **(b) Engineering:** re-reads the evidence index against the reports, re-runs 3 randomly chosen PASS rows on the mirror, and reviews the FP-SEC findings.
- **Exit:** a findings list. Each red item goes through triage → fix → verify, then FP-EV's re-run rule applies.

### FP-O: Closure (FW3)
- **Scope:**
  - `FINAL_PHASE_CLOSURE.md` in the WAVE6_CLOSURE format: delegated decisions, exit criteria §5, gate results, window decisions, findings log, slice commits, Owner actions, remaining work, **What is NOT certified**.
  - The §M44 status table (C6); roadmap status notes for §M37/§M44 and the C1–C12 fixes.
  - The new ledger section (§6.1); the go/no-go packet = `GO_NO_GO.md` filled from the index.
  - The status line `Final Phase status: DEV_READY(F) — PASS, CLOSED (<date>)` is written only under §5's rule. Otherwise: `DEV_READY(F) — PARTIAL (<reasons, e.g. OA-1>)`.

---

## 5. Evidence and the DEV_READY(F) exit list (derived from §M37, §M38, §M44, §O36/§O37 and the design rules; not roadmap text)

| # | Exit item | PASS rule |
|---|---|---|
| E1 | Full stack composes locally | `final:stack up` → every `/health/ready` 200, relays/worker/Spring running, Core routes 200 |
| E2 | §M37 layers | every row of §5.1 has its evidence source and a `PASS_LOCAL`, or a `PARTIAL_LOCAL` / `DEFERRED_EXTERNAL` / `NOT_EXECUTED` with a ledger or brief reason |
| E3 | §M38 journeys | all 24 indexed, and every `CURRENTLY_RUNNABLE` journey has a real result from its registered entry, none `NOT_EXECUTED`. **Under the stub (OA-1 open), the frozen browser specs skip by construction → E3 = `BLOCKED (OA-1)`**. The FP-J3 copies are reported beside it as `PARTIAL_LOCAL` and never satisfy E3. |
| E4 | Cross-runtime + duplicates + failure injection | FP-X green (DB failover recorded `DEFERRED_EXTERNAL`) |
| E5 | Restore | FP-DR PASS for every DB in the topology |
| E6 | Security | boundaries + architecture tests + W13 census green; service-level cross-user isolation 0 failures; secret hygiene green; 0 open critical/high findings |
| E7 | Performance | every §O36 row in §5.2 has a measured value with a sufficient sample or its stated disposition (`PROXY`, `NOT_APPLICABLE`, `EXTERNAL`, covered-by-correctness-test); misses recorded (may be PARTIAL) |
| E8 | Design | `DESIGN.md` committed; 32 routes screenshotted at 5 widths; no horizontal scroll; impeccable + anti-generic + Emil reviews with no open fail. **If the G0-4 fallback applies (authenticated routes cannot render locally), E8 = `BLOCKED (OA-1)`.** |
| E9 | Accessibility | D-FP-9 subset green on every route (+ axe if OA-2); the `UNDETERMINED` count is reported. A finding left in frozen `src/features/**` (D-FP-8) → PARTIAL. Under the G0-4 fallback → `BLOCKED`. |
| E10 | Publish docs | env manifest test green; README / `.env.example` corrected and tracked; `globe-test` removed; `GO_NO_GO.md` complete |
| E11 | Evidence index | FP-EV index test green at `evidenceCommit` (+ re-run rows) |
| E12 | Regression | `npm test`, typecheck, lint, `npx next build`, `contracts:check`, `spring:test` (via `gate.sh`) green at `evidenceCommit` |

**DEV_READY(F) = PASS** only if E1, E3–E6 and E8–E12 pass and none is skipped. E2 and E7 may be PARTIAL with recorded reasons.

**While OA-1 is open, E3 is BLOCKED, so DEV_READY(F) = PARTIAL (reason OA-1).** The closure says so plainly, and no stub result is presented as a pass. With OA-1 done (hosted TEST project), the frozen specs run under `playwright.config.ts` in FP-EV, and E3 can PASS.

DEV_READY(F) authorizes **nothing in production**; it is the input to the Owner's go/no-go.

### 5.1 §M37 row → evidence source (fixed before FP-EV)

| Row | Layer | Evidence source | Best local verdict |
|---|---|---|---|
| 1 | Unit domain parity | per-wave parity suites in `npm test` / `spring:test` (frozen-fixture tests named in W7–W11 closures; list fixed at G0-3) | PASS_LOCAL |
| 2 | Contract tests | `contracts:check` + `packages/contracts` neutral/answer-key tests (in `gate.sh`) | PASS_LOCAL |
| 3 | Schema / event compatibility | tolerant-reader and envelope tests named in W7–W11 closures (list at G0-3) | PASS_LOCAL |
| 4 | Shadow comparison | per-wave shadow e2e (FP-X runs them) + closures' mismatch evidence | PARTIAL_LOCAL (trend over time is EXTERNAL) |
| 5 | Backfill reconciliation | per-wave reconciliation suites; "full TEST dataset" is EXTERNAL | PARTIAL_LOCAL |
| 6 | Authorization / isolation | FP-SEC cross-user (services); Core C3 gate BLOCKED (OA-1); cross-Preparation not executable (no create API) | PARTIAL_LOCAL |
| 7 | Deterministic replay | per-wave replay/projection-rebuild tests, if G0-3 finds any (e.g. read-api rebuild); no FP slice adds one | PARTIAL_LOCAL or NOT_EXECUTED with reason |
| 8 | Failure injection | FP-X (relay, backbone, read-api, notifications worker, Spring account); DB failover DEFERRED_EXTERNAL | PARTIAL_LOCAL |
| 9 | Duplicate delivery | FP-X | PASS_LOCAL |
| 10 | Queue retry / poison | FP-X | PASS_LOCAL |
| 11 | Cutover tests | dry-run rehearsal only (C7) | PARTIAL_LOCAL at best |
| 12 | Rollback / fencing | W13 dry-run tooling report (C7) | PARTIAL_LOCAL at best |
| 13 | Restore | FP-DR | PASS_LOCAL |
| 14 | Load / performance | FP-PERF (§5.2) | PARTIAL_LOCAL (INDICATIVE) |
| 15 | E2E product tests | frozen specs (OA-1) / FP-J3 copies / FP-J | BLOCKED (OA-1) or PASS_LOCAL with OA-1 |

### 5.2 §O36 row disposition (FP-PERF budgets; nothing invented)

| §O36 row | Disposition |
|---|---|
| #1 availability (28 d) | EXTERNAL (a rolling-window ratio; local up/down only in E1) |
| #2 Core interactive latency | MEASURED as **PROXY** (Core page TTFB under `next start`, 32 routes) |
| #3 Learning mutation | MEASURED (latency); availability EXTERNAL |
| 3-inv | covered by correctness test: FP-X relay-stopped injection (no lost committed state) |
| #4 Assessment submit | MEASURED if the W9 transport runs locally (G0-5), else NOT_EXECUTED with reason |
| 4-inv | covered by correctness test: FP-J duplicate submit |
| #5 Class-A read | MEASURED |
| 5-inv | NOT_EXECUTED locally (no stale-result injection exists); reason recorded |
| #6 freshness, #7 projection lag | MEASURED from read-api watermarks (INDICATIVE) |
| #8 / #8-bulk queue age | MEASURED for the notifications delivery queue only, if it exposes oldest-work age (G0-3); otherwise NOT_EXECUTED; bulk = EXTERNAL |
| #9 notification first attempt | MEASURED (mock channel) |
| #10 General Realtime recovery | NOT_APPLICABLE (General Realtime Delivery not built, `W11-OWN-5`) |
| #11 game finalize | MEASURED (Node path; Go per D-FP-11) |
| 11-inv | covered by correctness test: FP-X duplicate finalize |
| 12-A contract reliability | MEASURED with `FAKE_AI_PROVIDER` typed degradations (INDICATIVE) |
| 12-B feature availability | EXTERNAL (real provider) |
| 12-lat AI TTFT | MEASURED with `FAKE_AI_PROVIDER` (harness latency only) |
| 12-Q quality | NOT_APPLICABLE (no SLO; Phase 8 evaluation) |
| design-rule LCP / INP / CLS | MEASURED (vitals) |

---

## 6. Deferred external gates and the go/no-go checklist

### 6.1 New ledger section (letter assigned at closure, D-FP-14)

| Gate id | Requirement | Blocking for cutover / launch |
|---|---|---|
| `FP-EXT-HOSTED-CI` | the campaign (5-width journeys, FP-X, SEC, DR) on a hosted runner | YES |
| `FP-EXT-REAL-AUTH-JOURNEYS` | the 24 journeys on real Supabase Auth (frozen specs under `playwright.config.ts`), superseding stub results; deps `W5-EXT-SUPABASE-TEST-PROJECT` (OA-1, hosted), `W0-EXT-E1` | YES |
| `FP-EXT-STAGING-STACK` | whole product on staging; E1/E4 re-run there | YES |
| `FP-EXT-PERF-SLO` | §O36 rolling-window SLIs from staging / production-readonly; dep `W0-EXT-RED-BASELINE` | YES (b); RED baseline for (a) |
| `FP-EXT-PROVIDER-DR` | provider backups + scratch restore of every production DB meeting §O37 (≤ 5 min critical RPO needs PITR or equivalent, OA-8); deps `W0-EXT-G6-*` + per-wave RESTORE rows | YES |
| `FP-EXT-SECURITY-REVIEW` | external review of the deployed surface (OAuth redirects, cron secret, route handlers, storage bucket policy) | YES with real users |
| `FP-EXT-LEGAL` | OA-5 texts published and linked; KVKK request path (§M40 export/deletion) | YES with real users |
| `FP-EXT-DNS-TLS` | domain, DNS, TLS, Supabase site URL + redirect allowlist, OAuth callbacks | YES |
| `FP-EXT-REAL-DEVICE-A11Y` | real phone + screen reader on the 32 routes, including map tiles (MapTiler blocked locally) | NO (recorded) |

Every row: `localStatus` from the index, `externalStatus OPEN_EXTERNAL_INFRA_REQUIRED`, `status DEFERRED`, required secret **names** only (from the env manifest), evidence list, independent re-audit step.

### 6.2 Go/no-go checklist (`docs/release/GO_NO_GO.md`; every row = evidence link, OA id or ledger id)

**GO requires all of:**
1. DEV_READY(F) PASS (§5; needs OA-1) and FP-QA closed with independent sign-off.
2. OA-4 launch shape chosen. For shape (b), per context:
   - every dependent ledger gate `CERTIFIED`;
   - the §M34 procedure gates (L1982–1997) met;
   - the fence independently verified (§M35);
   - rollback tested (§M36);
   - reconciliation clean (§M33);
   - §M8.1 "no cutover with a non-certified dependent gate".
3. For both shapes: `FP-EXT-STAGING-STACK`, `FP-EXT-PROVIDER-DR`, `FP-EXT-DNS-TLS`, `FP-EXT-HOSTED-CI`, `FP-EXT-REAL-AUTH-JOURNEYS`, `W0-EXT-G6-BACKUP/RESTORE` and `W0-EXT-RED-BASELINE` CERTIFIED; OA-6, OA-7, OA-9 and OA-11 done.
4. Real users: `FP-EXT-LEGAL` and `FP-EXT-SECURITY-REVIEW` CERTIFIED; OA-5 and OA-12 done; the §M40 deletion and export journeys PASS against real auth.
5. The §O38 error-budget policy configured per capability in the chosen observability backend; the migration critical signals wired.
6. The `vercel.json` cron decision recorded: the nightly cron stays as is in shape (a), and is reduced to a dispatcher trigger only after §M31 / §M27.

**NO-GO triggers (any one):**
- a dependent gate not CERTIFIED;
- `migration.isolation.failures` > 0 or `migration.delete_resurrection.violations` > 0 (§M38 critical);
- any §O34 / §O36 `-inv` correctness-invariant violation;
- an open critical/high security finding;
- terms/privacy referenced but unpublished;
- `globe-test` or any diagnostic route present;
- a production secret in the repo;
- restore not validated within the §O37 cadence.

The packet states plainly: "local evidence is not external evidence; AI agents may sequence the §7 runbook but cannot approve spend, enter secrets, certify a gate or approve a cutover (ledger §8)."

---

## 7. Window decisions (tech lead, recorded during execution)

*(Gate 0 results G0-0…G0-10, the D-FP-5 direction, OA outcomes, gate results, measured lane times and the triage chains are recorded here.)*

### 7.0 Execution decisions (lead, 2026-12-15)

- **Gate 0 & prerequisites:** `D-FP-20` satisfied after `W12-O` (`c090e69dc13fccad71f2b0639c4a43f09a9db08a`) and `W13-O` (`47f6ce4ce2b4f4e9d3f8b6e00818f674c75b630a`, `DEV_READY(13)` `PARTIAL, CLOSED`). `C:/Projects/_tools/kpss/gate-ts.sh` created (`G0-8`, `D-FP-13`). Go (`realtime-game`) remains deferred (`D-FP-11` / `W12-O`).
- **Lead-authorized cross-slice adjustments:**
  - `FP-auth-issuer.patch`: `packages/service-core/src/auth-verifier.ts` + `auth-verifier.test.ts` add optional `JWT_EXPECTED_ISSUER` env fallback when `config.expectedIssuer` is omitted, enabling composed containers (`host.docker.internal:43101`) to verify stub JWTs (`iss: http://127.0.0.1:43101/auth/v1`) without tripping `W6-E`'s `SUPABASE*` env fence in `content-api`.
  - `FP-A2` census registration (`D-FP-17`): `scripts/w13/auth-census.baseline.json` registers `scripts/final/identity-stub.ts` (`LIT_SERVICE_ROLE`, count `7`, `m27Row: R-04`, `class: FIXTURE`) and `src/test/w13-auth-census.test.ts` updates its pinned `LIT_SERVICE_ROLE` count (`5 -> 6`) in the `FP-A2` commit.
  - `FP-D0` token contrast & canonical doc (`D-FP-5`): duplicate root `DESIGN.md` removed; `docs/design/DESIGN.md` + `src/app/globals.css` darken light `--input` (`#8c95a3 -> #7f8896`, >= 3:1 contrast on `#f7f8fa`), and `tokens-contract.test.ts` reads `docs/design/{DESIGN,tokens}.md` directly.
  - `FP-P` force-add (`D-FP-16`): `.env.example` expanded cleanly with non-secret local placeholders and force-added (`git add -f .env.example`).
  - `FP-X` / `FP-EV` / `FP-DR`: `scripts/final/collect-evidence.ts` aligns `failure-injection.test.ts` -> `fp-jx-cross-runtime.test.ts` and classifies design/a11y `E8`/`E9` under `NO_AUTH_REQUIRED`; `scripts/final/dr-drill.ts` adds Docker `postgres:17-alpine` CLI fallback when Windows host lacks `pg_dump`/`psql`.

### Critic review record (rev 2, 2026-11-20; every item verified against `5781e903` and the W12/W13 drafts)

**Accepted and fixed:**

| Item | Fix in rev 2 |
|---|---|
| 1 | D-FP-1 rewritten: E3 is BLOCKED until OA-1 (hosted); FP-J3 stub copies; OA-1 says that a CLI install does not help; §0 "read this first"; §5 PARTIAL rule |
| 2 | Core DB added (D-FP-21, FP-A2 shim + bootstrap + seed); G0-4(b) no longer uses `migrate-test-db.ts` |
| 3 | FP-A split into A1/A2/A3; backbone DB, relays, notifications worker and long-running Spring are owned by A1 |
| 4, 22 | D-FP-17 binding env-name rule (D-W12-13 precedent); G0-7 "enforce"; census baseline holder in §3.2 |
| 5 | D-FP-18: script tests moved to `src/test/final/scripts/`; stack tests skip-guarded with a REQUIRED mode |
| 7 | NOTIFICATION-DELIVERY scoped to a partial probe; the journey stays FUTURE ("Read Status" has no route) |
| 8 | §0 surface census across all of `src/**`; G0-4(a) wider grep; storage owned by A2 |
| 9 | §0 corrected (untracked, 4 names locally); D-FP-16 force-add by the lead; manifest test (5) |
| 10, 30 | exact file lists; a11y moved to A3 only; D-FP-8 owner (D3 + lead-opened D3F); `providers.tsx` → D0; reviewers counted (D-FP-19) |
| 11 | `gate.sh` named; `gate-ts.sh` created by the lead at G0-8; `next build` added; 54371 named in §3.4a(4) |
| 12 | stack-dependent slices moved to FW2; the intra-FW1 seam is lead-run lanes |
| 13 | D-FP-2 journeys testDir and globalSetup stated; D-slice test (4) replaced; E8/E9 BLOCKED under the fallback |
| 14 | §5.2 disposition per §O36 row; #2 labelled PROXY |
| 15 | §5.1 row → evidence table; row 8 injections extended; DB failover DEFERRED_EXTERNAL; cross-Preparation PARTIAL |
| 16 | fence call-site check + server-expression freeze; pins named |
| 17, 31 | §0 notes the drafts; G0-2 adds W12-O; `package.json` after W13-H (§3.2) |
| 18, 38 | manifest re-baselined at the FW3 base; detected forms widened; `packages/**`, yml and Go covered; boundaries coupling noted |
| 19, 32 | 2 coding windows + tail = 4×, same counting as WAVE12/13 |
| 20 | D6 grep limited to import/route references |
| 21 | contrast `UNDETERMINED` rule; MapTiler blocked and recorded |
| 23, 24 | no agent opens `package.json`; lead registration commits per window with only that window's scripts; `test:final:index` in FP-EV's tool commit |
| 25 | G0-0 records D-XW-4 |
| 26 | D-FP-20 commit bar (after W12-O and W13-O + final gates + QA) |
| 27 | FW1 anchored to the later of SW10 / W13 R1 coders done; the conflict is a G0-0 input |
| 28, 29, 36 | §3.4b lane schedule (one stack, PERF alone, lead-run batched browser lanes, agents never build); per-lane estimates; FP-EV re-run rule |
| 33 | pre-window authoring for D0/A1/A2 in free slots; D1–D4 code against D0's working tree |
| 34 | G0-1 split into coding vs commit preconditions |
| 35 | D-FP-19 single cap rule; rider exemption only via D-XW-5 |
| 37 | D-FP-13 counts the stack's Spring build and the Java ITs against the Maven cap |
| 39 | G0-10 + soft edge in §3.3 |

**Accepted with a correction:**

| Item | Correction |
|---|---|
| 2 | the Core migration count at `5781e903` is **55** `.sql` files, not 56 |
| 6 | applied as a pre-classification (G0-5) plus **pins** that document each gap. PREP-HISTORICAL-READ stays a candidate (migrated-baseline GET), decided at G0-5, rather than pre-declared FUTURE. |
| 27 | the "3 free SW10 slots without Go" exist only if G0-0 resolves the SW10 vs W13 R1 conflict so that both do not start at once. The pre-window uses only slots that stay free after that resolution. |
| 31 | `CJ-GAME-SESSION` is already `CURRENTLY_RUNNABLE` (Node path, registry L381–389), so FP-JR does **not** re-classify it to `DEFERRED_WITH_CONTRACT`. Go's deferral is a §M44/closure status (D-FP-11); only the notes string follows W12-O. |

**Rejected:** none. Two critic sub-claims were replaced rather than adopted:
- G0-7's earlier fallback "FP-A takes the governance hunk" is removed, not kept as a fallback, because it collides with W13-A and W12-O (item 22).
- FP-J1's suspension assertion "Core and each service reject the principal" is not written, because it would be red by construction (item 6).
