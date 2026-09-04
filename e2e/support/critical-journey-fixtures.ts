/**
 * @fileoverview W0-X3 FINAL G3 EXECUTION-PREREQUISITE CLOSURE.
 *
 * Deterministic, isolated, RUN-SCOPED TEST fixture lifecycle for the 14
 * CURRENTLY_RUNNABLE critical-journey Playwright specs. Provisions the state the
 * four previously-opportunistic journeys need so NONE of them may `test.skip`
 * merely because expected fixture state is missing:
 *
 *   - CJ-ACCOUNT-DELETION      -> a FRESH disposable Supabase TEST auth user per run
 *   - CJ-LEARN-SR-REVIEW       -> one run-owned DUE sr_items row for the E2E learner
 *   - CJ-PLAN-DAILY-PROGRAM    -> one run-owned tasks row for the E2E learner "today"
 *   - CJ-CONTENT-PRACTICE-QUESTION -> a pinned lesson slug guaranteed to carry an
 *                                    interactive learner-safe practice question
 *
 * TEST ENVIRONMENT ONLY. Every DB / Auth touch is guarded by
 * {@link assertIsolatedTestEnv} (KPSS_TEST_ENV + the production deny-list). No
 * production URL / service-role / DATABASE_URL fallback. Fail closed.
 *
 * This file is TEST-only support code — it is never imported by production code
 * (enforced by the runtime-boundary checker's `e2e/**` exclusion).
 */

import { readFileSync } from "node:fs";
import path from "node:path";
import { randomBytes } from "node:crypto";
import {
  resolveTestEnvironmentFromEnv,
  type TestEnvironment,
} from "../../src/db/__tests__/test-env";

// ===========================================================================
// Run-scoped identity + isolated-TEST guard
// ===========================================================================

/** `x3-e2e-<timestamp>-<random>` — unique per browser run, attributes every row. */
export function deriveRunId(now: number = Date.now()): string {
  const stamp = new Date(now).toISOString().replace(/[-:.TZ]/g, "").slice(0, 14);
  return `x3-e2e-${stamp}-${randomBytes(4).toString("hex")}`;
}

/**
 * Fail-closed isolated-TEST guard for the fixture lifecycle.
 *
 * Reuses {@link resolveTestEnvironmentFromEnv} (KPSS_TEST_ENV marker + the
 * `KNOWN_PRODUCTION_PROJECT_REFS` deny-list + the 4 TEST_* vars). The dynamic
 * "same project as NEXT_PUBLIC_SUPABASE_URL" arm is deliberately NOT applied
 * here: the Wave-0 browser gate points the app AT the TEST project, so
 * `NEXT_PUBLIC_SUPABASE_URL === TEST_SUPABASE_URL` is expected and correct. The
 * static production deny-list is the real protection and still fires.
 */
export function assertIsolatedTestEnv(
  rawEnv: Record<string, string | undefined> = process.env,
): TestEnvironment {
  if (rawEnv.KPSS_TEST_ENV !== "true") {
    throw new Error(
      "[cj-fixtures] KPSS_TEST_ENV=true is required — the critical-journey fixture lifecycle " +
        "only runs against the isolated TEST project (fail-closed).",
    );
  }
  // Strip NEXT_PUBLIC_SUPABASE_URL so the pure resolver applies only the static
  // production deny-list, not the "same as production URL" dynamic check.
  const resolved = resolveTestEnvironmentFromEnv({
    ...rawEnv,
    NEXT_PUBLIC_SUPABASE_URL: undefined,
  });
  // Independent belt: the resolved DB URL must not be a production one either.
  const prodDbUrl = rawEnv.PROD_DATABASE_URL;
  if (prodDbUrl && resolved.databaseUrl.trim() === prodDbUrl.trim()) {
    throw new Error("[cj-fixtures] TEST_DATABASE_URL equals PROD_DATABASE_URL — aborted (fail-closed).");
  }
  return resolved;
}

// ===========================================================================
// Contract (machine-readable, run-scoped, consumed by Playwright)
// ===========================================================================

export interface DisposableAccountFixture {
  readonly email: string;
  /** TEST-only password. Lives ONLY in the gitignored contract file; deleted at teardown; never logged. */
  readonly password: string;
  readonly userId: string;
  readonly createdByThisRun: true;
}

