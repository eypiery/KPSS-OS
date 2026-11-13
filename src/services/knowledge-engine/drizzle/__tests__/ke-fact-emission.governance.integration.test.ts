import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import Ajv2020 from "ajv/dist/2020.js";
import addFormats from "ajv-formats";
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  keLegacyFactAdmissionFailure,
  keUtf8ByteLength,
  validateKeLegacyMutationRecordedEvent,
  type KeAuthoringTable,
  type KeLegacyMutationRecordedEvent,
} from "@kpss/contracts";
import { db } from "@/db/client";
import type { Concept } from "@/domain/knowledge-engine/shared/entities";
import { BlockId, RfcId, UserId } from "@/domain/knowledge-engine/shared/ids";
import { isErr, isOk } from "@/domain/knowledge-engine/shared/result";
import type { Logger } from "@/lib/knowledge-engine/logger";
import type { SemanticVersion } from "@/domain/knowledge-engine/shared/entities";
import { keAuthoringRowHash } from "@/lib/knowledge-engine/content-hash";
import { keDbAvailable, skipMessage } from "@/repositories/knowledge-engine/drizzle/__tests__/ke-test-db";
import { runKeOp } from "@/repositories/knowledge-engine/drizzle/ke-op";
import { resolveExecutor } from "@/repositories/knowledge-engine/drizzle/executor";
import { DrizzleBlockRepository } from "@/repositories/knowledge-engine/drizzle/block.repository";
import { DrizzleReviewRepository } from "@/repositories/knowledge-engine/drizzle/review.repository";
import { DrizzleValidationResultRepository } from "@/repositories/knowledge-engine/drizzle/validation-result.repository";
import { ValidationPipeline } from "@/domain/knowledge-engine/validation/engine";
import { StaticRuleLoader } from "@/domain/knowledge-engine/validation/loader";
import { readKeAuthoringRow, runKeAuthoringOp, withKeActor, withKeAuthoringSavepoint } from "@/application/ke-authoring-facts";
import { DrizzleValidationService } from "../validation.service";
import { DrizzleReviewService } from "../review.service";
import { DrizzleBlockService } from "../block.service";
import { NoopDuplicateChecker } from "../duplicate-checker";
import { formatEntityRef } from "../entity-ref";
import { createTestWiring } from "./wiring";
import { loadRegistry } from "../../../../../contracts/codegen/registry.mjs";

/**
 * W5-D2 — Core fact emission for the REVIEW, VALIDATION and GOVERNANCE ops (WAVE5_EXECUTION_BRIEF §4 "W5-D2"), against
 * REAL PostgreSQL 17 (never PGlite). Proven here:
 *   1. each of the 10 D2 ops (review.submit_outcome, review.assert_exit, validation.run, fact_node.approve_version via
 *      the review service, and the 7 governance ops) emits exactly ONE fact, valid against the compiled neutral JSON
 *      Schema (Ajv) AND the strict W5-C predicate, whose effects hash the rows exactly as committed;
 *   2. a typed rejection / lost CAS / thrown precondition writes nothing and emits NO fact; a failure after the writes
 *      rolls back the writes AND the fact;
 *   3. the D1 open note is fixed: a swallowed SQL error inside `assertExitForVersion` (inside `block.promote_update_version`),
 *      inside `assertExit` or inside the four-eyes lookup rolls back only its savepoint — the op returns its TYPED
 *      result instead of failing closed with 25P02;
 *   4. brief §7 W2-4: a rejected promotion still emits ONE fact carrying only `validation_result` effects (now declared
 *      by id from inside the savepoint) and its nested `validation.run`;
 *   5. the savepoint-safe validation declaration attributes exactly this transaction tree's rows (a row a concurrent
 *      transaction commits for the same entity in between is not an effect), and `withKeAuthoringSavepoint` rolls the
 *      recorder back with the savepoint.
 * Without a reachable database every test is reported as SKIPPED (`dbIt` = `it.skipIf`), never as passed.
 */

const wiring = createTestWiring();
let dbAvailable = false;
const dbReachable = await keDbAvailable();
const dbIt = it.skipIf(!dbReachable);
const LEGACY_EVENT_SCHEMA_ID = "https://contracts.kpss-os.dev/schema/events/knowledge-engine-legacy-mutation-recorded.v1.json";
type Validate = ((value: unknown) => boolean) & { errors?: unknown };
let validateWithAjv: Validate;
let overridableRule = "";
let nonOverridableRule = "";

const created = {
  concepts: [] as string[],
  factNodes: [] as string[],
  blocks: [] as string[],
  rfcs: [] as string[],
  rules: [] as string[],
  refs: [] as string[],
  /** audit_log / exception_record / override_record rows are found by these actor ids. */
  actors: [] as string[],
};

class SilentLogger implements Logger {
  debug(): void {}
  info(): void {}
  warn(): void {}
  error(): void {}
  child(): Logger {
    return this;
  }
}

interface FactRow {
  readonly sequence: number;
  readonly eventId: string;
  readonly actorUserId: string | null;
  readonly envelopeBytes: number;
  readonly envelope: KeLegacyMutationRecordedEvent;
}

