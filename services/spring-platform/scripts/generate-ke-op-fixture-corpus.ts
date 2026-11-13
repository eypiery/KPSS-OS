// Wave 5 W5-G1 — records the Knowledge Engine GRAPH-OP FIXTURE CORPUS the Spring shadow apply services are held to
// (platform-knowledge-engine/src/test/resources/w5g1/ke-op-fixture-corpus.json; WAVE5_EXECUTION_BRIEF §4 "W5-G1 / G2",
// exit "the fixture op corpus reproduces Core effect hashes").
//
// The corpus is REAL Core output, never hand-written: `record` runs the frozen Core KE services (the same composition
// root the Core integration tests use, real Drizzle repositories, the real `runKeAuthoringOp` fact producer of W5-D1)
// against a FRESH local PostgreSQL 17 database migrated with every Core migration (0001..0054) and seeded with the
// validation registry, executes a scripted mix of all 18 graph ops (each one inside `withKeActor`, exactly like the
// Server Actions bind their actor since W5-D1b), and then reads back:
//   - `seed`       — the KE rows that existed BEFORE the first op (inserted by plain SQL, no fact: the state a W5-F
//                    backfill would carry), in the authoring-snapshot ROW ENCODING and snapshot (FK) table order;
//   - `roleGrants` — the `{userId, role}` pairs the script binds (the role mirror a backfill would carry);
//   - `facts`      — every committed `ke_authoring_fact` envelope, in `sequence` order (gapless from 1);
//   - `finalRows`  — the row hash of EVERY KE row after the last op (all mirror tables except `validation_rule`,
//                    reference data the Spring mirror does not carry, and `stale_dependency_queue`, which is never a
//                    fact effect — brief §4 "W5-D1"), so a replay can prove end-state parity, not just per-fact parity.
// Ids, `created_at` / `updated_at` and `seq` values are whatever Core generated: the corpus is committed DATA, so
// re-recording produces a different (equally valid) file. Its freshness is guarded instead by `--check` and by the
// vitest `src/application/__tests__/ke-op-fixture-corpus.test.ts`, which re-validate EVERY fact against the W5-C
// contract (the strict runtime predicate + the admission check), the gapless sequence, the closed op coverage, the
// actor bindings and the canonical shape of every seed / final row.
//
// Usage (repo root; a FRESH local database: provisioned with every Core migration and the validation registry seed,
// with no KE authoring row and `ke_authoring_stream.last_sequence = 0`):
//   DATABASE_URL=postgres://...@127.0.0.1:<port>/core_ke_test_g1 \
//     npx tsx --conditions=react-server services/spring-platform/scripts/generate-ke-op-fixture-corpus.ts   # record
//   npx tsx services/spring-platform/scripts/generate-ke-op-fixture-corpus.ts --check                       # verify
// `--conditions=react-server` lets the Core modules' `server-only` marker resolve outside Next.js (the vitest configs
// alias it to a no-op for the same reason). The recorder refuses any database whose name does not start with
// `core_ke_test` and any database that is not fresh, so it can never write into a shared or production database.
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
  KE_AUTHORING_TABLE_KEY_COLUMNS,
  KE_AUTHORING_TABLES,
  KE_ROLES,
  keAuthoringRowKey,
  keLegacyFactAdmissionFailure,
  validateKeLegacyMutationRecordedEvent,
  type KeAuthoringOp,
  type KeAuthoringTable,
  type KeLegacyMutationRecordedEvent,
  type KeRole,
} from "@kpss/contracts";

export const CORPUS_PATH = join(
  dirname(fileURLToPath(import.meta.url)),
  "..",
  "platform-knowledge-engine",
  "src",
  "test",
  "resources",
  "w5g1",
  "ke-op-fixture-corpus.json",
);

/** The 18 graph ops of the closed `KeAuthoringOp` enum that W5-D1 emits and W5-G1 applies. */
export const KE_GRAPH_OPS = [
  "concept.create",
  "concept.add_alias",
  "concept.rename",
  "concept.merge",
  "concept.split",
  "concept.deprecate",
  "concept.redirect",
  "fact_node.create",
  "fact_node.create_version",
  "fact_node.approve_version",
  "fact_node.promote_version",
  "block.create",
  "block.create_version",
  "block.promote_update_version",
  "lifecycle.transition",
  "page.compose",
  "page.append_block",
  "edge.propose",
] as const satisfies readonly KeAuthoringOp[];