export interface SrFixture {
  readonly itemId: string;
  readonly topicId: string;
  readonly refType: "konu";
  /** ISO date (YYYY-MM-DD), <= effective today, so the item is DUE. */
  readonly nextReviewDate: string;
  readonly createdByThisRun: boolean;
}

export interface PlannerFixture {
  readonly taskId: string;
  readonly programDayId: string;
  /** Unique run-scoped task title so the spec can target exactly this task. */
  readonly marker: string;
  /** ISO date (YYYY-MM-DD) — effective "today". */
  readonly date: string;
  readonly initialStatus: "bekliyor";
  readonly programDayCreatedByThisRun: boolean;
}

export interface PracticeFixture {
  readonly subjectSlug: string;
  readonly topicSlug: string;
  /** `/notlar/<subjectSlug>/<topicSlug>` — the exact deterministic lesson URL. */
  readonly url: string;
  /** A question prompt guaranteed to be present in that lesson. */
  readonly samplePrompt: string;
}

/**
 * X3-R2 HIGH-1 — controlled sentinels for the data-export ownership proof.
 * Both are `wrong_answers` rows (the export carries `wrongAnswers[].correctReasoning`
 * verbatim + `userId`). USER A = the shared E2E learner; USER B = a dedicated
 * foreign TEST learner created only for this run.
 */
export interface ExportOwnershipFixture {
  /** USER-A-owned row: its unique marker MUST appear in the authenticated learner's export. */
  readonly ownerSentinel: { readonly marker: string; readonly wrongAnswerId: string };
  /** USER-B-owned row: its marker AND the foreign user id MUST be ABSENT from USER A's export. */
  readonly foreignSentinel: {
    readonly userId: string;
    readonly email: string;
    readonly marker: string;
    readonly wrongAnswerId: string;
  };
}

export interface RunScopedFixtureContract {
  readonly runId: string;
  readonly provisionedAt: string;
  readonly e2eLearnerId: string;
  readonly disposableAccount: DisposableAccountFixture;
  readonly sr: SrFixture;
  readonly planner: PlannerFixture;
  readonly practice: PracticeFixture;
  readonly exportOwnership: ExportOwnershipFixture;
}

// ===========================================================================
// X3-R2 HIGH-1 — data-export ownership assertion (factored out + unit-tested)
// ===========================================================================

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * X3-R3 HIGH-1 — `UserId` -> `userid`, `OWNER_ID` -> `ownerid`, `owner-id` ->
 * `ownerid`. Lowercase + strip separators (`_ - space`).
 */
export function normalizeOwnerKey(key: string): string {
  return key.toLowerCase().replace(/[_\-\s]+/g, "");
}

/**
 * X3-R3 HIGH-1 — an ownership key iff its NORMALIZED form EXACTLY equals a
 * canonical ownership form. Case-insensitive + normalization-based, never a
 * substring/allowlist match: `userId` / `UserId` / `USER_ID` / `userID` /
 * `Owner_ID` all qualify; `userAgent` (`useragent`), `ownerName` (`ownername`),
 * `topicId` (`topicid`), `candidateId`, `identityProvider` do NOT.
 */
export function isOwnerKey(key: string): boolean {
  const n = normalizeOwnerKey(key);
  return n === "userid" || n === "ownerid" || n === "owneruserid";
}

/**
 * Recursively collects every ownership-key UUID value from an arbitrary JSON
 * value. Ownership keys are matched case-insensitively via {@link isOwnerKey};
 * non-UUID values under an ownership key are ignored.
 */
export function collectOwnerIds(value: unknown, acc: string[] = []): string[] {
  if (Array.isArray(value)) {
    for (const v of value) collectOwnerIds(v, acc);
  } else if (value && typeof value === "object") {
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (isOwnerKey(k) && typeof v === "string" && UUID_RE.test(v)) {
        acc.push(v.toLowerCase());
      } else {
        collectOwnerIds(v, acc);
      }
    }
  }
  return acc;
}