async function rows(query: ReturnType<typeof sql>): Promise<Record<string, unknown>[]> {
  return Array.from((await db.execute(query)) as unknown as Iterable<Record<string, unknown>>);
}

async function lastSequence(): Promise<number> {
  const [row] = await rows(sql`select last_sequence from ke_authoring_stream where stream = 'global'`);
  return Number(row!.last_sequence);
}

async function factsMentioning(needle: string, since: number): Promise<FactRow[]> {
  const found = await rows(sql`
    select sequence, event_id::text as event_id, actor_user_id::text as actor_user_id, envelope_bytes, envelope::text as envelope
    from ke_authoring_fact
    where sequence > ${since} and payload::text like ${`%${needle}%`}
    order by sequence`);
  return found.map((r) => ({
    sequence: Number(r.sequence),
    eventId: String(r.event_id),
    actorUserId: r.actor_user_id === null ? null : String(r.actor_user_id),
    envelopeBytes: Number(r.envelope_bytes),
    envelope: JSON.parse(String(r.envelope)) as KeLegacyMutationRecordedEvent,
  }));
}

function assertValidFact(fact: FactRow): void {
  const ok = validateWithAjv(fact.envelope);
  expect(ok, JSON.stringify(validateWithAjv.errors)).toBe(true);
  expect(validateKeLegacyMutationRecordedEvent(fact.envelope)).toBe(true);
  expect(keLegacyFactAdmissionFailure(fact.envelope)).toBeNull();
  expect(fact.envelope.aggregateVersion).toBe(fact.sequence);
  expect(fact.envelope.eventId).toBe(fact.eventId);
  expect(fact.envelopeBytes).toBe(keUtf8ByteLength(JSON.stringify(fact.envelope)));
}

async function expectOneFact(op: string, needle: string, since: number): Promise<FactRow> {
  const facts = await factsMentioning(needle, since);
  expect(facts.map((f) => f.envelope.payload.op)).toEqual([op]);
  assertValidFact(facts[0]!);
  await expectEffectsMatchCurrentRows(facts[0]!);
  return facts[0]!;
}

async function expectEffectsMatchCurrentRows(fact: FactRow): Promise<void> {
  for (const effect of fact.envelope.payload.effects) {
    const table = effect.table as KeAuthoringTable;
    const key = JSON.parse(effect.key) as Record<string, string | number>;
    const row = await runKeOp(() => readKeAuthoringRow(table, key));
    expect(effect.postStateHash, `${table} ${effect.key}`).toBe(row === null ? null : keAuthoringRowHash(row));
  }
}

function tablesOf(fact: FactRow): string[] {
  return fact.envelope.payload.effects.map((e) => e.table);
}

function nestedOpsOf(fact: FactRow): string[] | undefined {
  return (fact.envelope.payload.generated as { nestedOps?: { op: string }[] }).nestedOps?.map((n) => n.op);
}

async function globalStreamIsGapless(): Promise<void> {
  const [row] = await rows(sql`
    select count(*)::bigint as n, coalesce(min(sequence), 0) as lo, coalesce(max(sequence), 0) as hi,
           (select last_sequence from ke_authoring_stream where stream = 'global') as last
    from ke_authoring_fact`);
  const n = Number(row!.n);
  const lo = Number(row!.lo);
  const hi = Number(row!.hi);
  expect(Number(row!.last)).toBe(hi);
  if (n > 0) expect(hi - lo + 1).toBe(n);
}

async function createConcept(): Promise<Concept> {
  const concept = await wiring.services.conceptService.create(
    {
      canonicalName: `W5D2 Kavram ${randomUUID()}`,
      shortDefinition: "Test.",
      subject: "matematik",
      unitOwnerId: UserId(randomUUID()),
      domainOwnerId: UserId(randomUUID()),
    },
    "domain_owner",
  );
  created.concepts.push(concept.id);
  return concept;
}

async function createBlockWithVersion(version: SemanticVersion, author: string): Promise<BlockId> {
  const result = await wiring.services.blockService.create(
    {
      type: "definition",
      plane: "knowledge",
      subject: "matematik",
      status: "draft",
      scope: "KPSS/tr-TR",
      supportsRef: null,
      unitOwnerId: UserId(randomUUID()),
      domainOwnerId: UserId(randomUUID()),
    },
    "author",
  );
  if (!isOk(result)) throw new Error("block create rejected");
  const blockId = result.value.id;
  created.blocks.push(blockId);
  await wiring.services.blockService.createVersion(blockId, { blockId, version, body: { text: "Tanım" }, createdBy: UserId(author) }, "author");
  return blockId;
}

async function publishBlock(blockId: BlockId): Promise<void> {
  const ref = formatEntityRef("block", blockId);
  for (const [from, to] of [
    ["draft", "review"],
    ["review", "approved"],
    ["approved", "published"],
  ] as const) {
    const r = await wiring.services.lifecycleService.transition(ref, from, to, "reviewer");
    if (!isOk(r)) throw new Error(`transition ${from}->${to} rejected`);
  }
}

