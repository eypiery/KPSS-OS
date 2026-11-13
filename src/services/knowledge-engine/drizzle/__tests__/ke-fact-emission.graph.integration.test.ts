import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import Ajv2020 from "ajv/dist/2020.js";
import addFormats from "ajv-formats";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  keAuthoringRowKey,
  keLegacyFactAdmissionFailure,
  keUtf8ByteLength,
  validateKeLegacyMutationRecordedEvent,
  type KeAuthoringTable,
  type KeLegacyMutationRecordedEvent,
} from "@kpss/contracts";
import { db } from "@/db/client";
import type { Concept } from "@/domain/knowledge-engine/shared/entities";
import { BlockId, ConceptId, PageId, UserId } from "@/domain/knowledge-engine/shared/ids";
import { isErr, isOk } from "@/domain/knowledge-engine/shared/result";
import type { LogFields, Logger } from "@/lib/knowledge-engine/logger";
import { keAuthoringRowHash, keContentHash } from "@/lib/knowledge-engine/content-hash";
import { keDbAvailable, skipMessage } from "@/repositories/knowledge-engine/drizzle/__tests__/ke-test-db";
import { runKeOp } from "@/repositories/knowledge-engine/drizzle/ke-op";
import { resolveExecutor, withKeSavepoint } from "@/repositories/knowledge-engine/drizzle/executor";
import {
  KE_UNRESOLVED_ACTOR_USER_ID,
  buildKePublishedBody,
  readKeAuthoringRow,
  runKeAuthoringOp,
  withKeActor,
} from "@/application/ke-authoring-facts";
import { DrizzleConceptLifecycleService } from "../concept.service";
import { DrizzlePageService } from "../page.service";
import { formatEntityRef } from "../entity-ref";
import { createTestWiring } from "./wiring";
import { loadRegistry } from "../../../../../contracts/codegen/registry.mjs";

/**
 * W5-D1 — Core fact emission for the GRAPH ops (WAVE5_EXECUTION_BRIEF §4 "W5-D1"), against REAL PostgreSQL 17
 * (never PGlite). Proven here:
 *   1. each of the 18 graph ops emits exactly ONE fact, valid against the compiled neutral JSON Schema (Ajv) AND the
 *      strict W5-C runtime predicate, whose effects hash the rows exactly as they are after the commit;
 *   2. an op that writes nothing emits no fact; a failure after the writes (fact admission failure, or a throw in an
 *      enclosing op) rolls back BOTH the writes and the fact;
 *   3. 50 concurrent mixed ops (read committed + serializable) commit with distinct sequences and the global stream
 *      stays gapless;
 *   4. a serialization retry of merge / appendBlock that is forced AFTER the sequence was allocated leaves no gap;
 *   5. publication body hashes, nested-op joining and actor binding;
 *   6. a READ COMMITTED op chosen as a genuine 40P01 deadlock victim is re-run once and commits ONE fact; an
 *      xmin-scanned declaration made inside / pending across a savepoint fails closed (nothing commits).
 * Without a reachable database every test is reported as SKIPPED (`dbIt` = `it.skipIf`), never as passed.
 * Other integration files run in parallel against the same database, so facts are always selected by this file's
 * own random ids, and gaplessness is checked globally in ONE statement snapshot.
 */

const wiring = createTestWiring();
let dbAvailable = false;
// Resolved once at collection time so an unreachable database shows up as SKIPPED (not passed) in the reports; the
// per-test `dbAvailable` guards stay as a second line of defence.
const dbReachable = await keDbAvailable();
const dbIt = it.skipIf(!dbReachable);
const LEGACY_EVENT_SCHEMA_ID = "https://contracts.kpss-os.dev/schema/events/knowledge-engine-legacy-mutation-recorded.v1.json";
type Validate = ((value: unknown) => boolean) & { errors?: unknown };
let validateWithAjv: Validate;

const created = {
  concepts: [] as string[],
  factNodes: [] as string[],
  blocks: [] as string[],
  pages: [] as string[],
  edges: [] as string[],
};