export interface ExportOwnershipCheck {
  /** The authenticated learner's user id — EVERY owner id in the export must equal this. */
  readonly ownerUserId: string;
  /** Unique marker in a USER-A-owned exported row — MUST be present. */
  readonly ownerSentinel: string;
  /** Unique marker in a USER-B-owned row — MUST be absent. */
  readonly foreignSentinel: string;
  /** USER-B's user id — MUST be absent anywhere in the export. */
  readonly foreignUserId: string;
}

/**
 * Asserts a learner data export belongs ONLY to `ownerUserId` and carries no
 * controlled foreign-user sentinel. Throws (with a specific reason) on ANY
 * violation; returns silently on success. Rejects:
 *   - the USER-A owner sentinel missing        (no proof it is USER A's own data)
 *   - the USER-B sentinel present              (foreign data leaked)
 *   - the USER-B user id present anywhere      (foreign owner leaked)
 *   - zero owner-id markers                    (ownership evidence is required)
 *   - any owner id != USER A                   (foreign owner leaked)
 */
export function assertExportOwnership(exportJson: unknown, check: ExportOwnershipCheck): void {
  const text = JSON.stringify(exportJson ?? null);

  if (!text.includes(check.ownerSentinel)) {
    throw new Error(
      `[export-ownership] USER-A owner sentinel "${check.ownerSentinel}" is ABSENT — ` +
        "the export does not provably contain the authenticated learner's own data.",
    );
  }
  if (text.includes(check.foreignSentinel)) {
    throw new Error(
      `[export-ownership] controlled FOREIGN sentinel "${check.foreignSentinel}" LEAKED into the export.`,
    );
  }
  const foreignId = check.foreignUserId.toLowerCase();
  if (text.toLowerCase().includes(foreignId)) {
    throw new Error(`[export-ownership] FOREIGN user id ${check.foreignUserId} appears in the export.`);
  }

  const ownerIds = collectOwnerIds(exportJson);
  if (ownerIds.length === 0) {
    throw new Error(
      "[export-ownership] the export contains ZERO owner/user id markers — this format carries ownership " +
        "information (programDays / dailyMetrics userId) so zero markers cannot prove ownership.",
    );
  }
  const owner = check.ownerUserId.toLowerCase();
  const foreignOwners = [...new Set(ownerIds.filter((id) => id !== owner))];
  if (foreignOwners.length > 0) {
    throw new Error(
      `[export-ownership] ${foreignOwners.length} owner id(s) in the export are NOT the authenticated learner: ` +
        foreignOwners.join(", "),
    );
  }
}

/** The gitignored file Playwright's globalSetup writes and the specs read. */
export const FIXTURE_CONTRACT_PATH = path.join("test-results", "critical-journey-fixtures.json");

/**
 * Contract with every credential redacted — safe to log or embed in Playwright
 * project metadata. Used by the "no secret in safe metadata" assertion.
 */
export function toSafeMetadata(contract: RunScopedFixtureContract): Record<string, unknown> {
  return {
    runId: contract.runId,
    provisionedAt: contract.provisionedAt,
    e2eLearnerId: contract.e2eLearnerId,
    disposableAccount: {
      email: contract.disposableAccount.email,
      userId: contract.disposableAccount.userId,
      createdByThisRun: contract.disposableAccount.createdByThisRun,
      password: "[stored only in gitignored contract file]",
    },
    sr: contract.sr,
    planner: contract.planner,
    practice: contract.practice,
    exportOwnership: {
      ownerSentinel: contract.exportOwnership.ownerSentinel,
      foreignSentinel: {
        userId: contract.exportOwnership.foreignSentinel.userId,
        email: contract.exportOwnership.foreignSentinel.email,
        marker: contract.exportOwnership.foreignSentinel.marker,
        wrongAnswerId: contract.exportOwnership.foreignSentinel.wrongAnswerId,
      },
    },
  };
}