/** A validation-result repository whose INSERT fails with a genuine SQL error (division by zero) in the ambient tx. */
class FailingValidationResultRepository extends DrizzleValidationResultRepository {
  override async persist(): Promise<void> {
    await resolveExecutor().execute(sql`select 1 / 0`);
  }
  override async persistForVersion(): Promise<void> {
    await resolveExecutor().execute(sql`select 1 / 0`);
  }
}

/** A review repository whose READS fail with a genuine SQL error in the ambient tx (appends still work). */
class FailingReadReviewRepository extends DrizzleReviewRepository {
  override async listForContent(): Promise<readonly never[]> {
    await resolveExecutor().execute(sql`select 1 / 0`);
    return [];
  }
}

/** A block repository whose `findVersion` fails with a genuine SQL error in the ambient tx. */
class FailingVersionLookupBlockRepository extends DrizzleBlockRepository {
  override async findVersion(): Promise<null> {
    await resolveExecutor().execute(sql`select 1 / 0`);
    return null;
  }
}

/** Review / validation / block services over the real repositories, with optional failure-injecting replacements. */
function servicesWith(overrides: {
  validationResultRepo?: DrizzleValidationResultRepository;
  reviewRepo?: DrizzleReviewRepository;
  reviewBlockRepo?: DrizzleBlockRepository;
}) {
  const { repos } = wiring;
  const logger = new SilentLogger();
  const registry = new StaticRuleLoader().load();
  const reviewRepo = overrides.reviewRepo ?? repos.reviewRepo;
  const validationService = new DrizzleValidationService(
    new ValidationPipeline(),
    registry,
    repos.conceptRepo,
    repos.factNodeRepo,
    repos.blockRepo,
    repos.pageRepo,
    repos.edgeRepo,
    repos.learningObjectiveRepo,
    repos.reviewRepo,
    overrides.validationResultRepo ?? repos.validationResultRepo,
    logger,
  );
  const reviewService = new DrizzleReviewService(reviewRepo, overrides.reviewBlockRepo ?? repos.blockRepo, validationService, registry, logger);
  const blockService = new DrizzleBlockService(repos.blockRepo, new NoopDuplicateChecker(), reviewService, logger);
  return { validationService, reviewService, blockService };
}

beforeAll(async () => {
  const reg = (await loadRegistry()) as { modules: { doc: object }[] };
  const ajv = new Ajv2020({ strict: false, allErrors: true });
  addFormats(ajv);
  for (const mod of reg.modules) ajv.addSchema(mod.doc);
  validateWithAjv = ajv.getSchema(`${LEGACY_EVENT_SCHEMA_ID}#/$defs/KeLegacyMutationRecordedEvent`) as Validate;
  expect(validateWithAjv).toBeTypeOf("function");
});

beforeEach(async () => {
  dbAvailable = await keDbAvailable();
  if (!dbAvailable) return;
  const [t] = await rows(sql`select to_regclass('public.ke_authoring_fact')::text as t`);
  if (t?.t !== "ke_authoring_fact") throw new Error("migration 0054 (ke_authoring_fact) is not applied to the test database");
  const [rules] = await rows(sql`
    select (select val_id from validation_rule where overridable order by val_id limit 1) as yes,
           (select val_id from validation_rule where not overridable order by val_id limit 1) as no`);
  if (!rules?.yes || !rules?.no) throw new Error("validation_rule is not seeded (run validation-registry.seed.ts)");
  overridableRule = String(rules.yes);
  nonOverridableRule = String(rules.no);
});

afterEach(async () => {
  if (!dbAvailable) return;
  const { concepts, factNodes, blocks, rfcs, refs, actors } = created;
  const uuidList = (ids: string[]) => sql.join(ids.map((id) => sql`${id}::uuid`), sql`, `);
  const textList = (values: string[]) => sql.join(values.map((v) => sql`${v}`), sql`, `);
  const allRefs = [...refs, ...blocks.map((b) => `block:${b}`), ...factNodes.map((f) => `fact_node:${f}`), ...concepts.map((c) => `concept:${c}`)];
  if (allRefs.length) {
    await db.execute(sql`delete from validation_result where entity_ref in (${textList(allRefs)})`);
    await db.execute(sql`delete from review_record where content_ref in (${textList(allRefs)})`);
    await db.execute(sql`delete from governance_event where entity_ref in (${textList(allRefs)})`);
  }
  if (actors.length) {
    await db.execute(sql`delete from exception_record where approver_id in (${uuidList(actors)})`);
    await db.execute(sql`delete from override_record where approver_id in (${uuidList(actors)})`);
    await db.execute(sql`delete from audit_log where actor_id in (${uuidList(actors)})`);
  }
  if (rfcs.length) {
    await db.execute(sql`delete from adr where rfc_id in (${uuidList(rfcs)})`);
    await db.execute(sql`delete from rfc where id in (${uuidList(rfcs)})`);
  }
  if (blocks.length) {
    await db.execute(sql`delete from block_version where block_id in (${uuidList(blocks)})`);
    await db.execute(sql`delete from block where id in (${uuidList(blocks)})`);
  }
  if (factNodes.length) {
    await db.execute(sql`delete from fact_node_version where fact_node_id in (${uuidList(factNodes)})`);
    await db.execute(sql`delete from fact_node where id in (${uuidList(factNodes)})`);
  }
  if (concepts.length) {
    await db.execute(sql`delete from concept_lifecycle_event where concept_id in (${uuidList(concepts)})`);
    await db.execute(sql`delete from concept where id in (${uuidList(concepts)})`);
  }
  for (const list of Object.values(created)) list.length = 0;
});

