/**
 * @fileoverview STRUCTURAL scope fences of the Read API package.
 *
 * W4-B made the package a source-agnostic consumer-reliability substrate; W4-D added ONE outbound
 * capability on top of it — the Preparation migrated-baseline source client under `src/sources/` — and W4-F
 * adds the SECOND: the one-page Progress snapshot source client. These tests fail loudly if anything beyond
 * those two appears in the package (a real stream binding, a runner, a server, a third owner client, a
 * composition of the two clients, a fetch outside the shared helper, L4 coupling in the source layer, a new
 * contract or a new Spring migration), and pin the database-ownership / zero-fallback rules. Every earlier
 * ban was NARROWED to exact approved files, never dropped; the two-client set is a slice fence, not
 * permanent architecture.
 *
 * W4-L adds the Planner source the same way, by EXACT files only: the one-page Planner snapshot client (its contract
 * vocabulary lives only there, in the bootstrap allow-list and in the composition root), the Planner destination names only
 * in config.ts, the `planner.day.changed` binding / projector / snapshot helper / L4 tables only in their exact files, a
 * FOURTH owner route, the generalised paged-snapshot core as the bootstrap's only timer, and the runtime wiring both sources.
 * Every new allowance is proven to bite.
 *
 * W4-M adds the Assessment (practice exams) source the same way, by EXACT files only: the one-page Exams snapshot client (its
 * contract vocabulary lives only there, in the bootstrap allow-list and in the composition root; it may name the two shared
 * snapshot failure codes), the Exams destination names only in config.ts, the `assessment.exam.changed` binding / projector /
 * snapshot helper / L4 tables only in their exact files, a FIFTH owner route, the Exams adapter / attacher on the generalised
 * cores, and the runtime wiring all three sources. Every new allowance is proven to bite.
 *
 * W4-N adds the FOURTH and FIFTH sources the same way, by EXACT files only: the Progress review-item source (a second route of
 * the SAME Progress destination — its one-page client reuses the Progress settings and adds no variable; inside the Progress
 * snapshot scan only its own exact route and the two shared failure codes are stripped, so the study-session vocabulary stays
 * fenced there) and the Analytics insight source (its own destination names only in config.ts; its client may select the
 * wider response-bound ceiling). Each has its binding / projector / snapshot helper / L4 table only in exact files, its
 * adapter / attacher on the generalised cores, a SIXTH and SEVENTH owner route, and the runtime wiring all five sources.
 * Every new allowance is proven to bite.
 *
 * W4-O adds the FIRST inbound HTTP surface and the LearnerHome read model the same way, by EXACT files only: the read model
 * (it may name the five source tables and the Preparation scope column / field), ONE server file (the accepted
 * `@kpss/service-core` HttpServer — the only `.listen(`, no raw `node:http`) and ONE route file (the only other
 * `@kpss/service-core` importers besides the shared outbound helper), and ONE more process entry (`src/server-index.ts`,
 * script `serve`). The served route is spelled through the contract constant, never as a literal, so the owner-route
 * inventory stays exactly seven. Every new allowance is proven to bite.
 *
 * W4-T adds the projection REBUILD the same way, by EXACT files only: the read pointer (`src/projection/projection-pointer.ts`,
 * the only writer of `projection_pointer`), the version-wide L4 operations (`src/projection/projection-versions.ts` — the one
 * new file allowed to name the five sources' tables, for the retire purge and the validation counts), the source-agnostic
 * workflow (`src/rebuild/projection-rebuild.ts` — no source vocabulary, no owner client, writes only its own record and resume
 * rows) and ONE more process entry (`src/rebuild-index.ts`, script `rebuild`). The composition root's Preparation-scope
 * recording is now bound to the wiring's version. Every new allowance is proven to bite.
 *
 * W10-P adds the AI learner-context read surface the same way, by EXACT files only: a second read model
 * (`src/projection/ai-learner-context-read-model.ts` — SELECT-only, it may name the four source tables it reads and the
 * Preparation scope column / field; it reads no insight) and a SECOND route file (`src/server/ai-learner-context-route.ts`,
 * caller exactly `ai-api`, registered by the server file behind its flag; it names no table and no scope key). The route is
 * spelled through the contract constant, never as a literal. Every new allowance is proven to bite.
 */

import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { resolveEventBackboneDatabaseUrl, resolveReadApiConfig, resolveReadApiDatabaseUrl } from "../index.js";

const here = dirname(fileURLToPath(import.meta.url));
const pkgRoot = resolve(here, "../..");
const srcRoot = resolve(here, "..");
const repoRoot = resolve(pkgRoot, "../..");

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    if (name === "node_modules" || name === "dist" || name === "target" || name === ".git") continue;
    const full = join(dir, name);
    if (statSync(full).isDirectory()) walk(full, out);
    else out.push(full);
  }
  return out;
}

/** Shipped (non-test) TypeScript with comments stripped, so headers may explain what is NOT done. */
function shippedSources(): Array<{ file: string; code: string }> {
  return walk(srcRoot)
    .filter((f) => f.endsWith(".ts") && !f.includes(`${join("src", "__tests__")}`))
    .map((file) => ({
      file: relative(pkgRoot, file).replace(/\\/g, "/"),
      code: readFileSync(file, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, ""),
    }));
}

const sources = shippedSources();

/** The W4-D approved source-client capability: the ONLY place an owner is called from. */
const SOURCES_DIR = "src/sources/";
const HTTP_HELPER = "src/sources/http-source-client.ts";
const PREPARATION_CLIENT = "src/sources/preparation-baseline-client.ts";
const PROGRESS_CLIENT = "src/sources/progress-snapshot-client.ts";
const PLANNER_CLIENT = "src/sources/planner-snapshot-client.ts";
const EXAMS_CLIENT = "src/sources/exams-snapshot-client.ts";
/** W4-N: the Progress review-item snapshot client (the SAME Progress destination, a second route). */
const REVIEW_ITEM_CLIENT = "src/sources/review-item-snapshot-client.ts";
/** W4-N: the Analytics insight snapshot client. */
const INSIGHTS_CLIENT = "src/sources/insights-snapshot-client.ts";
const ACCOUNT_CLIENT = "src/sources/account-materialization-client.ts";
const CONFIG = "src/config.ts";
const BARREL = "src/index.ts";

/** W4-J exact-file allow-list for the bootstrap components (never a glob); the only files that may compose the owner clients' vocabulary. */
const BOOTSTRAP_FILES = [
  "src/bootstrap/types.ts",
  "src/bootstrap/precondition-resolver.ts",
  "src/bootstrap/progress-snapshot-fetcher.ts",
  "src/bootstrap/l4-snapshot-attacher.ts",
  "src/bootstrap/study-session-bootstrap-orchestrator.ts",
  "src/bootstrap/index.ts",
  // W4-L: the generalised paged-snapshot core, the Planner adapter and attacher, and the per-source orchestrator
  "src/bootstrap/paged-snapshot-fetcher.ts",
  "src/bootstrap/planner-snapshot-fetcher.ts",
  "src/bootstrap/planner-snapshot-attacher.ts",
  "src/bootstrap/source-bootstrap-orchestrator.ts",
  // W4-M: the Exams adapter and attacher on the same cores
  "src/bootstrap/exams-snapshot-fetcher.ts",
  "src/bootstrap/exams-snapshot-attacher.ts",
  // W4-N: the review-item and insight adapters and attachers on the same cores
  "src/bootstrap/review-item-snapshot-fetcher.ts",
  "src/bootstrap/review-item-snapshot-attacher.ts",
  "src/bootstrap/insights-snapshot-fetcher.ts",
  "src/bootstrap/insights-snapshot-attacher.ts",
];
const allowsBootstrap = (f: string): boolean => BOOTSTRAP_FILES.includes(f);

/**
 * W4-K exact-file runtime allow-list (never a glob). The composition root is the ONLY file outside sources/ and the barrel
 * that may wire the owner clients (and so name their vocabulary); the production source binding may name the Progress
 * event; the runner entry is the ONLY process-level file besides the migration CLI.
 */
const COMPOSITION_ROOT = "src/runtime/composition.ts";
const STUDY_SESSION_SOURCE = "src/projection/study-session-source.ts";
/** W4-L: the production Planner source binding (the only file that may subscribe to the Planner event). */
const PLANNER_DAYS_SOURCE = "src/projection/planner-days-source.ts";
/** W4-M: the production Assessment source binding (the only file that may subscribe to the exam event). */
const ASSESSMENT_EXAMS_SOURCE = "src/projection/assessment-exams-source.ts";
/** W4-N: the production Progress review-item source binding (the only file that may subscribe to the review-item event). */
const PROGRESS_REVIEW_ITEMS_SOURCE = "src/projection/progress-review-items-source.ts";
/** W4-N: the production Analytics insight source binding (the only file that may subscribe to the insight event). */
const ANALYTICS_INSIGHTS_SOURCE = "src/projection/analytics-insights-source.ts";
const RUNNER_ENTRY = "src/runner-index.ts";
const RUNTIME_FILES = [
  COMPOSITION_ROOT,
  STUDY_SESSION_SOURCE,
  PLANNER_DAYS_SOURCE,
  ASSESSMENT_EXAMS_SOURCE,
  PROGRESS_REVIEW_ITEMS_SOURCE,
  ANALYTICS_INSIGHTS_SOURCE,
  RUNNER_ENTRY,
  "src/runtime/projection-runner.ts",
  "src/runtime/warming-learners.ts",
];

/** W4-O exact files (never a glob): the LearnerHome read model, the ONE server file, the ONE route file and the server entry. */
const LEARNER_HOME_READ_MODEL = "src/projection/learner-home-read-model.ts";
const READ_SERVER = "src/server/read-api-server.ts";
const LEARNER_HOME_ROUTE = "src/server/learner-home-route.ts";
const SERVER_ENTRY = "src/server-index.ts";
/** W10-P exact files (never a glob): the AI learner-context read model and its ONE route file. */
const AI_LEARNER_CONTEXT_READ_MODEL = "src/projection/ai-learner-context-read-model.ts";
const AI_LEARNER_CONTEXT_ROUTE = "src/server/ai-learner-context-route.ts";
const SERVER_FILES: readonly string[] = [READ_SERVER, LEARNER_HOME_ROUTE, AI_LEARNER_CONTEXT_ROUTE];

/** W4-T exact files (never a glob): the read pointer, the version-wide L4 operations, the rebuild workflow and its CLI entry. */
const PROJECTION_POINTER = "src/projection/projection-pointer.ts";
const PROJECTION_VERSIONS = "src/projection/projection-versions.ts";
const REBUILD_WORKFLOW = "src/rebuild/projection-rebuild.ts";
const REBUILD_ENTRY = "src/rebuild-index.ts";

/**
 * W4-O: the Preparation SCOPE names (the `preparation_id` column of `learner_home_preparations` and the response's
 * `preparationId` field) are stripped, as exact whole tokens, only in the cache DDL file and the read model before the
 * migrated-baseline scan; every other baseline word (MigratedBaseline, the owner route, …) stays fenced there.
 */
const PREPARATION_SCOPE_FILES: readonly string[] = ["src/db/migrate.ts", LEARNER_HOME_READ_MODEL, AI_LEARNER_CONTEXT_READ_MODEL];
const PREPARATION_SCOPE_TOKENS = /\bpreparation_id\b|\bpreparationId\b/g;
const withoutApprovedPreparationScope = (file: string, code: string): string =>
  PREPARATION_SCOPE_FILES.includes(file) ? code.replace(PREPARATION_SCOPE_TOKENS, "") : code;

/** W4-O: the read server's ONE `server.listen(` call is stripped, only in that exact file, before the HTTP-server scan. */
const READ_SERVER_LISTEN = "server.listen(";
const withoutApprovedServerListen = (file: string, code: string): string => (file === READ_SERVER ? code.split(READ_SERVER_LISTEN).join("") : code);
/** The W4-I..W4-O study-session / LearnerHome allow-list, shared with the W4-O bite test (filled where it is declared). */
const STUDY_SESSION_VOCAB_FILES_FOR_BITE: string[] = [];

/** A scan with a PER-FILE transform and exemption (the barrel is scanned without its `./sources/` re-exports). */
function scan(re: RegExp, opts: { skip?: (file: string) => boolean; transform?: (file: string, code: string) => string } = {}): string[] {
  return sources
    .filter((s) => !(opts.skip?.(s.file) ?? false))
    .flatMap((s) => {
      const m = (opts.transform ? opts.transform(s.file, s.code) : s.code).match(re);
      return m ? [`${s.file}: ${m[0]}`] : [];
    });
}

/** The barrel's `export … from "./sources/…"` statements only re-export the approved capability; they are not use. */
const withoutSourcesReexports = (file: string, code: string): string =>
  file === BARREL ? code.replace(/export\s*(?:type\s*)?\{[^}]*\}\s*from\s*["']\.\/sources\/[^"']+["'];?/g, "") : code;

/** W4-I's local L4 attachment helper may use these exact contract/helper identifiers; it is not an HTTP client. */
const STUDY_SESSION_SNAPSHOT_HELPER = "src/projection/study-session-snapshot.ts";
const STUDY_SESSION_SNAPSHOT_ALLOWED_IDENTIFIERS = [
  "AttachStudySessionSnapshotOptions",
  "StudySessionSnapshotItem",
  "isStudySessionSnapshotItem",
  "attachStudySessionSnapshot",
] as const;
const withoutApprovedStudySessionSnapshotVocabulary = (file: string, code: string): string => {
  if (file !== STUDY_SESSION_SNAPSHOT_HELPER) return code;
  const exactIdentifiers = new RegExp(`\\b(?:${STUDY_SESSION_SNAPSHOT_ALLOWED_IDENTIFIERS.join("|")})\\b`, "g");
  return code.replace(exactIdentifiers, "");
};
/**
 * W4-L: the Planner client legitimately names the two snapshot failure codes its OWN contract shares with Progress
 * (`SNAPSHOT_STALE`, `INVALID_CURSOR`, also spelled as its lower-case outcome labels). Exactly those two tokens are stripped,
 * and only in that exact file, before the Progress snapshot scan; every other Progress snapshot word stays fenced there.
 * W4-M: the Exams client's contract shares the same two codes; the same two tokens are stripped in that exact file too.
 * W4-N: so do the review-item and insight contracts; the same two tokens are stripped in those two exact files.
 */
const SHARED_SNAPSHOT_FAILURE_CODES = /\b(?:SNAPSHOT_STALE|INVALID_CURSOR)\b/gi;
const SHARED_FAILURE_CODE_CLIENTS: readonly string[] = [PLANNER_CLIENT, EXAMS_CLIENT, REVIEW_ITEM_CLIENT, INSIGHTS_CLIENT];
const withoutPlannerSharedFailureCodes = (file: string, code: string): string =>
  SHARED_FAILURE_CODE_CLIENTS.includes(file) ? code.replace(SHARED_SNAPSHOT_FAILURE_CODES, "") : code;
/**
 * W4-N: the review-item client is a client of the SAME Progress destination, so it spells a `/v1/internal/progress/…` route.
 * Exactly that one route literal is stripped, and only in that exact file, before the Progress snapshot scan; every
 * study-session snapshot word (and any other Progress route) stays fenced there.
 */
const REVIEW_ITEM_ROUTE = "/v1/internal/progress/review-items/snapshot";
const withoutApprovedReviewItemRoute = (file: string, code: string): string => (file === REVIEW_ITEM_CLIENT ? code.split(REVIEW_ITEM_ROUTE).join("") : code);
const withoutApprovedSnapshotSourcesVocabulary = (file: string, code: string): string =>
  withoutSourcesReexports(
    file,
    withoutApprovedReviewItemRoute(file, withoutPlannerSharedFailureCodes(file, withoutApprovedStudySessionSnapshotVocabulary(file, code))),
  );

/** W4-L's local L4 attachment helper may use these exact identifiers of its own name; it is not an HTTP client. */
const PLANNER_SNAPSHOT_HELPER = "src/projection/planner-day-snapshot.ts";
const PLANNER_SNAPSHOT_HELPER_ALLOWED_IDENTIFIERS = ["AttachPlannerDaySnapshotOptions", "attachPlannerDaySnapshot"] as const;
const withoutApprovedPlannerSnapshotHelperVocabulary = (file: string, code: string): string =>
  file === PLANNER_SNAPSHOT_HELPER ? code.replace(new RegExp(`\\b(?:${PLANNER_SNAPSHOT_HELPER_ALLOWED_IDENTIFIERS.join("|")})\\b`, "g"), "") : code;
const withoutApprovedPlannerSnapshotVocabulary = (file: string, code: string): string =>
  withoutSourcesReexports(file, withoutApprovedPlannerSnapshotHelperVocabulary(file, code));

/** W4-M's local L4 attachment helper may use these exact identifiers of its own name; it is not an HTTP client. */
const EXAMS_SNAPSHOT_HELPER = "src/projection/assessment-exam-snapshot.ts";
const EXAMS_SNAPSHOT_HELPER_ALLOWED_IDENTIFIERS = ["AttachAssessmentExamSnapshotOptions", "attachAssessmentExamSnapshot"] as const;
const withoutApprovedExamsSnapshotHelperVocabulary = (file: string, code: string): string =>
  file === EXAMS_SNAPSHOT_HELPER ? code.replace(new RegExp(`\\b(?:${EXAMS_SNAPSHOT_HELPER_ALLOWED_IDENTIFIERS.join("|")})\\b`, "g"), "") : code;
const withoutApprovedExamsSnapshotVocabulary = (file: string, code: string): string =>
  withoutSourcesReexports(file, withoutApprovedExamsSnapshotHelperVocabulary(file, code));

/** W4-N's two local L4 attachment helpers may use these exact identifiers of their own names; neither is an HTTP client. */
const REVIEW_ITEM_SNAPSHOT_HELPER = "src/projection/progress-review-item-snapshot.ts";
const REVIEW_ITEM_SNAPSHOT_HELPER_ALLOWED_IDENTIFIERS = ["AttachProgressReviewItemSnapshotOptions", "attachProgressReviewItemSnapshot"] as const;
const withoutApprovedReviewItemSnapshotHelperVocabulary = (file: string, code: string): string =>
  file === REVIEW_ITEM_SNAPSHOT_HELPER ? code.replace(new RegExp(`\\b(?:${REVIEW_ITEM_SNAPSHOT_HELPER_ALLOWED_IDENTIFIERS.join("|")})\\b`, "g"), "") : code;