const SECRET_PATTERNS: Array<[string, RegExp]> = [
  ["postgres connection string", /postgres(?:ql)?:\/\//i],
  ["JWT / service-role token", /eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\./],
  ["service_role literal", /service_role/i],
  ["bearer token", /bearer\s+[A-Za-z0-9._-]{20,}/i],
  ["refresh token field", /"?refresh_?token"?\s*[:=]/i],
  ["supabase service role env", /SUPABASE_SERVICE_ROLE/],
];

/**
 * Throws if a serialized object contains a connection string, token, or
 * service-role material. Run against {@link toSafeMetadata} output.
 */
export function assertNoSecretsInMetadata(metadata: unknown): void {
  const text = JSON.stringify(metadata);
  for (const [label, pattern] of SECRET_PATTERNS) {
    if (pattern.test(text)) {
      throw new Error(`[cj-fixtures] safe metadata leaked a ${label}`);
    }
  }
}

// ===========================================================================
// Provisioning ports — real impl over postgres + Supabase; mocked in unit tests
// ===========================================================================

export interface FixtureProvisioningPorts {
  /** Effective "today" (app_today()) as YYYY-MM-DD. */
  today(): Promise<string>;
  resolveLearnerIdByEmail(email: string): Promise<string | null>;

  createDisposableAuthUser(email: string, password: string): Promise<string>;
  deleteAuthUser(userId: string): Promise<void>;
  authUserExists(userId: string): Promise<boolean>;

  /** A topic the learner has NO active `konu` sr_item for (so an INSERT won't hit the uniqueness index). */
  pickFreeSrTopic(learnerId: string): Promise<string | null>;
  insertDueSrItem(input: {
    learnerId: string;
    topicId: string;
    nextReviewDate: string;
  }): Promise<string>;
  srItemExists(learnerId: string, itemId: string): Promise<boolean>;
  deleteSrItem(learnerId: string, itemId: string): Promise<void>;

  ensureTodayProgramDay(learnerId: string, date: string): Promise<{ id: string; created: boolean }>;
  nextTaskSortOrder(learnerId: string, programDayId: string): Promise<number>;
  insertPlannerTask(input: {
    learnerId: string;
    programDayId: string;
    title: string;
    sortOrder: number;
  }): Promise<string>;
  deletePlannerTask(learnerId: string, taskId: string): Promise<void>;
  deleteProgramDayIfOwnedAndEmpty(learnerId: string, programDayId: string): Promise<void>;

  // X3-R2 HIGH-1 — data-export ownership sentinels (wrong_answers rows)
  /** A real (topicId, subjectId) pair for a `wrong_answers` INSERT. */
  pickTopicWithSubject(): Promise<{ topicId: string; subjectId: string } | null>;
  insertWrongAnswerSentinel(input: {
    ownerId: string;
    topicId: string;
    subjectId: string;
    marker: string;
  }): Promise<string>;
  wrongAnswerExists(ownerId: string, wrongAnswerId: string): Promise<boolean>;
  deleteWrongAnswer(ownerId: string, wrongAnswerId: string): Promise<void>;
  /**
   * Deletes the `sr_items` row `trg_wa_create_sr` auto-creates for a
   * `wrong_answers` sentinel. MUST run before {@link deleteWrongAnswer} — the
   * composite FK `sr_items_wrong_answer_id_user_id_fk` has no cascade. Bounded to
   * the exact `(ownerId, wrongAnswerId)` pair; idempotent (0 rows = no-op).
   */
  deleteSrItemsForWrongAnswer(ownerId: string, wrongAnswerId: string): Promise<void>;
}

// ===========================================================================
// Fixture D — deterministic practice-question lesson (content-resolved, no DB)
// ===========================================================================

/**
 * A lesson pinned as the deterministic practice-question fixture. It renders the
 * cog01 rich experience whose `MiniQuestion` components expose a prompt +
 * option buttons + learner-safe feedback and NEVER render the answer key.
 */
const PINNED_PRACTICE_LESSON = {
  subjectSlug: "cografya",
  topicSlug: "COG-01-turkiyenin-cografi-konumu",
} as const;

/**
 * Resolves (does not seed) the deterministic practice-question lesson. Fails
 * closed if the pinned lesson's markdown route source or its interactive
 * question content has drifted away — so a silent content change can never
 * turn CJ-CONTENT-PRACTICE-QUESTION back into an opportunistic skip.
 */
export function resolvePracticeQuestionLesson(repoRoot: string = process.cwd()): PracticeFixture {
  const { subjectSlug, topicSlug } = PINNED_PRACTICE_LESSON;

  const markdownPath = path.join(repoRoot, "docs", "content", subjectSlug, `${topicSlug}.md`);
  try {
    const md = readFileSync(markdownPath, "utf8");
    if (md.trim().length < 100) {
      throw new Error(`pinned lesson markdown ${markdownPath} is unexpectedly small`);
    }
  } catch (err) {
    throw new Error(
      `[cj-fixtures] practice-question fixture: pinned lesson route source missing (${markdownPath}). ` +
        `Repin PINNED_PRACTICE_LESSON to a current lesson that carries an interactive question. (${
          err instanceof Error ? err.message : String(err)
        })`,
    );
  }

  const contentPath = path.join(
    repoRoot,
    "src",
    "features",
    "cog01",
    "_content",
    "cog-01-turkiyenin-cografi-konumu.ts",
  );
  let samplePrompt: string;
  try {
    const src = readFileSync(contentPath, "utf8");
    const hasQuestion = /prompt:\s*"/.test(src) && /options:\s*\[/.test(src) && /correctIndex:\s*\d/.test(src);
    if (!hasQuestion) {
      throw new Error("no MiniQuestion (prompt/options/correctIndex) found in the pinned lesson content");
    }
    samplePrompt = /prompt:\s*"([^"]{8,})"/.exec(src)?.[1] ?? "";
    if (!samplePrompt) throw new Error("could not extract a sample question prompt");
  } catch (err) {
    throw new Error(
      `[cj-fixtures] practice-question fixture: pinned lesson no longer contains an interactive ` +
        `learner-safe question (${contentPath}). ${err instanceof Error ? err.message : String(err)}`,
    );
  }

  return {
    subjectSlug,
    topicSlug,
    url: `/notlar/${subjectSlug}/${topicSlug}`,
    samplePrompt,
  };
}