describe("W5-D2 — review ops", () => {
  dbIt("review.submit_outcome: one fact (review_record by id, derived actor); four-eyes rejections emit nothing", async () => {
    if (!dbAvailable) return skipMessage("W5-D2 submit_outcome");
    const author = randomUUID();
    const reviewer = randomUUID();
    const blockId = await createBlockWithVersion("1.0.0", author);
    const contentRef = formatEntityRef("block", blockId);

    let since = await lastSequence();
    const accepted = await wiring.services.reviewService.submitOutcome(
      { contentRef, contentVersion: "1.0.0", reviewerId: UserId(reviewer), outcome: "rework", violatedCodes: [], ruleVersions: "w5d2" },
      "reviewer",
    );
    expect(isOk(accepted)).toBe(true);
    const fact = await expectOneFact("review.submit_outcome", blockId, since);
    expect(tablesOf(fact)).toEqual(["review_record"]);
    expect(fact.envelope.payload.actor).toEqual({ userId: reviewer, role: "reviewer" });
    expect(fact.envelope.payload.generated).toMatchObject({ actorSource: "derived" });
    expect(fact.envelope.payload.input).toMatchObject({ contentRef, contentVersion: "1.0.0", outcome: "rework" });
    if (isOk(accepted)) expect(fact.envelope.payload.effects[0]!.key).toBe(JSON.stringify({ id: accepted.value.id }));

    since = await lastSequence();
    const sameAuthor = await wiring.services.reviewService.submitOutcome(
      { contentRef, contentVersion: "1.0.0", reviewerId: UserId(author), outcome: "approve", violatedCodes: [], ruleVersions: "w5d2" },
      "reviewer",
    );
    expect(sameAuthor).toEqual({ ok: false, error: { reason: "reviewer_is_author" } });
    const unknownVersion = await wiring.services.reviewService.submitOutcome(
      { contentRef, contentVersion: "9.9.9", reviewerId: UserId(reviewer), outcome: "approve", violatedCodes: [], ruleVersions: "w5d2" },
      "reviewer",
    );
    expect(unknownVersion).toEqual({ ok: false, error: { reason: "author_unknown" } });
    expect(await factsMentioning(blockId, since)).toHaveLength(0);
  });

  dbIt("review.submit_outcome: a SQL error in the four-eyes lookup is a typed author_unknown (savepoint), not 25P02", async () => {
    if (!dbAvailable) return skipMessage("W5-D2 submit_outcome savepoint");
    const blockId = await createBlockWithVersion("1.0.0", randomUUID());
    const { reviewService } = servicesWith({ reviewBlockRepo: new FailingVersionLookupBlockRepository() });
    const since = await lastSequence();
    const result = await reviewService.submitOutcome(
      {
        contentRef: formatEntityRef("block", blockId),
        contentVersion: "1.0.0",
        reviewerId: UserId(randomUUID()),
        outcome: "approve",
        violatedCodes: [],
        ruleVersions: "w5d2",
      },
      "reviewer",
    );
    expect(result).toEqual({ ok: false, error: { reason: "author_unknown" } });
    expect(await factsMentioning(blockId, since)).toHaveLength(0);
  });

  dbIt("fact_node.approve_version through the review service: a root op on its own, nested (joined) under FactNodeService", async () => {
    if (!dbAvailable) return skipMessage("W5-D2 approve_version");
    const c = await createConcept();
    const fn = await wiring.services.factNodeService.create(
      { conceptId: c.id, volatilityTier: "stable", unitOwnerId: UserId(randomUUID()), domainOwnerId: UserId(randomUUID()) },
      "author",
    );
    if (!isOk(fn)) throw new Error("fact node rejected");
    const id = fn.value.id;
    created.factNodes.push(id);
    await wiring.services.factNodeService.createVersion(id, { factNodeId: id, version: "1.0.0", canonicalValue: "1923" }, "author");
    const reviewer = randomUUID();

    let since = await lastSequence();
    const record = await wiring.services.reviewService.approveFactNodeVersion(
      { contentRef: formatEntityRef("fact_node", id), contentVersion: "1.0.0", reviewerId: UserId(reviewer) },
      "reviewer",
    );
    const direct = await expectOneFact("fact_node.approve_version", id, since);
    expect(direct.envelope.payload.effects).toEqual([expect.objectContaining({ table: "review_record", key: JSON.stringify({ id: record.id }) })]);
    expect(nestedOpsOf(direct)).toBeUndefined();

    since = await lastSequence();
    const viaFactNode = await wiring.services.factNodeService.approveVersion({ factNodeId: id, version: "1.0.0", reviewerId: UserId(reviewer) }, "reviewer");
    expect(isOk(viaFactNode)).toBe(true);
    const joined = await expectOneFact("fact_node.approve_version", id, since);
    expect(tablesOf(joined)).toEqual(["review_record"]);
    expect(nestedOpsOf(joined)).toEqual(["fact_node.approve_version"]);
  });

  dbIt("review.assert_exit: one fact with the nested validation.run row as effect + validationResults; an unknown ref emits nothing", async () => {
    if (!dbAvailable) return skipMessage("W5-D2 assert_exit");
    const blockId = await createBlockWithVersion("1.0.0", randomUUID());
    await publishBlock(blockId);
    const contentRef = formatEntityRef("block", blockId);

    let since = await lastSequence();
    const gate = await withKeActor({ userId: randomUUID(), role: "reviewer" }, () => wiring.services.reviewService.assertExit(contentRef));
    expect(gate.passed).toBe(false);
    const fact = await expectOneFact("review.assert_exit", blockId, since);
    expect(tablesOf(fact)).toEqual(["validation_result"]);
    expect(fact.envelope.payload.validationResults).toHaveLength(1);
    expect(fact.envelope.payload.validationResults![0]).toMatchObject({ entityRef: contentRef, version: null });
    expect(fact.envelope.payload.effects[0]!.key).toBe(JSON.stringify({ id: fact.envelope.payload.validationResults![0]!.id }));
    expect(nestedOpsOf(fact)).toEqual(["validation.run"]);
    expect(fact.envelope.payload.generated).toMatchObject({ actorSource: "bound" });

    const missing = `block:${randomUUID()}`;
    created.refs.push(missing);
    since = await lastSequence();
    const missingGate = await wiring.services.reviewService.assertExit(missing);
    expect(missingGate.failedCriteria).toEqual(expect.arrayContaining(["EX-1", "EX-4", "EX-5", "EX-7"]));
    expect(await factsMentioning(missing, since)).toHaveLength(0);
  });

  dbIt("review.assert_exit: a SQL error in the validation INSERT / approval read is swallowed in its savepoint — typed gate, no fact", async () => {
    if (!dbAvailable) return skipMessage("W5-D2 assert_exit savepoint");
    const blockId = await createBlockWithVersion("1.0.0", randomUUID());
    await publishBlock(blockId);
    const contentRef = formatEntityRef("block", blockId);
    const { reviewService } = servicesWith({
      validationResultRepo: new FailingValidationResultRepository(),
      reviewRepo: new FailingReadReviewRepository(),
    });
    const since = await lastSequence();
    const gate = await reviewService.assertExit(contentRef);
    expect(gate.passed).toBe(false);
    expect(gate.failedCriteria).toEqual(expect.arrayContaining(["EX-1", "EX-4", "EX-5", "EX-7"]));
    expect(await factsMentioning(blockId, since)).toHaveLength(0);
    const [count] = await rows(sql`select count(*)::int as n from validation_result where entity_ref = ${contentRef}`);
    expect(count!.n).toBe(0);
  });
});

