/**
 * W5-I — the Core half of the cross-runtime shadow e2e: the scripted Knowledge Engine op scenario that exercises ALL 28
 * ops of the closed `KeAuthoringOp` enum through the REAL Core services (`createTestWiring`: real Drizzle repositories,
 * the real W5-D1/D2 fact producer), each bound to its actor with `withKeActor` exactly like the Server Actions (W5-D1b),
 * plus unbound calls of the three role-ungated ops (brief §7 W3-4).
 *
 * It is the union of the two committed corpus recordings (`services/spring-platform/scripts/generate-ke-op-fixture-corpus.ts`:
 * W5-G1 graph ops — create/alias/rename/split/redirect (incl. the M-09 one-hop flattening)/deprecate, fact-node and block
 * version / approve / promote, the REJECTED block promotion (W2-4), page compose/append/publish, the D5 block promotion
 * after its page, edges with a refused cycle, the seeded MERGE with every repoint collision, retirements; W5-G2 —
 * validation runs, review exits, approve / REWORK / reject outcomes, the four-eyes refusals, the gated promotion, the RFC
 * walked to RELEASE with a refused skip, ADR, exception / override with refusals, every ownership transfer target and the
 * audit log), re-scripted here over ONE fresh database with disjoint ids, because that generator records into a
 * dedicated `core_ke_test*` database and does not export its scenario.
 *
 * `seed()` writes the pre-op rows by plain SQL (no fact) — the state the W5-F backfill at watermark 0 carries.
 */

import type { KeRole } from "@kpss/contracts";

type Row = Record<string, unknown>;
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- the frozen service interfaces are driven with recorder-style inputs (as the corpus recorder does)
type Loose = any;

/** The Core modules the scenario needs, imported by the caller AFTER `DATABASE_URL` points at the throwaway database. */
export interface ScenarioDeps {
  readonly exec: (query: string, params?: readonly unknown[]) => Promise<Row[]>;
  readonly withKeActor: <T>(actor: { userId: string; role: KeRole; correlationId?: string }, fn: () => Promise<T>) => Promise<T>;
  readonly services: Record<string, Loose>;
  readonly formatEntityRef: (table: never, id: string) => string;
}