// ===========================================================================
// Provisioning + teardown orchestration
// ===========================================================================

/** Policy-compliant random TEST-only password (>= 16, upper/lower/digit/symbol). Never logged. */
export function randomDisposablePassword(): string {
  return `Aa1!${randomBytes(12).toString("base64url")}`;
}

export interface ProvisionInput {
  readonly runId: string;
  readonly e2eEmail: string;
  readonly repoRoot?: string;
  readonly now?: () => string;
}

export async function provisionCriticalJourneyFixtures(
  ports: FixtureProvisioningPorts,
  input: ProvisionInput,
): Promise<RunScopedFixtureContract> {
  const { runId, e2eEmail } = input;
  const nowIso = input.now ?? (() => new Date().toISOString());

  const e2eLearnerId = await ports.resolveLearnerIdByEmail(e2eEmail);
  if (!e2eLearnerId) {
    throw new Error(
      `[cj-fixtures] could not resolve the E2E learner id for ${e2eEmail} in the TEST project — ` +
        "the shared E2E learner must be pre-seeded.",
    );
  }

  const today = await ports.today();

  // --- Fixture A: fresh disposable deletion user (NEVER the shared E2E account) ---
  const disposableEmail = `${runId}-del@kpss-os.test`;
  if (disposableEmail === e2eEmail) {
    throw new Error("[cj-fixtures] disposable account email collided with the shared E2E learner — aborted.");
  }
  const disposablePassword = randomDisposablePassword();
  let disposableUserId: string;
  try {
    disposableUserId = await ports.createDisposableAuthUser(disposableEmail, disposablePassword);
  } catch (err) {
    throw new Error(
      `[cj-fixtures] FIXTURE A (disposable deletion user) could not be provisioned: ${
        err instanceof Error ? err.message : String(err)
      }`,
    );
  }
  if (disposableUserId === e2eLearnerId) {
    // Paranoia: undo and abort rather than risk the shared learner.
    await ports.deleteAuthUser(disposableUserId).catch(() => {});
    throw new Error("[cj-fixtures] disposable user id equals the shared E2E learner id — aborted.");
  }

  // --- Fixture B: one run-owned DUE sr_items row for the E2E learner ---
  let sr: SrFixture;
  try {
    const freeTopicId = await ports.pickFreeSrTopic(e2eLearnerId);
    if (!freeTopicId) {
      throw new Error("no topic without an existing active `konu` SR item is available for the E2E learner");
    }
    // effective yesterday -> unambiguously due today
    const nextReviewDate = shiftIsoDate(today, -1);
    const itemId = await ports.insertDueSrItem({ learnerId: e2eLearnerId, topicId: freeTopicId, nextReviewDate });
    sr = { itemId, topicId: freeTopicId, refType: "konu", nextReviewDate, createdByThisRun: true };
  } catch (err) {
    await rollback(ports, { disposableUserId });
    throw new Error(
      `[cj-fixtures] FIXTURE B (due SR item) could not be provisioned: ${
        err instanceof Error ? err.message : String(err)
      }`,
    );
  }

  // --- Fixture C: one run-owned Planner task for the E2E learner "today" ---
  let planner: PlannerFixture;
  try {
    const day = await ports.ensureTodayProgramDay(e2eLearnerId, today);
    const marker = `X3 run-owned görev ${runId}`;
    const sortOrder = await ports.nextTaskSortOrder(e2eLearnerId, day.id);
    const taskId = await ports.insertPlannerTask({
      learnerId: e2eLearnerId,
      programDayId: day.id,
      title: marker,
      sortOrder,
    });
    planner = {
      taskId,
      programDayId: day.id,
      marker,
      date: today,
      initialStatus: "bekliyor",
      programDayCreatedByThisRun: day.created,
    };
  } catch (err) {
    await rollback(ports, { disposableUserId, sr: { learnerId: e2eLearnerId, itemId: sr.itemId } });
    throw new Error(
      `[cj-fixtures] FIXTURE C (Planner task) could not be provisioned: ${
        err instanceof Error ? err.message : String(err)
      }`,
    );
  }

  const plannerRollback = {
    learnerId: e2eLearnerId,
    taskId: planner.taskId,
    programDayId: planner.programDayId,
    programDayCreatedByThisRun: planner.programDayCreatedByThisRun,
  };

  // --- Fixture D: deterministic practice-question lesson (resolve, fail-closed) ---
  let practice: PracticeFixture;
  try {
    practice = resolvePracticeQuestionLesson(input.repoRoot);
  } catch (err) {
    await rollback(ports, {
      disposableUserId,
      sr: { learnerId: e2eLearnerId, itemId: sr.itemId },
      planner: plannerRollback,
    });
    throw err instanceof Error ? err : new Error(String(err));
  }

  // --- Fixture E: data-export ownership sentinels (X3-R2 HIGH-1) ---
  let exportOwnership: ExportOwnershipFixture;
  let foreignUserId: string | undefined;
  let ownerWaId: string | undefined;
  let foreignWaId: string | undefined;
  try {
    const ts = await ports.pickTopicWithSubject();
    if (!ts) throw new Error("no (topic, subject) pair available in the catalog");

    const ownerMarker = `x3-export-owner-${runId}`;
    ownerWaId = await ports.insertWrongAnswerSentinel({
      ownerId: e2eLearnerId,
      topicId: ts.topicId,
      subjectId: ts.subjectId,
      marker: ownerMarker,
    });

    const foreignEmail = `${runId}-fw@kpss-os.test`;
    if (foreignEmail === e2eEmail) throw new Error("foreign sentinel email collided with the shared E2E learner");
    foreignUserId = await ports.createDisposableAuthUser(foreignEmail, randomDisposablePassword());
    if (foreignUserId === e2eLearnerId || foreignUserId === disposableUserId) {
      throw new Error("foreign sentinel user id collided with an existing run identity");
    }

    const foreignMarker = `x3-export-foreign-${runId}`;
    foreignWaId = await ports.insertWrongAnswerSentinel({
      ownerId: foreignUserId,
      topicId: ts.topicId,
      subjectId: ts.subjectId,
      marker: foreignMarker,
    });

    exportOwnership = {
      ownerSentinel: { marker: ownerMarker, wrongAnswerId: ownerWaId },
      foreignSentinel: {
        userId: foreignUserId,
        email: foreignEmail,
        marker: foreignMarker,
        wrongAnswerId: foreignWaId,
      },
    };
  } catch (err) {
    await rollback(ports, {
      disposableUserId,
      sr: { learnerId: e2eLearnerId, itemId: sr.itemId },
      planner: plannerRollback,
      exportOwnership: {
        e2eLearnerId,
        ownerWrongAnswerId: ownerWaId,
        foreignUserId,
        foreignWrongAnswerId: foreignWaId,
      },
    });
    throw new Error(
      `[cj-fixtures] FIXTURE E (data-export ownership sentinels) could not be provisioned: ${
        err instanceof Error ? err.message : String(err)
      }`,
    );
  }

  return {
    runId,
    provisionedAt: nowIso(),
    e2eLearnerId,
    disposableAccount: {
      email: disposableEmail,
      password: disposablePassword,
      userId: disposableUserId,
      createdByThisRun: true,
    },
    sr,
    planner,
    practice,
    exportOwnership,
  };
}