const withoutApprovedReviewItemSnapshotVocabulary = (file: string, code: string): string =>
  withoutSourcesReexports(file, withoutApprovedReviewItemSnapshotHelperVocabulary(file, code));
const INSIGHTS_SNAPSHOT_HELPER = "src/projection/analytics-insight-snapshot.ts";
const INSIGHTS_SNAPSHOT_HELPER_ALLOWED_IDENTIFIERS = ["AttachAnalyticsInsightSnapshotOptions", "attachAnalyticsInsightSnapshot"] as const;
const withoutApprovedInsightsSnapshotHelperVocabulary = (file: string, code: string): string =>
  file === INSIGHTS_SNAPSHOT_HELPER ? code.replace(new RegExp(`\\b(?:${INSIGHTS_SNAPSHOT_HELPER_ALLOWED_IDENTIFIERS.join("|")})\\b`, "g"), "") : code;
const withoutApprovedInsightsSnapshotVocabulary = (file: string, code: string): string =>
  withoutSourcesReexports(file, withoutApprovedInsightsSnapshotHelperVocabulary(file, code));

/** The module names of every owner client (W4-N: seven); only the barrel and the composition root may name more than one. */
const OWNER_CLIENT_MODULES: readonly RegExp[] = [
  /preparation-baseline-client/,
  /progress-snapshot-client/,
  /account-materialization-client/,
  /planner-snapshot-client/,
  /exams-snapshot-client/,
  /review-item-snapshot-client/,
  /insights-snapshot-client/,
];

/** Every shipped file whose (comment-free) code matches — a readable failure instead of a source dump. */
function offenders(re: RegExp, applies: (file: string) => boolean = () => true, transform: (code: string) => string = (c) => c): string[] {
  return sources
    .filter((s) => applies(s.file))
    .flatMap((s) => {
      const m = transform(s.code).match(re);
      return m ? [`${s.file}: ${m[0]}`] : [];
    });
}