/** Tables whose rows are not part of `finalRows` (see the header). */
export const FINAL_ROWS_EXCLUDED_TABLES: readonly KeAuthoringTable[] = ["validation_rule", "stale_dependency_queue", "profile_role_assignment"];

export interface KeOpFixtureCorpus {
  readonly generatedBy: string;
  readonly description: string;
  readonly roleGrants: readonly { readonly userId: string; readonly role: KeRole }[];
  readonly seed: readonly { readonly table: KeAuthoringTable; readonly row: Record<string, unknown> }[];
  readonly facts: readonly KeLegacyMutationRecordedEvent[];
  readonly finalRows: readonly { readonly table: KeAuthoringTable; readonly key: string; readonly hash: string }[];
}

const SHA256_HEX = /^[0-9a-f]{64}$/;
const LOWER_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** The exact committed file content (2-space JSON + trailing newline). */
export function renderCorpus(corpus: KeOpFixtureCorpus): string {
  return `${JSON.stringify(corpus, null, 2)}\n`;
}

/** Every reason the corpus is not a faithful, contract-valid recording (empty = valid). Pure; no database. */
export function checkKeOpFixtureCorpus(corpus: KeOpFixtureCorpus): string[] {
  const problems: string[] = [];
  const tableOrder = new Map<string, number>(KE_AUTHORING_TABLES.map((t, i) => [t, i]));

  // role grants
  const granted = new Set<string>();
  for (const g of corpus.roleGrants ?? []) {
    if (!LOWER_UUID.test(g.userId)) problems.push(`roleGrants: ${JSON.stringify(g.userId)} is not a lowercase uuid`);
    if (!(KE_ROLES as readonly string[]).includes(g.role)) problems.push(`roleGrants: unknown role ${JSON.stringify(g.role)}`);
    granted.add(`${g.userId}|${g.role}`);
  }

  // seed rows: snapshot order, keyable, no duplicate key
  let previous = -1;
  const seedKeys = new Set<string>();
  for (const [i, s] of (corpus.seed ?? []).entries()) {
    const order = tableOrder.get(s.table);
    if (order === undefined) {
      problems.push(`seed[${i}]: unknown table ${JSON.stringify(s.table)}`);
      continue;
    }
    if (order < previous) problems.push(`seed[${i}]: ${s.table} is out of snapshot (FK) order`);
    previous = order;
    try {
      const key = `${s.table}\u0000${keAuthoringRowKey(s.table, s.row as Record<string, string | number>)}`;
      if (seedKeys.has(key)) problems.push(`seed[${i}]: duplicate ${s.table} row`);
      seedKeys.add(key);
    } catch (error) {
      problems.push(`seed[${i}]: ${(error as Error).message}`);
    }
  }

  // facts: contract-valid, gapless from 1, graph ops only, every op covered, bound actors with a granted role
  const seen = new Set<string>();
  const eventIds = new Set<string>();
  for (const [i, fact] of (corpus.facts ?? []).entries()) {
    if (!validateKeLegacyMutationRecordedEvent(fact)) problems.push(`facts[${i}]: not a valid KeLegacyMutationRecordedEvent`);
    const failure = keLegacyFactAdmissionFailure(fact);
    if (failure !== null) problems.push(`facts[${i}]: admission failure ${failure}`);
    if (fact.aggregateVersion !== i + 1) problems.push(`facts[${i}]: aggregateVersion ${fact.aggregateVersion} breaks the gapless sequence`);
    if (eventIds.has(fact.eventId)) problems.push(`facts[${i}]: duplicate eventId`);
    eventIds.add(fact.eventId);
    const op = fact.payload?.op;
    if (!(KE_GRAPH_OPS as readonly string[]).includes(op)) problems.push(`facts[${i}]: ${JSON.stringify(op)} is not a graph op`);
    seen.add(op);
    const generated = fact.payload?.generated as Record<string, unknown> | undefined;
    if (generated?.actorSource !== "bound") problems.push(`facts[${i}]: actor is not bound (actorSource ${JSON.stringify(generated?.actorSource)})`);
    if (!granted.has(`${fact.payload?.actor?.userId}|${fact.payload?.actor?.role}`)) problems.push(`facts[${i}]: actor role is not in roleGrants`);
  }
  for (const op of KE_GRAPH_OPS) if (!seen.has(op)) problems.push(`facts: no ${op} fact`);

  // final rows
  const finalKeys = new Set<string>();
  for (const [i, r] of (corpus.finalRows ?? []).entries()) {
    if (!tableOrder.has(r.table) || FINAL_ROWS_EXCLUDED_TABLES.includes(r.table)) problems.push(`finalRows[${i}]: table ${r.table} is not recorded`);
    if (!SHA256_HEX.test(r.hash)) problems.push(`finalRows[${i}]: hash is not sha256 hex`);
    try {
      if (keAuthoringRowKey(r.table, JSON.parse(r.key) as Record<string, string | number>) !== r.key) {
        problems.push(`finalRows[${i}]: key is not canonical`);
      }
    } catch (error) {
      problems.push(`finalRows[${i}]: ${(error as Error).message}`);
    }
    const id = `${r.table}\u0000${r.key}`;
    if (finalKeys.has(id)) problems.push(`finalRows[${i}]: duplicate row`);
    finalKeys.add(id);
  }
  return problems;
}