/**
 * MF-1: provision the fixtures, then persist the contract via `persist`. If the
 * PERSIST step fails, `globalTeardown` will have no contract file to discover —
 * so the just-provisioned state is rolled back HERE (exact-ID), and the original
 * persist failure is rethrown (with any cleanup problem appended as context).
 */
export async function provisionAndPersistFixtureContract(
  ports: FixtureProvisioningPorts,
  input: ProvisionInput,
  persist: (contract: RunScopedFixtureContract) => Promise<void>,
): Promise<RunScopedFixtureContract> {
  const contract = await provisionCriticalJourneyFixtures(ports, input);
  try {
    await persist(contract);
  } catch (persistErr) {
    const cleanupErrors = await teardownCriticalJourneyFixtures(ports, contract).catch((e) => [
      `cleanup threw: ${e instanceof Error ? e.message : String(e)}`,
    ]);
    const base = persistErr instanceof Error ? persistErr : new Error(String(persistErr));
    base.message =
      `[cj-fixtures] contract persist failed after full provisioning: ${base.message}` +
      (cleanupErrors.length > 0
        ? ` | post-write-failure cleanup INCOMPLETE: ${cleanupErrors.join("; ")}`
        : " | provisioned state rolled back");
    throw base;
  }
  return contract;
}

