/**
 * W6-Q (WAVE6_EXECUTION_BRIEF §4 "W6-Q", §1 C10 / C11(b) / C24, D-W6-3) — the NODE half of the Question Bank publication
 * parity and secure-plane characterization, driven as a one-shot child process by the Spring ITs in
 * `services/spring-platform/platform-question-bank/src/test/java/dev/kpssos/platform/questionbank/`:
 *   - `publication/QuestionBankPublicationParityIT.java` (step `pool`);
 *   - `derivation/SecureArtifactCrossRuntimeIT.java` (step `derive`).
 *
 * Two steps (argv):
 *
 *  `pool` — the parity TARGET (C11(b)): the question pool content-api serves today, read from the REAL in-repo
 *    `@kpss/study-content` package (`getQuestionPool()` / `getContentVersion()`, the same specifier content-api's routes
 *    import), never from the Spring side's checked-in export. Per item only the learner-visible fields plus the answer the
 *    grading check needs (`legacyId`, `subject`, `prompt`, `correct`, `distractors`; `sectionTitle` and the explanation are
 *    never emitted). The non-pool challenges and their reasons come from the REAL W5-N exporter
 *    (`buildStudyContentPoolExport`, computed live from the same package).
 *
 *  `derive` — the TypeScript mirror `deriveQuestionArtifacts` (`packages/contracts/src/question-delivery.ts`) over the rows
 *    the Spring import STORED, read here directly from the local Question Bank database through the context's own roles:
 *    the learner-safe `question_version ⋈ question` rows as the RUNTIME role, the answer-key rows as the SECURE reader role
 *    (decision T6, the same split the Spring deriver uses). Every row's `contentHash` is re-verified by rebuilding the
 *    contract `QuestionBankPublishedQuestionBody` (C24: Node verifies, it never trusts the stored hash). Returns, per
 *    version, the RFC 8785 canonical JSON (`keCanonicalJson`) of the learner artifact, the attempt-serving snapshot and the
 *    secure grading artifact; the Java side compares them byte for byte with its own `QuestionArtifactDeriver.derive()`.
 *
 * Protocol (`CrossRuntimeNode`): one JSON object on stdin, one `XRT-RESULT <json>` line on stdout. Local hosts only (a
 * non-local URL is refused before a connection opens); synthetic role passwords only; no environment variable carries a
 * database URL. The output carries question content and answer-key ids: it is test-only and is never written to a file by
 * this driver. Placement: under `__tests__` (test code for the Core-runtime boundary scan); not a vitest file.
 */

import { createHash } from "node:crypto";
import {
  deriveQuestionArtifacts,
  keCanonicalJson,
  questionBankContentHashInput,
  type QuestionDeliverySecretRow,
  type QuestionDeliveryVersionRow,
} from "@kpss/contracts";
import { getContentVersion, getQuestionPool } from "@kpss/study-content";
import { buildStudyContentPoolExport } from "../../../../scripts/qb/export-study-content-pool";
import { connect, emitResult, fail, readStdinJson } from "./core-db";

function requiredString(value: unknown, name: string): string {
  if (typeof value !== "string" || value === "") throw new Error(`${name} is required`);
  return value;
}

function sha256Hex(text: string): string {
  return createHash("sha256").update(text, "utf8").digest("hex");
}

// ---------------------------------------------------------------------------------------------------------------------
// pool
// ---------------------------------------------------------------------------------------------------------------------

function pool(): Record<string, unknown> {
  const version = getContentVersion();
  const items = getQuestionPool().map((item) => ({
    legacyId: item.id,
    subject: item.subjectSlug,
    prompt: item.prompt,
    correct: item.correct,
    distractors: [...item.distractors],
  }));
  const exported = buildStudyContentPoolExport();
  if (exported.revision !== version.revision) throw new Error("the W5-N exporter and getContentVersion() disagree on the revision");
  return {
    revision: version.revision,
    contentVersion: version.version,
    totalQuestions: version.totalQuestions,
    items,
    nonPoolChallenges: exported.nonPoolChallenges.map((c) => ({ legacyId: c.legacyId, subject: c.subject, reason: c.reason })),
  };
}

// ---------------------------------------------------------------------------------------------------------------------
// derive
// ---------------------------------------------------------------------------------------------------------------------

interface StoredVersionRow {
  question_version_id: string;
  question_id: string;
  publish_sequence: number;
  origin: string;
  subject: string;
  stem: string;
  options: string;
  difficulty: string | null;
  concept_ids: string;
  rationale_release_policy: string;
  released_rationale: string | null;
  content_hash: string;
  published_at: string;
}