// ---------------------------------------------------------------------------------------------------------------------
// recording (database-bound modules are imported lazily, so `--check` and the vitest never load a database client)
// ---------------------------------------------------------------------------------------------------------------------

/** Deterministic seed ids (lowercase hex uuids). */
const ID = {
  author: "00000000-0000-4000-8000-0000005a0001",
  author2: "00000000-0000-4000-8000-0000005a0002",
  reviewer: "00000000-0000-4000-8000-0000005a0003",
  architect: "00000000-0000-4000-8000-0000005a0004",
  domainOwner: "00000000-0000-4000-8000-0000005a0005",
  unitOwner: "00000000-0000-4000-8000-0000005a0006",
  conceptLoser: "00000000-0000-4000-8000-00000005c001",
  conceptWinner: "00000000-0000-4000-8000-00000005c002",
  conceptEdgeTarget: "00000000-0000-4000-8000-00000005c003",
  conceptLinked: "00000000-0000-4000-8000-00000005c004",
  objectiveLoser: "00000000-0000-4000-8000-00000005d001",
  objectiveLinked: "00000000-0000-4000-8000-00000005d002",
  glossaryLoser: "00000000-0000-4000-8000-00000005e001",
  factNodeSeed: "00000000-0000-4000-8000-00000005f001",
  blockPublished: "00000000-0000-4000-8000-00000005b001",
  blockEdgeTarget: "00000000-0000-4000-8000-00000005b002",
  blockLoserOnly: "00000000-0000-4000-8000-00000005b003",
  blockBoth: "00000000-0000-4000-8000-00000005b004",
  edgeLoserOut: "00000000-0000-4000-8000-000000057001",
  edgeWinnerOut: "00000000-0000-4000-8000-000000057002",
  edgeLoserIn: "00000000-0000-4000-8000-000000057003",
  edgeBlockGraph: "00000000-0000-4000-8000-000000057004",
  reviewSeed: "00000000-0000-4000-8000-000000058001",
} as const;

const ACTORS: Record<string, { userId: string; role: KeRole }> = {
  author: { userId: ID.author, role: "author" },
  author2: { userId: ID.author2, role: "author" },
  reviewer: { userId: ID.reviewer, role: "reviewer" },
  architect: { userId: ID.architect, role: "knowledge_architect" },
  owner: { userId: ID.domainOwner, role: "domain_owner" },
};

const T0 = "2026-11-01T08:00:00.000000Z";
const T1 = "2026-11-01T08:00:01.000000Z";
const T2 = "2026-11-01T08:00:02.000000Z";