async function rollback(
  ports: FixtureProvisioningPorts,
  what: {
    disposableUserId?: string;
    sr?: { learnerId: string; itemId: string };
    planner?: {
      learnerId: string;
      taskId: string;
      programDayId?: string;
      /** true only when THIS run created the program_days row (never delete a pre-existing one). */
      programDayCreatedByThisRun?: boolean;
    };
    exportOwnership?: {
      e2eLearnerId: string;
      ownerWrongAnswerId?: string;
      foreignUserId?: string;
      foreignWrongAnswerId?: string;
    };
  },
): Promise<void> {
  if (what.exportOwnership) {
    const e = what.exportOwnership;
    if (e.foreignWrongAnswerId && e.foreignUserId) {
      // trigger-created SR row first — the wrong_answers FK has no cascade.
      await ports.deleteSrItemsForWrongAnswer(e.foreignUserId, e.foreignWrongAnswerId).catch(() => {});
      await ports.deleteWrongAnswer(e.foreignUserId, e.foreignWrongAnswerId).catch(() => {});
    }
    if (e.foreignUserId) {
      await ports.deleteAuthUser(e.foreignUserId).catch(() => {});
    }
    if (e.ownerWrongAnswerId) {
      await ports.deleteSrItemsForWrongAnswer(e.e2eLearnerId, e.ownerWrongAnswerId).catch(() => {});
      await ports.deleteWrongAnswer(e.e2eLearnerId, e.ownerWrongAnswerId).catch(() => {});
    }
  }
  if (what.planner) {
    await ports.deletePlannerTask(what.planner.learnerId, what.planner.taskId).catch(() => {});
    // MF-2: rollback symmetry — a program_days row this run created must not be
    // left behind (now empty, since its only task was just removed). The narrow
    // `deleteProgramDayIfOwnedAndEmpty` no-ops if the row still has other tasks
    // or is not owned; a pre-existing/reused day is never touched.
    if (what.planner.programDayCreatedByThisRun && what.planner.programDayId) {
      await ports
        .deleteProgramDayIfOwnedAndEmpty(what.planner.learnerId, what.planner.programDayId)
        .catch(() => {});
    }
  }
  if (what.sr) {
    await ports.deleteSrItem(what.sr.learnerId, what.sr.itemId).catch(() => {});
  }
  if (what.disposableUserId) {
    await ports.deleteAuthUser(what.disposableUserId).catch(() => {});
  }
}