interface StoredSecretRow {
  question_version_id: string;
  answer_key: string;
  rubric: string | null;
  unreleased_rationale: string | null;
}

async function derive(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const runtime = connect(requiredString(input.runtimeUrl, "runtimeUrl"));
  const secure = connect(requiredString(input.secureUrl, "secureUrl"));
  try {
    const versionRows = await runtime.unsafe<StoredVersionRow[]>(
      `SELECT v.id::text AS question_version_id, v.question_id::text AS question_id, v.publish_sequence, v.origin, q.subject, v.stem,
              v.options::text AS options, v.difficulty, array_to_json(v.concept_ids)::text AS concept_ids, v.rationale_release_policy,
              v.released_rationale, v.content_hash,
              to_char(v.published_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS published_at
         FROM question_bank.question_version v JOIN question_bank.question q ON q.id = v.question_id
        ORDER BY v.id`,
    );
    const secretRows = await secure.unsafe<StoredSecretRow[]>(
      `SELECT question_version_id::text AS question_version_id, answer_key::text AS answer_key, rubric::text AS rubric, unreleased_rationale
         FROM question_bank.question_version_secret ORDER BY question_version_id`,
    );
    const secrets = new Map<string, QuestionDeliverySecretRow>();
    for (const s of secretRows) {
      secrets.set(s.question_version_id, {
        questionVersionId: s.question_version_id,
        answerKey: JSON.parse(s.answer_key) as QuestionDeliverySecretRow["answerKey"],
        rubric: s.rubric === null ? null : (JSON.parse(s.rubric) as Record<string, unknown>),
        unreleasedRationale: s.unreleased_rationale,
      });
    }
    const versions: Record<string, unknown>[] = [];
    let contentHashVerified = 0;
    for (const r of versionRows) {
      const row: QuestionDeliveryVersionRow = {
        questionVersionId: r.question_version_id,
        questionId: r.question_id,
        publishSequence: Number(r.publish_sequence),
        origin: r.origin as QuestionDeliveryVersionRow["origin"],
        subject: r.subject as QuestionDeliveryVersionRow["subject"],
        stem: r.stem,
        options: JSON.parse(r.options) as QuestionDeliveryVersionRow["options"],
        difficulty: r.difficulty as QuestionDeliveryVersionRow["difficulty"],
        conceptIds: JSON.parse(r.concept_ids ?? "[]") as string[],
        rationaleReleasePolicy: r.rationale_release_policy as QuestionDeliveryVersionRow["rationaleReleasePolicy"],
        releasedRationale: r.released_rationale,
        contentHash: r.content_hash,
        publishedAt: r.published_at,
      };
      // C24: rebuild the contract QuestionBankPublishedQuestionBody and re-hash it; never trust the stored hash
      const body = {
        questionId: row.questionId,
        subject: row.subject,
        stem: row.stem,
        options: row.options.map((o) => ({ id: o.id, text: o.text })),
        difficulty: row.difficulty,
        conceptIds: [...row.conceptIds],
        rationaleReleasePolicy: row.rationaleReleasePolicy,
        releasedRationale: row.releasedRationale,
      };
      const hashOk = sha256Hex(questionBankContentHashInput(body)) === row.contentHash;
      if (hashOk) contentHashVerified += 1;
      const secret = secrets.get(row.questionVersionId);
      if (!secret) throw new Error(`question version ${row.questionVersionId} has no answer-key row`);
      const derived = deriveQuestionArtifacts(row, secret);
      versions.push({
        questionVersionId: row.questionVersionId,
        contentHashVerified: hashOk,
        learner: keCanonicalJson(derived.learner),
        attemptSnapshot: keCanonicalJson(derived.attemptSnapshot),
        grading: keCanonicalJson(derived.grading),
      });
    }
    return { versionRows: versionRows.length, secretRows: secretRows.length, contentHashVerified, versions };
  } finally {
    await runtime.end({ timeout: 5 });
    await secure.end({ timeout: 5 });
  }
}

// ---------------------------------------------------------------------------------------------------------------------

async function main(): Promise<void> {
  const step = process.argv[2];
  const input = await readStdinJson();
  if (step === "pool") emitResult(pool());
  else if (step === "derive") emitResult(await derive(input));
  else throw new Error(`unknown step ${JSON.stringify(step)} (expected pool | derive)`);
}

main().then(
  () => process.exit(0),
  (err: unknown) => fail(err),
);