async function record(): Promise<KeOpFixtureCorpus> {
  // `@/lib/env` validates these at import time; the recorder only needs DATABASE_URL (supplied by the operator). Same
  // obviously-synthetic placeholders as src/test/vitest-setup.ts, set only when absent.
  process.env.NEXT_PUBLIC_SUPABASE_URL ||= "http://127.0.0.1:1";
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||= "dummy-anon-key-corpus-generator-only";
  process.env.SUPABASE_SERVICE_ROLE ||= "dummy-service-role-corpus-generator-only";
  process.env.CRON_SECRET ||= "dummy-cron-secret-corpus-generator-only";
  process.env.OWNER_USER_ID ||= "00000000-0000-4000-8000-000000000000";

  const { sql } = await import("drizzle-orm");
  const { resolveExecutor } = await import("../../../src/repositories/knowledge-engine/drizzle/executor");
  const { readKeAuthoringRows, withKeActor } = await import("../../../src/application/ke-authoring-facts");
  const { keAuthoringRowHash } = await import("../../../src/lib/knowledge-engine/content-hash");
  const { createTestWiring } = await import("../../../src/services/knowledge-engine/drizzle/__tests__/wiring");
  const { formatEntityRef } = await import("../../../src/services/knowledge-engine/drizzle/entity-ref");

  type Row = Record<string, unknown>;
  const exec = (query: ReturnType<typeof sql>) => resolveExecutor().execute(query);
  const rows = async (query: ReturnType<typeof sql>): Promise<Row[]> => Array.from((await exec(query)) as unknown as Iterable<Row>);

  // ---- safety: a local throwaway database, fresh ------------------------------------------------------------------
  const [identity] = await rows(sql`select current_database()::text as name, (select last_sequence from ke_authoring_stream where stream = 'global') as last`);
  const name = String(identity?.name ?? "");
  if (!name.startsWith("core_ke_test")) throw new Error(`refusing to record into database ${JSON.stringify(name)} (expected core_ke_test*)`);
  if (Number(identity?.last) !== 0) throw new Error("the database is not fresh: ke_authoring_stream.last_sequence != 0");
  for (const table of KE_AUTHORING_TABLES) {
    if (table === "validation_rule" || table === "profile_role_assignment") continue;
    const [count] = await rows(sql`select count(*)::int as n from ${sql.identifier(table)}`);
    if (Number(count?.n) !== 0) throw new Error(`the database is not fresh: ${table} has rows`);
  }

  // ---- seed (plain SQL, no fact): the pre-existing state a backfill would carry -----------------------------------
  const owners = sql`${ID.unitOwner}::uuid, ${ID.domainOwner}::uuid`;
  await exec(sql`insert into concept (id, unit_owner_id, domain_owner_id, created_at, updated_at, canonical_name, short_definition, subject, lifecycle_status) values
    (${ID.conceptLoser}, ${owners}, ${T0}, ${T0}, 'W5-G1 Seed Kaybeden', 'Birleştirilecek kavram.', 'matematik', 'published'),
    (${ID.conceptWinner}, ${owners}, ${T0}, ${T0}, 'W5-G1 Seed Kazanan', 'Birleşmenin hedefi.', 'matematik', 'published'),
    (${ID.conceptEdgeTarget}, ${owners}, ${T0}, ${T0}, 'W5-G1 Seed Hedef', 'Kenar hedefi.', 'matematik', 'draft'),
    (${ID.conceptLinked}, ${owners}, ${T0}, ${T0}, 'W5-G1 Seed Bağlı', 'Blok bağı.', 'matematik', 'draft')`);
  await exec(sql`insert into concept_alias (concept_id, alias) values (${ID.conceptLoser}, 'w5g1-seed-alias')`);
  await exec(sql`insert into learning_objective (id, unit_owner_id, domain_owner_id, created_at, updated_at, action_verb, concept_id, condition, criterion) values
    (${ID.objectiveLoser}, ${owners}, ${T0}, ${T0}, 'açıklar', ${ID.conceptLoser}, null, 'Kaybedenin hedefi.'),
    (${ID.objectiveLinked}, ${owners}, ${T0}, ${T0}, 'hesaplar', ${ID.conceptLinked}, 'Verilen oranla', 'Bağlı blok hedefi.')`);
  await exec(sql`insert into fact_node (id, unit_owner_id, domain_owner_id, created_at, updated_at, concept_id, volatility_tier, latest_published_version) values
    (${ID.factNodeSeed}, ${owners}, ${T0}, ${T0}, ${ID.conceptLinked}, 'stable', '1.0.0')`);
  await exec(sql`insert into fact_node_version (fact_node_id, version, canonical_value, created_at) values
    (${ID.factNodeSeed}, '1.0.0', 'Oran iki çokluğun bölümüdür.', ${T0})`);
  await exec(sql`insert into block (id, unit_owner_id, domain_owner_id, created_at, updated_at, type, plane, subject, status, scope, latest_published_version, supports_ref) values
    (${ID.blockPublished}, ${owners}, ${T0}, ${T0}, 'definition', 'knowledge', 'matematik', 'published', 'KPSS/tr-TR', '1.0.0', null),
    (${ID.blockEdgeTarget}, ${owners}, ${T0}, ${T0}, 'definition', 'knowledge', 'matematik', 'draft', 'KPSS/tr-TR', null, null),
    (${ID.blockLoserOnly}, ${owners}, ${T0}, ${T0}, 'example', 'knowledge', 'matematik', 'draft', 'KPSS/tr-TR', null, null),
    (${ID.blockBoth}, ${owners}, ${T0}, ${T0}, 'example', 'knowledge', 'matematik', 'draft', 'KPSS/tr-TR', null, null)`);
  await exec(sql`insert into block_version (block_id, version, body, created_at, created_by) values
    (${ID.blockPublished}, '1.0.0', ${JSON.stringify({ text: "Oran: iki çokluğun bölümü." })}::jsonb, ${T0}, ${ID.author}),
    (${ID.blockPublished}, '2.0.0', ${JSON.stringify({ text: "Oran: aynı birimdeki iki çokluğun bölümü." })}::jsonb, ${T1}, ${ID.author2})`);
  await exec(sql`insert into block_learning_objective (block_id, learning_objective_id) values (${ID.blockPublished}, ${ID.objectiveLinked})`);
  await exec(sql`insert into block_concept (block_id, concept_id) values
    (${ID.blockPublished}, ${ID.conceptLinked}),
    (${ID.blockLoserOnly}, ${ID.conceptLoser}),
    (${ID.blockBoth}, ${ID.conceptLoser}),
    (${ID.blockBoth}, ${ID.conceptWinner})`);
  await exec(sql`insert into block_fact_ref (block_id, fact_node_id, resolution_mode) values (${ID.blockPublished}, ${ID.factNodeSeed}, 'pinned')`);
  await exec(sql`insert into edge (id, from_id, to_id, edge_type, taxonomy_tier) values
    (${ID.edgeLoserOut}, ${ID.conceptLoser}, ${ID.conceptEdgeTarget}, 'relatedTo', 'core'),
    (${ID.edgeWinnerOut}, ${ID.conceptWinner}, ${ID.conceptEdgeTarget}, 'relatedTo', 'core'),
    (${ID.edgeLoserIn}, ${ID.conceptEdgeTarget}, ${ID.conceptLoser}, 'elaborates', 'core'),
    (${ID.edgeBlockGraph}, ${ID.blockPublished}, ${ID.blockEdgeTarget}, 'relatedTo', 'core')`);
  await exec(sql`insert into glossary_entry (id, surface_term, concept_ref, role, scope, subject_context) values
    (${ID.glossaryLoser}, 'kaybeden terim', ${ID.conceptLoser}, 'canonical', 'KPSS/tr-TR', 'matematik')`);
  await exec(sql`insert into review_record (id, content_ref, content_version, reviewer_id, outcome, violated_codes, rule_versions, created_at) values
    (${ID.reviewSeed}, ${`block:${ID.blockPublished}`}, '2.0.0', ${ID.reviewer}, 'approve', '{}', 'test-1', ${T2})`);

  const seed: { table: KeAuthoringTable; row: Row }[] = [];
  for (const table of KE_AUTHORING_TABLES) {
    if (table === "validation_rule" || table === "profile_role_assignment") continue;
    const all = await readAllRows(table);
    for (const row of all) seed.push({ table, row });
  }

  async function readAllRows(table: KeAuthoringTable): Promise<Row[]> {
    // every row of the table (`1 = 1` style filter through a key column that is never null)
    const keyRows = await rows(sql`select * from ${sql.identifier(table)}`);
    const out: Row[] = [];
    const seenKeys = new Set<string>();
    for (const r of keyRows) {
      const filter = rowKeyFilter(table, r);
      const key = JSON.stringify(filter);
      if (seenKeys.has(key)) continue;
      seenKeys.add(key);
      out.push(...(await readKeAuthoringRows(table, filter)));
    }
    out.sort((a, b) => compareKeyStrings(keAuthoringRowKey(table, rowKeyFilter(table, a)), keAuthoringRowKey(table, rowKeyFilter(table, b))));
    return out;
  }

  // ---- the scripted op mix -------------------------------------------------------------------------------------------
  const wiring = createTestWiring();
  const s = wiring.services;
  let step = 0;
  const as = async <T>(actor: keyof typeof ACTORS, fn: () => Promise<T>): Promise<T> => {
    step += 1;
    return withKeActor({ ...ACTORS[actor]!, correlationId: `w5g1-step-${String(step).padStart(3, "0")}` }, fn);
  };
  const ok = <T>(result: { ok: boolean; value?: T; error?: unknown }, what: string): T => {
    if (!result.ok) throw new Error(`${what} was rejected: ${JSON.stringify(result.error)}`);
    return result.value as T;
  };
  const conceptInput = (canonicalName: string) => ({
    canonicalName,
    shortDefinition: `${canonicalName} kısa tanımı.`,
    subject: "matematik" as const,
    unitOwnerId: ID.unitOwner,
    domainOwnerId: ID.domainOwner,
  });

  const c1 = await as("author", () => s.conceptService.create(conceptInput("W5-G1 Oran") as never, "author"));
  const c2 = await as("author", () => s.conceptService.create(conceptInput("W5-G1 Orantı") as never, "author"));
  const c3 = await as("author", () => s.conceptService.create(conceptInput("W5-G1 Ters Orantı") as never, "author"));
  const c4 = await as("author", () => s.conceptService.create(conceptInput("W5-G1 Doğru Orantı") as never, "author"));
  await as("author", () => s.conceptService.addAlias(c1.id, "w5g1-oran-alias", "author"));
  await as("architect", () => s.conceptLifecycleService.rename(c1.id, "W5-G1 Oran ve Orantı", ID.architect as never, "Kapsam genişledi."));
  await as("architect", () => s.conceptLifecycleService.split(c2.id, ID.architect as never, "İki anlama ayrıldı."));
  await as("architect", () => s.conceptLifecycleService.redirect(c3.id, c2.id, ID.architect as never, "Eş anlamlı."));
  // c4 → c3 must be flattened to c3's target (c2) — M-09 one-hop rule
  await as("architect", () => s.conceptLifecycleService.redirect(c4.id, c3.id, ID.architect as never, "Zincir düzleştirilir."));
  const conceptRef = formatEntityRef("concept", c1.id);
  ok(await as("author", () => s.lifecycleService.transition(conceptRef, "draft", "review", "author")), "concept draft→review");
  ok(await as("reviewer", () => s.lifecycleService.transition(conceptRef, "review", "approved", "reviewer")), "concept review→approved");
  ok(await as("owner", () => s.lifecycleService.transition(conceptRef, "approved", "published", "domain_owner")), "concept approved→published");
  await as("owner", () => s.conceptLifecycleService.deprecate(c3.id, ID.domainOwner as never, "Kullanımdan kalktı."));

  // fact nodes: a fresh one published twice (sequence 1 then 2), and the seeded baseline-published one promoted (major)
  const f1 = ok(
    await as("author", () =>
      s.factNodeService.create({ conceptId: c1.id, volatilityTier: "slow", unitOwnerId: ID.unitOwner, domainOwnerId: ID.domainOwner } as never, "author"),
    ),
    "fact_node.create",
  ) as { id: string };
  for (const [version, expected, value] of [
    ["1.0.0", null, "Oran a/b biçiminde yazılır."],
    ["1.1.0", "1.0.0", "Oran a/b ya da a:b biçiminde yazılır."],
  ] as const) {
    await as("author", () => s.factNodeService.createVersion(f1.id as never, { factNodeId: f1.id, version, canonicalValue: value } as never, "author"));
    ok(await as("reviewer", () => s.factNodeService.approveVersion({ factNodeId: f1.id, version, reviewerId: ID.reviewer } as never, "reviewer")), "approve");
    ok(
      await as("owner", () =>
        s.factNodeService.promoteVersion({ factNodeId: f1.id, candidateVersion: version, expectedCurrentPublishedVersion: expected } as never, "domain_owner"),
      ),
      `fact_node.promote_version ${version}`,
    );
  }
  await as("author", () =>
    s.factNodeService.createVersion(ID.factNodeSeed as never, { factNodeId: ID.factNodeSeed, version: "2.0.0", canonicalValue: "Oran, aynı birimli iki çokluğun bölümüdür." } as never, "author"),
  );
  ok(await as("reviewer", () => s.factNodeService.approveVersion({ factNodeId: ID.factNodeSeed, version: "2.0.0", reviewerId: ID.reviewer } as never, "reviewer")), "approve seed");
  ok(
    await as("owner", () =>
      s.factNodeService.promoteVersion({ factNodeId: ID.factNodeSeed, candidateVersion: "2.0.0", expectedCurrentPublishedVersion: "1.0.0" } as never, "domain_owner"),
    ),
    "fact_node.promote_version seed (major → stale-queue fan-out)",
  );

  // blocks: create (SUP-02 supports_ref to the published seed block), versions, publish through lifecycle
  const bk1 = ok(
    await as("author", () =>
      s.blockService.create(
        {
          type: "example",
          plane: "knowledge",
          subject: "matematik",
          status: "draft",
          scope: "KPSS/tr-TR",
          supportsRef: ID.blockPublished,
          unitOwnerId: ID.unitOwner,
          domainOwnerId: ID.domainOwner,
        } as never,
        "author",
      ),
    ),
    "block.create",
  ) as { id: string };
  await as("author", () =>
    s.blockService.createVersion(bk1.id as never, { blockId: bk1.id, version: "1.0.0", body: { text: "Örnek: 2/4 = 1/2.", steps: [1, 2] }, createdBy: ID.author } as never, "author"),
  );
  const blockRef = formatEntityRef("block", bk1.id);
  ok(await as("author", () => s.lifecycleService.transition(blockRef, "draft", "review", "author")), "block draft→review");
  ok(await as("reviewer", () => s.lifecycleService.transition(blockRef, "review", "approved", "reviewer")), "block review→approved");
  ok(await as("owner", () => s.lifecycleService.transition(blockRef, "approved", "published", "domain_owner")), "block approved→published");
  await as("author2", () =>
    s.blockService.createVersion(bk1.id as never, { blockId: bk1.id, version: "1.1.0", body: { text: "Örnek: 3/6 = 1/2." }, createdBy: ID.author2 } as never, "author"),
  );
  // not approved by a reviewer: a REJECTED promotion — the fact carries only its fresh validation_result effects
  const rejected = await as("owner", () =>
    s.blockService.promoteUpdateVersion({ blockId: bk1.id, candidateVersion: "1.1.0", expectedCurrentPublishedVersion: "1.0.0" } as never, "domain_owner"),
  );
  if (rejected.ok) throw new Error("expected the unapproved block promotion to be rejected");

  // a page over both blocks, published (one page ContentVersion)
  const p1 = await as("author", () => s.pageService.compose({ scope: "KPSS/tr-TR", unitOwnerId: ID.unitOwner, domainOwnerId: ID.domainOwner } as never, "author"));
  ok(await as("author", () => s.pageService.appendBlock(p1.id, bk1.id as never, "1.0.0", 0, "pinned", "author")), "append 0");
  ok(await as("author", () => s.pageService.appendBlock(p1.id, ID.blockPublished as never, "1.0.0", 1, "tracking", "author")), "append 1");
  const pageRef = formatEntityRef("page", p1.id);
  ok(await as("author", () => s.lifecycleService.transition(pageRef, "draft", "review", "author")), "page draft→review");
  ok(await as("reviewer", () => s.lifecycleService.transition(pageRef, "review", "approved", "reviewer")), "page review→approved");
  ok(await as("owner", () => s.lifecycleService.transition(pageRef, "approved", "published", "domain_owner")), "page approved→published");

  // D5: the seeded block is promoted AFTER the page that pins it was published — no page ContentVersion follows
  ok(
    await as("owner", () =>
      s.blockService.promoteUpdateVersion({ blockId: ID.blockPublished, candidateVersion: "2.0.0", expectedCurrentPublishedVersion: "1.0.0" } as never, "domain_owner"),
    ),
    "block.promote_update_version (seed block, approved by a distinct reviewer)",
  );

  // edges
  const e1 = await as("author", () => s.graphService.proposeEdge({ fromId: c1.id, toId: c2.id, edgeType: "requires", taxonomyTier: "core" } as never, "author"));
  if (!e1.ok) throw new Error("edge c1→c2 rejected");
  const cycle = await as("author", () => s.graphService.proposeEdge({ fromId: c2.id, toId: c1.id, edgeType: "requires", taxonomyTier: "core" } as never, "author"));
  if (cycle.ok) throw new Error("expected the requires cycle to be rejected (no fact)");
  const e2 = await as("author", () => s.graphService.proposeEdge({ fromId: c1.id, toId: c4.id, edgeType: "relatedTo", taxonomyTier: "extended" } as never, "author"));
  if (!e2.ok) throw new Error("edge c1→c4 rejected");

  // merge: the seeded loser into the seeded winner — every repoint path, incl. the block_concept / edge collisions
  ok(
    await as("owner", () => s.conceptLifecycleService.merge(ID.conceptLoser as never, ID.conceptWinner as never, ID.domainOwner as never, "Aynı kavram.")),
    "concept.merge",
  );

  // retirements (no publication)
  ok(await as("owner", () => s.lifecycleService.transition(blockRef, "published", "deprecated", "domain_owner")), "block published→deprecated");
  ok(await as("owner", () => s.lifecycleService.transition(conceptRef, "published", "deprecated", "domain_owner")), "concept published→deprecated");

  // ---- read back -----------------------------------------------------------------------------------------------------
  const factRows = await rows(sql`select sequence, envelope::text as envelope from ke_authoring_fact order by sequence`);
  const facts = factRows.map((r) => JSON.parse(String(r.envelope)) as KeLegacyMutationRecordedEvent);

  const finalRows: { table: KeAuthoringTable; key: string; hash: string }[] = [];
  for (const table of KE_AUTHORING_TABLES) {
    if (FINAL_ROWS_EXCLUDED_TABLES.includes(table)) continue;
    for (const row of await readAllRows(table)) {
      finalRows.push({ table, key: keAuthoringRowKey(table, rowKeyFilter(table, row)), hash: keAuthoringRowHash(row) });
    }
  }

  const roleGrants = Object.values(ACTORS)
    .map((a) => ({ userId: a.userId, role: a.role }))
    .filter((a, i, all) => all.findIndex((b) => b.userId === a.userId && b.role === a.role) === i)
    .sort((a, b) => compareKeyStrings(a.userId, b.userId));

  return {
    generatedBy: "services/spring-platform/scripts/generate-ke-op-fixture-corpus.ts",
    description:
      "W5-G1 graph-op fixture corpus: real Core KE facts (W5-D1 producer) recorded against a fresh local PostgreSQL 17, " +
      "with the pre-op seed rows, the bound role grants and the final row hashes. Regenerate only with the generator.",
    roleGrants,
    seed,
    facts,
    finalRows,
  };
}