/**
 * Best-effort, EXACT-id cleanup of run-owned state only. Returns a list of
 * human-readable errors — the caller must surface them (a leftover disposable
 * auth user contaminates later CI runs).
 */
export async function teardownCriticalJourneyFixtures(
  ports: FixtureProvisioningPorts,
  contract: RunScopedFixtureContract,
): Promise<string[]> {
  const errors: string[] = [];
  const learnerId = contract.e2eLearnerId;

  // 1. Planner task (exact id), then the program day only if this run created it.
  try {
    await ports.deletePlannerTask(learnerId, contract.planner.taskId);
  } catch (err) {
    errors.push(`planner task ${contract.planner.taskId}: ${msg(err)}`);
  }
  if (contract.planner.programDayCreatedByThisRun) {
    try {
      await ports.deleteProgramDayIfOwnedAndEmpty(learnerId, contract.planner.programDayId);
    } catch (err) {
      errors.push(`program day ${contract.planner.programDayId}: ${msg(err)}`);
    }
  }

  // 2. SR item (exact id) only if this run created it and it still exists.
  if (contract.sr.createdByThisRun) {
    try {
      if (await ports.srItemExists(learnerId, contract.sr.itemId)) {
        await ports.deleteSrItem(learnerId, contract.sr.itemId);
      }
    } catch (err) {
      errors.push(`sr item ${contract.sr.itemId}: ${msg(err)}`);
    }
  }

  // 3. Disposable auth user. The deletion journey may already have removed it —
  //    that is SUCCESSFUL cleanup, not an error. Only a still-present user that
  //    fails to delete is a contamination risk.
  try {
    if (await ports.authUserExists(contract.disposableAccount.userId)) {
      await ports.deleteAuthUser(contract.disposableAccount.userId);
    }
  } catch (err) {
    errors.push(`disposable auth user ${contract.disposableAccount.userId}: ${msg(err)}`);
  }

  // 4. X3-R2 HIGH-1 — data-export ownership sentinels (exact ids). Each
  //    `wrong_answers` sentinel has a dependent `sr_items` row (trg_wa_create_sr,
  //    ref_type 'yanlis'); the composite FK has no cascade, so that exact row is
  //    removed FIRST — bounded to this sentinel's (owner, wrongAnswerId).
  const eo = contract.exportOwnership;
  try {
    if (await ports.wrongAnswerExists(learnerId, eo.ownerSentinel.wrongAnswerId)) {
      await ports.deleteSrItemsForWrongAnswer(learnerId, eo.ownerSentinel.wrongAnswerId);
      await ports.deleteWrongAnswer(learnerId, eo.ownerSentinel.wrongAnswerId);
    }
  } catch (err) {
    errors.push(`owner export sentinel ${eo.ownerSentinel.wrongAnswerId}: ${msg(err)}`);
  }
  try {
    // deleting the foreign user cascades its wrong_answers, but be explicit first.
    if (await ports.wrongAnswerExists(eo.foreignSentinel.userId, eo.foreignSentinel.wrongAnswerId)) {
      await ports.deleteSrItemsForWrongAnswer(eo.foreignSentinel.userId, eo.foreignSentinel.wrongAnswerId);
      await ports.deleteWrongAnswer(eo.foreignSentinel.userId, eo.foreignSentinel.wrongAnswerId);
    }
  } catch (err) {
    errors.push(`foreign export sentinel ${eo.foreignSentinel.wrongAnswerId}: ${msg(err)}`);
  }
  try {
    if (await ports.authUserExists(eo.foreignSentinel.userId)) {
      await ports.deleteAuthUser(eo.foreignSentinel.userId);
    }
  } catch (err) {
    errors.push(`foreign sentinel auth user ${eo.foreignSentinel.userId}: ${msg(err)}`);
  }

  return errors;
}

function msg(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

/** Shift a YYYY-MM-DD date by whole days (UTC-safe, no time component). */
export function shiftIsoDate(iso: string, days: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}