describe("W4-B scope fence — nothing beyond the substrate", () => {
  it("sees the shipped sources (guard against a vacuous scan)", () => {
    expect(sources.length).toBeGreaterThanOrEqual(15);
    expect(sources.map((s) => s.file)).toEqual(
      expect.arrayContaining(["src/projection/apply-engine.ts", "src/backbone/consumer-batch.ts", "src/config.ts", "src/db/migrate.ts", HTTP_HELPER, PREPARATION_CLIENT, PROGRESS_CLIENT]),
    );
  });

  // The Progress vocabulary in THREE exact tiers (each detector is proven to bite further below).
  /** Banned EVERYWHERE: event binding, the learner read model, and the AMBIGUOUS bare Progress secret name. */
  const PROGRESS_BANNED_EVERYWHERE =
    /study\.session|session\.changed|STUDY_SESSION_CHANGED|StudySessionChanged|study_session_changed|LearnerHome|learner_home|(?<![A-Z0-9_])PROGRESS_SERVICE_SECRET/i;
  /** The Progress snapshot contract vocabulary: ONLY in the approved Progress client (and the barrel's re-export of it). */
  const PROGRESS_SNAPSHOT_VOCAB =
    /progress_snapshot|ProgressSnapshot|StudySessionSnapshot|study_session_snapshot|getStudySessionSnapshot|\/v1\/internal\/progress|SNAPSHOT_STALE|INVALID_CURSOR/i;
  /** The Progress destination's configuration names: ONLY in config.ts. */
  const PROGRESS_ENV_NAMES = /PROGRESS_API_BASE_URL|READ_API_PROGRESS_SERVICE_SECRET/;

  /** The bare Progress secret name: banned in EVERY file, no exemption. */
  const PROGRESS_BARE_SECRET = /(?<![A-Z0-9_])PROGRESS_SERVICE_SECRET/i;
  /** W4-I exact-file allow-list for the study-session / LearnerHome vocabulary (never a glob). */
  const STUDY_SESSION_VOCAB_FILES = [
    "src/db/migrate.ts",
    "src/projection/subject-fence.ts",
    "src/projection/study-session-projector.ts",
    "src/projection/study-session-snapshot.ts",
    STUDY_SESSION_SOURCE,
    COMPOSITION_ROOT,
    // W4-L: the planner projector and snapshot helper write the `learner_home_planner_*` read-model rows
    "src/projection/planner-day-projector.ts",
    "src/projection/planner-day-snapshot.ts",
    // W4-M: the exam projector and snapshot helper write the `learner_home_exam*` read-model rows
    "src/projection/assessment-exam-projector.ts",
    "src/projection/assessment-exam-snapshot.ts",
    // W4-N: the review-item and insight projectors and snapshot helpers write the `learner_home_review_items` / `learner_home_insights` rows
    "src/projection/progress-review-item-projector.ts",
    "src/projection/progress-review-item-snapshot.ts",
    "src/projection/analytics-insight-projector.ts",
    "src/projection/analytics-insight-snapshot.ts",
    // W4-O: the read model composes the LearnerHome response; the server file and the route file serve it
    LEARNER_HOME_READ_MODEL,
    READ_SERVER,
    LEARNER_HOME_ROUTE,
    // W4-T: the version-wide operations (retire purge, validation counts) name every version-keyed LearnerHome table
    PROJECTION_VERSIONS,
    // W10-P: the AI learner-context read model reads the study-session rows (its route file names none)
    AI_LEARNER_CONTEXT_READ_MODEL,
  ];
  const allowsStudySessionVocab = (f: string): boolean => STUDY_SESSION_VOCAB_FILES.includes(f);
  STUDY_SESSION_VOCAB_FILES_FOR_BITE.push(...STUDY_SESSION_VOCAB_FILES);

  it("binds NO Progress event and no learner read model outside the exact approved files, and never uses the ambiguous bare Progress secret name — anywhere", () => {
    expect(scan(PROGRESS_BANNED_EVERYWHERE, { skip: allowsStudySessionVocab })).toEqual([]);
    expect(scan(PROGRESS_BARE_SECRET)).toEqual([]);
  });

  it("…the study-session allow-list names exact files only and BITES on a non-listed file", () => {
    expect(STUDY_SESSION_VOCAB_FILES.every((f) => !/[*?]/.test(f))).toBe(true);
    expect(allowsStudySessionVocab("src/projection/apply-engine.ts")).toBe(false);
    expect(allowsStudySessionVocab("src/projection/learner-home-other.ts")).toBe(false);
    // W10-P: only the AI read model joins the list — never its route file, never a look-alike
    expect(allowsStudySessionVocab(AI_LEARNER_CONTEXT_READ_MODEL)).toBe(true);
    expect(allowsStudySessionVocab(AI_LEARNER_CONTEXT_ROUTE)).toBe(false);
    expect(allowsStudySessionVocab("src/projection/ai-other.ts")).toBe(false);
    const flagged = [{ file: "src/projection/apply-engine.ts", code: "CREATE TABLE learner_home_study_sessions" }]
      .filter((s) => !allowsStudySessionVocab(s.file) && PROGRESS_BANNED_EVERYWHERE.test(s.code));
    expect(flagged).toHaveLength(1);
    // the bare secret is never exempt, even inside an allow-listed file
    expect(PROGRESS_BARE_SECRET.test("process.env.PROGRESS_SERVICE_SECRET")).toBe(true);
  });

  it("the Progress snapshot vocabulary lives ONLY in the approved Progress client (and the barrel's re-export of it)", () => {
    expect(scan(PROGRESS_SNAPSHOT_VOCAB, { skip: (f) => f === PROGRESS_CLIENT || allowsBootstrap(f) || f === COMPOSITION_ROOT, transform: withoutApprovedSnapshotSourcesVocabulary })).toEqual([]);
    // non-vacuous: the approved client really carries it and spells the owner route exactly once …
    const client = sources.find((s) => s.file === PROGRESS_CLIENT)!;
    expect(client.code).toMatch(/SNAPSHOT_STALE/);
    expect(client.code).toMatch(/INVALID_CURSOR/);
    expect(client.code.match(/\/v1\/internal\/progress\/study-sessions\/snapshot/g)).toHaveLength(1);
    // … and the barrel really re-exports it (so the strip removed something)
    const barrel = sources.find((s) => s.file === BARREL)!;
    expect(barrel.code).toMatch(/createProgressSnapshotClient/);
    expect(withoutSourcesReexports(BARREL, barrel.code)).not.toMatch(/createProgressSnapshotClient/);
  });

  it("allows only the named local W4-I snapshot identifiers in the exact helper file; other snapshot vocabulary remains fenced", () => {
    const helper = sources.find((s) => s.file === STUDY_SESSION_SNAPSHOT_HELPER)!;
    expect(helper).toBeDefined();
    for (const identifier of STUDY_SESSION_SNAPSHOT_ALLOWED_IDENTIFIERS) expect(helper.code).toContain(identifier);
    expect(STUDY_SESSION_SNAPSHOT_ALLOWED_IDENTIFIERS.every((identifier) => !/[*?]/.test(identifier))).toBe(true);

    const allowed = "type StudySessionSnapshotItem = unknown; attachStudySessionSnapshot()";
    expect(withoutApprovedStudySessionSnapshotVocabulary(STUDY_SESSION_SNAPSHOT_HELPER, allowed)).toBe("type  = unknown; ()");
    expect(PROGRESS_SNAPSHOT_VOCAB.test(withoutApprovedStudySessionSnapshotVocabulary("src/projection/other.ts", allowed))).toBe(true);
    const stillForbidden = "getStudySessionSnapshot()";
    expect(PROGRESS_SNAPSHOT_VOCAB.test(withoutApprovedStudySessionSnapshotVocabulary(STUDY_SESSION_SNAPSHOT_HELPER, stillForbidden))).toBe(true);
    expect(scan(PROGRESS_SNAPSHOT_VOCAB, { skip: (f) => f === PROGRESS_CLIENT || allowsBootstrap(f) || f === COMPOSITION_ROOT, transform: withoutApprovedSnapshotSourcesVocabulary })).toEqual([]);

    // These independent hard fences still scan this helper without a file skip or vocabulary transform.
    expect(scan(/\bfetch\b/, { skip: (f) => f === HTTP_HELPER })).toEqual([]);
    expect(scan(/createSourceHttpClient|createServiceAuthHeaders|SOURCE_CALLER_ID/, { skip: (f) => f.startsWith(SOURCES_DIR), transform: withoutSourcesReexports })).toEqual([]);
    expect(scan(PROGRESS_BARE_SECRET)).toEqual([]);
    expect(scan(PROGRESS_ENV_NAMES, { skip: (f) => f === CONFIG })).toEqual([]);
  });

  it("the W4-J bootstrap allow-list names exact files only, stays inside src/bootstrap/, and BITES on any other file", () => {
    expect(BOOTSTRAP_FILES).toEqual([
      "src/bootstrap/types.ts",
      "src/bootstrap/precondition-resolver.ts",
      "src/bootstrap/progress-snapshot-fetcher.ts",
      "src/bootstrap/l4-snapshot-attacher.ts",
      "src/bootstrap/study-session-bootstrap-orchestrator.ts",
      "src/bootstrap/index.ts",
      "src/bootstrap/paged-snapshot-fetcher.ts",
      "src/bootstrap/planner-snapshot-fetcher.ts",
      "src/bootstrap/planner-snapshot-attacher.ts",
      "src/bootstrap/source-bootstrap-orchestrator.ts",
      "src/bootstrap/exams-snapshot-fetcher.ts",
      "src/bootstrap/exams-snapshot-attacher.ts",
      "src/bootstrap/review-item-snapshot-fetcher.ts",
      "src/bootstrap/review-item-snapshot-attacher.ts",
      "src/bootstrap/insights-snapshot-fetcher.ts",
      "src/bootstrap/insights-snapshot-attacher.ts",
    ]);
    // every listed file ships (no stale allowance)
    for (const f of BOOTSTRAP_FILES) expect(sources.map((s) => s.file), f).toContain(f);
    expect(BOOTSTRAP_FILES.every((f) => /^src\/bootstrap\/[a-z0-9-]+\.ts$/.test(f) && !/[*?]/.test(f))).toBe(true);
    for (const f of BOOTSTRAP_FILES) expect(allowsBootstrap(f)).toBe(true);
    expect(allowsBootstrap("src/bootstrap/extra.ts")).toBe(false);
    expect(allowsBootstrap("src/projection/apply-engine.ts")).toBe(false);
    // nothing outside the allow-list may live in src/bootstrap/
    expect(sources.map((s) => s.file).filter((f) => f.startsWith("src/bootstrap/") && !allowsBootstrap(f))).toEqual([]);
    // the allowance does not exempt the independent hard fences
    expect(scan(PROGRESS_BANNED_EVERYWHERE, { skip: allowsStudySessionVocab }).filter((o) => allowsBootstrap(o.split(":")[0]))).toEqual([]);
  });

  it("the Progress base URL and destination credential names live ONLY in config.ts", () => {
    expect(scan(PROGRESS_ENV_NAMES, { skip: (f) => f === CONFIG })).toEqual([]);
    const config = sources.find((s) => s.file === CONFIG)!;
    expect(config.code).toMatch(/PROGRESS_API_BASE_URL/);
    expect(config.code).toMatch(/READ_API_PROGRESS_SERVICE_SECRET/);
  });

  it("…and those three detectors BITE: each fires on its own vocabulary, the destination credential name is NOT the ambiguous bare one", () => {
    // tier 1 — the bare Progress secret name is flagged, the destination credential (which contains it as a substring) is not
    for (const positive of ["process.env.PROGRESS_SERVICE_SECRET", 'const n = "PROGRESS_SERVICE_SECRET";', "env.progress_service_secret", "study.session.changed", "session.changed", "STUDY_SESSION_CHANGED_EVENT_TYPE", "validateStudySessionChangedEvent(e)", "LearnerHomeReadModel"]) {
      expect(PROGRESS_BANNED_EVERYWHERE.test(positive), positive).toBe(true);
    }
    for (const negative of ["READ_API_PROGRESS_SERVICE_SECRET", "KPSS_PLATFORM_SERVICE_SECRET", "STUDY_SESSION_SNAPSHOT_FAILURE_CODES", "StudySessionSnapshotPageRequest", "isGetStudySessionSnapshotResponse"]) {
      expect(PROGRESS_BANNED_EVERYWHERE.test(negative), negative).toBe(false);
    }
    // tier 2 — the snapshot contract vocabulary (including the contract's STUDY_SESSION_SNAPSHOT_* constants)
    for (const positive of ['"/v1/internal/progress/study-sessions/snapshot"', "SNAPSHOT_STALE", "INVALID_CURSOR", "getStudySessionSnapshot", "STUDY_SESSION_SNAPSHOT_MAX_LIMIT", "createProgressSnapshotClient"]) {
      expect(PROGRESS_SNAPSHOT_VOCAB.test(positive), positive).toBe(true);
    }
    for (const negative of ["createMigratedBaselineClient", "MigratedBaselineResolution", "resolveMigratedBaseline(userId)", "createSourceHttpClient"]) {
      expect(PROGRESS_SNAPSHOT_VOCAB.test(negative), negative).toBe(false);
    }
    // tier 3 — the destination's configuration names
    for (const positive of ["env.PROGRESS_API_BASE_URL", "READ_API_PROGRESS_SERVICE_SECRET"]) expect(PROGRESS_ENV_NAMES.test(positive), positive).toBe(true);
    for (const negative of ["KPSS_PLATFORM_API_BASE_URL", "KPSS_PLATFORM_SERVICE_SECRET", "READ_API_SOURCE_TIMEOUT_MS"]) expect(PROGRESS_ENV_NAMES.test(negative), negative).toBe(false);
  });

  // the operation names are matched as WHOLE words, so a look-alike identifier is not flagged and a real create/select name is
  const SELECT_OR_CREATE_PREPARATION =
    /selectedPreparation|selected[_-]?preparation|getSelectedPreparation|\bcreatePreparation(?:Request|Response|Command)?\b|\bselectPreparation(?:Request|Response|Command)?\b|\/preparations?\/(?:select|create)|preparation\/selected/i;

  it("the selected / create / select Preparation vocabulary is banned EVERYWHERE, the approved client included", () => {
    expect(scan(SELECT_OR_CREATE_PREPARATION)).toEqual([]);
  });

  it("…and that ban BITES: each operation name is flagged, the approved factory is not", () => {
    for (const positive of [
      "getSelectedPreparation(userId)",
      "const selectedPreparation = x",
      "createPreparation(req)",
      "selectPreparation(id)",
      "type CreatePreparationRequest = {}",
      'fetch("/v1/preparations/select")',
      'const p = "/v1/internal/preparation/selected"',
    ]) {
      expect(SELECT_OR_CREATE_PREPARATION.test(positive), positive).toBe(true);
    }
    for (const negative of ["createMigratedBaselineClient(options)", "MigratedBaselineClient", "resolveMigratedBaseline(userId)"]) {
      expect(SELECT_OR_CREATE_PREPARATION.test(negative), negative).toBe(false);
    }
  });

  it("the migrated-baseline vocabulary lives ONLY in the approved Preparation client (and the barrel's re-export of it)", () => {
    const banned = /preparation[_-]?id|preparationId|PreparationBaseline|MigratedBaseline|migrated-baseline|\/v1\/internal\/preparation/i;
    expect(
      scan(banned, { skip: (f) => f === PREPARATION_CLIENT || allowsBootstrap(f) || f === COMPOSITION_ROOT, transform: (f, c) => withoutApprovedPreparationScope(f, withoutSourcesReexports(f, c)) }),
    ).toEqual([]);
    // non-vacuous: the approved client really carries it, and spells the owner route exactly once
    const client = sources.find((s) => s.file === PREPARATION_CLIENT)!;
    expect(client.code).toMatch(/preparationId/);
    expect(client.code.match(/\/v1\/internal\/preparation\/migrated-baseline/g)).toHaveLength(1);
    // and the barrel really re-exports it (so the strip above removed something)
    const barrel = sources.find((s) => s.file === BARREL)!;
    expect(barrel.code).toMatch(/MIGRATED_BASELINE_PREPARATION_PATH/);
    expect(withoutSourcesReexports(BARREL, barrel.code)).not.toMatch(/MIGRATED_BASELINE_PREPARATION_PATH/);
  });

  /** The Account materialization-eligibility vocabulary: ONLY in the approved Account client (and the barrel's re-export of it). */
  const ACCOUNT_ELIGIBILITY_VOCAB =
    /materialization[_-]?eligib|MaterializationEligib|MATERIALIZATION_NOT_ELIGIBLE|MATERIALIZATION_ELIGIBILITY|account-lifecycle|\/v1\/internal\/account/i;

  it("the Account materialization-eligibility vocabulary lives ONLY in the approved Account client (and the barrel's re-export of it)", () => {
    expect(scan(ACCOUNT_ELIGIBILITY_VOCAB, { skip: (f) => f === ACCOUNT_CLIENT || f === COMPOSITION_ROOT, transform: withoutSourcesReexports })).toEqual([]);
    // non-vacuous: the approved client really carries it and spells the owner route exactly once …
    const client = sources.find((s) => s.file === ACCOUNT_CLIENT)!;
    expect(client.code).toMatch(/MATERIALIZATION_NOT_ELIGIBLE/);
    expect(client.code.match(/\/v1\/internal\/account-lifecycle\/materialization-eligibility/g)).toHaveLength(1);
    // … and the barrel really re-exports it (so the strip removed something)
    const barrel = sources.find((s) => s.file === BARREL)!;
    expect(barrel.code).toMatch(/createMaterializationEligibilityClient/);
    expect(withoutSourcesReexports(BARREL, barrel.code)).not.toMatch(/createMaterializationEligibilityClient/);
  });

  it("…and that detector BITES on its own vocabulary and passes the other owners' clients", () => {
    for (const positive of ['"/v1/internal/account-lifecycle/materialization-eligibility"', "MATERIALIZATION_NOT_ELIGIBLE", "MATERIALIZATION_ELIGIBILITY_NOT_ESTABLISHED", "isGetMaterializationEligibilityResponse", "createMaterializationEligibilityClient", "materialization-eligibility"]) {
      expect(ACCOUNT_ELIGIBILITY_VOCAB.test(positive), positive).toBe(true);
    }
    for (const negative of ["createMigratedBaselineClient", "createProgressSnapshotClient", "createSourceHttpClient", "KPSS_PLATFORM_API_BASE_URL"]) {
      expect(ACCOUNT_ELIGIBILITY_VOCAB.test(negative), negative).toBe(false);
    }
  });

  it("calls exactly SEVEN owner routes in the whole package: the migrated-baseline GET, the Progress study-session and review-item snapshot GETs, the Account materialization-eligibility GET, the Planner day snapshot GET, the Exams snapshot GET and the Analytics insight snapshot GET — an eighth fails", () => {
    const routes = new Set(sources.flatMap((s) => s.code.match(/\/v1\/internal\/[A-Za-z0-9_\-/]*/g) ?? []));
    expect([...routes].sort()).toEqual([
      "/v1/internal/account-lifecycle/materialization-eligibility",
      "/v1/internal/exams/snapshot",
      "/v1/internal/insights/snapshot",
      "/v1/internal/planner/days/snapshot",
      "/v1/internal/preparation/migrated-baseline",
      "/v1/internal/progress/review-items/snapshot",
      "/v1/internal/progress/study-sessions/snapshot",
    ]);
  });

  it("ships no HTTP server, route, listener or BFF endpoint beyond the W4-O read server (its one listen call, on the accepted HttpServer)", () => {
    const banned = /\bcreateServer\b|from\s+["'](?:node:)?https?["']|\bexpress\b|\bfastify\b|\bhono\b|\.listen\(|\bRestClient\b|\bWebClient\b/;
    expect(scan(banned, { transform: withoutApprovedServerListen })).toEqual([]);
    // non-vacuous: the read server really spells exactly that one call
    expect(sources.find((s) => s.file === READ_SERVER)!.code.split(READ_SERVER_LISTEN)).toHaveLength(2);
  });

  it("outbound HTTP exists ONLY as the single fetch call of the shared helper under src/sources/", () => {
    // no fetch anywhere else — not even a reference that is not a call
    expect(scan(/\bfetch\b/, { skip: (f) => f === HTTP_HELPER })).toEqual([]);
    // no ad-hoc client library or raw socket anywhere, the helper included
    expect(scan(/\baxios\b|\bundici\b|\bXMLHttpRequest\b|\bnode-fetch\b|\bsuperagent\b|\bWebSocket\b|\bnew\s+Request\s*\(|from\s+["']node:(?:https?|http2|net|tls|dgram)["']/)).toEqual([]);
    // non-vacuous: the helper really is the one place, with exactly one call
    const helper = sources.find((s) => s.file === HTTP_HELPER)!;
    expect(helper.code.match(/\bfetch\(/g)).toHaveLength(1);
  });

  it("only the sources layer builds an owner HTTP client; nothing outside it (the barrel's re-export aside) uses one", () => {
    expect(scan(/createSourceHttpClient|createServiceAuthHeaders|SOURCE_CALLER_ID/, { skip: (f) => f.startsWith(SOURCES_DIR), transform: withoutSourcesReexports })).toEqual([]);
    expect(scan(/from\s+["'](?:\.\.?\/)+(?:[a-z-]+\/)*sources\//, { skip: (f) => f.startsWith(SOURCES_DIR) || f === BARREL || allowsBootstrap(f) || f === COMPOSITION_ROOT })).toEqual([]);
  });

  it("the sources layer is EXACTLY the approved capability: the helper, the shared errors and the seven owner clients (a W4-N slice fence)", () => {
    expect(sources.map((s) => s.file).filter((f) => f.startsWith(SOURCES_DIR)).sort()).toEqual([
      ACCOUNT_CLIENT,
      EXAMS_CLIENT,
      HTTP_HELPER,
      INSIGHTS_CLIENT,
      PLANNER_CLIENT,
      PREPARATION_CLIENT,
      PROGRESS_CLIENT,
      REVIEW_ITEM_CLIENT,
      "src/sources/source-errors.ts",
    ]);
  });

  it("the seven owner clients are NOT composed: none knows another, and nothing but the barrel imports more than one", () => {
    const progress = sources.find((s) => s.file === PROGRESS_CLIENT)!.code;
    const preparation = sources.find((s) => s.file === PREPARATION_CLIENT)!.code;
    const account = sources.find((s) => s.file === ACCOUNT_CLIENT)!.code;
    const planner = sources.find((s) => s.file === PLANNER_CLIENT)!.code;
    const exams = sources.find((s) => s.file === EXAMS_CLIENT)!.code;
    const reviewItems = sources.find((s) => s.file === REVIEW_ITEM_CLIENT)!.code;
    const insights = sources.find((s) => s.file === INSIGHTS_CLIENT)!.code;
    // W4-N: the review-item client knows only its own Progress route (never the study sessions); the insight client only Analytics
    expect(reviewItems, "the review-item client must carry no Account / Preparation / Planner / Exams / Analytics / study-session vocabulary or import").not.toMatch(
      /account|materialization|preparation|planner|exam|assessment|insight|analytics|study|session/i,
    );
    expect(insights, "the insight client must carry no Account / Preparation / Progress / Planner / Exams / review-item vocabulary or import").not.toMatch(
      /account|materialization|preparation|progress|planner|exam|assessment|review/i,
    );
    for (const [name, code] of [["Account", account], ["Preparation", preparation], ["Progress", progress], ["Planner", planner], ["Exams", exams]] as const) {
      expect(code, `the ${name} client must carry no review-item / insight / Analytics vocabulary or import`).not.toMatch(/review|insight|analytics/i);
    }
    expect(exams, "the Exams client must carry no Account / Preparation / Progress / Planner vocabulary or import").not.toMatch(/account|materialization|preparation|progress|planner/i);
    for (const [name, code] of [["Account", account], ["Preparation", preparation], ["Progress", progress], ["Planner", planner]] as const) {
      expect(code, `the ${name} client must carry no Exams / Assessment vocabulary or import`).not.toMatch(/exam|assessment/i);
    }
    expect(planner, "the Planner client must carry no Account / Preparation / Progress vocabulary or import").not.toMatch(/account|materialization|preparation|progress/i);
    for (const [name, code] of [["Account", account], ["Preparation", preparation], ["Progress", progress]] as const) {
      expect(code, `the ${name} client must carry no Planner vocabulary or import`).not.toMatch(/planner/i);
    }
    expect(account, "the Account client must carry no Preparation / migrated-baseline / Progress vocabulary or import").not.toMatch(/preparation|migrated[_-]?baseline|progress/i);
    expect(preparation, "the Preparation client must carry no Account vocabulary or import").not.toMatch(/account|materialization/i);
    expect(progress, "the Progress client must carry no Account vocabulary or import").not.toMatch(/account|materialization/i);
    expect(progress, "the Progress client must carry no Preparation vocabulary, id or import").not.toMatch(/preparation/i);
    expect(preparation, "the Preparation client must carry no Progress vocabulary or import").not.toMatch(/progress/i);
    for (const s of sources) {
      const named = OWNER_CLIENT_MODULES.filter((re) => re.test(s.code));
      if (named.length > 1) expect([BARREL, COMPOSITION_ROOT], "only the barrel and the composition root may name more than one client").toContain(s.file);
    }
  });

  // The responsibility boundary and the cursor opacity of the Progress client, as structural detectors (each proven to bite).
  /** One logical request per call: no loop, no recursion, no cursor reset, no cursor taken from a response. */
  const PAGE_ORCHESTRATION = /\bwhile\b|\bdo\s*\{|\.fetchStudySessionSnapshotPage\(|cursor\s*:\s*undefined|delete\s+[\w.]+\.cursor|cursor\s*[:=]\s*[\w.]*\bnextCursor\b/;
  /** Every right-hand side assigned to a request cursor field, other than the caller's own cursor passed straight through. */
  const foreignCursorAssignments = (code: string): string[] =>
    [...code.matchAll(/\b(?:query|request)\.cursor\s*=\s*([^;]+);/g)].map((m) => m[1].trim()).filter((rhs) => rhs !== "request.cursor");
  /** The cursor is opaque: no decode / encode / parse primitive may exist in the client. */
  const CURSOR_DECODING = /\bBuffer\b|\batob\b|\btoa\b|\bbtoa\b|base64|JSON\.parse|decodeURIComponent|encodeURIComponent|\bTextDecoder\b|\bTextEncoder\b/;

  /** W4-N: the one-page discipline of the two new clients (their own fetch method names). */
  const REVIEW_ITEM_PAGE_ORCHESTRATION = /\bwhile\b|\bdo\s*\{|\.fetchReviewItemSnapshotPage\(|cursor\s*:\s*undefined|delete\s+[\w.]+\.cursor|cursor\s*[:=]\s*[\w.]*\bnextCursor\b/;
  const INSIGHTS_PAGE_ORCHESTRATION = /\bwhile\b|\bdo\s*\{|\.fetchInsightSnapshotPage\(|cursor\s*:\s*undefined|delete\s+[\w.]+\.cursor|cursor\s*[:=]\s*[\w.]*\bnextCursor\b/;

  it("W4-N: the review-item and insight clients are ONE page per call and treat the cursor as opaque — no loop, no restart, no decoding", () => {
    for (const [file, orchestration] of [[REVIEW_ITEM_CLIENT, REVIEW_ITEM_PAGE_ORCHESTRATION], [INSIGHTS_CLIENT, INSIGHTS_PAGE_ORCHESTRATION]] as const) {
      const client = sources.find((s) => s.file === file)!.code;
      expect(client.match(/\.getJson\(/g), `${file}: exactly one owner request per call`).toHaveLength(1);
      expect(client.match(orchestration), file).toBeNull();
      expect(client.match(CURSOR_DECODING), file).toBeNull();
      expect(client.match(/query\.cursor\s*=\s*request\.cursor\s*;/g), file).toHaveLength(1);
      expect(foreignCursorAssignments(client), file).toEqual([]);
    }
    // the detectors bite on each client's own restart / loop spelling
    expect(REVIEW_ITEM_PAGE_ORCHESTRATION.test("return this.fetchReviewItemSnapshotPage({ ...request, cursor: undefined });")).toBe(true);
    expect(INSIGHTS_PAGE_ORCHESTRATION.test("const again = await client.fetchInsightSnapshotPage({ userId });")).toBe(true);
    for (const re of [REVIEW_ITEM_PAGE_ORCHESTRATION, INSIGHTS_PAGE_ORCHESTRATION]) {
      expect(re.test("while (page.nextCursor) { page = await this.next(page.nextCursor); }")).toBe(true);
      expect(re.test("if (request.cursor !== undefined) query.cursor = request.cursor;")).toBe(false);
    }
  });

  it("the Progress client is ONE page per call and treats the cursor as opaque — no loop, no restart, no decoding", () => {
    const client = sources.find((s) => s.file === PROGRESS_CLIENT)!.code;
    expect(client.match(/\.getJson\(/g), "exactly one owner request per call").toHaveLength(1);
    expect(client.match(PAGE_ORCHESTRATION)).toBeNull();
    expect(client.match(CURSOR_DECODING)).toBeNull();
    // the cursor only ever travels verbatim from the caller's request into the query
    expect(client.match(/query\.cursor\s*=\s*request\.cursor\s*;/g)).toHaveLength(1);
    expect(foreignCursorAssignments(client)).toEqual([]);
  });

  it("…and those two detectors BITE on a synthetic restart / loop / decode, and pass the well-formed shape", () => {
    for (const positive of [
      "while (page.nextCursor) { page = await this.next(page.nextCursor); }",
      "return this.fetchStudySessionSnapshotPage({ ...request, cursor: undefined });",
      "const again = await client.fetchStudySessionSnapshotPage({ userId });",
      "delete request.cursor;",
      "const next = { userId, cursor: page.nextCursor };",
      "do { x(); } while (more);",
    ]) {
      expect(PAGE_ORCHESTRATION.test(positive), positive).toBe(true);
    }
    expect(PAGE_ORCHESTRATION.test("if (request.cursor !== undefined) query.cursor = request.cursor;")).toBe(false);
    // …a cursor taken from anything but the caller's own request is flagged, however the whitespace is spelled
    expect(foreignCursorAssignments("query.cursor = page.nextCursor;")).toEqual(["page.nextCursor"]);
    expect(foreignCursorAssignments("query.cursor   =   previous.nextCursor ;")).toEqual(["previous.nextCursor"]);
    expect(foreignCursorAssignments("query.cursor = request.cursor;")).toEqual([]);
    for (const positive of [
      'Buffer.from(cursor, "base64url")',
      "JSON.parse(decoded)",
      "atob(cursor)",
      "decodeURIComponent(cursor)",
      'cursor.toString("base64")',
      "new TextDecoder().decode(bytes)",
    ]) {
      expect(CURSOR_DECODING.test(positive), positive).toBe(true);
    }
    expect(CURSOR_DECODING.test("query.cursor = request.cursor;")).toBe(false);
  });

  it("ships no worker loop, scheduler, timer or process entrypoint (consumption is a bounded function, not a worker)", () => {
    const banned = /\bsetInterval\b|\bsetTimeout\b|while\s*\(\s*true\s*\)|for\s*\(\s*;\s*;\s*\)|\bnode-cron\b|\bcron\b/;
    expect(offenders(banned)).toEqual([]);
    // signal handling and process exit exist ONLY in the W4-K runner entry, the W4-O server entry, the W4-T rebuild entry (and the
    // standard DB-migration CLI guard)
    expect(offenders(/process\.on\(/, (f) => f !== RUNNER_ENTRY && f !== SERVER_ENTRY && f !== REBUILD_ENTRY)).toEqual([]);
    expect(offenders(/process\.exit/, (f) => f !== "src/db/migrate.ts" && f !== RUNNER_ENTRY && f !== SERVER_ENTRY && f !== REBUILD_ENTRY)).toEqual([]);
    const pkg = JSON.parse(readFileSync(join(pkgRoot, "package.json"), "utf8"));
    expect(pkg.bin).toBeUndefined();
    // W4-O: exactly ONE more script — `serve`, the read-server entry; W4-T: ONE more — `rebuild`, the operator CLI; still no
    // start / worker / dev
    expect(Object.keys(pkg.scripts)).not.toEqual(expect.arrayContaining(["start", "worker", "dev"]));
    expect(Object.keys(pkg.scripts).sort()).toEqual(["build", "db:migrate", "rebuild", "runner", "serve"]);
    expect(pkg.scripts.serve).toBe("tsx src/server-index.ts");
    expect(pkg.scripts.rebuild).toBe("tsx src/rebuild-index.ts");
    for (const entry of ["main.ts", "server.ts", "worker.ts", "app.ts", "runner.ts", "cli.ts"]) {
      expect(existsSync(join(srcRoot, entry)), entry).toBe(false);
    }
  });

  it("imports nothing from another service; @kpss/service-core only inside the shared helper and the three server files (W4-O two + the W10-P route), postgres never in the sources layer", () => {
    for (const s of sources) {
      const imports = [...s.code.matchAll(/(?:from|import)\s+["']([^"']+)["']/g)].map((m) => m[1]);
      for (const spec of imports) {
        if (spec.startsWith(".")) {
          expect(spec, `${s.file} -> ${spec}`).not.toMatch(/\.\.\/\.\.\/(?!src)/); // never leaves the package
          continue;
        }
        const allowed =
          spec === "@kpss/contracts" ||
          spec.startsWith("node:") ||
          (spec === "postgres" && !s.file.startsWith(SOURCES_DIR)) ||
          (spec === "@kpss/service-core" && (s.file === HTTP_HELPER || SERVER_FILES.includes(s.file)));
        expect(allowed, `${s.file} imports ${spec}`).toBe(true);
      }
    }
  });

  it("the sources layer has NO L4 coupling: siblings only, no store / engine / backbone / env, and the L4 layers do not import it", () => {
    const layer = sources.filter((s) => s.file.startsWith(SOURCES_DIR));
    expect(layer).toHaveLength(9);
    for (const s of layer) {
      for (const m of s.code.matchAll(/(?:from|import)\s+["'](\.[^"']*)["']/g)) {
        expect(m[1], `${s.file} imports ${m[1]}`).toMatch(/^\.\/[a-z-]+\.js$/);
      }
    }
    expect(
      scan(/apply-engine|checkpoint-store|gap-buffer|quarantine|subject-fence|attachSnapshotAtWatermark|event_backbone|EVENT_BACKBONE|READ_API_DATABASE_URL|createReadApiDbClient|createBackboneClient|BackboneReader|consumeBatchOnce|process\.env/, {
        skip: (f) => !f.startsWith(SOURCES_DIR),
      }),
    ).toEqual([]);
    // only the bootstrap components and the W4-K composition root import the clients: no other file outside sources/ and the barrel
    for (const s of sources.filter((x) => !x.file.startsWith(SOURCES_DIR) && x.file !== BARREL && !allowsBootstrap(x.file) && x.file !== COMPOSITION_ROOT)) {
      expect(s.code, s.file).not.toMatch(/from\s+["'][^"']*\/sources\//);
    }
  });

  it("the sources layer is STATELESS and derives nothing: no cache, no mutable module state, no UUID / hashing machinery", () => {
    const inLayer = { skip: (f: string) => !f.startsWith(SOURCES_DIR) };
    expect(scan(/\bnew\s+(?:Map|WeakMap|WeakRef)\b|\blocalStorage\b|\bcache\b|\bmemo(?:ize|ise)?\b/i, inLayer)).toEqual([]);
    expect(scan(/^(?:export\s+)?(?:let|var)\s/m, inLayer)).toEqual([]);
    expect(scan(/from\s+["'](?:node:)?crypto["']|from\s+["']uuid["']|\brandomUUID\b|\bcreateHash\b|\buuidv[345]\b/, inLayer)).toEqual([]);
  });

  it("reaches no foreign database: no Progress / analytics / Spring / generic DATABASE_URL access in shipped code", () => {
    const banned = /PROGRESS_DATABASE_URL|ANALYTICS_DATABASE_URL|(?<![A-Z_])DATABASE_URL|SPRING_DATASOURCE|SUPABASE|LEARNING_DATABASE_URL|PLANNER_DATABASE_URL|PREPARATION_DATABASE_URL|EXAMS_DATABASE_URL/;
    // the zero-fallback resolver's error TEXT names what it refuses; strip string literals for this check
    const noStrings = (code: string) => code.replace(/"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|`(?:[^`\\]|\\.)*`/g, '""');
    expect(offenders(banned, () => true, noStrings)).toEqual([]);
  });

  it("reads process.env only in config.ts (everything else receives its configuration explicitly)", () => {
    // config.ts reads it as its explicit default parameter; migrate.ts only the standard NODE_ENV CLI guard
    const stripNodeEnv = (code: string) => code.replace(/process\.env\.NODE_ENV/g, "");
    expect(offenders(/process\.env/, (f) => f !== "src/config.ts", stripNodeEnv)).toEqual([]);
  });

  it("owns no contract and no schema artefact: no .sql / .json-schema file in the package", () => {
    const files = walk(pkgRoot).map((f) => relative(pkgRoot, f).replace(/\\/g, "/"));
    expect(files.filter((f) => f.endsWith(".sql") || f.endsWith(".schema.json") || f.includes("contracts/"))).toEqual([]);
  });

  it("declares exactly the three runtime dependencies it needs (service-core only for the Stage-1 workload headers)", () => {
    const pkg = JSON.parse(readFileSync(join(pkgRoot, "package.json"), "utf8"));
    expect(Object.keys(pkg.dependencies).sort()).toEqual(["@kpss/contracts", "@kpss/service-core", "postgres"]);
    expect(pkg.name).toBe("@kpss/read-api");
  });

  it("adds no Spring migration for the Read API: the Flyway chain is V001–V012, the Account Lifecycle V013 / V014 / V015, the Knowledge Engine V016, the Question Bank V017, the Knowledge Engine shadow consumer V018, the Learning provisioning V019, the Planner provisioning V020, the Assessment provisioning V021 and the Exam Catalog scoring policy V022", () => {
    const dir = join(repoRoot, "services/spring-platform/platform-foundation/src/main/resources/db/migration");
    const migrations = readdirSync(dir).filter((f) => /^V\d+__.*\.sql$/.test(f));
    const versions = migrations.map((f) => Number(/^V(\d+)__/.exec(f)![1])).sort((a, b) => a - b);
    expect(versions).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22]);
    // V013 is the Wave 2 Account Lifecycle status-event / deletion-request migration and V014 the Account Lifecycle
    // transition matrix + restrictions (W2-OWN-1 / W2-OWN-2, decided 2026-11-11) and V015 the Account Lifecycle deletion grace
    // window (W2-OWN-5, decided 2026-11-11), V016 the Wave 5 W5-A Knowledge Engine provisioning, V017 the Wave 5 W5-K
    // Question Bank provisioning, V018 the Wave 5 W5-H Knowledge Engine shadow consumer, V019 the Wave 7 W7-A Learning
    // provisioning, V020 the Wave 8 W8-A Planner provisioning, V021 the Wave 9 W9-A Assessment provisioning and V022 the
    // Wave 9 W9-K Exam Catalog scoring policy — each pinned by name, and none ever touches a Read API / projection object
    // (the read-api owns no Spring migration)
    for (const [prefix, name] of [
      ["V013__", "V013__account_lifecycle_status_events_and_deletion_request.sql"],
      ["V014__", "V014__account_lifecycle_transition_matrix_and_restrictions.sql"],
      ["V015__", "V015__account_lifecycle_deletion_grace_window.sql"],
      ["V016__", "V016__provision_knowledge_engine.sql"],
      ["V017__", "V017__provision_question_bank.sql"],
      ["V018__", "V018__knowledge_engine_shadow_consumer.sql"],
      ["V019__", "V019__provision_learning.sql"],
      ["V020__", "V020__provision_planner.sql"],
      ["V021__", "V021__provision_assessment.sql"],
      ["V022__", "V022__exam_catalog_scoring_policy.sql"],
    ] as const) {
      const pinned = migrations.filter((f) => f.startsWith(prefix));
      expect(pinned).toEqual([name]);
      expect(readFileSync(join(dir, pinned[0]), "utf8")).not.toMatch(/read[_-]?api|learner_home|projection/i);
    }
    // and no other Spring module ships a migration directory
    const springModules = readdirSync(join(repoRoot, "services/spring-platform")).filter((n) => statSync(join(repoRoot, "services/spring-platform", n)).isDirectory());
    for (const m of springModules) {
      if (m === "platform-foundation") continue;
      expect(existsSync(join(repoRoot, "services/spring-platform", m, "src/main/resources/db/migration")), m).toBe(false);
    }
  });

  it("no other service names the Read API database variables (single owner)", () => {
    const servicesDir = join(repoRoot, "services");
    for (const svc of readdirSync(servicesDir)) {
      if (svc === "read-api" || svc === "spring-platform") continue;
      const base = join(servicesDir, svc);
      if (!statSync(base).isDirectory()) continue;
      for (const f of walk(base)) {
        if (!/\.(ts|tsx|js|mjs|cjs|json|yml|yaml|env)$/.test(f)) continue;
        expect(readFileSync(f, "utf8"), relative(repoRoot, f)).not.toMatch(/READ_API_DATABASE_URL/);
      }
    }
  });

  it("no other service names the Read API's Progress credential variable (single owner; Progress registers read-api in its own registry)", () => {
    const servicesDir = join(repoRoot, "services");
    for (const svc of readdirSync(servicesDir)) {
      if (svc === "read-api" || svc === "spring-platform") continue;
      const base = join(servicesDir, svc);
      if (!statSync(base).isDirectory()) continue;
      for (const f of walk(base)) {
        if (!/\.(ts|tsx|js|mjs|cjs|json|yml|yaml|env)$/.test(f)) continue;
        expect(readFileSync(f, "utf8"), relative(repoRoot, f)).not.toMatch(/READ_API_PROGRESS_SERVICE_SECRET/);
      }
    }
  });

  it("no other service names the Read API's Planner credential variable (single owner; Planner registers read-api in its own registry)", () => {
    const servicesDir = join(repoRoot, "services");
    for (const svc of readdirSync(servicesDir)) {
      if (svc === "read-api" || svc === "spring-platform") continue;
      const base = join(servicesDir, svc);
      if (!statSync(base).isDirectory()) continue;
      for (const f of walk(base)) {
        if (!/\.(ts|tsx|js|mjs|cjs|json|yml|yaml|env)$/.test(f)) continue;
        expect(readFileSync(f, "utf8"), relative(repoRoot, f)).not.toMatch(/READ_API_PLANNER_SERVICE_SECRET/);
      }
    }
  });

  it("no other service names the Read API's Exams credential variable (single owner; Exams registers read-api in its own registry)", () => {
    const servicesDir = join(repoRoot, "services");
    for (const svc of readdirSync(servicesDir)) {
      if (svc === "read-api" || svc === "spring-platform") continue;
      const base = join(servicesDir, svc);
      if (!statSync(base).isDirectory()) continue;
      for (const f of walk(base)) {
        if (!/\.(ts|tsx|js|mjs|cjs|json|yml|yaml|env)$/.test(f)) continue;
        expect(readFileSync(f, "utf8"), relative(repoRoot, f)).not.toMatch(/READ_API_EXAMS_SERVICE_SECRET/);
      }
    }
  });

  it("no other service names the Read API's Analytics credential variable (single owner; Analytics registers read-api in its own registry)", () => {
    const servicesDir = join(repoRoot, "services");
    for (const svc of readdirSync(servicesDir)) {
      if (svc === "read-api" || svc === "spring-platform") continue;
      const base = join(servicesDir, svc);
      if (!statSync(base).isDirectory()) continue;
      for (const f of walk(base)) {
        if (!/\.(ts|tsx|js|mjs|cjs|json|yml|yaml|env)$/.test(f)) continue;
        expect(readFileSync(f, "utf8"), relative(repoRoot, f)).not.toMatch(/READ_API_ANALYTICS_SERVICE_SECRET/);
      }
    }
  });

  it("registers read-api as the SOLE owner of its database variables in the boundary tooling", () => {
    const text = readFileSync(join(repoRoot, "scripts/check-core-runtime-boundaries.ts"), "utf8");
    expect(text).toMatch(/ownerKey:\s*"read-api"/);
    expect(text).toMatch(/envVars:\s*\["READ_API_DATABASE_URL",\s*"TEST_READ_API_DATABASE_URL"\]/);
    expect(text).toMatch(/allowedPathPrefixes:\s*\["services\/read-api\/"\]/);
    expect(text).toMatch(/"READ_API_DATABASE_URL",\s*\n\s*"TEST_READ_API_DATABASE_URL",\s*\n\];/);
  });
});

describe("W4-L Planner fence — the second source by exact files only", () => {
  /** Banned EVERYWHERE but the exact read-model / binding files: the Planner event and the planner L4 tables. */
  const PLANNER_BANNED_EVERYWHERE = /planner\.day\.changed|PLANNER_DAY_CHANGED|PlannerDayChanged|planner_day_changed|learner_home_planner/i;
  const PLANNER_VOCAB_FILES = [
    "src/db/migrate.ts",
    "src/projection/subject-fence.ts",
    "src/projection/planner-day-projector.ts",
    "src/projection/planner-day-snapshot.ts",
    PLANNER_DAYS_SOURCE,
    // W4-O: the read model reads the planner rows
    LEARNER_HOME_READ_MODEL,
    // W4-T: the version-wide operations purge / count them
    PROJECTION_VERSIONS,
    // W10-P: the AI learner-context read model reads today's program day and its tasks
    AI_LEARNER_CONTEXT_READ_MODEL,
  ];
  const allowsPlannerVocab = (f: string): boolean => PLANNER_VOCAB_FILES.includes(f);
  /** The Planner snapshot contract / client vocabulary: ONLY in the Planner client, the bootstrap allow-list and the composition root. */
  const PLANNER_SNAPSHOT_VOCAB = /planner_snapshot|PlannerSnapshot|PlannerDaySnapshot|planner_day_snapshot|getDaySnapshot|\/v1\/internal\/planner|PLANNER_DAY_SNAPSHOT/i;
  /** The Planner destination's configuration names: ONLY in config.ts. */
  const PLANNER_ENV_NAMES = /PLANNER_API_BASE_URL|READ_API_PLANNER_SERVICE_SECRET/;
  /** The Planner's OWN Stage-0 secret name: banned in EVERY file, no exemption. */
  const PLANNER_BARE_SECRET = /(?<![A-Z0-9_])PLANNER_SERVICE_SECRET/i;
  const PLANNER_PAGE_ORCHESTRATION = /\bwhile\b|\bdo\s*\{|\.fetchPlannerDaySnapshotPage\(|cursor\s*:\s*undefined|delete\s+[\w.]+\.cursor|cursor\s*[:=]\s*[\w.]*\bnextCursor\b/;
  const CURSOR_DECODING = /\bBuffer\b|\batob\b|\btoa\b|\bbtoa\b|base64|JSON\.parse|decodeURIComponent|encodeURIComponent|\bTextDecoder\b|\bTextEncoder\b/;
  const foreignCursorAssignments = (code: string): string[] =>
    [...code.matchAll(/\b(?:query|request)\.cursor\s*=\s*([^;]+);/g)].map((m) => m[1].trim()).filter((rhs) => rhs !== "request.cursor");

  it("the Planner event and the planner L4 tables appear ONLY in the exact read-model / binding files", () => {
    expect(scan(PLANNER_BANNED_EVERYWHERE, { skip: allowsPlannerVocab })).toEqual([]);
    expect(PLANNER_VOCAB_FILES.every((f) => !/[*?]/.test(f))).toBe(true);
    // non-vacuous: each allowed file really carries it
    for (const f of PLANNER_VOCAB_FILES) expect(sources.find((s) => s.file === f)!.code, f).toMatch(PLANNER_BANNED_EVERYWHERE);
    // W10-P: the AI read model is listed, its route file and a look-alike are not
    expect(allowsPlannerVocab(AI_LEARNER_CONTEXT_READ_MODEL)).toBe(true);
    expect(allowsPlannerVocab(AI_LEARNER_CONTEXT_ROUTE)).toBe(false);
    expect(allowsPlannerVocab("src/projection/ai-other.ts")).toBe(false);
    // only the binding subscribes to the event type
    expect(scan(/PLANNER_DAY_CHANGED_EVENT_TYPE/, { skip: (f) => f === PLANNER_DAYS_SOURCE })).toEqual([]);
  });

  it("the Planner snapshot vocabulary lives ONLY in the Planner client, the bootstrap allow-list and the composition root (and the barrel's re-export)", () => {
    expect(scan(PLANNER_SNAPSHOT_VOCAB, { skip: (f) => f === PLANNER_CLIENT || allowsBootstrap(f) || f === COMPOSITION_ROOT, transform: withoutApprovedPlannerSnapshotVocabulary })).toEqual([]);
    const client = sources.find((s) => s.file === PLANNER_CLIENT)!;
    expect(client.code.match(/\/v1\/internal\/planner\/days\/snapshot/g)).toHaveLength(1);
    expect(client.code).toMatch(/isPlannerDaySnapshotResponse/);
    const barrel = sources.find((s) => s.file === BARREL)!;
    expect(barrel.code).toMatch(/createPlannerSnapshotClient/);
    expect(withoutSourcesReexports(BARREL, barrel.code)).not.toMatch(/createPlannerSnapshotClient/);
    // the helper allowance is exact identifiers in the exact file
    const helper = sources.find((s) => s.file === PLANNER_SNAPSHOT_HELPER)!;
    for (const identifier of PLANNER_SNAPSHOT_HELPER_ALLOWED_IDENTIFIERS) expect(helper.code).toContain(identifier);
  });

  it("the Planner base URL and destination credential names live ONLY in config.ts, and the Planner's own secret name nowhere", () => {
    expect(scan(PLANNER_ENV_NAMES, { skip: (f) => f === CONFIG })).toEqual([]);
    expect(scan(PLANNER_BARE_SECRET)).toEqual([]);
    const config = sources.find((s) => s.file === CONFIG)!;
    expect(config.code).toMatch(/PLANNER_API_BASE_URL/);
    expect(config.code).toMatch(/READ_API_PLANNER_SERVICE_SECRET/);
  });

  it("the Planner client is ONE page per call and treats the cursor as opaque — no loop, no restart, no decoding", () => {
    const client = sources.find((s) => s.file === PLANNER_CLIENT)!.code;
    expect(client.match(/\.getJson\(/g), "exactly one owner request per call").toHaveLength(1);
    expect(client.match(PLANNER_PAGE_ORCHESTRATION)).toBeNull();
    expect(client.match(CURSOR_DECODING)).toBeNull();
    expect(client.match(/query\.cursor\s*=\s*request\.cursor\s*;/g)).toHaveLength(1);
    expect(foreignCursorAssignments(client)).toEqual([]);
  });

  it("…and every W4-L detector and allowance BITES", () => {
    // the planner event / read model outside an allowed file
    expect(allowsPlannerVocab("src/projection/apply-engine.ts")).toBe(false);
    expect(allowsPlannerVocab(COMPOSITION_ROOT)).toBe(false);
    for (const positive of ["planner.day.changed", "PLANNER_DAY_CHANGED_EVENT_TYPE", "validatePlannerDayChangedEvent(e)", "DELETE FROM learner_home_planner_days"]) {
      expect(PLANNER_BANNED_EVERYWHERE.test(positive), positive).toBe(true);
    }
    for (const negative of ["planner.days", "PlannerDayState", "createPlannerDayProjector", "PLANNER_DAYS_SOURCE_NAME"]) {
      expect(PLANNER_BANNED_EVERYWHERE.test(negative), negative).toBe(false);
    }
    // the snapshot vocabulary; the helper strip is exact (identifiers, file)
    for (const positive of ['"/v1/internal/planner/days/snapshot"', "isPlannerDaySnapshotResponse", "PLANNER_DAY_SNAPSHOT_MAX_LIMIT", "createPlannerSnapshotClient", "planner.getDaySnapshot"]) {
      expect(PLANNER_SNAPSHOT_VOCAB.test(positive), positive).toBe(true);
    }
    expect(PLANNER_SNAPSHOT_VOCAB.test(withoutApprovedPlannerSnapshotHelperVocabulary(PLANNER_SNAPSHOT_HELPER, "attachPlannerDaySnapshot(sql, o)"))).toBe(false);
    expect(PLANNER_SNAPSHOT_VOCAB.test(withoutApprovedPlannerSnapshotHelperVocabulary(PLANNER_SNAPSHOT_HELPER, "isPlannerDaySnapshotResponse(x)"))).toBe(true);
    expect(PLANNER_SNAPSHOT_VOCAB.test(withoutApprovedPlannerSnapshotHelperVocabulary("src/projection/other.ts", "attachPlannerDaySnapshot(sql, o)"))).toBe(true);
    // the Progress snapshot scan strips ONLY the two shared failure codes, ONLY in the Planner client
    expect(withoutPlannerSharedFailureCodes(PLANNER_CLIENT, "SNAPSHOT_STALE INVALID_CURSOR")).toBe(" ");
    expect(withoutPlannerSharedFailureCodes(PLANNER_CLIENT, '"snapshot_stale" | "invalid_cursor"')).toBe('"" | ""');
    expect(withoutPlannerSharedFailureCodes(PLANNER_CLIENT, "progress_snapshot")).toBe("progress_snapshot");
    expect(withoutPlannerSharedFailureCodes("src/runtime/composition.ts", "SNAPSHOT_STALE")).toBe("SNAPSHOT_STALE");
    expect(withoutPlannerSharedFailureCodes(EXAMS_CLIENT, "SNAPSHOT_STALE INVALID_CURSOR")).toBe(" ");
    expect(withoutPlannerSharedFailureCodes(EXAMS_CLIENT, "getStudySessionSnapshot()")).toBe("getStudySessionSnapshot()");
    expect(withoutPlannerSharedFailureCodes(PROGRESS_CLIENT, "SNAPSHOT_STALE")).toBe("SNAPSHOT_STALE");
    expect(SHARED_FAILURE_CODE_CLIENTS).toEqual([PLANNER_CLIENT, EXAMS_CLIENT, REVIEW_ITEM_CLIENT, INSIGHTS_CLIENT]);
    expect(/getStudySessionSnapshot/.test(withoutPlannerSharedFailureCodes(PLANNER_CLIENT, "getStudySessionSnapshot()"))).toBe(true);
    // env names and the bare secret
    for (const positive of ["env.PLANNER_API_BASE_URL", "READ_API_PLANNER_SERVICE_SECRET"]) expect(PLANNER_ENV_NAMES.test(positive), positive).toBe(true);
    for (const negative of ["PROGRESS_API_BASE_URL", "KPSS_PLATFORM_SERVICE_SECRET", "READ_API_SOURCE_TIMEOUT_MS"]) expect(PLANNER_ENV_NAMES.test(negative), negative).toBe(false);
    expect(PLANNER_BARE_SECRET.test("process.env.PLANNER_SERVICE_SECRET")).toBe(true);
    expect(PLANNER_BARE_SECRET.test("READ_API_PLANNER_SERVICE_SECRET")).toBe(false);
    // the one-page discipline
    for (const positive of [
      "while (page.nextCursor) { page = await this.next(page.nextCursor); }",
      "return this.fetchPlannerDaySnapshotPage({ ...request, cursor: undefined });",
      "const next = { userId, cursor: page.nextCursor };",
    ]) {
      expect(PLANNER_PAGE_ORCHESTRATION.test(positive), positive).toBe(true);
    }
    expect(PLANNER_PAGE_ORCHESTRATION.test("if (request.cursor !== undefined) query.cursor = request.cursor;")).toBe(false);
    // the four-client composition rule flags a non-root file wiring the Planner client with another
    const synthetic = [{ file: "src/runtime/projection-runner.ts", code: 'import "../sources/planner-snapshot-client.js"; import "../sources/progress-snapshot-client.js";' }];
    const multi = synthetic.filter((x) => [/progress-snapshot-client/, /planner-snapshot-client/].filter((re) => re.test(x.code)).length > 1 && ![BARREL, COMPOSITION_ROOT].includes(x.file));
    expect(multi).toHaveLength(1);
  });
});

describe("W4-M Exams fence — the third source by exact files only", () => {
  /** Banned EVERYWHERE but the exact read-model / binding files: the exam event and the exam L4 tables. */
  const EXAMS_BANNED_EVERYWHERE = /assessment\.exam\.changed|ASSESSMENT_EXAM_CHANGED|AssessmentExamChanged|assessment_exam_changed|learner_home_exam/i;
  const EXAMS_VOCAB_FILES = [
    "src/db/migrate.ts",
    "src/projection/subject-fence.ts",
    "src/projection/assessment-exam-projector.ts",
    "src/projection/assessment-exam-snapshot.ts",
    ASSESSMENT_EXAMS_SOURCE,
    // W4-O: the read model reads the exam rows
    LEARNER_HOME_READ_MODEL,
    // W4-T: the version-wide operations purge / count them
    PROJECTION_VERSIONS,
    // W10-P: the AI learner-context read model reads the recent exams and their subject nets
    AI_LEARNER_CONTEXT_READ_MODEL,
  ];
  const allowsExamsVocab = (f: string): boolean => EXAMS_VOCAB_FILES.includes(f);
  /** The Exams snapshot contract / client vocabulary: ONLY in the Exams client, the bootstrap allow-list and the composition root. */
  const EXAMS_SNAPSHOT_VOCAB = /exams?_snapshot|ExamsSnapshot|ExamSnapshot|getExamSnapshot|\/v1\/internal\/exams|ASSESSMENT_EXAM_SNAPSHOT/i;
  /** The Exams destination's configuration names: ONLY in config.ts. */
  const EXAMS_ENV_NAMES = /EXAMS_API_BASE_URL|READ_API_EXAMS_SERVICE_SECRET/;
  /** The Exams owner's OWN Stage-0 secret name: banned in EVERY file, no exemption. */
  const EXAMS_BARE_SECRET = /(?<![A-Z0-9_])EXAMS_SERVICE_SECRET/i;
  const EXAMS_PAGE_ORCHESTRATION = /\bwhile\b|\bdo\s*\{|\.fetchExamSnapshotPage\(|cursor\s*:\s*undefined|delete\s+[\w.]+\.cursor|cursor\s*[:=]\s*[\w.]*\bnextCursor\b/;
  const CURSOR_DECODING = /\bBuffer\b|\batob\b|\btoa\b|\bbtoa\b|base64|JSON\.parse|decodeURIComponent|encodeURIComponent|\bTextDecoder\b|\bTextEncoder\b/;
  const foreignCursorAssignments = (code: string): string[] =>
    [...code.matchAll(/\b(?:query|request)\.cursor\s*=\s*([^;]+);/g)].map((m) => m[1].trim()).filter((rhs) => rhs !== "request.cursor");

  it("the exam event and the exam L4 tables appear ONLY in the exact read-model / binding files", () => {
    expect(scan(EXAMS_BANNED_EVERYWHERE, { skip: allowsExamsVocab })).toEqual([]);
    expect(EXAMS_VOCAB_FILES.every((f) => !/[*?]/.test(f))).toBe(true);
    // non-vacuous: each allowed file really carries it
    for (const f of EXAMS_VOCAB_FILES) expect(sources.find((s) => s.file === f)!.code, f).toMatch(EXAMS_BANNED_EVERYWHERE);
    // W10-P: the AI read model is listed, its route file and a look-alike are not
    expect(allowsExamsVocab(AI_LEARNER_CONTEXT_READ_MODEL)).toBe(true);
    expect(allowsExamsVocab(AI_LEARNER_CONTEXT_ROUTE)).toBe(false);
    expect(allowsExamsVocab("src/projection/ai-other.ts")).toBe(false);
    // only the binding subscribes to the event type
    expect(scan(/ASSESSMENT_EXAM_CHANGED_EVENT_TYPE/, { skip: (f) => f === ASSESSMENT_EXAMS_SOURCE })).toEqual([]);
  });

  it("the Exams snapshot vocabulary lives ONLY in the Exams client, the bootstrap allow-list and the composition root (and the barrel's re-export)", () => {
    expect(scan(EXAMS_SNAPSHOT_VOCAB, { skip: (f) => f === EXAMS_CLIENT || allowsBootstrap(f) || f === COMPOSITION_ROOT, transform: withoutApprovedExamsSnapshotVocabulary })).toEqual([]);
    const client = sources.find((s) => s.file === EXAMS_CLIENT)!;
    expect(client.code.match(/\/v1\/internal\/exams\/snapshot/g)).toHaveLength(1);
    expect(client.code).toMatch(/isAssessmentExamSnapshotResponse/);
    const barrel = sources.find((s) => s.file === BARREL)!;
    expect(barrel.code).toMatch(/createExamsSnapshotClient/);
    expect(withoutSourcesReexports(BARREL, barrel.code)).not.toMatch(/createExamsSnapshotClient/);
    // the helper allowance is exact identifiers in the exact file
    const helper = sources.find((s) => s.file === EXAMS_SNAPSHOT_HELPER)!;
    for (const identifier of EXAMS_SNAPSHOT_HELPER_ALLOWED_IDENTIFIERS) expect(helper.code).toContain(identifier);
  });

  it("the Exams base URL and destination credential names live ONLY in config.ts, and the Exams owner's own secret name nowhere", () => {
    expect(scan(EXAMS_ENV_NAMES, { skip: (f) => f === CONFIG })).toEqual([]);
    expect(scan(EXAMS_BARE_SECRET)).toEqual([]);
    const config = sources.find((s) => s.file === CONFIG)!;
    expect(config.code).toMatch(/EXAMS_API_BASE_URL/);
    expect(config.code).toMatch(/READ_API_EXAMS_SERVICE_SECRET/);
  });

  it("the Exams client is ONE page per call and treats the cursor as opaque — no loop, no restart, no decoding", () => {
    const client = sources.find((s) => s.file === EXAMS_CLIENT)!.code;
    expect(client.match(/\.getJson\(/g), "exactly one owner request per call").toHaveLength(1);
    expect(client.match(EXAMS_PAGE_ORCHESTRATION)).toBeNull();
    expect(client.match(CURSOR_DECODING)).toBeNull();
    expect(client.match(/query\.cursor\s*=\s*request\.cursor\s*;/g)).toHaveLength(1);
    expect(foreignCursorAssignments(client)).toEqual([]);
  });

  it("…and every W4-M detector and allowance BITES", () => {
    // the exam event / read model outside an allowed file
    expect(allowsExamsVocab("src/projection/apply-engine.ts")).toBe(false);
    expect(allowsExamsVocab(COMPOSITION_ROOT)).toBe(false);
    expect(allowsExamsVocab("src/projection/planner-day-projector.ts")).toBe(false);
    for (const positive of ["assessment.exam.changed", "ASSESSMENT_EXAM_CHANGED_EVENT_TYPE", "validateAssessmentExamChangedEvent(e)", "DELETE FROM learner_home_exams", "learner_home_exam_subject_results"]) {
      expect(EXAMS_BANNED_EVERYWHERE.test(positive), positive).toBe(true);
    }
    for (const negative of ["assessment.exams", "AssessmentExamLiveState", "createAssessmentExamProjector", "ASSESSMENT_EXAMS_SOURCE_NAME", "learner_home_planner_days"]) {
      expect(EXAMS_BANNED_EVERYWHERE.test(negative), negative).toBe(false);
    }
    // the snapshot vocabulary; the helper strip is exact (identifiers, file)
    for (const positive of ['"/v1/internal/exams/snapshot"', "isAssessmentExamSnapshotResponse", "ASSESSMENT_EXAM_SNAPSHOT_MAX_LIMIT", "createExamsSnapshotClient", "assessment.getExamSnapshot", "fetchExamSnapshotPage"]) {
      expect(EXAMS_SNAPSHOT_VOCAB.test(positive), positive).toBe(true);
    }
    for (const negative of ["createAssessmentExamProjector", "AssessmentExamLiveState", "createPlannerSnapshotClient", "isPlannerDaySnapshotResponse"]) {
      expect(EXAMS_SNAPSHOT_VOCAB.test(negative), negative).toBe(false);
    }
    expect(EXAMS_SNAPSHOT_VOCAB.test(withoutApprovedExamsSnapshotHelperVocabulary(EXAMS_SNAPSHOT_HELPER, "attachAssessmentExamSnapshot(sql, o)"))).toBe(false);
    expect(EXAMS_SNAPSHOT_VOCAB.test(withoutApprovedExamsSnapshotHelperVocabulary(EXAMS_SNAPSHOT_HELPER, "isAssessmentExamSnapshotResponse(x)"))).toBe(true);
    expect(EXAMS_SNAPSHOT_VOCAB.test(withoutApprovedExamsSnapshotHelperVocabulary("src/projection/other.ts", "attachAssessmentExamSnapshot(sql, o)"))).toBe(true);
    // env names and the bare secret
    for (const positive of ["env.EXAMS_API_BASE_URL", "READ_API_EXAMS_SERVICE_SECRET"]) expect(EXAMS_ENV_NAMES.test(positive), positive).toBe(true);
    for (const negative of ["PLANNER_API_BASE_URL", "READ_API_PLANNER_SERVICE_SECRET", "READ_API_SOURCE_TIMEOUT_MS"]) expect(EXAMS_ENV_NAMES.test(negative), negative).toBe(false);
    expect(EXAMS_BARE_SECRET.test("process.env.EXAMS_SERVICE_SECRET")).toBe(true);
    expect(EXAMS_BARE_SECRET.test("READ_API_EXAMS_SERVICE_SECRET")).toBe(false);
    // the one-page discipline
    for (const positive of [
      "while (page.nextCursor) { page = await this.next(page.nextCursor); }",
      "return this.fetchExamSnapshotPage({ ...request, cursor: undefined });",
      "const next = { userId, cursor: page.nextCursor };",
    ]) {
      expect(EXAMS_PAGE_ORCHESTRATION.test(positive), positive).toBe(true);
    }
    expect(EXAMS_PAGE_ORCHESTRATION.test("if (request.cursor !== undefined) query.cursor = request.cursor;")).toBe(false);
    // the five-client composition rule flags a non-root file wiring the Exams client with another
    const synthetic = [{ file: "src/runtime/projection-runner.ts", code: 'import "../sources/exams-snapshot-client.js"; import "../sources/planner-snapshot-client.js";' }];
    const multi = synthetic.filter((x) => [/planner-snapshot-client/, /exams-snapshot-client/].filter((re) => re.test(x.code)).length > 1 && ![BARREL, COMPOSITION_ROOT].includes(x.file));
    expect(multi).toHaveLength(1);
    // the bootstrap and runtime allow-lists still bite on a look-alike file
    expect(allowsBootstrap("src/bootstrap/exams-snapshot-orchestrator.ts")).toBe(false);
    expect(RUNTIME_FILES.includes("src/projection/assessment-exam-projector.ts")).toBe(false);
  });
});

describe("W4-N review-item and insight fence — the fourth and fifth sources by exact files only", () => {
  /** Banned EVERYWHERE but the exact read-model / binding files: the review-item event and its L4 table. */
  const REVIEW_ITEM_BANNED_EVERYWHERE = /review\.item\.changed|REVIEW_ITEM_CHANGED|ReviewItemChanged|review_item_changed|learner_home_review_items/i;
  const REVIEW_ITEM_VOCAB_FILES = [
    "src/db/migrate.ts",
    "src/projection/subject-fence.ts",
    "src/projection/progress-review-item-projector.ts",
    "src/projection/progress-review-item-snapshot.ts",
    PROGRESS_REVIEW_ITEMS_SOURCE,
    // W4-O: the read model reads the review-item rows
    LEARNER_HOME_READ_MODEL,
    // W4-T: the version-wide operations purge / count them
    PROJECTION_VERSIONS,
    // W10-P: the AI learner-context read model counts the due review items
    AI_LEARNER_CONTEXT_READ_MODEL,
  ];
  const allowsReviewItemVocab = (f: string): boolean => REVIEW_ITEM_VOCAB_FILES.includes(f);
  /** Banned EVERYWHERE but the exact read-model / binding files: the insight event and its L4 table. */
  const INSIGHT_BANNED_EVERYWHERE = /insight\.changed|INSIGHT_CHANGED|InsightChanged|insight_changed|learner_home_insights/i;
  const INSIGHT_VOCAB_FILES = [
    "src/db/migrate.ts",
    "src/projection/subject-fence.ts",
    "src/projection/analytics-insight-projector.ts",
    "src/projection/analytics-insight-snapshot.ts",
    ANALYTICS_INSIGHTS_SOURCE,
    // W4-O: the read model reads the insight rows
    LEARNER_HOME_READ_MODEL,
    // W4-T: the version-wide operations purge / count them
    PROJECTION_VERSIONS,
  ];
  const allowsInsightVocab = (f: string): boolean => INSIGHT_VOCAB_FILES.includes(f);
  /** The snapshot contract / client vocabularies: ONLY in their own client, the bootstrap allow-list and the composition root. */
  const REVIEW_ITEM_SNAPSHOT_VOCAB = /review_?items?_snapshot|ReviewItemSnapshot|getReviewItemSnapshot|\/v1\/internal\/progress\/review-items|REVIEW_ITEM_SNAPSHOT/i;
  const INSIGHTS_SNAPSHOT_VOCAB = /insights?_snapshot|InsightsSnapshot|InsightSnapshot|getInsightSnapshot|\/v1\/internal\/insights|INSIGHT_SNAPSHOT/i;
  /** The Analytics destination's configuration names: ONLY in config.ts. */
  const ANALYTICS_ENV_NAMES = /ANALYTICS_API_BASE_URL|READ_API_ANALYTICS_SERVICE_SECRET/;
  /** The Analytics owner's OWN Stage-0 secret name: banned in EVERY file, no exemption. */
  const ANALYTICS_BARE_SECRET = /(?<![A-Z0-9_])ANALYTICS_SERVICE_SECRET/i;
  /** The review-item source reuses the Progress destination: no variable of its own may exist anywhere. */
  const REVIEW_ITEM_ENV_NAMES = /REVIEW_ITEMS?_API_BASE_URL|READ_API_REVIEW_ITEMS?_SERVICE_SECRET|REVIEW_ITEMS?_SERVICE_SECRET/i;

  it("the review-item / insight events and their L4 tables appear ONLY in the exact read-model / binding files", () => {
    expect(scan(REVIEW_ITEM_BANNED_EVERYWHERE, { skip: allowsReviewItemVocab })).toEqual([]);
    expect(scan(INSIGHT_BANNED_EVERYWHERE, { skip: allowsInsightVocab })).toEqual([]);
    expect([...REVIEW_ITEM_VOCAB_FILES, ...INSIGHT_VOCAB_FILES].every((f) => !/[*?]/.test(f))).toBe(true);
    // non-vacuous: each allowed file really carries it
    for (const f of REVIEW_ITEM_VOCAB_FILES) expect(sources.find((s) => s.file === f)!.code, f).toMatch(REVIEW_ITEM_BANNED_EVERYWHERE);
    for (const f of INSIGHT_VOCAB_FILES) expect(sources.find((s) => s.file === f)!.code, f).toMatch(INSIGHT_BANNED_EVERYWHERE);
    // W10-P: the AI read model counts review items but reads NO insight; its route file and a look-alike are in neither list
    expect(allowsReviewItemVocab(AI_LEARNER_CONTEXT_READ_MODEL)).toBe(true);
    expect(allowsInsightVocab(AI_LEARNER_CONTEXT_READ_MODEL)).toBe(false);
    for (const f of [AI_LEARNER_CONTEXT_ROUTE, "src/projection/ai-other.ts"]) {
      expect(allowsReviewItemVocab(f), f).toBe(false);
      expect(allowsInsightVocab(f), f).toBe(false);
    }
    // only each binding subscribes to its event type
    expect(scan(/REVIEW_ITEM_CHANGED_EVENT_TYPE/, { skip: (f) => f === PROGRESS_REVIEW_ITEMS_SOURCE })).toEqual([]);
    expect(scan(/INSIGHT_CHANGED_EVENT_TYPE/, { skip: (f) => f === ANALYTICS_INSIGHTS_SOURCE })).toEqual([]);
  });

  it("each snapshot vocabulary lives ONLY in its own client, the bootstrap allow-list and the composition root (and the barrel's re-export)", () => {
    expect(
      scan(REVIEW_ITEM_SNAPSHOT_VOCAB, { skip: (f) => f === REVIEW_ITEM_CLIENT || allowsBootstrap(f) || f === COMPOSITION_ROOT, transform: withoutApprovedReviewItemSnapshotVocabulary }),
    ).toEqual([]);
    expect(
      scan(INSIGHTS_SNAPSHOT_VOCAB, { skip: (f) => f === INSIGHTS_CLIENT || allowsBootstrap(f) || f === COMPOSITION_ROOT, transform: withoutApprovedInsightsSnapshotVocabulary }),
    ).toEqual([]);
    const reviewClient = sources.find((s) => s.file === REVIEW_ITEM_CLIENT)!;
    expect(reviewClient.code.match(/\/v1\/internal\/progress\/review-items\/snapshot/g)).toHaveLength(1);
    expect(reviewClient.code).toMatch(/isReviewItemSnapshotResponse/);
    const insightClient = sources.find((s) => s.file === INSIGHTS_CLIENT)!;
    expect(insightClient.code.match(/\/v1\/internal\/insights\/snapshot/g)).toHaveLength(1);
    expect(insightClient.code).toMatch(/isInsightSnapshotResponse/);
    const barrel = sources.find((s) => s.file === BARREL)!;
    for (const factory of ["createReviewItemSnapshotClient", "createInsightsSnapshotClient"]) {
      expect(barrel.code).toMatch(new RegExp(factory));
      expect(withoutSourcesReexports(BARREL, barrel.code)).not.toMatch(new RegExp(factory));
    }
    // the helper allowances are exact identifiers in the exact files
    const reviewHelper = sources.find((s) => s.file === REVIEW_ITEM_SNAPSHOT_HELPER)!;
    for (const identifier of REVIEW_ITEM_SNAPSHOT_HELPER_ALLOWED_IDENTIFIERS) expect(reviewHelper.code).toContain(identifier);
    const insightHelper = sources.find((s) => s.file === INSIGHTS_SNAPSHOT_HELPER)!;
    for (const identifier of INSIGHTS_SNAPSHOT_HELPER_ALLOWED_IDENTIFIERS) expect(insightHelper.code).toContain(identifier);
  });

  it("the Analytics names live ONLY in config.ts, the Analytics owner's own secret name nowhere, and the review-item source has NO variable of its own", () => {
    expect(scan(ANALYTICS_ENV_NAMES, { skip: (f) => f === CONFIG })).toEqual([]);
    expect(scan(ANALYTICS_BARE_SECRET)).toEqual([]);
    expect(scan(REVIEW_ITEM_ENV_NAMES)).toEqual([]);
    const config = sources.find((s) => s.file === CONFIG)!;
    expect(config.code).toMatch(/ANALYTICS_API_BASE_URL/);
    expect(config.code).toMatch(/READ_API_ANALYTICS_SERVICE_SECRET/);
  });

  it("…and every W4-N detector and allowance BITES", () => {
    // the events / read models outside an allowed file
    for (const f of ["src/projection/apply-engine.ts", COMPOSITION_ROOT, "src/projection/assessment-exam-projector.ts", ANALYTICS_INSIGHTS_SOURCE]) {
      expect(allowsReviewItemVocab(f), f).toBe(false);
    }
    for (const f of ["src/projection/apply-engine.ts", COMPOSITION_ROOT, "src/projection/progress-review-item-projector.ts", PROGRESS_REVIEW_ITEMS_SOURCE]) {
      expect(allowsInsightVocab(f), f).toBe(false);
    }
    for (const positive of ["review.item.changed", "REVIEW_ITEM_CHANGED_EVENT_TYPE", "validateReviewItemChangedEvent(e)", "DELETE FROM learner_home_review_items"]) {
      expect(REVIEW_ITEM_BANNED_EVERYWHERE.test(positive), positive).toBe(true);
    }
    for (const negative of ["progress.review_items", "ReviewItemLiveState", "createProgressReviewItemProjector", "PROGRESS_REVIEW_ITEMS_SOURCE_NAME", "learner_home_insights"]) {
      expect(REVIEW_ITEM_BANNED_EVERYWHERE.test(negative), negative).toBe(false);
    }
    for (const positive of ["insight.changed", "INSIGHT_CHANGED_EVENT_TYPE", "validateInsightChangedEvent(e)", "UPDATE learner_home_insights SET"]) {
      expect(INSIGHT_BANNED_EVERYWHERE.test(positive), positive).toBe(true);
    }
    for (const negative of ["analytics.insights", "InsightState", "createAnalyticsInsightProjector", "ANALYTICS_INSIGHTS_SOURCE_NAME", "learner_home_review_items"]) {
      expect(INSIGHT_BANNED_EVERYWHERE.test(negative), negative).toBe(false);
    }
    // the snapshot vocabularies; the helper strips are exact (identifiers, file)
    for (const positive of ['"/v1/internal/progress/review-items/snapshot"', "isReviewItemSnapshotResponse", "REVIEW_ITEM_SNAPSHOT_MAX_LIMIT", "createReviewItemSnapshotClient", "progress.getReviewItemSnapshot"]) {
      expect(REVIEW_ITEM_SNAPSHOT_VOCAB.test(positive), positive).toBe(true);
    }
    for (const positive of ['"/v1/internal/insights/snapshot"', "isInsightSnapshotResponse", "INSIGHT_SNAPSHOT_MAX_LIMIT", "createInsightsSnapshotClient", "analytics.getInsightSnapshot"]) {
      expect(INSIGHTS_SNAPSHOT_VOCAB.test(positive), positive).toBe(true);
    }
    for (const negative of ["createProgressReviewItemProjector", "ReviewItemLiveState", "createExamsSnapshotClient", "isStudySessionSnapshotItem"]) {
      expect(REVIEW_ITEM_SNAPSHOT_VOCAB.test(negative), negative).toBe(false);
      expect(INSIGHTS_SNAPSHOT_VOCAB.test(negative), negative).toBe(false);
    }
    expect(REVIEW_ITEM_SNAPSHOT_VOCAB.test(withoutApprovedReviewItemSnapshotHelperVocabulary(REVIEW_ITEM_SNAPSHOT_HELPER, "attachProgressReviewItemSnapshot(sql, o)"))).toBe(false);
    expect(REVIEW_ITEM_SNAPSHOT_VOCAB.test(withoutApprovedReviewItemSnapshotHelperVocabulary(REVIEW_ITEM_SNAPSHOT_HELPER, "isReviewItemSnapshotResponse(x)"))).toBe(true);
    expect(REVIEW_ITEM_SNAPSHOT_VOCAB.test(withoutApprovedReviewItemSnapshotHelperVocabulary("src/projection/other.ts", "attachProgressReviewItemSnapshot(sql, o)"))).toBe(true);
    expect(INSIGHTS_SNAPSHOT_VOCAB.test(withoutApprovedInsightsSnapshotHelperVocabulary(INSIGHTS_SNAPSHOT_HELPER, "attachAnalyticsInsightSnapshot(sql, o)"))).toBe(false);
    expect(INSIGHTS_SNAPSHOT_VOCAB.test(withoutApprovedInsightsSnapshotHelperVocabulary(INSIGHTS_SNAPSHOT_HELPER, "isInsightSnapshotResponse(x)"))).toBe(true);
    expect(INSIGHTS_SNAPSHOT_VOCAB.test(withoutApprovedInsightsSnapshotHelperVocabulary("src/projection/other.ts", "attachAnalyticsInsightSnapshot(sql, o)"))).toBe(true);
    // inside the Progress snapshot scan the review-item client loses ONLY its own exact route and the two shared codes
    const progressScan = (file: string, code: string): boolean => /\/v1\/internal\/progress|SNAPSHOT_STALE|INVALID_CURSOR|getStudySessionSnapshot|StudySessionSnapshot/i.test(withoutApprovedSnapshotSourcesVocabulary(file, code));
    expect(progressScan(REVIEW_ITEM_CLIENT, '"/v1/internal/progress/review-items/snapshot" SNAPSHOT_STALE INVALID_CURSOR')).toBe(false);
    expect(progressScan(REVIEW_ITEM_CLIENT, '"/v1/internal/progress/study-sessions/snapshot"')).toBe(true);
    expect(progressScan(REVIEW_ITEM_CLIENT, "isGetStudySessionSnapshotResponse(page)")).toBe(true);
    expect(progressScan(INSIGHTS_CLIENT, '"/v1/internal/progress/review-items/snapshot"')).toBe(true);
    expect(progressScan("src/projection/other.ts", '"/v1/internal/progress/review-items/snapshot"')).toBe(true);
    // env names and the bare secret
    for (const positive of ["env.ANALYTICS_API_BASE_URL", "READ_API_ANALYTICS_SERVICE_SECRET"]) expect(ANALYTICS_ENV_NAMES.test(positive), positive).toBe(true);
    for (const negative of ["ANALYTICS_DATABASE_URL", "READ_API_EXAMS_SERVICE_SECRET", "READ_API_SOURCE_TIMEOUT_MS"]) expect(ANALYTICS_ENV_NAMES.test(negative), negative).toBe(false);
    expect(ANALYTICS_BARE_SECRET.test("process.env.ANALYTICS_SERVICE_SECRET")).toBe(true);
    expect(ANALYTICS_BARE_SECRET.test("READ_API_ANALYTICS_SERVICE_SECRET")).toBe(false);
    for (const positive of ["REVIEW_ITEMS_API_BASE_URL", "READ_API_REVIEW_ITEM_SERVICE_SECRET"]) expect(REVIEW_ITEM_ENV_NAMES.test(positive), positive).toBe(true);
    expect(REVIEW_ITEM_ENV_NAMES.test("READ_API_PROGRESS_SERVICE_SECRET")).toBe(false);
    // the seven-client composition rule flags a non-root file wiring a new client with another
    for (const pair of [
      'import "../sources/review-item-snapshot-client.js"; import "../sources/progress-snapshot-client.js";',
      'import "../sources/insights-snapshot-client.js"; import "../sources/exams-snapshot-client.js";',
    ]) {
      const synthetic = [{ file: "src/runtime/projection-runner.ts", code: pair }];
      expect(synthetic.filter((x) => OWNER_CLIENT_MODULES.filter((re) => re.test(x.code)).length > 1 && ![BARREL, COMPOSITION_ROOT].includes(x.file))).toHaveLength(1);
    }
    // the bootstrap and runtime allow-lists still bite on a look-alike file
    expect(allowsBootstrap("src/bootstrap/review-item-snapshot-orchestrator.ts")).toBe(false);
    expect(allowsBootstrap("src/bootstrap/insight-snapshot-fetcher.ts")).toBe(false);
    expect(RUNTIME_FILES.includes("src/projection/progress-review-item-projector.ts")).toBe(false);
    expect(RUNTIME_FILES.includes("src/projection/analytics-insight-projector.ts")).toBe(false);
    expect(SHARED_FAILURE_CODE_CLIENTS.includes(PROGRESS_CLIENT)).toBe(false);
  });
});

describe("W4-K runtime fence — one composition root, one entry point, nothing else", () => {
  it("the runtime allow-list names exact files only and every listed file ships", () => {
    expect(RUNTIME_FILES.every((f) => !/[*?]/.test(f))).toBe(true);
    expect(sources.map((s) => s.file)).toEqual(expect.arrayContaining(RUNTIME_FILES));
    // nothing else lives in src/runtime/
    expect(sources.map((s) => s.file).filter((f) => f.startsWith("src/runtime/") && !RUNTIME_FILES.includes(f))).toEqual([]);
  });

  it("the composition root is the ONLY non-barrel file that wires more than one owner client — and it wires all seven", () => {
    const multi = sources
      .filter((s) => OWNER_CLIENT_MODULES.filter((re) => re.test(s.code)).length > 1)
      .map((s) => s.file)
      .sort();
    expect(multi).toEqual([COMPOSITION_ROOT, BARREL].sort());
    const root = sources.find((s) => s.file === COMPOSITION_ROOT)!.code;
    for (const factory of [
      "createMaterializationEligibilityClient",
      "createMigratedBaselineClient",
      "createProgressSnapshotClient",
      "createPlannerSnapshotClient",
      "createExamsSnapshotClient",
      "createReviewItemSnapshotClient",
      "createInsightsSnapshotClient",
    ]) {
      expect(root).toMatch(new RegExp(`\\b${factory}\\(`));
    }
    // …and it binds ALL FIVE ordered sources into the one consume pass and gives each its own bootstrap target
    expect(root).toMatch(/\bstudySessionsSourceBinding\(/);
    expect(root).toMatch(/\bplannerDaysSourceBinding\(/);
    expect(root).toMatch(/\bassessmentExamsSourceBinding\(/);
    expect(root).toMatch(/\bprogressReviewItemsSourceBinding\(/);
    expect(root).toMatch(/\banalyticsInsightsSourceBinding\(/);
    expect(root).toMatch(/source:\s*STUDY_SESSIONS_SOURCE_NAME/);
    expect(root).toMatch(/source:\s*PLANNER_DAYS_SOURCE_NAME/);
    expect(root).toMatch(/source:\s*ASSESSMENT_EXAMS_SOURCE_NAME/);
    expect(root).toMatch(/source:\s*PROGRESS_REVIEW_ITEMS_SOURCE_NAME/);
    expect(root).toMatch(/source:\s*ANALYTICS_INSIGHTS_SOURCE_NAME/);
    // the review-item client is configured from the SAME Progress settings (one destination, one pair credential)
    expect(root).toMatch(/createReviewItemSnapshotClient\(\{\s*\.\.\.parts\.progress\s*\}\)/);
    expect(root).toMatch(/createInsightsSnapshotClient\(\{\s*\.\.\.parts\.analytics\s*\}\)/);
  });

  it("the runner entry only composes: it imports config, migrations, the composition root and the runner — and reads no env itself", () => {
    const entry = sources.find((s) => s.file === RUNNER_ENTRY)!.code;
    const imports = [...entry.matchAll(/from\s+["']([^"']+)["']/g)].map((m) => m[1]).sort();
    expect(imports).toEqual(["./config.js", "./db/migrate.js", "./runtime/composition.js", "./runtime/projection-runner.js"]);
    expect(entry).not.toMatch(/process\.env/);
  });

  it("waits / timers exist ONLY in the runner loop, the approved snapshot retry pacing and the runner's shutdown grace (and the HTTP request deadline)", () => {
    const TIMERS = /\bscheduler\.wait\b|timers\/promises|\bAbortSignal\.timeout\b/;
    // the runner loop, the snapshot restart pacing, the runner's shutdown grace and the shared HTTP helper's per-request deadline
    // (W4-L: the restart pacing moved, unchanged, from the Progress fetcher into the ONE paged-snapshot core both adapters use)
    const allowed = ["src/runtime/projection-runner.ts", "src/bootstrap/paged-snapshot-fetcher.ts", RUNNER_ENTRY, HTTP_HELPER];
    expect(offenders(TIMERS, (f) => !allowed.includes(f))).toEqual([]);
    // non-vacuous: every approved file really uses one, and the detector bites on a synthetic offender
    for (const f of allowed) expect(sources.find((s) => s.file === f)!.code).toMatch(TIMERS);
    expect(TIMERS.test('import { scheduler } from "node:timers/promises"; await scheduler.wait(5);')).toBe(true);
    // the adapters own no timer of their own: a wait in either is flagged
    for (const adapter of [
      "src/bootstrap/progress-snapshot-fetcher.ts",
      "src/bootstrap/planner-snapshot-fetcher.ts",
      "src/bootstrap/exams-snapshot-fetcher.ts",
      "src/bootstrap/review-item-snapshot-fetcher.ts",
      "src/bootstrap/insights-snapshot-fetcher.ts",
    ]) {
      expect(allowed.includes(adapter), adapter).toBe(false);
      expect(sources.find((x) => x.file === adapter)!.code, adapter).not.toMatch(TIMERS);
    }
  });

  it("…and those detectors BITE: a signal handler or an exit anywhere else is flagged", () => {
    const synthetic = [{ file: "src/runtime/projection-runner.ts", code: "process.on('SIGTERM', stop); process.exit(0);" }];
    expect(synthetic.filter((s) => s.file !== RUNNER_ENTRY && /process\.on\(/.test(s.code))).toHaveLength(1);
    expect(synthetic.filter((s) => s.file !== RUNNER_ENTRY && s.file !== "src/db/migrate.ts" && /process\.exit/.test(s.code))).toHaveLength(1);
  });
});

describe("W4-O read surface fence — one read model, one server file, one route file, one entry", () => {
  /** Every HTTP route registration verb on a server object. */
  const ROUTE_REGISTRATION = /\b\w+\.(?:get|post|put|patch|delete)\(\s*([^,]+),/g;
  const registrations = (code: string): string[] => [...code.matchAll(ROUTE_REGISTRATION)].map((m) => m[1].trim());
  /** A write statement and the table it targets. */
  const WRITE_TARGETS = /\b(?:INSERT\s+INTO|(?<!DO\s)UPDATE|DELETE\s+FROM)\s+([a-z_]+)/gi;
  const writeTargets = (code: string): string[] => [...code.matchAll(WRITE_TARGETS)].map((m) => m[1]);
  /** SQL text of any kind. */
  const SQL_TEXT = /\b(?:SELECT|INSERT\s+INTO|UPDATE\s+\w+\s+SET|DELETE\s+FROM)\b/;
  /** The projection-read-only opt-in of `@kpss/service-core` (only owners' snapshot caller policies may pass it). */
  const PROJECTION_READ_OPT_IN = /allowProjectionReadCaller/;
  /** The server's configuration names. */
  const SERVER_ENV_NAMES = /READ_API_PORT|READ_API_SERVICE_AUTH_CALLERS_JSON/;
  /** W4-O finding: the read-server process must never migrate — no migration runner, no DDL. */
  const MIGRATION_OR_DDL = /\brunReadApiMigrations\b|\bmigrateReadApiDb\b|\b(?:CREATE|ALTER|DROP)\s+(?:TABLE|INDEX|SCHEMA)\b|\bpg_advisory/i;

  it("the W4-O files are exact, ship, and nothing else lives in src/server/", () => {
    for (const f of [LEARNER_HOME_READ_MODEL, AI_LEARNER_CONTEXT_READ_MODEL, ...SERVER_FILES, SERVER_ENTRY]) {
      expect(f, f).not.toMatch(/[*?]/);
      expect(sources.map((s) => s.file), f).toContain(f);
    }
    expect(sources.map((s) => s.file).filter((f) => f.startsWith("src/server/")).sort()).toEqual([...SERVER_FILES].sort());
    // the entry is not one of the banned generic names and is the only top-level file besides the barrel, config, the runner and
    // (W4-T) the rebuild entry
    expect(sources.map((s) => s.file).filter((f) => /^src\/[^/]+\.ts$/.test(f)).sort()).toEqual([CONFIG, BARREL, RUNNER_ENTRY, SERVER_ENTRY, REBUILD_ENTRY].sort());
  });

  it("the server registers EXACTLY the two health probes and each route file EXACTLY its one GET (LearnerHome; W10-P: the AI learner context); no other file registers a route", () => {
    const server = sources.find((s) => s.file === READ_SERVER)!.code;
    const route = sources.find((s) => s.file === LEARNER_HOME_ROUTE)!.code;
    const aiRoute = sources.find((s) => s.file === AI_LEARNER_CONTEXT_ROUTE)!.code;
    expect(registrations(server)).toEqual(['"/health/live"', '"/health/ready"']);
    expect(server.match(/\bregisterLearnerHomeRoute\(/g)).toHaveLength(1);
    expect(server.match(/\bregisterAiLearnerContextRoute\(/g)).toHaveLength(1);
    expect(server.match(/\bregister\w*Route\(/g)).toHaveLength(2);
    expect(server.match(/\bnew\s+HttpServer\(/g)).toHaveLength(1);
    expect(registrations(route)).toEqual(["LEARNER_HOME_ROUTE_PATH"]);
    expect(route).toMatch(/server\.get\(LEARNER_HOME_ROUTE_PATH,/);
    expect(registrations(aiRoute)).toEqual(["AI_LEARNER_CONTEXT_ROUTE_PATH"]);
    expect(aiRoute).toMatch(/server\.get\(AI_LEARNER_CONTEXT_ROUTE_PATH,/);
    // each route is spelled through the contract constant only — never a literal path in any server file
    for (const f of SERVER_FILES) expect(sources.find((s) => s.file === f)!.code, f).not.toMatch(/["'`]\/v1\//);
    // W10-P bite: a third registration, or a literal path, in the server or the AI route file is flagged
    expect(("registerLearnerHomeRoute(s, d); registerAiLearnerContextRoute(s, d); registerAdminRoute(s, d);".match(/\bregister\w*Route\(/g) ?? []).length).toBe(3);
    expect(registrations('server.get(AI_LEARNER_CONTEXT_ROUTE_PATH, h); server.get("/v1/internal/ai-learner-context", h);')).toEqual(["AI_LEARNER_CONTEXT_ROUTE_PATH", '"/v1/internal/ai-learner-context"']);
    expect('server.get("/v1/internal/ai-learner-context", h)').toMatch(/["'`]\/v1\//);
    // no other shipped file builds a server or registers a route
    expect(offenders(/\bnew\s+HttpServer\(|\bHttpServer\b/, (f) => !SERVER_FILES.includes(f))).toEqual([]);
    expect(sources.filter((s) => !SERVER_FILES.includes(s.file) && /\bserver\.(?:get|post|put|patch|delete)\(/.test(s.code)).map((s) => s.file)).toEqual([]);
  });

  it("the route authorizes exactly caller `core` through the contract constant and never opts into the projection-read-only caller", () => {
    const route = sources.find((s) => s.file === LEARNER_HOME_ROUTE)!.code;
    expect(route).toMatch(/new\s+Set\(\[LEARNER_HOME_CALLER\]\)/);
    expect(route).toMatch(/requireServiceAuth\(ctx,\s*policy\)/);
    expect(route).toMatch(/isLearnerHomeRequest\(/);
    expect(offenders(PROJECTION_READ_OPT_IN)).toEqual([]);
    // strict Stage 1: the server passes no legacy secret, and no file reads a Stage-0 style read-api secret name
    expect(sources.find((s) => s.file === READ_SERVER)!.code).toMatch(/legacySecret:\s*undefined/);
    expect(offenders(/READ_API_SERVICE_SECRET\b/)).toEqual([]);
  });

  it("W10-P/W10-K: the AI route authorizes exactly caller `ai-api` through the contract constant and H's `allowAiPlatformReadCaller: true` opt-in — never `core`, never the projection-read-only opt-in — and names no table and no scope key", () => {
    const aiRoute = sources.find((s) => s.file === AI_LEARNER_CONTEXT_ROUTE)!.code;
    /** The AI route's caller rule: exactly the `ai-api` constant, authenticated first, never core, never the opt-in. */
    const aiCallerRuleHolds = (code: string): boolean =>
      /new\s+Set\(\[AI_LEARNER_CONTEXT_CALLER\]\)/.test(code) &&
      /requireServiceAuth\(ctx,\s*policy,\s*\{\s*allowAiPlatformReadCaller:\s*true\s*\}\s*\)/.test(code) &&
      !/LEARNER_HOME_CALLER|["'`]core["'`]/.test(code) &&
      !PROJECTION_READ_OPT_IN.test(code) &&
      (code.match(/new\s+Set\(/g) ?? []).length === 1;
    expect(aiCallerRuleHolds(aiRoute)).toBe(true);
    expect(aiRoute).toMatch(/isGetAiLearnerContextRequest\(/);
    // it delegates: no LearnerHome vocabulary, no scope key, no SQL
    expect(aiRoute).not.toMatch(/learner_home|LearnerHome|preparation[_-]?id|preparationId/i);
    expect(aiRoute).not.toMatch(SQL_TEXT);
    // bite: core added to the allowlist, the opt-in, a second set, or no authentication is each flagged
    for (const bad of [
      aiRoute.replace("new Set([AI_LEARNER_CONTEXT_CALLER])", 'new Set([AI_LEARNER_CONTEXT_CALLER, "core"])'),
      aiRoute.replace("new Set([AI_LEARNER_CONTEXT_CALLER])", "new Set([AI_LEARNER_CONTEXT_CALLER, LEARNER_HOME_CALLER])"),
      aiRoute.replace("requireServiceAuth(ctx, policy, { allowAiPlatformReadCaller: true })", "requireServiceAuth(ctx, policy)"),
      aiRoute.replace("requireServiceAuth(ctx, policy, { allowAiPlatformReadCaller: true })", "requireServiceAuth(ctx, policy, { allowProjectionReadCaller: true })"),
      aiRoute.replace("requireServiceAuth(ctx, policy, { allowAiPlatformReadCaller: true })", "requireServiceAuth(ctx, policy, { allowAiPlatformReadCaller: false })"),
      aiRoute.replace("requireServiceAuth(ctx, policy, { allowAiPlatformReadCaller: true })", "principalOf(ctx)"),
      `${aiRoute}\nconst extra = new Set(["core"]);`,
    ]) {
      expect(bad).not.toBe(aiRoute);
      expect(aiCallerRuleHolds(bad)).toBe(false);
    }
  });

  it("the server and route files hold NO SQL (they delegate to the read model) and the read model writes ONLY its Preparation scope cache", () => {
    for (const f of SERVER_FILES) expect(sources.find((s) => s.file === f)!.code, f).not.toMatch(SQL_TEXT);
    const model = sources.find((s) => s.file === LEARNER_HOME_READ_MODEL)!.code;
    expect(writeTargets(model).sort()).toEqual(["learner_home_preparations", "learner_home_preparations"]);
    // non-vacuous: the model really reads all five source tables, the checkpoints and the cache, inside a read-only snapshot
    for (const table of [
      "learner_home_study_sessions",
      "learner_home_planner_days",
      "learner_home_planner_tasks",
      "learner_home_exams",
      "learner_home_exam_subject_results",
      "learner_home_review_items",
      "learner_home_insights",
      "learner_home_preparations",
      "projection_checkpoints",
    ]) {
      expect(model, table).toMatch(new RegExp(`FROM\\s+${table}\\b`));
    }
    expect(model).toMatch(/ISOLATION LEVEL REPEATABLE READ READ ONLY/);
    // the shared formulas are used, not re-implemented
    for (const fn of ["composeLearnerHomeTiles", "computeStreakEndingAt", "computeLearnerHomeDisciplineScore", "countDueReviewItems", "selectAtRiskReviewItems", "selectActiveInsight", "deriveLearnerHomeWeekSummary", "deriveLearnerHomeExamTrend", "isLearnerHomeResponse"]) {
      expect(model, fn).toMatch(new RegExp(`\\b${fn}\\(`));
    }
    expect(model).not.toMatch(/\b0\.5\s*\*|\b0\.3\s*\*|\b0\.2\s*\*/);
    // W10-P: the AI learner-context read model WRITES NOTHING — SELECT only, inside its own read-only snapshot at the pointer
    const aiModel = sources.find((s) => s.file === AI_LEARNER_CONTEXT_READ_MODEL)!.code;
    const aiModelIsReadOnly = (code: string): boolean =>
      writeTargets(code).length === 0 &&
      !/\b(?:INSERT|UPDATE|DELETE|CREATE|ALTER)\b/.test(code) &&
      /ISOLATION LEVEL REPEATABLE READ READ ONLY/.test(code) &&
      /readActiveProjectionVersion\(tx,/.test(code);
    expect(writeTargets(aiModel)).toEqual([]);
    expect(aiModelIsReadOnly(aiModel)).toBe(true);
    // non-vacuous: it really reads the four source tables, the checkpoints and the scope cache — and no insight
    for (const table of [
      "learner_home_study_sessions",
      "learner_home_planner_days",
      "learner_home_planner_tasks",
      "learner_home_exams",
      "learner_home_exam_subject_results",
      "learner_home_review_items",
      "learner_home_preparations",
      "projection_checkpoints",
    ]) {
      expect(aiModel, table).toMatch(new RegExp(`FROM\\s+${table}\\b`));
    }
    expect(aiModel).not.toMatch(/learner_home_insights/);
    expect(aiModel).not.toMatch(/\brecordLearnerHomePreparation\(/);
    // bite: a planted write, DDL, a lost snapshot mode or a lost pointer read is each flagged
    for (const bad of [
      `${aiModel}\nawait tx\`INSERT INTO learner_home_preparations (projection_version) VALUES (1)\`;`,
      `${aiModel}\nawait tx\`UPDATE projection_checkpoints SET stream_state = 'LIVE'\`;`,
      `${aiModel}\nawait tx\`DELETE FROM learner_home_study_sessions\`;`,
      `${aiModel}\nawait tx\`CREATE TABLE ai_cache (a int)\`;`,
      aiModel.split("ISOLATION LEVEL REPEATABLE READ READ ONLY").join("ISOLATION LEVEL READ COMMITTED"),
      aiModel.split("readActiveProjectionVersion(tx,").join("readActiveProjectionVersion(sql,"),
    ]) {
      expect(bad).not.toBe(aiModel);
      expect(aiModelIsReadOnly(bad)).toBe(false);
    }
  });

  it("the Preparation scope cache is written ONLY from the composition root's baseline port (never derived, never from the server)", () => {
    expect(offenders(/\brecordLearnerHomePreparation\(/, (f) => f !== LEARNER_HOME_READ_MODEL && f !== COMPOSITION_ROOT)).toEqual([]);
    const root = sources.find((s) => s.file === COMPOSITION_ROOT)!.code;
    // W4-T: recorded at the version the wiring is built for (the active version, or v_next while a rebuild bootstraps it) —
    // still only the owner's stated answer, still exactly these two calls
    expect(root).toMatch(/recordLearnerHomePreparation\(l4,\s*projection,\s*userId,\s*answer\.preparationId\)/);
    expect(root).toMatch(/recordLearnerHomePreparation\(l4,\s*projection,\s*userId,\s*null\)/);
    expect(root.match(/\brecordLearnerHomePreparation\(/g)).toHaveLength(2);
    // W4-O finding: the scope-repair work list is consumed ONLY by the composition root, as a runner duty that re-resolves
    // through the SAME precondition resolver (so the scope is still only ever written by the baseline port above)
    expect(offenders(/\blistLearnersMissingPreparationScope\(/, (f) => f !== LEARNER_HOME_READ_MODEL && f !== COMPOSITION_ROOT)).toEqual([]);
    // W4-T: the listing resolves the active version first (`async`), then lists at it
    expect(root).toMatch(
      /source:\s*PREPARATION_SCOPE_REPAIR_DUTY,\s*listWarmingLearners:\s*async\s*\(limit,\s*exclude\)\s*=>\s*listLearnersMissingPreparationScope\(l4,\s*\{\s*projection:\s*await activeProjection\(\),/,
    );
    expect(root).toMatch(/const resolution = await preconditions\.resolve\(userId\);/);
  });

  it("the server entry only composes: config, the L4 client and the server file — NO migrations — and reads no env itself; the barrel exposes no server", () => {
    const entry = sources.find((s) => s.file === SERVER_ENTRY)!.code;
    const imports = [...entry.matchAll(/from\s+["']([^"']+)["']/g)].map((m) => m[1]).sort();
    expect(imports).toEqual(["./config.js", "./db/client.js", "./server/read-api-server.js"]);
    // W4-O finding (DDL at server start contended with the worker's locks): the server process never migrates — the entry
    // and both server files hold no migration runner and no DDL; the server only checks, read-only, that the schema exists
    for (const f of [SERVER_ENTRY, ...SERVER_FILES]) expect(sources.find((s) => s.file === f)!.code, f).not.toMatch(MIGRATION_OR_DDL);
    const server = sources.find((s) => s.file === READ_SERVER)!.code;
    expect(server).toMatch(/import \{ missingReadServerSchemaTables \} from "\.\.\/db\/migrate\.js";/);
    expect([...server.matchAll(/from\s+["']\.\.\/db\/migrate\.js["']/g)]).toHaveLength(1);
    expect(entry).not.toMatch(/process\.env/);
    expect(entry).not.toMatch(/createBackboneClient|EVENT_BACKBONE|\/sources\//);
    const barrel = sources.find((s) => s.file === BARREL)!.code;
    expect(barrel).not.toMatch(/from\s+["']\.\/server/);
    expect(barrel).not.toMatch(/server-index/);
    // the server's configuration names: in config.ts, and the registry NAME only as the server's error label
    expect(scan(SERVER_ENV_NAMES, { skip: (f) => f === CONFIG || f === READ_SERVER })).toEqual([]);
    expect(sources.find((s) => s.file === READ_SERVER)!.code).not.toMatch(/READ_API_PORT/);
  });

  it("…and every W4-O detector and allowance BITES", () => {
    // the Preparation-scope strip is exact: tokens, files
    const banned = /preparation[_-]?id|preparationId|PreparationBaseline|MigratedBaseline|migrated-baseline|\/v1\/internal\/preparation/i;
    expect(banned.test(withoutApprovedPreparationScope("src/db/migrate.ts", "preparation_id UUID NOT NULL"))).toBe(false);
    expect(banned.test(withoutApprovedPreparationScope(LEARNER_HOME_READ_MODEL, "const preparationId = row.preparation_id;"))).toBe(false);
    expect(banned.test(withoutApprovedPreparationScope(LEARNER_HOME_READ_MODEL, "createMigratedBaselineClient()"))).toBe(true);
    expect(banned.test(withoutApprovedPreparationScope("src/db/migrate.ts", '"/v1/internal/preparation/migrated-baseline"'))).toBe(true);
    expect(banned.test(withoutApprovedPreparationScope(LEARNER_HOME_ROUTE, "const preparationId = x;"))).toBe(true);
    // W10-P: the strip removes the scope tokens in the AI read model, NOT in its route file (nor in a look-alike)
    expect(banned.test(withoutApprovedPreparationScope(AI_LEARNER_CONTEXT_READ_MODEL, "const preparationId = row.preparation_id;"))).toBe(false);
    expect(banned.test(withoutApprovedPreparationScope(AI_LEARNER_CONTEXT_READ_MODEL, "createMigratedBaselineClient()"))).toBe(true);
    expect(banned.test(withoutApprovedPreparationScope(AI_LEARNER_CONTEXT_ROUTE, "const preparationId = x;"))).toBe(true);
    expect(banned.test(withoutApprovedPreparationScope("src/projection/ai-other.ts", "preparation_id"))).toBe(true);
    expect(banned.test(withoutApprovedPreparationScope(READ_SERVER, "preparation_id"))).toBe(true);
    expect(banned.test(withoutApprovedPreparationScope(LEARNER_HOME_READ_MODEL, "FROM learner_home_preparations"))).toBe(false);
    expect(banned.test(withoutApprovedPreparationScope(LEARNER_HOME_READ_MODEL, "selectedPreparation_id"))).toBe(true);
    // the listen strip is exact: one call spelling, one file; a raw node:http server is flagged even there
    const httpBanned = /\bcreateServer\b|from\s+["'](?:node:)?https?["']|\bexpress\b|\bfastify\b|\bhono\b|\.listen\(|\bRestClient\b|\bWebClient\b/;
    expect(httpBanned.test(withoutApprovedServerListen(READ_SERVER, "return server.listen(port, host);"))).toBe(false);
    expect(httpBanned.test(withoutApprovedServerListen(READ_SERVER, 'import { createServer } from "node:http";'))).toBe(true);
    expect(httpBanned.test(withoutApprovedServerListen(READ_SERVER, "app.listen(3000)"))).toBe(true);
    expect(httpBanned.test(withoutApprovedServerListen(LEARNER_HOME_ROUTE, "return server.listen(port, host);"))).toBe(true);
    expect(httpBanned.test(withoutApprovedServerListen(SERVER_ENTRY, "await server.listen(port);"))).toBe(true);
    // the vocabulary allowances do not extend to the entry or to a look-alike server file
    expect(STUDY_SESSION_VOCAB_FILES_FOR_BITE.includes(SERVER_ENTRY)).toBe(false);
    expect(STUDY_SESSION_VOCAB_FILES_FOR_BITE.includes("src/server/learner-home-other-route.ts")).toBe(false);
    expect(SERVER_FILES.includes("src/server/admin-route.ts")).toBe(false);
    expect(SERVER_FILES.includes(SERVER_ENTRY)).toBe(false);
    // the service-core import allowance names exactly four files (W10-P: + the AI route file); the entry, the read models and
    // the composition root still may not import it
    const mayImportServiceCore = (f: string): boolean => f === HTTP_HELPER || SERVER_FILES.includes(f);
    expect([HTTP_HELPER, ...SERVER_FILES]).toHaveLength(4);
    expect(sources.map((s) => s.file).filter(mayImportServiceCore).sort()).toEqual([HTTP_HELPER, ...SERVER_FILES].sort());
    expect(mayImportServiceCore(AI_LEARNER_CONTEXT_ROUTE)).toBe(true);
    expect(mayImportServiceCore(SERVER_ENTRY)).toBe(false);
    expect(mayImportServiceCore(LEARNER_HOME_READ_MODEL)).toBe(false);
    expect(mayImportServiceCore(AI_LEARNER_CONTEXT_READ_MODEL)).toBe(false);
    expect(mayImportServiceCore(COMPOSITION_ROOT)).toBe(false);
    expect(SERVER_FILES.includes("src/server/ai-other-route.ts")).toBe(false);
    // route registrations, write targets, SQL text and the opt-in are each detected
    expect(registrations('server.get("/health/live", h); server.post("/v1/internal/x", h);')).toEqual(['"/health/live"', '"/v1/internal/x"']);
    expect(writeTargets("UPDATE learner_home_insights SET title = 'x'")).toEqual(["learner_home_insights"]);
    expect(writeTargets("DELETE FROM learner_home_review_items WHERE user_id = $1")).toEqual(["learner_home_review_items"]);
    expect(writeTargets("ON CONFLICT (a) DO UPDATE SET b = EXCLUDED.b")).toEqual([]);
    expect(SQL_TEXT.test("await sql`SELECT 1`")).toBe(true);
    expect(PROJECTION_READ_OPT_IN.test("requireServiceAuth(ctx, policy, { allowProjectionReadCaller: true })")).toBe(true);
    expect(SERVER_ENV_NAMES.test("env.READ_API_PORT")).toBe(true);
    expect(SERVER_ENV_NAMES.test("READ_API_DATABASE_URL")).toBe(false);
    // the no-migration detector bites on the former server-entry line and on any DDL / migration lock spelling
    expect(MIGRATION_OR_DDL.test("    await runReadApiMigrations(sql);")).toBe(true);
    expect(MIGRATION_OR_DDL.test('import { migrateReadApiDb } from "./db/migrate.js";')).toBe(true);
    expect(MIGRATION_OR_DDL.test("await sql`ALTER TABLE projection_gap_buffer DROP CONSTRAINT x`")).toBe(true);
    expect(MIGRATION_OR_DDL.test("await sql`create index if not exists i on t (a)`")).toBe(true);
    expect(MIGRATION_OR_DDL.test("SELECT pg_advisory_xact_lock(1)")).toBe(true);
    expect(MIGRATION_OR_DDL.test("const missing = await missingReadServerSchemaTables(options.sql);")).toBe(false);
    // the served route literal would be counted as an eighth owner route by the route-inventory scan
    const routes = new Set(['const P = "/v1/internal/learner-home";'].flatMap((c) => c.match(/\/v1\/internal\/[A-Za-z0-9_\-/]*/g) ?? []));
    expect([...routes]).toEqual(["/v1/internal/learner-home"]);
  });
});

describe("W4-T rebuild fence — a pointer file, a version-operations file, a source-agnostic workflow, one more entry", () => {
  /** A write statement and the table it targets (the W4-O detector, repeated here so the block stands alone). */
  const WRITE_TARGETS = /\b(?:INSERT\s+INTO|(?<!DO\s)UPDATE|DELETE\s+FROM)\s+([a-z_]+)/gi;
  const writeTargets = (code: string): string[] => [...code.matchAll(WRITE_TARGETS)].map((m) => m[1]);
  /** DDL of any kind (the schema belongs to the migration alone). */
  const DDL = /\b(?:CREATE|ALTER|DROP)\s+(?:TABLE|INDEX|SCHEMA)\b/i;
  /** Any source / LearnerHome vocabulary: the workflow must stay source-agnostic. */
  const SOURCE_VOCAB = /learner_home|LearnerHome|study|planner|exam|review_item|reviewItem|insight|preparation/i;
  /** Owner contact of any kind. */
  const OWNER_CONTACT = /\/sources\/|\/bootstrap\/|\bfetch\b|\/v1\//;
  const W4T_FILES: readonly string[] = [PROJECTION_POINTER, PROJECTION_VERSIONS, REBUILD_WORKFLOW, REBUILD_ENTRY];
  const code = (file: string): string => sources.find((s) => s.file === file)!.code;
  const importsOf = (text: string): string[] => [...text.matchAll(/from\s+["']([^"']+)["']/g)].map((m) => m[1]).sort();
  /** A DELETE that returns row columns to the process (W4-T decision T5: purges count, they never materialise rows). */
  const MATERIALISING_DELETE = /\bRETURNING\s+(?!1\b)[a-z_]+/i;
  /** Schema migration from the rebuild CLI (W4-T decision T8: it only checks the schema read-only). */
  const CLI_MIGRATES = /\brunReadApiMigrations\b|\bmigrateReadApiDb\b/;
  /** The dual-apply targets must be resolved AFTER the fetch (see consumer-batch `resolveTargets`). */
  const resolvesTargetsAfterFetch = (text: string): boolean => {
    const fetchAt = text.indexOf(".fetchBatch(");
    const resolveAt = text.indexOf("resolveTargets()");
    return fetchAt >= 0 && resolveAt > fetchAt;
  };

  it("the W4-T files are exact, ship, and nothing else lives in src/rebuild/", () => {
    for (const f of W4T_FILES) {
      expect(f, f).not.toMatch(/[*?]/);
      expect(sources.map((s) => s.file), f).toContain(f);
    }
    expect(sources.map((s) => s.file).filter((f) => f.startsWith("src/rebuild/"))).toEqual([REBUILD_WORKFLOW]);
  });

  it("the workflow is source-agnostic: no source vocabulary, no owner contact, and only the generic substrate imports", () => {
    const workflow = code(REBUILD_WORKFLOW);
    expect(workflow).not.toMatch(SOURCE_VOCAB);
    expect(workflow).not.toMatch(OWNER_CONTACT);
    expect(importsOf(workflow)).toEqual(
      [
        // W4-T decision T7: the resume-row insert takes the learner's SHARED purge guard (the generic substrate's)
        "../projection/checkpoint-store.js",
        "../projection/errors.js",
        "../projection/model.js",
        "../projection/observability.js",
        "../projection/projection-pointer.js",
        "../projection/projection-versions.js",
        "node:crypto",
        "postgres",
      ].sort(),
    );
    // the pointer module is generic too
    expect(code(PROJECTION_POINTER)).not.toMatch(SOURCE_VOCAB);
    expect(code(PROJECTION_POINTER)).not.toMatch(OWNER_CONTACT);
  });

  it("the workflow writes ONLY its own record and resume rows; ONLY the pointer module writes the pointer; no DDL outside the migration", () => {
    expect([...new Set(writeTargets(code(REBUILD_WORKFLOW)))].sort()).toEqual(["projection_rebuild_learners", "projection_rebuilds"]);
    expect([...new Set(writeTargets(code(PROJECTION_POINTER)))]).toEqual(["projection_pointer"]);
    const writesOf = (table: string) => sources.filter((s) => writeTargets(s.code).includes(table)).map((s) => s.file).sort();
    expect(writesOf("projection_pointer")).toEqual([PROJECTION_POINTER]);
    expect(writesOf("projection_rebuilds")).toEqual([REBUILD_WORKFLOW]);
    // the resume rows: the workflow, and the user purge (a fenced learner leaves no row behind)
    expect(writesOf("projection_rebuild_learners")).toEqual([REBUILD_WORKFLOW, "src/projection/subject-fence.ts"].sort());
    for (const f of W4T_FILES) expect(code(f), f).not.toMatch(DDL);
    // the version-wide file only DELETEs (purge) and reads (counts)
    expect(code(PROJECTION_VERSIONS)).not.toMatch(/\bINSERT\s+INTO\b|(?<!DO\s)\bUPDATE\s+[a-z_]+\s+SET\b/i);
  });

  it("the version purge lives ONLY in projection-versions.ts and is called ONLY by the workflow; the pointer is switched ONLY by the workflow", () => {
    expect(offenders(/\bpurgeProjectionVersionRows\(/, (f) => f !== PROJECTION_VERSIONS && f !== REBUILD_WORKFLOW)).toEqual([]);
    expect(code(REBUILD_WORKFLOW)).toMatch(/\bpurgeProjectionVersionRows\(tx,/);
    // W4-T decision T3: the retired-version sweep has the same single home and single caller
    expect(offenders(/\bpurgeProjectionVersionsBelow\(/, (f) => f !== PROJECTION_VERSIONS && f !== REBUILD_WORKFLOW)).toEqual([]);
    expect(code(REBUILD_WORKFLOW)).toMatch(/\bpurgeProjectionVersionsBelow\(tx,/);
    // W4-T decision T5: a purge counts its deletes and never materialises the deleted rows in the process
    expect(code(PROJECTION_VERSIONS)).not.toMatch(MATERIALISING_DELETE);
    // W4-T decision T7: the resume-row insert runs under the learner's purge guard
    expect(code(REBUILD_WORKFLOW)).toMatch(/\bacquireUserGuard\(tx, userId\)/);
    expect(offenders(/\bswitchProjectionPointer\(/, (f) => f !== PROJECTION_POINTER && f !== REBUILD_WORKFLOW)).toEqual([]);
    expect(code(REBUILD_WORKFLOW)).toMatch(/\bswitchProjectionPointer\(tx,/);
  });

  it("the read model and the runtime READ the pointer: the read model inside its own snapshot, the consume pass after its fetch", () => {
    expect(code(LEARNER_HOME_READ_MODEL)).toMatch(/readActiveProjectionVersion\(tx,/);
    const root = code(COMPOSITION_ROOT);
    expect(root).toMatch(/\breadActiveProjectionVersion\(l4,/);
    expect(root).toMatch(/\breadLiveProjectionVersions\(l4,/);
    expect(root).toMatch(/resolveTargets:\s*consumeTargets/);
    expect(resolvesTargetsAfterFetch(code("src/backbone/consumer-batch.ts"))).toBe(true);
    // the composition root wires the workflow (and the CLI only through the runtime)
    expect(root).toMatch(/\bcreateProjectionRebuild\(/);
    expect(offenders(/\bcreateProjectionRebuild\(/, (f) => f !== COMPOSITION_ROOT && f !== REBUILD_WORKFLOW)).toEqual([]);
  });

  it("the rebuild entry only composes: config, a read-only schema check, the composition root and the workflow's exit codes — and reads no env itself", () => {
    const entry = code(REBUILD_ENTRY);
    expect(importsOf(entry)).toEqual(["./config.js", "./db/migrate.js", "./rebuild/projection-rebuild.js", "./runtime/composition.js"]);
    expect(entry).toMatch(/import \{ rebuildExitCode, REBUILD_EXIT_CODES \} from "\.\/rebuild\/projection-rebuild\.js";/);
    // W4-T decision T8: it never migrates beside the live worker — a read-only catalog check, refused when unmigrated
    expect(entry).toMatch(/import \{ missingRebuildSchemaRelations \} from "\.\/db\/migrate\.js";/);
    expect(entry).not.toMatch(CLI_MIGRATES);
    expect(entry).not.toMatch(DDL);
    expect(entry).not.toMatch(/process\.env/);
    expect(entry).not.toMatch(OWNER_CONTACT);
    // it resolves the owner destinations through config.ts like the runner, but names no read-model vocabulary
    expect(entry).not.toMatch(/learner_home|LearnerHome/i);
    expect(sources.find((s) => s.file === BARREL)!.code).not.toMatch(/rebuild-index/);
  });

  it("…and every W4-T detector and allowance BITES", () => {
    // vocabulary / owner contact in the workflow
    expect(SOURCE_VOCAB.test("DELETE FROM learner_home_study_sessions")).toBe(true);
    expect(SOURCE_VOCAB.test("PLANNER_DAYS_SOURCE_NAME")).toBe(true);
    expect(OWNER_CONTACT.test('import { createProgressSnapshotClient } from "../sources/progress-snapshot-client.js";')).toBe(true);
    expect(OWNER_CONTACT.test('import { createPreconditionResolver } from "../bootstrap/index.js";')).toBe(true);
    // write targets: a pointer write from the workflow and a source-table write are both visible
    expect(writeTargets("UPDATE projection_pointer SET active_version = 2")).toEqual(["projection_pointer"]);
    expect(writeTargets("INSERT INTO learner_home_insights (a) VALUES (1)")).toEqual(["learner_home_insights"]);
    expect(DDL.test("await tx`CREATE TABLE IF NOT EXISTS x (a int)`")).toBe(true);
    // the allow-lists are exact files: a look-alike is not allowed
    for (const lookAlike of ["src/rebuild/other.ts", "src/projection/projection-versions-v2.ts", "src/rebuild.ts"]) {
      expect(W4T_FILES.includes(lookAlike), lookAlike).toBe(false);
    }
    expect(STUDY_SESSION_VOCAB_FILES_FOR_BITE.includes(REBUILD_WORKFLOW)).toBe(false);
    expect(STUDY_SESSION_VOCAB_FILES_FOR_BITE.includes(REBUILD_ENTRY)).toBe(false);
    expect(STUDY_SESSION_VOCAB_FILES_FOR_BITE.includes(PROJECTION_POINTER)).toBe(false);
    expect(STUDY_SESSION_VOCAB_FILES_FOR_BITE.includes(PROJECTION_VERSIONS)).toBe(true);
    // the after-fetch order detector bites on a resolution before the fetch
    expect(resolvesTargetsAfterFetch("const t = await o.resolveTargets(); const m = await o.reader.fetchBatch(s, n);")).toBe(false);
    expect(resolvesTargetsAfterFetch("const m = await o.reader.fetchBatch(s, n); const t = await o.resolveTargets();")).toBe(true);
    // a purge that returns row columns, and a migrating CLI, are both visible
    expect(MATERIALISING_DELETE.test("DELETE FROM projection_gap_buffer WHERE a = $1 RETURNING sequence")).toBe(true);
    expect(MATERIALISING_DELETE.test("WITH d AS (DELETE FROM t WHERE a = $1 RETURNING 1) SELECT count(*)::int AS n FROM d")).toBe(false);
    expect(CLI_MIGRATES.test("    await runReadApiMigrations(runtime.l4);")).toBe(true);
    expect(CLI_MIGRATES.test("const missing = await missingRebuildSchemaRelations(runtime.l4);")).toBe(false);
    // the entry import list is exact: an owner client import would change it
    expect(importsOf('import { a } from "./config.js"; import { b } from "./sources/x.js";')).toEqual(["./config.js", "./sources/x.js"]);
  });
});

describe("W4-B configuration — zero fallback, distinct logical databases", () => {
  const l4 = "postgres://u:p@db-host:5432/read_api";
  const bb = "postgres://u:p@db-host:5432/event_backbone";

  it("READ_API_DATABASE_URL is required and has NO fallback to any other variable", () => {
    expect(() => resolveReadApiDatabaseUrl({})).toThrow(/READ_API_DATABASE_URL is required/);
    for (const other of ["DATABASE_URL", "PROGRESS_DATABASE_URL", "ANALYTICS_DATABASE_URL", "EVENT_BACKBONE_DATABASE_URL", "TEST_READ_API_DATABASE_URL"]) {
      expect(() => resolveReadApiDatabaseUrl({ [other]: l4 }), other).toThrow();
    }
    expect(resolveReadApiDatabaseUrl({ READ_API_DATABASE_URL: ` ${l4} ` })).toBe(l4);
    expect(() => resolveReadApiDatabaseUrl({ READ_API_DATABASE_URL: "   " })).toThrow();
  });

  it("EVENT_BACKBONE_DATABASE_URL is required to consume and has NO fallback", () => {
    expect(() => resolveEventBackboneDatabaseUrl({})).toThrow(/EVENT_BACKBONE_DATABASE_URL is required/);
    expect(() => resolveEventBackboneDatabaseUrl({ READ_API_DATABASE_URL: l4, DATABASE_URL: bb })).toThrow();
    expect(resolveEventBackboneDatabaseUrl({ EVENT_BACKBONE_DATABASE_URL: bb })).toBe(bb);
  });

  it("the L4 store must be a DISTINCT logical database from the backbone and from every other *_DATABASE_URL", () => {
    expect(resolveReadApiConfig({ READ_API_DATABASE_URL: l4, EVENT_BACKBONE_DATABASE_URL: bb })).toEqual({ readApiDatabaseUrl: l4, eventBackboneDatabaseUrl: bb });
    expect(() => resolveReadApiConfig({ READ_API_DATABASE_URL: l4, EVENT_BACKBONE_DATABASE_URL: l4 })).toThrow(/DISTINCT logical database from the event backbone/);
    // same database reached through different spelling (case, default port, credentials)
    expect(() => resolveReadApiConfig({ READ_API_DATABASE_URL: l4, EVENT_BACKBONE_DATABASE_URL: "postgres://x:y@DB-HOST/read_api" })).toThrow(/DISTINCT/);
    for (const other of ["PROGRESS_DATABASE_URL", "ANALYTICS_DATABASE_URL", "DATABASE_URL", "GAME_DATABASE_URL"]) {
      expect(() => resolveReadApiConfig({ READ_API_DATABASE_URL: l4, EVENT_BACKBONE_DATABASE_URL: bb, [other]: l4 }), other).toThrow(/must not resolve to the same logical database/);
    }
    // a different database elsewhere is fine
    expect(() => resolveReadApiConfig({ READ_API_DATABASE_URL: l4, EVENT_BACKBONE_DATABASE_URL: bb, PROGRESS_DATABASE_URL: "postgres://u:p@db-host:5432/progress" })).not.toThrow();
  });

  it("a missing variable in resolveReadApiConfig fails closed (never a silent default)", () => {
    expect(() => resolveReadApiConfig({ EVENT_BACKBONE_DATABASE_URL: bb })).toThrow(/READ_API_DATABASE_URL/);
    expect(() => resolveReadApiConfig({ READ_API_DATABASE_URL: l4 })).toThrow(/EVENT_BACKBONE_DATABASE_URL/);
  });
});