class CapturingLogger implements Logger {
  readonly warnings: { message: string; fields?: LogFields }[] = [];
  debug(): void {}
  info(): void {}
  warn(message: string, fields?: LogFields): void {
    this.warnings.push({ message, fields });
  }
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

/** Facts committed after `since` whose payload mentions `needle` (this file's own random ids). */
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

/** Exactly one fact mentions `needle` since `since`, it is the given op, and it is valid. */
async function expectOneFact(op: string, needle: string, since: number): Promise<FactRow> {
  const facts = await factsMentioning(needle, since);
  expect(facts.map((f) => f.envelope.payload.op)).toEqual([op]);
  assertValidFact(facts[0]!);
  return facts[0]!;
}

/** Every effect of `fact` hashes the row exactly as it is NOW (call right after the op, before anything else touches it). */
async function expectEffectsMatchCurrentRows(fact: FactRow): Promise<void> {
  for (const effect of fact.envelope.payload.effects) {
    const table = effect.table as KeAuthoringTable;
    const key = JSON.parse(effect.key) as Record<string, string | number>;
    const row = await runKeOp(() => readKeAuthoringRow(table, key));
    expect(effect.postStateHash, `${table} ${effect.key}`).toBe(row === null ? null : keAuthoringRowHash(row));
  }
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

function conceptInput(prefix = "W5D1 Kavram") {
  return {
    canonicalName: `${prefix} ${randomUUID()}`,
    shortDefinition: "Test.",
    subject: "matematik" as const,
    unitOwnerId: UserId(randomUUID()),
    domainOwnerId: UserId(randomUUID()),
  };
}

async function createConcept(prefix?: string): Promise<Concept> {
  const concept = await wiring.services.conceptService.create(conceptInput(prefix), "domain_owner");
  created.concepts.push(concept.id);
  return concept;
}

async function createBlock(): Promise<BlockId> {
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
  created.blocks.push(result.value.id);
  return result.value.id;
}

/** draft → review → approved (→ published) through the real lifecycle service. */
async function walkBlockTo(blockId: BlockId, target: "approved" | "published"): Promise<void> {
  const ref = formatEntityRef("block", blockId);
  const steps: [string, string][] = [
    ["draft", "review"],
    ["review", "approved"],
  ];
  if (target === "published") steps.push(["approved", "published"]);
  for (const [from, to] of steps) {
    const r = await wiring.services.lifecycleService.transition(ref, from as never, to as never, "reviewer");
    if (!isOk(r)) throw new Error(`transition ${from}->${to} rejected`);
  }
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
  if (dbAvailable) {
    const [t] = await rows(sql`select to_regclass('public.ke_authoring_fact')::text as t`);
    if (t?.t !== "ke_authoring_fact") throw new Error("migration 0054 (ke_authoring_fact) is not applied to the test database");
  }
});

afterEach(async () => {
  if (!dbAvailable) return;
  const { concepts, factNodes, blocks, pages, edges } = created;
  const uuidList = (ids: string[]) => sql.join(ids.map((id) => sql`${id}::uuid`), sql`, `);
  const refList = (table: string, ids: string[]) => sql.join(ids.map((id) => sql`${`${table}:${id}`}`), sql`, `);
  if (pages.length) {
    await db.execute(sql`delete from page_block where page_id in (${uuidList(pages)})`);
    await db.execute(sql`delete from page where id in (${uuidList(pages)})`);
  }
  const graphIds = [...concepts, ...blocks];
  if (edges.length) await db.execute(sql`delete from edge where id in (${uuidList(edges)})`);
  if (graphIds.length) await db.execute(sql`delete from edge where from_id in (${uuidList(graphIds)}) or to_id in (${uuidList(graphIds)})`);
  if (blocks.length) {
    await db.execute(sql`delete from page_block where block_id in (${uuidList(blocks)})`);
    await db.execute(sql`delete from validation_result where entity_ref in (${refList("block", blocks)})`);
    await db.execute(sql`delete from review_record where content_ref in (${refList("block", blocks)})`);
    await db.execute(sql`delete from block_concept where block_id in (${uuidList(blocks)})`);
    await db.execute(sql`delete from block_version where block_id in (${uuidList(blocks)})`);
    await db.execute(sql`delete from block where id in (${uuidList(blocks)})`);
  }
  if (factNodes.length) {
    await db.execute(sql`delete from review_record where content_ref in (${refList("fact_node", factNodes)})`);
    await db.execute(sql`delete from stale_dependency_queue where ref_source in (${refList("fact_node", factNodes)})`);
    await db.execute(sql`delete from fact_node_version where fact_node_id in (${uuidList(factNodes)})`);
    await db.execute(sql`delete from fact_node where id in (${uuidList(factNodes)})`);
  }
  if (concepts.length) {
    await db.execute(sql`delete from fact_node_version where fact_node_id in (select id from fact_node where concept_id in (${uuidList(concepts)}))`);
    await db.execute(sql`delete from fact_node where concept_id in (${uuidList(concepts)})`);
    await db.execute(sql`delete from block_concept where concept_id in (${uuidList(concepts)})`);
    await db.execute(sql`delete from concept_lifecycle_event where concept_id in (${uuidList(concepts)})`);
    await db.execute(sql`delete from concept_alias where concept_id in (${uuidList(concepts)})`);
    await db.execute(sql`delete from concept_redirect where from_concept_id in (${uuidList(concepts)}) or to_concept_id in (${uuidList(concepts)})`);
    await db.execute(sql`delete from concept where id in (${uuidList(concepts)})`);
  }
  for (const list of Object.values(created)) list.length = 0;
});

describe("W5-D1 — every graph op emits exactly one valid fact", () => {
  dbIt("concept ops: create, add_alias, rename, split, deprecate, redirect, merge (effects hash the committed rows)", async () => {
    if (!dbAvailable) return skipMessage("W5-D1 concept ops");
    const actor = UserId(randomUUID());

    let since = await lastSequence();
    const a = await createConcept();
    const createFact = await expectOneFact("concept.create", a.id, since);
    await expectEffectsMatchCurrentRows(createFact);
    expect(createFact.envelope.payload.effects.map((e) => e.table)).toEqual(["concept"]);
    expect(createFact.envelope.payload.generated).toMatchObject({ actorSource: "unresolved" });
    expect(createFact.envelope.payload.actor).toEqual({ userId: KE_UNRESOLVED_ACTOR_USER_ID, role: "domain_owner" });
    expect(createFact.actorUserId).toBeNull();

    since = await lastSequence();
    await wiring.services.conceptService.addAlias(a.id, `takma ad ${randomUUID()}`, "domain_owner");
    await expectEffectsMatchCurrentRows(await expectOneFact("concept.add_alias", a.id, since));

    since = await lastSequence();
    await wiring.services.conceptLifecycleService.rename(a.id, `Yeni Ad ${randomUUID()}`, actor, "TDK");
    const renameFact = await expectOneFact("concept.rename", a.id, since);
    await expectEffectsMatchCurrentRows(renameFact);
    expect(renameFact.envelope.payload.effects.map((e) => e.table)).toEqual(["concept", "concept_alias", "concept_lifecycle_event"]);
    expect(renameFact.envelope.payload.generated).toMatchObject({ prior: { canonicalName: a.canonicalName } });
    // the actor userId is derived from the frozen signature; the role is unknown (no profile row) → unresolved
    expect(renameFact.envelope.payload.actor.userId).toBe(actor);
    expect(renameFact.actorUserId).toBe(actor);

    since = await lastSequence();
    await wiring.services.conceptLifecycleService.split(a.id, actor, "iki anlam");
    await expectEffectsMatchCurrentRows(await expectOneFact("concept.split", a.id, since));

    const b = await createConcept();
    since = await lastSequence();
    await wiring.services.conceptLifecycleService.redirect(b.id, a.id, actor, "TDK");
    const redirectFact = await expectOneFact("concept.redirect", b.id, since);
    await expectEffectsMatchCurrentRows(redirectFact);
    expect(redirectFact.envelope.payload.generated).toMatchObject({ finalTarget: a.id });

    since = await lastSequence();
    await wiring.services.conceptLifecycleService.deprecate(a.id, actor, "kullanılmıyor");
    const deprecateFact = await expectOneFact("concept.deprecate", a.id, since);
    await expectEffectsMatchCurrentRows(deprecateFact);
    expect(deprecateFact.envelope.payload.generated).toMatchObject({ prior: { lifecycleStatus: "draft" } });
  });

  dbIt("concept.merge: re-keyed / deleted composition rows are effects (old key null, new key hashed), edges follow", async () => {
    if (!dbAvailable) return skipMessage("W5-D1 merge effects");
    const loser = await createConcept();
    const winner = await createConcept();
    const external = await createConcept();
    const movedBlock = await createBlock();
    const sharedBlock = await createBlock();
    await wiring.repos.blockRepo.linkConcept({ blockId: movedBlock, conceptId: loser.id });
    await wiring.repos.blockRepo.linkConcept({ blockId: sharedBlock, conceptId: loser.id });
    await wiring.repos.blockRepo.linkConcept({ blockId: sharedBlock, conceptId: winner.id });
    const edge = await wiring.services.graphService.proposeEdge(
      { fromId: loser.id, toId: external.id, edgeType: "requires", taxonomyTier: "core" },
      "author",
    );
    if (!edge.ok) throw new Error("edge rejected");
    created.edges.push(edge.edge.id);

    const since = await lastSequence();
    const result = await wiring.services.conceptLifecycleService.merge(loser.id, winner.id, UserId(randomUUID()), "birleştir");
    expect(isOk(result)).toBe(true);
    const fact = await expectOneFact("concept.merge", loser.id, since);
    await expectEffectsMatchCurrentRows(fact);

    const effect = (table: KeAuthoringTable, key: Record<string, string>) =>
      fact.envelope.payload.effects.find((e) => e.table === table && e.key === keAuthoringRowKey(table, key));
    expect(effect("block_concept", { block_id: movedBlock, concept_id: loser.id })?.postStateHash).toBeNull();
    expect(effect("block_concept", { block_id: sharedBlock, concept_id: loser.id })?.postStateHash).toBeNull();
    expect(effect("block_concept", { block_id: movedBlock, concept_id: winner.id })?.postStateHash).toMatch(/^[0-9a-f]{64}$/);
    // the winner's pre-existing link was not written by the merge → not an effect
    expect(effect("block_concept", { block_id: sharedBlock, concept_id: winner.id })).toBeUndefined();
    expect(effect("edge", { id: edge.edge.id })?.postStateHash).toMatch(/^[0-9a-f]{64}$/);
    expect(effect("concept_redirect", { from_concept_id: loser.id })?.postStateHash).toMatch(/^[0-9a-f]{64}$/);
    expect(fact.envelope.payload.effects.filter((e) => e.table === "concept_lifecycle_event")).toHaveLength(1);
    expect(fact.envelope.payload.generated).toMatchObject({ prior: { losingConceptStatus: "draft", redirectToConceptId: null } });
  });

  dbIt("fact node ops: create, create_version, approve_version, promote_version (publication = content_hash of the published body)", async () => {
    if (!dbAvailable) return skipMessage("W5-D1 fact node ops");
    const c = await createConcept();
    let since = await lastSequence();
    const fn = await wiring.services.factNodeService.create(
      { conceptId: c.id, volatilityTier: "stable", unitOwnerId: UserId(randomUUID()), domainOwnerId: UserId(randomUUID()) },
      "author",
    );
    if (!isOk(fn)) throw new Error("fact node rejected");
    const id = fn.value.id;
    created.factNodes.push(id);
    await expectEffectsMatchCurrentRows(await expectOneFact("fact_node.create", id, since));

    since = await lastSequence();
    await wiring.services.factNodeService.createVersion(id, { factNodeId: id, version: "1.0.0", canonicalValue: "1923" }, "author");
    await expectEffectsMatchCurrentRows(await expectOneFact("fact_node.create_version", id, since));

    const reviewer = randomUUID();
    since = await lastSequence();
    const approved = await wiring.services.factNodeService.approveVersion({ factNodeId: id, version: "1.0.0", reviewerId: UserId(reviewer) }, "reviewer");
    expect(isOk(approved)).toBe(true);
    const approveFact = await expectOneFact("fact_node.approve_version", id, since);
    await expectEffectsMatchCurrentRows(approveFact);
    expect(approveFact.envelope.payload.effects.map((e) => e.table)).toEqual(["review_record"]);
    expect(approveFact.envelope.payload.actor).toEqual({ userId: reviewer, role: "reviewer" });
    expect(approveFact.envelope.payload.generated).toMatchObject({ actorSource: "derived" });

    since = await lastSequence();
    const promoted = await wiring.services.factNodeService.promoteVersion(
      { factNodeId: id, candidateVersion: "1.0.0", expectedCurrentPublishedVersion: null },
      "reviewer",
    );
    expect(isOk(promoted)).toBe(true);
    const promoteFact = await expectOneFact("fact_node.promote_version", id, since);
    await expectEffectsMatchCurrentRows(promoteFact);
    const expectedBody = {
      kind: "fact_node",
      artifactId: id,
      conceptId: c.id,
      volatilityTier: "stable",
      version: "1.0.0",
      canonicalValue: "1923",
    };
    expect(promoteFact.envelope.payload.publication).toEqual({
      kind: "fact_node",
      artifactId: id,
      semver: "1.0.0",
      bodyHash: keContentHash(expectedBody),
    });
  });

  dbIt("block ops + lifecycle.transition + page ops + edge.propose (block publish carries publication; a not-eligible promotion still records its validation evidence)", async () => {
    if (!dbAvailable) return skipMessage("W5-D1 block/page/edge ops");
    let since = await lastSequence();
    const blockId = await createBlock();
    await expectEffectsMatchCurrentRows(await expectOneFact("block.create", blockId, since));

    since = await lastSequence();
    await wiring.services.blockService.createVersion(
      blockId,
      { blockId, version: "1.0.0", body: { text: "Tanım", n: 1.5 }, createdBy: UserId(randomUUID()) },
      "author",
    );
    await expectEffectsMatchCurrentRows(await expectOneFact("block.create_version", blockId, since));

    since = await lastSequence();
    await walkBlockTo(blockId, "published");
    const transitions = await factsMentioning(blockId, since);
    expect(transitions.map((f) => f.envelope.payload.op)).toEqual(["lifecycle.transition", "lifecycle.transition", "lifecycle.transition"]);
    transitions.forEach(assertValidFact);
    expect(transitions.slice(0, 2).every((f) => f.envelope.payload.publication === undefined)).toBe(true);
    const publishFact = transitions[2]!;
    await expectEffectsMatchCurrentRows(publishFact);
    const body = await runKeOp(() => buildKePublishedBody("block", blockId));
    expect(body).toMatchObject({ kind: "block", version: "1.0.0", body: { text: "Tanım", n: 1.5 }, quizAssessmentBlockIds: null });
    expect(publishFact.envelope.payload.publication).toEqual({ kind: "block", artifactId: blockId, semver: "1.0.0", bodyHash: keContentHash(body) });

    // EX-1 can never pass today (see block-promotion.service.integration.test.ts): the promotion is rejected, but the
    // exit gate's fresh validation_result rows commit — so the op wrote and emits exactly one fact, with no publication.
    await wiring.services.blockService.createVersion(
      blockId,
      { blockId, version: "1.1.0", body: { text: "Tanım v2" }, createdBy: UserId(randomUUID()) },
      "author",
    );
    since = await lastSequence();
    const promotion = await wiring.services.blockService.promoteUpdateVersion(
      { blockId, candidateVersion: "1.1.0", expectedCurrentPublishedVersion: "1.0.0" },
      "reviewer",
    );
    expect(isErr(promotion)).toBe(true);
    const promotionFact = await expectOneFact("block.promote_update_version", blockId, since);
    await expectEffectsMatchCurrentRows(promotionFact);
    expect(promotionFact.envelope.payload.publication).toBeUndefined();
    expect(promotionFact.envelope.payload.effects.every((e) => e.table === "validation_result")).toBe(true);
    const evidence = (promotionFact.envelope.payload.generated as { validationResults?: { entityRef: string; version: string }[] }).validationResults;
    expect(evidence?.length).toBeGreaterThan(0);
    expect(evidence?.every((v) => v.entityRef === formatEntityRef("block", blockId) && v.version === "1.1.0")).toBe(true);

    since = await lastSequence();
    const page = await wiring.services.pageService.compose(
      { scope: "KPSS/tr-TR", unitOwnerId: UserId(randomUUID()), domainOwnerId: UserId(randomUUID()) },
      "author",
    );
    created.pages.push(page.id);
    await expectEffectsMatchCurrentRows(await expectOneFact("page.compose", page.id, since));

    since = await lastSequence();
    const appended = await wiring.services.pageService.appendBlock(page.id, blockId, "1.0.0", 0, "pinned", "author");
    expect(isOk(appended)).toBe(true);
    const appendFact = await expectOneFact("page.append_block", page.id, since);
    await expectEffectsMatchCurrentRows(appendFact);
    expect(appendFact.envelope.payload.effects).toEqual([
      expect.objectContaining({ table: "page_block", key: keAuthoringRowKey("page_block", { page_id: page.id, position: 0 }) }),
    ]);

    // concept publish (lifecycle.transition approved→published) carries the concept body hash
    const c = await createConcept();
    const ref = formatEntityRef("concept", c.id);
    for (const [from, to] of [["draft", "review"], ["review", "approved"]] as const) {
      expect(isOk(await wiring.services.lifecycleService.transition(ref, from, to, "domain_owner"))).toBe(true);
    }
    since = await lastSequence();
    expect(isOk(await wiring.services.lifecycleService.transition(ref, "approved", "published", "domain_owner"))).toBe(true);
    const conceptPublish = await expectOneFact("lifecycle.transition", c.id, since);
    expect(conceptPublish.envelope.payload.publication).toEqual({
      kind: "concept",
      artifactId: c.id,
      semver: null,
      bodyHash: keContentHash({
        kind: "concept",
        artifactId: c.id,
        canonicalName: c.canonicalName,
        shortDefinition: c.shortDefinition,
        subject: c.subject,
        aliases: [],
        redirectToConceptId: null,
      }),
    });

    since = await lastSequence();
    const edge = await wiring.services.graphService.proposeEdge(
      { fromId: blockId, toId: c.id, edgeType: "requires", taxonomyTier: "core" },
      "author",
    );
    if (!edge.ok) throw new Error("edge rejected");
    created.edges.push(edge.edge.id);
    await expectEffectsMatchCurrentRows(await expectOneFact("edge.propose", edge.edge.id, since));
  });
});

describe("W5-D1 — no write, no fact; a failure after the writes rolls back both", () => {
  dbIt("rejected ops (lost CAS, cycle, unratified edge, merge same/stale) emit no fact", async () => {
    if (!dbAvailable) return skipMessage("W5-D1 rejected ops");
    const a = await createConcept();
    const b = await createConcept();
    const since = await lastSequence();

    const stale = await wiring.services.lifecycleService.transition(formatEntityRef("concept", a.id), "review", "approved", "domain_owner");
    expect(isErr(stale)).toBe(true);
    const e1 = await wiring.services.graphService.proposeEdge({ fromId: a.id, toId: b.id, edgeType: "requires", taxonomyTier: "core" }, "author");
    if (!e1.ok) throw new Error("edge rejected");
    created.edges.push(e1.edge.id);
    const afterEdge = await lastSequence();
    const cycle = await wiring.services.graphService.proposeEdge({ fromId: b.id, toId: a.id, edgeType: "requires", taxonomyTier: "core" }, "author");
    expect(cycle).toEqual({ ok: false, error: { reason: "cycle_detected" } });
    const unratified = await wiring.services.graphService.proposeEdge({ fromId: a.id, toId: b.id, edgeType: "strategyFor", taxonomyTier: "extended" }, "author");
    expect(unratified).toEqual({ ok: false, error: { reason: "unratified_edge_type" } });
    expect(await wiring.services.conceptLifecycleService.merge(a.id, a.id, UserId(randomUUID()), "x")).toEqual({ ok: false, error: { reason: "same_concept" } });
    const missing = await wiring.services.conceptLifecycleService.merge(ConceptId(randomUUID()), b.id, UserId(randomUUID()), "x");
    expect(isErr(missing)).toBe(true);

    const factsForA = await factsMentioning(a.id, since);
    expect(factsForA.map((f) => f.envelope.payload.op)).toEqual(["edge.propose"]);
    expect(factsForA[0]!.sequence).toBeLessThanOrEqual(afterEdge);
  });

  dbIt("an oversize fact (ENVELOPE_OVERSIZE) rolls the op back: no row, no fact, no sequence consumed by it", async () => {
    if (!dbAvailable) return skipMessage("W5-D1 oversize");
    const input = { ...conceptInput("W5D1 Oversize"), shortDefinition: "x".repeat(300_000) };
    await expect(wiring.services.conceptService.create(input, "domain_owner")).rejects.toMatchObject({
      name: "KeAuthoringFactRejectedError",
      code: "ENVELOPE_OVERSIZE",
    });
    const [row] = await rows(sql`select count(*)::int as n from concept where canonical_name = ${input.canonicalName}`);
    expect(Number(row!.n)).toBe(0);
    expect(await factsMentioning(input.canonicalName, 0)).toEqual([]);
    await globalStreamIsGapless();
  });

  dbIt("a throw after the op inside an enclosing transaction rolls back the writes AND the fact", async () => {
    if (!dbAvailable) return skipMessage("W5-D1 enclosing rollback");
    const input = conceptInput("W5D1 Rollback");
    const since = await lastSequence();
    let createdId = "";
    await expect(
      runKeOp(async () => {
        const c = await wiring.services.conceptService.create(input, "domain_owner");
        createdId = c.id;
        // the concept.create op has finished: its fact is already inserted in THIS (enclosing) transaction
        const inTx = Array.from(
          (await resolveExecutor().execute(
            sql`select count(*)::int as n from ke_authoring_fact where payload::text like ${`%${c.id}%`}`,
          )) as unknown as Iterable<Record<string, unknown>>,
        );
        expect(Number(inTx[0]!.n)).toBe(1);
        throw new Error("boom after the writes");
      }),
    ).rejects.toThrow("boom after the writes");
    expect(createdId).not.toBe("");
    const [row] = await rows(sql`select count(*)::int as n from concept where id = ${createdId}`);
    expect(Number(row!.n)).toBe(0);
    expect(await factsMentioning(createdId, since)).toEqual([]);
    await globalStreamIsGapless();
  });
});

describe("W5-D1 — gapless global sequence under concurrency and retries", () => {
  dbIt("50 concurrent mixed ops (read committed + serializable) → one fact each, distinct sequences, gapless stream", async () => {
    if (!dbAvailable) return skipMessage("W5-D1 50 concurrent ops");
    const actor = UserId(randomUUID());
    const renameTargets = await Promise.all(Array.from({ length: 5 }, () => createConcept()));
    const mergePairs = await Promise.all(Array.from({ length: 5 }, async () => [await createConcept(), await createConcept()] as const));
    const transitionTargets = await Promise.all(Array.from({ length: 5 }, () => createConcept()));
    const blockId = await createBlock();
    await walkBlockTo(blockId, "approved");
    const pages = await Promise.all(
      Array.from({ length: 5 }, async () => {
        const p = await wiring.services.pageService.compose(
          { scope: "KPSS/tr-TR", unitOwnerId: UserId(randomUUID()), domainOwnerId: UserId(randomUUID()) },
          "author",
        );
        created.pages.push(p.id);
        return p.id;
      }),
    );

    const ops: { needle: () => string; op: string; run: () => Promise<unknown> }[] = [];
    for (let i = 0; i < 20; i++) {
      const input = conceptInput(`W5D1 Concurrent ${i}`);
      ops.push({ needle: () => input.canonicalName, op: "concept.create", run: async () => created.concepts.push((await wiring.services.conceptService.create(input, "author")).id) });
    }
    for (const c of renameTargets) {
      ops.push({ needle: () => c.id, op: "concept.rename", run: () => wiring.services.conceptLifecycleService.rename(c.id, `Eşzamanlı ${randomUUID()}`, actor, "r") });
    }
    for (const [loser, winner] of mergePairs) {
      ops.push({
        needle: () => loser.id,
        op: "concept.merge",
        run: async () => {
          const r = await wiring.services.conceptLifecycleService.merge(loser.id, winner.id, actor, "m");
          if (!isOk(r)) throw new Error(`merge rejected: ${isErr(r) ? r.error.reason : ""}`);
        },
      });
    }
    for (const pageId of pages) {
      ops.push({
        needle: () => pageId,
        op: "page.append_block",
        run: async () => {
          const r = await wiring.services.pageService.appendBlock(PageId(pageId), blockId, "1.0.0", 0, "pinned", "author");
          if (!isOk(r)) throw new Error("append rejected");
        },
      });
    }
    const edgeEnds = Array.from({ length: 10 }, () => ({ from: randomUUID(), to: randomUUID() }));
    for (const ends of edgeEnds) {
      ops.push({
        needle: () => ends.from,
        op: "edge.propose",
        run: async () => {
          const r = await wiring.services.graphService.proposeEdge({ fromId: ends.from, toId: ends.to, edgeType: "requires", taxonomyTier: "core" }, "author");
          if (!r.ok) throw new Error("edge rejected");
          created.edges.push(r.edge.id);
        },
      });
    }
    for (const c of transitionTargets) {
      ops.push({
        needle: () => c.id,
        op: "lifecycle.transition",
        run: async () => {
          const r = await wiring.services.lifecycleService.transition(formatEntityRef("concept", c.id), "draft", "review", "domain_owner");
          if (!isOk(r)) throw new Error("transition rejected");
        },
      });
    }
    expect(ops).toHaveLength(50);

    const since = await lastSequence();
    const outcomes = await Promise.allSettled(ops.map((o) => o.run()));
    const failures = outcomes.flatMap((o, i) => (o.status === "rejected" ? [`${ops[i]!.op}: ${String(o.reason)}`] : []));
    expect(failures).toEqual([]);

    const sequences: number[] = [];
    for (const o of ops) {
      const facts = (await factsMentioning(o.needle(), since)).filter((f) => f.envelope.payload.op === o.op);
      expect(facts, `${o.op} ${o.needle()}`).toHaveLength(1);
      assertValidFact(facts[0]!);
      sequences.push(facts[0]!.sequence);
    }
    expect(new Set(sequences).size).toBe(50);
    await globalStreamIsGapless();
  }, 120_000);

  describe("a serialization failure forced AFTER the sequence was allocated is retried without a gap", () => {
    const markers: string[] = [];

    beforeAll(async () => {
      if (!(await keDbAvailable())) return;
      await db.execute(sql`drop trigger if exists w5d1_force_40001 on ke_authoring_fact`);
      await db.execute(sql`drop sequence if exists w5d1_force_40001_seq`);
      await db.execute(sql`create sequence w5d1_force_40001_seq`);
      await db.execute(sql`create table if not exists w5d1_force_40001_marker (id text primary key)`);
      // Raises 40001 on the FIRST insert attempt of a fact for a marked id (nextval is not transactional, so the
      // aborted attempt still advances it): the stream UPDATE already ran in that attempt and must be rolled back.
      await db.execute(sql.raw(`
        create or replace function w5d1_force_40001() returns trigger language plpgsql as $$
        begin
          if exists (select 1 from w5d1_force_40001_marker m where new.payload::text like '%' || m.id || '%')
             and nextval('w5d1_force_40001_seq') % 2 = 1 then
            raise exception 'w5d1 forced serialization failure' using errcode = '40001';
          end if;
          return new;
        end $$`));
      await db.execute(sql`create trigger w5d1_force_40001 before insert on ke_authoring_fact for each row execute function w5d1_force_40001()`);
    });

    afterAll(async () => {
      if (!(await keDbAvailable())) return;
      await db.execute(sql`drop trigger if exists w5d1_force_40001 on ke_authoring_fact`);
      await db.execute(sql`drop function if exists w5d1_force_40001()`);
      await db.execute(sql`drop table if exists w5d1_force_40001_marker`);
      await db.execute(sql`drop sequence if exists w5d1_force_40001_seq`);
    });

    afterEach(async () => {
      if (!dbAvailable || markers.length === 0) return;
      await db.execute(sql`delete from w5d1_force_40001_marker where id in (${sql.join(markers.map((m) => sql`${m}`), sql`, `)})`);
      markers.length = 0;
    });

    async function mark(id: string): Promise<void> {
      markers.push(id);
      await db.execute(sql`insert into w5d1_force_40001_marker (id) values (${id})`);
    }

    dbIt("concept.merge", async () => {
      if (!dbAvailable) return skipMessage("W5-D1 merge retry");
      const loser = await createConcept();
      const winner = await createConcept();
      const logger = new CapturingLogger();
      const { repos } = wiring;
      const service = new DrizzleConceptLifecycleService(
        repos.conceptRepo,
        repos.factNodeRepo,
        repos.blockRepo,
        repos.glossaryRepo,
        repos.learningObjectiveRepo,
        repos.edgeRepo,
        logger,
      );
      await mark(loser.id);
      const since = await lastSequence();
      const result = await service.merge(loser.id, winner.id, UserId(randomUUID()), "retry");
      expect(isOk(result)).toBe(true);
      expect(logger.warnings.filter((w) => /40001/.test(w.message))).toHaveLength(1);
      await expectEffectsMatchCurrentRows(await expectOneFact("concept.merge", loser.id, since));
      await globalStreamIsGapless();
    });

    dbIt("page.append_block", async () => {
      if (!dbAvailable) return skipMessage("W5-D1 appendBlock retry");
      const blockId = await createBlock();
      await walkBlockTo(blockId, "approved");
      const page = await wiring.services.pageService.compose(
        { scope: "KPSS/tr-TR", unitOwnerId: UserId(randomUUID()), domainOwnerId: UserId(randomUUID()) },
        "author",
      );
      created.pages.push(page.id);
      const logger = new CapturingLogger();
      const service = new DrizzlePageService(wiring.repos.pageRepo, wiring.repos.blockRepo, wiring.repos.edgeRepo, logger);
      await mark(page.id);
      const since = await lastSequence();
      const result = await service.appendBlock(page.id, blockId, "1.0.0", 3, "tracking", "author");
      expect(isOk(result)).toBe(true);
      expect(logger.warnings.filter((w) => /40001/.test(w.message))).toHaveLength(1);
      await expectEffectsMatchCurrentRows(await expectOneFact("page.append_block", page.id, since));
      await globalStreamIsGapless();
    });
  });
});

describe("W5-D1 — nested ops and actor binding", () => {
  dbIt("an op started inside another joins it: one fact, the inner op recorded in generated.nestedOps", async () => {
    if (!dbAvailable) return skipMessage("W5-D1 nested op");
    const c = await createConcept();
    const actor = UserId(randomUUID());
    const since = await lastSequence();
    await runKeAuthoringOp({ op: "concept.split", input: { conceptId: c.id, reason: "outer" }, actor: { userId: actor } }, async () => {
      await wiring.services.conceptLifecycleService.split(c.id, actor, "inner");
      await wiring.services.conceptService.addAlias(c.id, `iç içe ${randomUUID()}`, "domain_owner");
    });
    const fact = await expectOneFact("concept.split", c.id, since);
    expect(fact.envelope.payload.effects.map((e) => e.table)).toEqual(["concept_alias", "concept_lifecycle_event"]);
    const nested = (fact.envelope.payload.generated as { nestedOps?: { op: string }[] }).nestedOps;
    expect(nested?.map((n) => n.op)).toEqual(["concept.split", "concept.add_alias"]);
  });

  dbIt("withKeActor binds the authenticated actor and the request correlation id", async () => {
    if (!dbAvailable) return skipMessage("W5-D1 actor binding");
    const userId = randomUUID();
    const input = conceptInput("W5D1 Bound");
    const since = await lastSequence();
    const c = await withKeActor({ userId, role: "domain_owner", correlationId: "req-w5d1-bound" }, () =>
      wiring.services.conceptService.create(input, "author"),
    );
    created.concepts.push(c.id);
    const fact = await expectOneFact("concept.create", c.id, since);
    expect(fact.envelope.payload.actor).toEqual({ userId, role: "domain_owner" });
    expect(fact.envelope.payload.generated).toMatchObject({ actorSource: "bound" });
    expect(fact.envelope.correlationId).toBe("req-w5d1-bound");
    expect(fact.actorUserId).toBe(userId);
    expect(() => withKeActor({ userId: "not-a-uuid", role: "author" }, async () => undefined)).toThrow();
  });
});

describe("W5-D1 — deadlock retry and the savepoint / xmin guards", () => {
  function deferred(): { promise: Promise<void>; resolve: () => void } {
    let resolve!: () => void;
    const promise = new Promise<void>((r) => (resolve = r));
    return { promise, resolve };
  }

  dbIt("a READ COMMITTED op chosen as the 40P01 deadlock victim is re-run once: one fact, the other transaction commits", async () => {
    if (!dbAvailable) return skipMessage("W5-D1 deadlock retry");
    const x = await createConcept("W5D1 Deadlock X");
    const y = await createConcept("W5D1 Deadlock Y");
    const actor = UserId(randomUUID());
    const opHasX = deferred();
    const holderHasY = deferred();
    let attempts = 0;
    const since = await lastSequence();

    const op = runKeAuthoringOp(
      { op: "concept.split", input: { conceptId: x.id, reason: "deadlock" }, actor: { userId: actor, role: "domain_owner" } },
      async (fact) => {
        attempts += 1;
        await resolveExecutor().execute(sql`update concept set short_definition = ${`op ${attempts}`} where id = ${x.id}`);
        fact.touch("concept", { id: x.id });
        if (attempts === 1) {
          opHasX.resolve();
          await holderHasY.promise;
        }
        // attempt 1 blocks here on the holder's lock on y, BEFORE the holder blocks on x: this backend's
        // deadlock_timeout fires first, so it is the victim (40P01) and the attempt is re-run.
        await resolveExecutor().execute(sql`update concept set short_definition = ${`op ${attempts}`} where id = ${y.id}`);
        fact.touch("concept", { id: y.id });
      },
    );
    const holder = db.transaction(async (tx) => {
      await tx.execute(sql`update concept set short_definition = 'holder' where id = ${y.id}`);
      holderHasY.resolve();
      await opHasX.promise;
      await new Promise((r) => setTimeout(r, 300));
      await tx.execute(sql`update concept set short_definition = 'holder' where id = ${x.id}`);
    });

    await Promise.all([op, holder]);
    expect(attempts).toBe(2);
    const fact = await expectOneFact("concept.split", x.id, since);
    await expectEffectsMatchCurrentRows(fact);
    const [rowX] = await rows(sql`select short_definition from concept where id = ${x.id}`);
    expect(rowX!.short_definition).toBe("op 2"); // the retry ran after the holder committed
    await globalStreamIsGapless();
  }, 30_000);

  dbIt("touchWrittenInTx declared inside, or pending across, a savepoint fails closed: no write, no fact", async () => {
    if (!dbAvailable) return skipMessage("W5-D1 savepoint guard");
    const c = await createConcept();
    const actor = UserId(randomUUID());
    const alias = `guard ${randomUUID()}`;
    const since = await lastSequence();

    await expect(
      runKeAuthoringOp({ op: "concept.split", input: { conceptId: c.id, reason: "inside" }, actor: { userId: actor } }, async (fact) => {
        await withKeSavepoint(async () => fact.touchWrittenInTx("concept_lifecycle_event", { concept_id: c.id }));
      }),
    ).rejects.toThrow(/inside a savepoint/);

    await expect(
      runKeAuthoringOp({ op: "concept.split", input: { conceptId: c.id, reason: "across" }, actor: { userId: actor } }, async (fact) => {
        fact.touchWrittenInTx("concept_lifecycle_event", { concept_id: c.id });
        await withKeSavepoint(() => wiring.services.conceptService.addAlias(c.id, alias, "domain_owner"));
      }),
    ).rejects.toThrow(/opened a savepoint/);

    const aliases = await rows(sql`select 1 from concept_alias where concept_id = ${c.id} and alias = ${alias}`);
    expect(aliases).toHaveLength(0);
    expect(await factsMentioning(c.id, since)).toHaveLength(0);
  });

  dbIt("a ROOT op started inside a savepoint frame cannot use an xmin scan: split fails closed, no write, no fact", async () => {
    if (!dbAvailable) return skipMessage("W5-D1 root-in-savepoint guard");
    const c = await createConcept();
    const actor = UserId(randomUUID());
    const since = await lastSequence();

    // The enclosing plain runKeOp is the top-level transaction; split is the ROOT authoring op but runs in a
    // savepoint, so its concept_lifecycle_event row carries a subtransaction xid the xmin scan would miss.
    await expect(
      runKeOp(() => withKeSavepoint(() => wiring.services.conceptLifecycleService.split(c.id, actor, "root in savepoint"))),
    ).rejects.toThrow(/inside a savepoint/);

    const events = await rows(sql`select 1 from concept_lifecycle_event where concept_id = ${c.id} and op = 'split'`);
    expect(events).toHaveLength(0);
    expect(await factsMentioning(c.id, since)).toHaveLength(0);
  });

  dbIt("two ROOT ops joining ONE enclosing transaction: the second fact does not repeat the first op's xmin-scanned rows", async () => {
    if (!dbAvailable) return skipMessage("W5-D1 joined root xmin snapshot");
    const c = await createConcept();
    const actor = UserId(randomUUID());
    const since = await lastSequence();

    await runKeOp(async () => {
      await wiring.services.conceptLifecycleService.split(c.id, actor, "first split");
      await wiring.services.conceptLifecycleService.split(c.id, actor, "second split");
    });

    const facts = await factsMentioning(c.id, since);
    expect(facts.map((f) => f.envelope.payload.op)).toEqual(["concept.split", "concept.split"]);
    const eventIds = await rows(sql`
      select id::text as id from concept_lifecycle_event where concept_id = ${c.id} and op = 'split' order by created_at, id`);
    expect(eventIds).toHaveLength(2);
    const keysOf = (f: FactRow) =>
      f.envelope.payload.effects.filter((e) => e.table === "concept_lifecycle_event").map((e) => e.key);
    const [first, second] = facts as [FactRow, FactRow];
    expect(keysOf(first)).toHaveLength(1);
    expect(keysOf(second)).toHaveLength(1);
    expect(keysOf(second)).not.toEqual(keysOf(first));
    expect(new Set([...keysOf(first), ...keysOf(second)])).toEqual(
      new Set(eventIds.map((r) => keAuthoringRowKey("concept_lifecycle_event", { id: String(r.id) }))),
    );
    for (const fact of facts) {
      assertValidFact(fact);
      await expectEffectsMatchCurrentRows(fact);
    }
    await globalStreamIsGapless();
  });

  dbIt("touchWrittenInTx on a table outside KE_XMIN_SCANNABLE_TABLES fails closed: no write, no fact", async () => {
    if (!dbAvailable) return skipMessage("W5-D1 xmin-scannable allow-list");
    const c = await createConcept();
    const actor = UserId(randomUUID());
    const since = await lastSequence();
    await expect(
      runKeAuthoringOp({ op: "concept.split", input: { conceptId: c.id, reason: "not scannable" }, actor: { userId: actor } }, async (fact) => {
        await resolveExecutor().execute(sql`update concept set short_definition = 'should roll back' where id = ${c.id}`);
        fact.touchWrittenInTx("concept", { id: c.id });
      }),
    ).rejects.toThrow(/not an xmin-scannable table/);
    const [row] = await rows(sql`select short_definition from concept where id = ${c.id}`);
    expect(row!.short_definition).not.toBe("should roll back");
    expect(await factsMentioning(c.id, since)).toHaveLength(0);
  });
});