/** The key-column filter of one row (snake_case columns, string/number values). */
function rowKeyFilter(table: KeAuthoringTable, row: Record<string, unknown>): Record<string, string | number> {
  const columns = KE_AUTHORING_TABLE_KEY_COLUMNS[table];
  const filter: Record<string, string | number> = {};
  for (const column of columns) {
    let value = row[column];
    if (value instanceof Date) value = value.toISOString();
    if (typeof value === "bigint") value = Number(value);
    if (typeof value !== "string" && typeof value !== "number") throw new Error(`${table} row has no usable key column ${column}`);
    filter[column] = value;
  }
  return filter;
}

/** Ascending by UTF-16 code units (deterministic file order). */
function compareKeyStrings(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

async function main(argv: string[]): Promise<number> {
  if (argv.includes("--check")) {
    let text = "";
    try {
      text = readFileSync(CORPUS_PATH, "utf8").replace(/\r\n/g, "\n");
    } catch {
      console.error(`ke-op-fixture-corpus is missing: record it into ${CORPUS_PATH}`);
      return 1;
    }
    const corpus = JSON.parse(text) as KeOpFixtureCorpus;
    const problems = checkKeOpFixtureCorpus(corpus);
    if (renderCorpus(corpus) !== text) problems.push("the file is not in the generator's rendering (2-space JSON + newline)");
    if (problems.length > 0) {
      console.error(`ke-op-fixture-corpus is invalid:\n  - ${problems.join("\n  - ")}`);
      return 1;
    }
    console.log(`ke-op-fixture-corpus is valid (${corpus.facts.length} facts)`);
    return 0;
  }
  const corpus = await record();
  const problems = checkKeOpFixtureCorpus(corpus);
  if (problems.length > 0) {
    console.error(`the recorded corpus is invalid — not written:\n  - ${problems.join("\n  - ")}`);
    return 1;
  }
  writeFileSync(CORPUS_PATH, renderCorpus(corpus), "utf8");
  console.log(`wrote ${CORPUS_PATH} (${corpus.facts.length} facts, ${corpus.seed.length} seed rows, ${corpus.finalRows.length} final rows)`);
  return 0;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  main(process.argv.slice(2)).then(
    (code) => process.exit(code),
    (error: unknown) => {
      console.error(error);
      process.exit(1);
    },
  );
}