describe("W5-D2 — validation.run", () => {
  dbIt("runForPhase and runForVersion standalone: one validation.run fact each, the row declared by id", async () => {
    if (!dbAvailable) return skipMessage("W5-D2 validation.run");
    const blockId = await createBlockWithVersion("1.0.0", randomUUID());
    const ref = formatEntityRef("block", blockId);

    let since = await lastSequence();
    await wiring.services.validationService.runForPhase(ref, "draft");
    const phaseFact = await expectOneFact("validation.run", blockId, since);
    expect(phaseFact.envelope.payload.input).toEqual({ entityRef: ref, phase: "draft" });
    expect(tablesOf(phaseFact)).toEqual(["validation_result"]);
    expect(phaseFact.envelope.payload.validationResults).toEqual([expect.objectContaining({ entityRef: ref, version: null })]);

    since = await lastSequence();
    await wiring.services.validationService.runForVersion(ref, "1.0.0", "update");
    const versionFact = await expectOneFact("validation.run", blockId, since);
    expect(versionFact.envelope.payload.input).toEqual({ entityRef: ref, version: "1.0.0", phase: "update" });
    expect(versionFact.envelope.payload.validationResults).toEqual([expect.objectContaining({ entityRef: ref, version: "1.0.0" })]);
    expect(versionFact.envelope.payload.actor.userId).toBe("00000000-0000-0000-0000-000000000000"); // no caller identity bound
    expect(versionFact.envelope.payload.generated).toMatchObject({ actorSource: "unresolved" });

    since = await lastSequence();
    await expect(wiring.services.validationService.runForVersion(ref, "7.7.7", "update")).rejects.toThrow(/bulunamadı/);
    expect(await factsMentioning(blockId, since)).toHaveLength(0);
  });

  dbIt("the savepoint-safe declaration never attributes a row a concurrent transaction committed for the same entity", async () => {
    if (!dbAvailable) return skipMessage("W5-D2 concurrent validation row");
    const ref = `concept:${randomUUID()}`;
    created.refs.push(ref);
    const registryVersion = "w5d2-test";
    const since = await lastSequence();
    await runKeAuthoringOp({ op: "validation.run", input: { entityRef: ref, phase: "draft" }, actor: {} }, async (fact) => {
      await withKeAuthoringSavepoint(() =>
        fact.recordValidationResultWrites(ref, async () => {
          await resolveExecutor().execute(sql`
            insert into validation_result (entity_ref, version, overall, violated_codes, loci, registry_version)
            values (${ref}, null, 'pass', '{}', '{}', ${registryVersion})`);
          // a concurrent transaction (the shared pool, NOT the ambient transaction) commits a row for the same entity
          await db.execute(sql`
            insert into validation_result (entity_ref, version, overall, violated_codes, loci, registry_version)
            values (${ref}, null, 'fail', '{}', '{}', ${registryVersion})`);
        }),
      );
    });
    const fact = await expectOneFact("validation.run", ref, since);
    const ours = await rows(sql`select id::text as id, overall::text as overall from validation_result where entity_ref = ${ref} order by seq`);
    expect(ours.map((r) => r.overall)).toEqual(["pass", "fail"]);
    expect(fact.envelope.payload.effects.map((e) => e.key)).toEqual([JSON.stringify({ id: ours[0]!.id })]);
    expect(fact.envelope.payload.validationResults?.map((v) => v.id)).toEqual([ours[0]!.id]);
  });

  dbIt("withKeAuthoringSavepoint rolls the recorder back with the savepoint: a rolled-back declaration is no effect", async () => {
    if (!dbAvailable) return skipMessage("W5-D2 savepoint recorder rollback");
    const kept = await createConcept();
    const rolledBack = await createConcept();
    const since = await lastSequence();
    await runKeAuthoringOp({ op: "concept.split", input: { conceptId: kept.id, reason: "w5d2" }, actor: { userId: randomUUID() } }, async (fact) => {
      await resolveExecutor().execute(sql`update concept set short_definition = 'kept' where id = ${kept.id}`);
      fact.touch("concept", { id: kept.id });
      await expect(
        withKeAuthoringSavepoint(async () => {
          await resolveExecutor().execute(sql`update concept set short_definition = 'rolled back' where id = ${rolledBack.id}`);
          fact.touch("concept", { id: rolledBack.id });
          fact.note("inside", true);
          await resolveExecutor().execute(sql`select 1 / 0`);
        }),
      ).rejects.toThrow();
    });
    const fact = await expectOneFact("concept.split", kept.id, since);
    expect(fact.envelope.payload.effects.map((e) => e.key)).toEqual([JSON.stringify({ id: kept.id })]);
    expect(fact.envelope.payload.generated).not.toHaveProperty("inside");
    const [row] = await rows(sql`select short_definition from concept where id = ${rolledBack.id}`);
    expect(row!.short_definition).toBe("Test.");
  });
});