/** Deterministic ids: the W5-G1 recorder's (graph part) and the W5-G2 recorder's (review / governance part). */
export const ID = {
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

export const G2 = {
  author: "00000000-0000-4000-8000-0000005a1001",
  author2: "00000000-0000-4000-8000-0000005a1002",
  reviewer: "00000000-0000-4000-8000-0000005a1003",
  architect: "00000000-0000-4000-8000-0000005a1004",
  domainOwner: "00000000-0000-4000-8000-0000005a1005",
  unitOwner: "00000000-0000-4000-8000-0000005a1006",
  releaseManager: "00000000-0000-4000-8000-0000005a1007",
  auditor: "00000000-0000-4000-8000-0000005a1008",
  board: "00000000-0000-4000-8000-0000005a1009",
  newOwner: "00000000-0000-4000-8000-0000005a100a",
  /** A user with no KE role and no profile: the unresolved actor of a role-ungated op (W3-4). */
  noRole: "00000000-0000-4000-8000-0000005a100b",
  concept: "00000000-0000-4000-8000-00000005c101",
  objective: "00000000-0000-4000-8000-00000005d101",
  factNode: "00000000-0000-4000-8000-00000005f101",
  blockPublished: "00000000-0000-4000-8000-00000005b101",
  blockDraft: "00000000-0000-4000-8000-00000005b102",
  page: "00000000-0000-4000-8000-000000059101",
  edge: "00000000-0000-4000-8000-000000057101",
} as const;

/** Every bound actor and its ONE KE role (Core holds one role per profile; the role snapshot carries exactly these). */
export const ACTORS: Record<string, { userId: string; role: KeRole }> = {
  author: { userId: ID.author, role: "author" },
  author2: { userId: ID.author2, role: "author" },
  reviewer: { userId: ID.reviewer, role: "reviewer" },
  architect: { userId: ID.architect, role: "knowledge_architect" },
  owner: { userId: ID.domainOwner, role: "domain_owner" },
  g2author: { userId: G2.author, role: "author" },
  g2author2: { userId: G2.author2, role: "author" },
  g2reviewer: { userId: G2.reviewer, role: "reviewer" },
  g2architect: { userId: G2.architect, role: "knowledge_architect" },
  g2owner: { userId: G2.domainOwner, role: "domain_owner" },
  g2releaseManager: { userId: G2.releaseManager, role: "release_manager" },
  g2auditor: { userId: G2.auditor, role: "auditor" },
  g2board: { userId: G2.board, role: "governance_board" },
};

const T0 = "2026-11-01T08:00:00.000000Z";
const T1 = "2026-11-01T08:00:01.000000Z";
const T2 = "2026-11-01T08:00:02.000000Z";

/** The KE profiles (auth.users + profiles.<authoring role column>) of every bound actor — the role snapshot. */
export async function seedRoles(deps: Pick<ScenarioDeps, "exec">): Promise<void> {
  for (const actor of Object.values(ACTORS)) {
    await deps.exec("insert into auth.users (id, email) values ($1::uuid, $2) on conflict (id) do nothing", [actor.userId, `${actor.userId}@w5i.invalid`]);
    await deps.exec(
      "insert into public.profiles (user_id, ke_role) values ($1::uuid, $2::ke_role) on conflict (user_id) do update set ke_role = excluded.ke_role",
      [actor.userId, actor.role],
    );
  }
}

/** The pre-op rows (plain SQL, no fact): both recorders' seeds over disjoint ids. */
export async function seed(deps: Pick<ScenarioDeps, "exec">): Promise<void> {
  const e = deps.exec;
  const o = [ID.unitOwner, ID.domainOwner];
  await e(
    `insert into concept (id, unit_owner_id, domain_owner_id, created_at, updated_at, canonical_name, short_definition, subject, lifecycle_status) values
     ($1, $5, $6, $7, $7, 'W5-I Seed Kaybeden', 'Birleştirilecek kavram.', 'matematik', 'published'),
     ($2, $5, $6, $7, $7, 'W5-I Seed Kazanan', 'Birleşmenin hedefi.', 'matematik', 'published'),
     ($3, $5, $6, $7, $7, 'W5-I Seed Hedef', 'Kenar hedefi.', 'matematik', 'draft'),
     ($4, $5, $6, $7, $7, 'W5-I Seed Bağlı', 'Blok bağı.', 'matematik', 'draft')`,
    [ID.conceptLoser, ID.conceptWinner, ID.conceptEdgeTarget, ID.conceptLinked, ...o, T0],
  );
  await e("insert into concept_alias (concept_id, alias) values ($1, 'w5i-seed-alias')", [ID.conceptLoser]);
  await e(
    `insert into learning_objective (id, unit_owner_id, domain_owner_id, created_at, updated_at, action_verb, concept_id, condition, criterion) values
     ($1, $5, $6, $7, $7, 'açıklar', $3, null, 'Kaybedenin hedefi.'),
     ($2, $5, $6, $7, $7, 'hesaplar', $4, 'Verilen oranla', 'Bağlı blok hedefi.')`,
    [ID.objectiveLoser, ID.objectiveLinked, ID.conceptLoser, ID.conceptLinked, ...o, T0],
  );
  await e(
    `insert into fact_node (id, unit_owner_id, domain_owner_id, created_at, updated_at, concept_id, volatility_tier, latest_published_version)
     values ($1, $3, $4, $5, $5, $2, 'stable', '1.0.0')`,
    [ID.factNodeSeed, ID.conceptLinked, ...o, T0],
  );
  await e("insert into fact_node_version (fact_node_id, version, canonical_value, created_at) values ($1, '1.0.0', 'Oran iki çokluğun bölümüdür.', $2)", [
    ID.factNodeSeed,
    T0,
  ]);
  await e(
    `insert into block (id, unit_owner_id, domain_owner_id, created_at, updated_at, type, plane, subject, status, scope, latest_published_version, supports_ref) values
     ($1, $5, $6, $7, $7, 'definition', 'knowledge', 'matematik', 'published', 'KPSS/tr-TR', '1.0.0', null),
     ($2, $5, $6, $7, $7, 'definition', 'knowledge', 'matematik', 'draft', 'KPSS/tr-TR', null, null),
     ($3, $5, $6, $7, $7, 'example', 'knowledge', 'matematik', 'draft', 'KPSS/tr-TR', null, null),
     ($4, $5, $6, $7, $7, 'example', 'knowledge', 'matematik', 'draft', 'KPSS/tr-TR', null, null)`,
    [ID.blockPublished, ID.blockEdgeTarget, ID.blockLoserOnly, ID.blockBoth, ...o, T0],
  );
  await e(
    `insert into block_version (block_id, version, body, created_at, created_by) values
     ($1, '1.0.0', $2::jsonb, $4, $6), ($1, '2.0.0', $3::jsonb, $5, $7)`,
    [
      ID.blockPublished,
      JSON.stringify({ text: "Oran: iki çokluğun bölümü." }),
      JSON.stringify({ text: "Oran: aynı birimdeki iki çokluğun bölümü." }),
      T0,
      T1,
      ID.author,
      ID.author2,
    ],
  );
  await e("insert into block_learning_objective (block_id, learning_objective_id) values ($1, $2)", [ID.blockPublished, ID.objectiveLinked]);
  await e("insert into block_concept (block_id, concept_id) values ($1, $2), ($3, $4), ($5, $4), ($5, $6)", [
    ID.blockPublished,
    ID.conceptLinked,
    ID.blockLoserOnly,
    ID.conceptLoser,
    ID.blockBoth,
    ID.conceptWinner,
  ]);
  await e("insert into block_fact_ref (block_id, fact_node_id, resolution_mode) values ($1, $2, 'pinned')", [ID.blockPublished, ID.factNodeSeed]);
  await e(
    `insert into edge (id, from_id, to_id, edge_type, taxonomy_tier) values
     ($1, $5, $7, 'relatedTo', 'core'), ($2, $6, $7, 'relatedTo', 'core'), ($3, $7, $5, 'elaborates', 'core'), ($4, $8, $9, 'relatedTo', 'core')`,
    [ID.edgeLoserOut, ID.edgeWinnerOut, ID.edgeLoserIn, ID.edgeBlockGraph, ID.conceptLoser, ID.conceptWinner, ID.conceptEdgeTarget, ID.blockPublished, ID.blockEdgeTarget],
  );
  await e(
    "insert into glossary_entry (id, surface_term, concept_ref, role, scope, subject_context) values ($1, 'kaybeden terim', $2, 'canonical', 'KPSS/tr-TR', 'matematik')",
    [ID.glossaryLoser, ID.conceptLoser],
  );
  await e(
    "insert into review_record (id, content_ref, content_version, reviewer_id, outcome, violated_codes, rule_versions, created_at) values ($1, $2, '2.0.0', $3, 'approve', '{}', 'test-1', $4)",
    [ID.reviewSeed, `block:${ID.blockPublished}`, ID.reviewer, T2],
  );

  // ---- the W5-G2 part --------------------------------------------------------------------------------------------
  const g = [G2.unitOwner, G2.domainOwner];
  await e(
    `insert into concept (id, unit_owner_id, domain_owner_id, created_at, updated_at, canonical_name, short_definition, subject, lifecycle_status)
     values ($1, $2, $3, $4, $4, 'W5-I Seed Oran', 'Gözden geçirilen kavram.', 'matematik', 'published')`,
    [G2.concept, ...g, T0],
  );
  // both owner columns hold the same user: a `both` ownership transfer
  await e(
    `insert into learning_objective (id, unit_owner_id, domain_owner_id, created_at, updated_at, action_verb, concept_id, condition, criterion)
     values ($1, $2, $2, $3, $3, 'hesaplar', $4, 'Verilen oranla', 'Oranı hesaplar.')`,
    [G2.objective, G2.unitOwner, T0, G2.concept],
  );
  await e(
    `insert into fact_node (id, unit_owner_id, domain_owner_id, created_at, updated_at, concept_id, volatility_tier, latest_published_version)
     values ($1, $2, $3, $4, $4, $5, 'stable', '1.0.0')`,
    [G2.factNode, ...g, T0, G2.concept],
  );
  await e("insert into fact_node_version (fact_node_id, version, canonical_value, created_at) values ($1, '1.0.0', 'Oran iki çokluğun bölümüdür.', $2)", [
    G2.factNode,
    T0,
  ]);
  await e(
    `insert into block (id, unit_owner_id, domain_owner_id, created_at, updated_at, type, plane, subject, status, scope, latest_published_version, supports_ref) values
     ($1, $3, $4, $5, $5, 'definition', 'knowledge', 'matematik', 'published', 'KPSS/tr-TR', '1.0.0', null),
     ($2, $3, $4, $5, $5, 'example', 'knowledge', 'matematik', 'review', 'KPSS/tr-TR', null, null)`,
    [G2.blockPublished, G2.blockDraft, ...g, T0],
  );
  await e(
    `insert into block_version (block_id, version, body, created_at, created_by) values
     ($1, '1.0.0', $3::jsonb, $6, $8), ($1, '2.0.0', $4::jsonb, $7, $9), ($2, '1.0.0', $5::jsonb, $7, $8)`,
    [
      G2.blockPublished,
      G2.blockDraft,
      JSON.stringify({ text: "Oran: iki çokluğun bölümü." }),
      JSON.stringify({ text: "Oran: aynı birimdeki iki çokluğun bölümü." }),
      JSON.stringify({ text: "Örnek: 4/8 = 1/2." }),
      T0,
      T1,
      G2.author,
      G2.author2,
    ],
  );
  await e("insert into block_learning_objective (block_id, learning_objective_id) values ($1, $2)", [G2.blockPublished, G2.objective]);
  await e("insert into block_concept (block_id, concept_id) values ($1, $3), ($2, $3)", [G2.blockPublished, G2.blockDraft, G2.concept]);
  await e("insert into block_fact_ref (block_id, fact_node_id, resolution_mode) values ($1, $2, 'pinned')", [G2.blockPublished, G2.factNode]);
  // M-02 (L5): the published block takes part in the graph, so its update can pass the exit gate
  await e("insert into edge (id, from_id, to_id, edge_type, taxonomy_tier) values ($1, $2, $3, 'relatedTo', 'core')", [G2.edge, G2.blockPublished, G2.blockDraft]);
  await e("insert into page (id, unit_owner_id, domain_owner_id, created_at, updated_at, status, scope) values ($1, $2, $3, $4, $4, 'draft', 'KPSS/tr-TR')", [
    G2.page,
    ...g,
    T0,
  ]);
}

/** What the scenario did (counts only). */
export interface ScenarioOutcome {
  readonly steps: number;
  readonly refusals: number;
}

/** Runs every op (see the file header). Throws on any unexpected acceptance or refusal. */
export async function runScenario(deps: ScenarioDeps): Promise<ScenarioOutcome> {
  const s = deps.services;
  const ref = deps.formatEntityRef as (table: string, id: string) => string;
  let step = 0;
  let refusals = 0;
  const as = async (actor: keyof typeof ACTORS, fn: () => Promise<Loose>): Promise<Loose> => {
    step += 1;
    return deps.withKeActor({ ...ACTORS[actor]!, correlationId: `w5i-step-${String(step).padStart(3, "0")}` }, fn);
  };
  const ok = <T>(result: { ok: boolean; value?: T; error?: unknown }, what: string): T => {
    if (!result.ok) throw new Error(`${what} was rejected: ${JSON.stringify(result.error)}`);
    return result.value as T;
  };
  const factCount = async (): Promise<number> => Number((await deps.exec("select count(*)::int as n from ke_authoring_fact"))[0]?.n);
  /** An attempt Core must refuse WITHOUT writing: no fact may follow. */
  const refused = async (what: string, attempt: () => Promise<unknown>): Promise<void> => {
    const before = await factCount();
    let outcome: unknown;
    try {
      outcome = await attempt();
    } catch {
      outcome = { ok: false, error: "thrown" };
    }
    if ((outcome as { ok?: boolean } | undefined)?.ok !== false) throw new Error(`${what}: expected a refusal`);
    if ((await factCount()) !== before) throw new Error(`${what}: a refused op emitted a fact`);
    refusals += 1;
  };
  const conceptInput = (canonicalName: string) => ({
    canonicalName,
    shortDefinition: `${canonicalName} kısa tanımı.`,
    subject: "matematik" as const,
    unitOwnerId: ID.unitOwner,
    domainOwnerId: ID.domainOwner,
  });

  // ==== graph ops (the W5-G1 script) ====
  const c1 = await as("author", () => s.conceptService.create(conceptInput("W5-I Oran"), "author"));
  const c2 = await as("author", () => s.conceptService.create(conceptInput("W5-I Orantı"), "author"));
  const c3 = await as("author", () => s.conceptService.create(conceptInput("W5-I Ters Orantı"), "author"));
  const c4 = await as("author", () => s.conceptService.create(conceptInput("W5-I Doğru Orantı"), "author"));
  await as("author", () => s.conceptService.addAlias(c1.id, "w5i-oran-alias", "author"));
  await as("architect", () => s.conceptLifecycleService.rename(c1.id, "W5-I Oran ve Orantı", ID.architect, "Kapsam genişledi."));
  await as("architect", () => s.conceptLifecycleService.split(c2.id, ID.architect, "İki anlama ayrıldı."));
  await as("architect", () => s.conceptLifecycleService.redirect(c3.id, c2.id, ID.architect, "Eş anlamlı."));
  // c4 → c3 is flattened to c3's target (c2) — the M-09 one-hop rule
  await as("architect", () => s.conceptLifecycleService.redirect(c4.id, c3.id, ID.architect, "Zincir düzleştirilir."));
  const conceptRef = ref("concept", c1.id);
  ok(await as("author", () => s.lifecycleService.transition(conceptRef, "draft", "review", "author")), "concept draft→review");
  ok(await as("reviewer", () => s.lifecycleService.transition(conceptRef, "review", "approved", "reviewer")), "concept review→approved");
  ok(await as("owner", () => s.lifecycleService.transition(conceptRef, "approved", "published", "domain_owner")), "concept approved→published");
  await as("owner", () => s.conceptLifecycleService.deprecate(c3.id, ID.domainOwner, "Kullanımdan kalktı."));

  const f1 = ok(
    await as("author", () => s.factNodeService.create({ conceptId: c1.id, volatilityTier: "slow", unitOwnerId: ID.unitOwner, domainOwnerId: ID.domainOwner }, "author")),
    "fact_node.create",
  ) as { id: string };
  for (const [version, expected, value] of [
    ["1.0.0", null, "Oran a/b biçiminde yazılır."],
    ["1.1.0", "1.0.0", "Oran a/b ya da a:b biçiminde yazılır."],
  ] as const) {
    await as("author", () => s.factNodeService.createVersion(f1.id, { factNodeId: f1.id, version, canonicalValue: value }, "author"));
    ok(await as("reviewer", () => s.factNodeService.approveVersion({ factNodeId: f1.id, version, reviewerId: ID.reviewer }, "reviewer")), "approve");
    ok(
      await as("owner", () =>
        s.factNodeService.promoteVersion({ factNodeId: f1.id, candidateVersion: version, expectedCurrentPublishedVersion: expected }, "domain_owner"),
      ),
      `fact_node.promote_version ${version}`,
    );
  }
  await as("author", () =>
    s.factNodeService.createVersion(ID.factNodeSeed, { factNodeId: ID.factNodeSeed, version: "2.0.0", canonicalValue: "Oran, aynı birimli iki çokluğun bölümüdür." }, "author"),
  );
  ok(await as("reviewer", () => s.factNodeService.approveVersion({ factNodeId: ID.factNodeSeed, version: "2.0.0", reviewerId: ID.reviewer }, "reviewer")), "approve seed");
  ok(
    await as("owner", () =>
      s.factNodeService.promoteVersion({ factNodeId: ID.factNodeSeed, candidateVersion: "2.0.0", expectedCurrentPublishedVersion: "1.0.0" }, "domain_owner"),
    ),
    "fact_node.promote_version seed (major → stale-queue fan-out)",
  );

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
        },
        "author",
      ),
    ),
    "block.create",
  ) as { id: string };
  await as("author", () => s.blockService.createVersion(bk1.id, { blockId: bk1.id, version: "1.0.0", body: { text: "Örnek: 2/4 = 1/2.", steps: [1, 2] }, createdBy: ID.author }, "author"));
  const blockRef = ref("block", bk1.id);
  ok(await as("author", () => s.lifecycleService.transition(blockRef, "draft", "review", "author")), "block draft→review");
  ok(await as("reviewer", () => s.lifecycleService.transition(blockRef, "review", "approved", "reviewer")), "block review→approved");
  ok(await as("owner", () => s.lifecycleService.transition(blockRef, "approved", "published", "domain_owner")), "block approved→published");
  await as("author2", () => s.blockService.createVersion(bk1.id, { blockId: bk1.id, version: "1.1.0", body: { text: "Örnek: 3/6 = 1/2." }, createdBy: ID.author2 }, "author"));
  // not approved by a reviewer: a REJECTED promotion — its fact carries only fresh validation_result effects (W2-4)
  const rejected = await as("owner", () =>
    s.blockService.promoteUpdateVersion({ blockId: bk1.id, candidateVersion: "1.1.0", expectedCurrentPublishedVersion: "1.0.0" }, "domain_owner"),
  );
  if (rejected.ok) throw new Error("expected the unapproved block promotion to be rejected");

  const p1 = await as("author", () => s.pageService.compose({ scope: "KPSS/tr-TR", unitOwnerId: ID.unitOwner, domainOwnerId: ID.domainOwner }, "author"));
  ok(await as("author", () => s.pageService.appendBlock(p1.id, bk1.id, "1.0.0", 0, "pinned", "author")), "append 0");
  ok(await as("author", () => s.pageService.appendBlock(p1.id, ID.blockPublished, "1.0.0", 1, "tracking", "author")), "append 1");
  const pageRef = ref("page", p1.id);
  ok(await as("author", () => s.lifecycleService.transition(pageRef, "draft", "review", "author")), "page draft→review");
  ok(await as("reviewer", () => s.lifecycleService.transition(pageRef, "review", "approved", "reviewer")), "page review→approved");
  ok(await as("owner", () => s.lifecycleService.transition(pageRef, "approved", "published", "domain_owner")), "page approved→published");

  // D5: the seeded block is promoted AFTER the page that pins it was published — no page ContentVersion follows
  ok(
    await as("owner", () =>
      s.blockService.promoteUpdateVersion({ blockId: ID.blockPublished, candidateVersion: "2.0.0", expectedCurrentPublishedVersion: "1.0.0" }, "domain_owner"),
    ),
    "block.promote_update_version (seed block, approved by a distinct reviewer)",
  );

  const e1 = await as("author", () => s.graphService.proposeEdge({ fromId: c1.id, toId: c2.id, edgeType: "requires", taxonomyTier: "core" }, "author"));
  if (!e1.ok) throw new Error("edge c1→c2 rejected");
  await refused("a requires cycle", () => as("author", () => s.graphService.proposeEdge({ fromId: c2.id, toId: c1.id, edgeType: "requires", taxonomyTier: "core" }, "author")));
  const e2 = await as("author", () => s.graphService.proposeEdge({ fromId: c1.id, toId: c4.id, edgeType: "relatedTo", taxonomyTier: "extended" }, "author"));
  if (!e2.ok) throw new Error("edge c1→c4 rejected");

  // merge: the seeded loser into the seeded winner — every repoint path, incl. the block_concept / edge collisions
  ok(await as("owner", () => s.conceptLifecycleService.merge(ID.conceptLoser, ID.conceptWinner, ID.domainOwner, "Aynı kavram.")), "concept.merge");

  ok(await as("owner", () => s.lifecycleService.transition(blockRef, "published", "deprecated", "domain_owner")), "block published→deprecated");
  ok(await as("owner", () => s.lifecycleService.transition(conceptRef, "published", "deprecated", "domain_owner")), "concept published→deprecated");

  // ==== review / validation / governance ops (the W5-G2 script) ====
  const g2Block = ref("block", G2.blockPublished);
  const g2Draft = ref("block", G2.blockDraft);
  const g2Concept = ref("concept", G2.concept);
  const registryVersion = "validation-rules-1.1.1";

  await as("g2architect", () => s.validationService.runForPhase(g2Block, "review"));
  await s.validationService.runForPhase(g2Concept, "draft"); // UNRESOLVED actor (W3-4)
  await as("g2author", () => s.validationService.runForVersion(g2Block, "2.0.0", "update"));
  await as("g2reviewer", () => s.reviewService.assertExit(g2Block));
  await s.reviewService.assertExit(g2Concept); // UNRESOLVED actor (W3-4)

  const outcome = (contentRef: string, contentVersion: string, reviewerId: string, verdict: "approve" | "rework" | "reject", violatedCodes: string[]) => ({
    contentRef,
    contentVersion,
    reviewerId,
    outcome: verdict,
    violatedCodes,
    ruleVersions: registryVersion,
  });
  ok(await as("g2reviewer", () => s.reviewService.submitOutcome(outcome(g2Block, "2.0.0", G2.reviewer, "approve", []), "reviewer")), "approve 2.0.0");
  ok(await as("g2reviewer", () => s.reviewService.submitOutcome(outcome(g2Draft, "1.0.0", G2.reviewer, "rework", ["VAL-7001"]), "reviewer")), "rework");
  ok(
    await as("g2architect", () => s.reviewService.submitOutcome(outcome(g2Draft, "1.0.0", G2.architect, "reject", ["VAL-6001", "VAL-7012"]), "knowledge_architect")),
    "reject",
  );
  await refused("four-eyes: the reviewer is the author", () =>
    as("g2author", () => s.reviewService.submitOutcome(outcome(g2Draft, "1.0.0", G2.author, "approve", []), "author")),
  );
  await refused("four-eyes: the author is unknown (not a block)", () =>
    as("g2reviewer", () => s.reviewService.submitOutcome(outcome(g2Concept, "1.0.0", G2.reviewer, "approve", []), "reviewer")),
  );

  ok(
    await as("g2owner", () =>
      s.blockService.promoteUpdateVersion({ blockId: G2.blockPublished, candidateVersion: "2.0.0", expectedCurrentPublishedVersion: "1.0.0" }, "domain_owner"),
    ),
    "block.promote_update_version after the approval",
  );

  // RFC: propose, the six stage CAS steps to RELEASE, a refused step back, an ADR; a second RFC left mid-way
  const rfc1 = await as("g2architect", () => s.governanceService.proposeRfc({ proposedBy: G2.architect }, "knowledge_architect"));
  for (const [actor, role, to] of [
    ["g2architect", "knowledge_architect", "review"],
    ["g2architect", "knowledge_architect", "consistency_check"],
    ["g2board", "governance_board", "decision"],
    ["g2board", "governance_board", "adr"],
    ["g2releaseManager", "release_manager", "apply_fan_out"],
    ["g2releaseManager", "release_manager", "release"],
  ] as const) {
    ok(await as(actor, () => s.governanceService.advanceRfcStage(rfc1.id, to, role)), `rfc → ${to}`);
  }
  await refused("rfc release → draft", () => as("g2board", () => s.governanceService.advanceRfcStage(rfc1.id, "draft", "governance_board")));
  await as("g2architect", () => s.governanceService.recordAdr({ rfcId: rfc1.id }, "knowledge_architect"));
  const rfc2 = await as("g2board", () => s.governanceService.proposeRfc({ proposedBy: G2.board }, "governance_board"));
  ok(await as("g2board", () => s.governanceService.advanceRfcStage(rfc2.id, "review", "governance_board")), "rfc2 → review");
  await refused("rfc2 skips a stage", () => as("g2board", () => s.governanceService.advanceRfcStage(rfc2.id, "decision", "governance_board")));

  const grant = (rule: string, reason: string) => ({ rule, scope: g2Block, reason, approverId: G2.releaseManager, reviewDate: new Date("2027-01-15T09:30:00.000Z") });
  ok(await as("g2releaseManager", () => s.governanceService.grantException(grant("VAL-2001", "Geçici yapı istisnası."), "release_manager")), "exception");
  await refused("an exception on a non-overridable rule", () =>
    as("g2releaseManager", () => s.governanceService.grantException(grant("VAL-1001", "Olamaz."), "release_manager")),
  );
  await as("g2releaseManager", () => s.governanceService.grantOverride(grant("VAL-6003", "Pedagojik uyarı bastırıldı."), "release_manager"));
  await refused("an override of a non-overridable rule", () =>
    as("g2releaseManager", () => s.governanceService.grantOverride(grant("VAL-1002", "Olamaz."), "release_manager")),
  );

  const transfer = (entityRef: string, from: string) =>
    as("g2owner", () => s.governanceService.transferOwnership(entityRef, from, G2.newOwner, G2.domainOwner, "domain_owner"));
  ok(await transfer(g2Concept, G2.unitOwner), "concept unit transfer");
  ok(await transfer(g2Block, G2.domainOwner), "block domain transfer");
  ok(await transfer(ref("learning_objective", G2.objective), G2.unitOwner), "learning objective both transfer");
  ok(await transfer(ref("fact_node", G2.factNode), G2.domainOwner), "fact node domain transfer");
  ok(await transfer(ref("page", G2.page), G2.unitOwner), "page unit transfer");
  await refused("an ownership transfer from a non-owner", () => transfer(g2Draft, G2.author));

  await as("g2auditor", () => s.governanceService.recordAuditLog({ ruleRef: "VAL-7012", actorId: G2.auditor, action: "audit_review" }));
  await s.governanceService.recordAuditLog({ ruleRef: "VAL-7013", actorId: G2.noRole, action: "audit_note" }); // UNRESOLVED actor (W3-4)

  return { steps: step, refusals };
}