describe("W5-D2 — block.promote_update_version through the savepoint path (D1 open note, brief §7 W2-4)", () => {
  async function publishedBlockWithCandidate(): Promise<BlockId> {
    const blockId = await createBlockWithVersion("1.0.0", randomUUID());
    await publishBlock(blockId);
    await wiring.services.blockService.createVersion(blockId, { blockId, version: "1.1.0", body: { text: "v2" }, createdBy: UserId(randomUUID()) }, "author");
    return blockId;
  }

  dbIt("a rejected promotion emits ONE fact with only validation_result effects, its nested validation.run and the evidence", async () => {
    if (!dbAvailable) return skipMessage("W5-D2 rejected promotion");
    const blockId = await publishedBlockWithCandidate();
    const since = await lastSequence();
    const result = await wiring.services.blockService.promoteUpdateVersion(
      { blockId, candidateVersion: "1.1.0", expectedCurrentPublishedVersion: "1.0.0" },
      "reviewer",
    );
    expect(isErr(result) && result.error.reason).toBe("not_eligible");
    const fact = await expectOneFact("block.promote_update_version", blockId, since);
    expect(fact.envelope.payload.publication).toBeUndefined();
    expect(tablesOf(fact)).toEqual(["validation_result"]);
    expect(nestedOpsOf(fact)).toEqual(["validation.run"]);
    const evidence = (fact.envelope.payload.generated as { validationResults?: { id: string; version: string }[] }).validationResults;
    expect(evidence).toHaveLength(1);
    expect(evidence![0]!.version).toBe("1.1.0");
    expect(fact.envelope.payload.effects[0]!.key).toBe(JSON.stringify({ id: evidence![0]!.id }));
  });

  dbIt("a SQL error inside assertExitForVersion (validation INSERT, approval read) is a TYPED not_eligible, not 25P02", async () => {
    if (!dbAvailable) return skipMessage("W5-D2 promotion savepoint");
    const blockId = await publishedBlockWithCandidate();
    const { blockService } = servicesWith({
      validationResultRepo: new FailingValidationResultRepository(),
      reviewRepo: new FailingReadReviewRepository(),
    });
    const since = await lastSequence();
    const result = await blockService.promoteUpdateVersion({ blockId, candidateVersion: "1.1.0", expectedCurrentPublishedVersion: "1.0.0" }, "reviewer");
    expect(result).toEqual({ ok: false, error: { reason: "not_eligible", blockingCriteria: ["EX-1", "EX-4", "EX-5", "EX-7"] } });
    // both failing steps were rolled back with their savepoints: the op wrote nothing durable and emits no fact
    expect(await factsMentioning(blockId, since)).toHaveLength(0);
    const [block] = await rows(sql`select latest_published_version from block where id = ${blockId}`);
    expect(block!.latest_published_version).toBe("1.0.0");
  });

  dbIt("only the approval read fails: the validation row survives and is the fact's only effect", async () => {
    if (!dbAvailable) return skipMessage("W5-D2 promotion partial savepoint");
    const blockId = await publishedBlockWithCandidate();
    const { blockService } = servicesWith({ reviewRepo: new FailingReadReviewRepository() });
    const since = await lastSequence();
    const result = await blockService.promoteUpdateVersion({ blockId, candidateVersion: "1.1.0", expectedCurrentPublishedVersion: "1.0.0" }, "reviewer");
    expect(isErr(result) && result.error.reason).toBe("not_eligible");
    const fact = await expectOneFact("block.promote_update_version", blockId, since);
    expect(tablesOf(fact)).toEqual(["validation_result"]);
    await globalStreamIsGapless();
  });
});

describe("W5-D2 — governance ops", () => {
  dbIt("propose_rfc, advance_rfc_stage (ok / invalid / stale), record_adr: one fact per committed op", async () => {
    if (!dbAvailable) return skipMessage("W5-D2 rfc ops");
    const proposer = randomUUID();
    let since = await lastSequence();
    const rfc = await wiring.services.governanceService.proposeRfc({ proposedBy: UserId(proposer) }, "governance_board");
    created.rfcs.push(rfc.id);
    const proposeFact = await expectOneFact("governance.propose_rfc", rfc.id, since);
    expect(tablesOf(proposeFact)).toEqual(["rfc"]);
    expect(proposeFact.envelope.payload.actor).toEqual({ userId: proposer, role: "governance_board" });

    since = await lastSequence();
    const advanced = await wiring.services.governanceService.advanceRfcStage(rfc.id, "review", "governance_board");
    expect(isOk(advanced)).toBe(true);
    const advanceFact = await expectOneFact("governance.advance_rfc_stage", rfc.id, since);
    expect(tablesOf(advanceFact)).toEqual(["rfc"]);
    expect(advanceFact.envelope.payload.generated).toMatchObject({ prior: { stage: "draft" } });

    since = await lastSequence();
    const skipped = await wiring.services.governanceService.advanceRfcStage(rfc.id, "adr", "governance_board");
    expect(skipped).toEqual({ ok: false, error: { reason: "invalid_stage_transition", from: "review", to: "adr" } });
    await expect(wiring.services.governanceService.advanceRfcStage(RfcId(randomUUID()), "review", "governance_board")).rejects.toThrow(/bulunamadı/);
    expect(await factsMentioning(rfc.id, since)).toHaveLength(0);

    since = await lastSequence();
    const adr = await wiring.services.governanceService.recordAdr({ rfcId: rfc.id }, "governance_board");
    const adrFact = await expectOneFact("governance.record_adr", adr.id, since);
    expect(tablesOf(adrFact)).toEqual(["adr"]);
  });

  dbIt("advance_rfc_stage: two concurrent advances from the same stage — one fact for the winner, none for the stale loser", async () => {
    if (!dbAvailable) return skipMessage("W5-D2 rfc CAS");
    const rfc = await wiring.services.governanceService.proposeRfc({ proposedBy: UserId(randomUUID()) }, "governance_board");
    created.rfcs.push(rfc.id);
    const since = await lastSequence();
    const results = await Promise.all([
      wiring.services.governanceService.advanceRfcStage(rfc.id, "review", "governance_board"),
      wiring.services.governanceService.advanceRfcStage(rfc.id, "review", "governance_board"),
    ]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(results.filter((r) => !r.ok).map((r) => !r.ok && r.error.reason)).toEqual(["stale_state"]);
    expect(await factsMentioning(rfc.id, since)).toHaveLength(1);
  });

  dbIt("grant_exception / grant_override: record + audit log as effects; rejections and thrown preconditions emit nothing", async () => {
    if (!dbAvailable) return skipMessage("W5-D2 exception/override");
    const approver = randomUUID();
    created.actors.push(approver);
    const scope = `w5d2:${randomUUID()}`;
    let since = await lastSequence();
    const granted = await wiring.services.governanceService.grantException(
      { rule: overridableRule, scope, reason: "test", approverId: UserId(approver), reviewDate: new Date("2027-01-01T00:00:00Z") },
      "governance_board",
    );
    expect(isOk(granted)).toBe(true);
    const exceptionFact = await expectOneFact("governance.grant_exception", scope, since);
    expect(tablesOf(exceptionFact)).toEqual(["exception_record", "audit_log"]);
    expect(exceptionFact.envelope.payload.input).toMatchObject({ rule: overridableRule, scope, reviewDate: "2027-01-01T00:00:00.000Z" });
    expect(exceptionFact.envelope.payload.actor).toEqual({ userId: approver, role: "governance_board" });

    const rejectedScope = `w5d2:${randomUUID()}`;
    since = await lastSequence();
    const nonOverridable = await wiring.services.governanceService.grantException(
      { rule: nonOverridableRule, scope: rejectedScope, reason: "test", approverId: UserId(approver), reviewDate: new Date() },
      "governance_board",
    );
    expect(nonOverridable).toEqual({ ok: false, error: { reason: "non_overridable_rule", rule: nonOverridableRule } });
    const unknownRule = await wiring.services.governanceService.grantException(
      { rule: "VAL-0000", scope: rejectedScope, reason: "test", approverId: UserId(approver), reviewDate: new Date() },
      "governance_board",
    );
    expect(unknownRule).toEqual({ ok: false, error: { reason: "rule_not_found", rule: "VAL-0000" } });
    await expect(
      wiring.services.governanceService.grantOverride(
        { rule: nonOverridableRule, scope: rejectedScope, reason: "test", approverId: UserId(approver), reviewDate: new Date() },
        "governance_board",
      ),
    ).rejects.toThrow(/non-overridable/);
    expect(await factsMentioning(rejectedScope, since)).toHaveLength(0);

    const overrideScope = `w5d2:${randomUUID()}`;
    since = await lastSequence();
    await wiring.services.governanceService.grantOverride(
      { rule: overridableRule, scope: overrideScope, reason: "test", approverId: UserId(approver), reviewDate: new Date() },
      "governance_board",
    );
    const overrideFact = await expectOneFact("governance.grant_override", overrideScope, since);
    expect(tablesOf(overrideFact)).toEqual(["override_record", "audit_log"]);
  });

  dbIt("transfer_ownership: entity + governance_event as effects with the CAS prior; rejections emit nothing", async () => {
    if (!dbAvailable) return skipMessage("W5-D2 transfer_ownership");
    const c = await createConcept();
    const ref = formatEntityRef("concept", c.id);
    const actor = randomUUID();
    const to = UserId(randomUUID());

    let since = await lastSequence();
    const mismatch = await wiring.services.governanceService.transferOwnership(ref, UserId(randomUUID()), to, UserId(actor), "governance_board");
    expect(mismatch).toEqual({ ok: false, error: { reason: "owner_mismatch" } });
    const notFound = await wiring.services.governanceService.transferOwnership(
      `concept:${randomUUID()}`,
      c.unitOwnerId,
      to,
      UserId(actor),
      "governance_board",
    );
    expect(notFound).toEqual({ ok: false, error: { reason: "not_found" } });
    expect(await factsMentioning(c.id, since)).toHaveLength(0);

    since = await lastSequence();
    const transferred = await wiring.services.governanceService.transferOwnership(ref, c.unitOwnerId, to, UserId(actor), "governance_board");
    expect(isOk(transferred)).toBe(true);
    const fact = await expectOneFact("governance.transfer_ownership", c.id, since);
    expect(tablesOf(fact)).toEqual(["concept", "governance_event"]);
    expect(fact.envelope.payload.generated).toMatchObject({
      prior: { unitOwnerId: c.unitOwnerId, domainOwnerId: c.domainOwnerId },
      ownershipTarget: "unit",
    });
    expect(fact.envelope.payload.actor).toEqual({ userId: actor, role: "governance_board" });
  });

  dbIt("record_audit_log: one fact; a failure after the op's writes rolls back the writes AND the fact", async () => {
    if (!dbAvailable) return skipMessage("W5-D2 record_audit_log");
    const actor = randomUUID();
    created.actors.push(actor);
    const action = `w5d2-${randomUUID()}`;
    let since = await lastSequence();
    const entry = await wiring.services.governanceService.recordAuditLog({ ruleRef: overridableRule, actorId: UserId(actor), action });
    const fact = await expectOneFact("governance.record_audit_log", action, since);
    expect(fact.envelope.payload.effects).toEqual([expect.objectContaining({ table: "audit_log", key: JSON.stringify({ id: entry.id }) })]);
    expect(fact.envelope.payload.actor.userId).toBe(actor);

    const doomed = `w5d2-${randomUUID()}`;
    since = await lastSequence();
    await expect(
      runKeOp(async () => {
        await wiring.services.governanceService.recordAuditLog({ ruleRef: overridableRule, actorId: UserId(actor), action: doomed });
        throw new Error("boom after the op");
      }),
    ).rejects.toThrow(/boom/);
    expect(await factsMentioning(doomed, since)).toHaveLength(0);
    expect(await rows(sql`select 1 from audit_log where action = ${doomed}`)).toHaveLength(0);
    await globalStreamIsGapless();
  });
});
