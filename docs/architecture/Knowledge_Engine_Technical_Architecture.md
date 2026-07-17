# Knowledge Engine — Technical Architecture

> **Document class:** Implementation Architecture (Bridge Document)
> **Status:** Derived, not authoritative. This document translates the **frozen** business architecture into an implementation architecture. It introduces **no** business rule, workflow, validation rule, AI behaviour, governance rule, editorial rule, block type, concept, permission, or lifecycle state.
> **Authority:** Every technical decision below is traceable to a frozen source document. Where a decision cannot be derived from the frozen set, it is either (a) explicitly deferred *by the frozen documents themselves* (with citation), or (b) marked **IMPLEMENTATION BLOCKED** with the exact missing reference. When this document conflicts with a frozen document, the **frozen document wins** (Content Specification §1.6).

## Frozen Source Set (Single Sources of Truth)

This architecture implements the following frozen documents. It never redefines their content; it only realises it.

| # | Frozen document | Version | Owns (SSoT) |
|---|-----------------|---------|-------------|
| 1 | Content Specification | 1.1.0 | Architecture, Fact Node, Concept Registry, Knowledge Graph, guardrails, lifecycle, S/M/P rules |
| 2 | Block Types | 1.2.0 | Block type registry, planes, derived/projection, deterministic derivation, `supports_ref`, type-specific rules |
| 3 | Editorial Guidelines | 1.2.0 | Tone/language/format, blacklist, escape hatch, F1–F10, ER/ED checklists |
| 4 | AI Authoring Contract | 1.1.1 | AI production contract, grounding, closed signal set |
| 5 | Validation Rules | 1.1.1 | Consolidated validation registry (levels, categories, VAL-#### audit IDs) |
| 6 | Terminology Glossary | 1.1.1 | Surface-term ↔ Concept ID lexical index |
| 7 | Review Workflow | 1.1.1 | Content review lifecycle |
| 8 | Governance | 1.3.0 | Process, authority, RFC/ADR, RACI, roles |

**Precedence (frozen):** technical-axis conflicts resolve by **Content Specification §1.6** — (1) Content Specification, (2) Validation Rules, (3) Block Types, (4) all others. Process/authority conflicts resolve by Governance. This document does not duplicate that order; it obeys it.

## Target Implementation Stack (observed from repository)

The `kpss-os` repository fixes the runtime stack. This architecture is expressed in terms of it and reuses its established conventions (`src/db/schema/common.ts`, `src/db/rls-client.ts`, `src/db/client.ts`).

| Concern | Technology | Repository evidence |
|---------|-----------|---------------------|
| Framework | Next.js 15 (App Router), React 19, TypeScript | `package.json`, `src/app` |
| Persistence | PostgreSQL via Supabase, `postgres` (postgres-js) driver | `package.json`, `drizzle.config.ts` |
| ORM | Drizzle ORM + drizzle-kit (`dialect: postgresql`) | `drizzle.config.ts`, `src/db/schema` |
| AuthN / RLS | Supabase Auth (`@supabase/ssr`, `@supabase/supabase-js`), Postgres RLS | `src/lib/supabase`, `src/db/rls-client.ts` |
| Validation (schema) | Zod | `package.json`, `src/actions/*.schema.ts` |
| Mutations | Next.js Server Actions | `src/actions` |
| Server state | TanStack Query | `package.json` |
| Client state | Zustand | `src/stores` |
| UI | base-ui / shadcn / Tailwind | `src/components/ui` |
| Test | Vitest (unit/integration), Playwright (E2E) | `package.json`, `e2e/` |

> **Scope boundary (frozen).** Content Specification §1.4 and §21.1 state the frozen documents deliberately exclude code, DB schema, JSON, SQL, migrations, and API design; those belong to a separate implementation document. **This is that document.** Producing schema and layering here does not violate the freeze — it fulfils the contract the frozen documents defined. Conversely, this document may not add, relax, or reinterpret any rule those documents own.

---

## 1. Overall Technical Architecture

### 1.1 Bounded contexts

The frozen set decomposes cleanly into bounded contexts, each mapping to an SSoT document. The boundaries below are transcriptions of authority boundaries the frozen documents already assert (Governance §"Six Sources of Truth"; Validation §10.1 layering; Terminology Glossary §3 responsibility matrix). No new boundary is introduced.

| Bounded context | Responsibility (frozen owner) | Must NOT do (frozen boundary) |
|-----------------|-------------------------------|-------------------------------|
| **Knowledge Graph** | Fact Nodes, Concepts, Blocks, typed edges, Pages, learning objectives (Content Spec §3, §6, §7, §8, §10) | Hold editorial prose rules, AI behaviour, or validation logic |
| **Concept Registry** | Canonical concept identity, name, definition, subject, lifecycle ops (Content Spec §7, §7.5) | Hold surface aliases as truth (that is the Glossary), or facts |
| **Terminology (Lexical Index)** | Surface-term ↔ Concept ID mapping only (Glossary §3, §4) | Hold meaning, relations, facts, or perform semantic search (Glossary §4.2) |
| **Block Types** | Type registry, plane, derived/projection, type-specific structure (Block Types §3, §5) | Change universal S/M/P rules (Block Types §2.3) |
| **Validation Engine** | Run/position all rules; PASS/WARN/FAIL; audit IDs (Validation §3, §4) | Invent rules; own rule *content* (Validation §"Zero New Rules") |
| **AI Authoring** | Single-block deterministic transformer, grounding, signals (AI Contract §1, §3, §21) | Create facts/edges/concepts/state; approve itself (AI Contract §2, §28) |
| **Review** | Orchestrate the review lifecycle (Review §1, §4) | Produce rules; change technical truth (Review §RP-2) |
| **Governance** | Process, authority, RFC/ADR, ownership, exceptions, audit (Governance §1–§27) | Own any technical rule (Governance §"Governance manages process, not content") |

**Dependency direction between contexts** is fixed by Validation §10.1 (each layer builds on the one above and may not loosen it) and Glossary §3 (lexical index is the thinnest layer, subordinate to the Concept Registry). It is acyclic:

```
Governance  (process/authority — wraps everything, owns no technical truth)
    │ governs
    ▼
Content Spec (architecture SSoT)
    ▼ builds on
Block Types → Editorial Guidelines → AI Authoring Contract
    ▼ consolidated by
Validation Engine (runs all rules; owns none)
    ▲ feeds
Review (orchestrates human + machine result; owns no rule)

Concept Registry ◄── Terminology (lexical projection; subordinate)
Knowledge Graph  (Fact/Concept/Block/Page/Edge — the persisted structure)
```

### 1.2 Module boundaries and layering

The implementation uses a strict four-layer stack. Higher layers depend only on lower layers; the domain layer depends on nothing framework-specific. This mirrors the existing repository (`src/domain` = pure logic, `src/actions` = server boundary, `src/db` = persistence).

```
┌──────────────────────────────────────────────────────────────┐
│ INTERFACE     app/  server actions  API route handlers        │  ← transport only
├──────────────────────────────────────────────────────────────┤
│ SERVICE       services/  (Content, Graph, Validation,         │  ← orchestrates use-cases,
│               AiAuthoring, Review, Governance, Lifecycle)      │     transactions, authorization
├──────────────────────────────────────────────────────────────┤
│ DOMAIN        domain/  (pure rule logic: validation rules,    │  ← frozen rules as pure functions,
│               atomicity, density, cognitive load, edges,      │     NO IO, deterministic
│               versioning, lifecycle invariants)               │
├──────────────────────────────────────────────────────────────┤
│ PERSISTENCE   repositories/ + db/schema  (Drizzle)            │  ← storage only, no business logic
└──────────────────────────────────────────────────────────────┘
```

**Dependency rule.** Interface → Service → Domain and Service → Repository. Domain never imports Service, Repository, Drizzle, or Next. Repository never imports Service or Domain rule logic. This makes the determinism required by Validation §3.1 and AI Contract §1.6/§19.2 testable in isolation (a rule function is a pure `(input) → result`).

### 1.3 Package organization (top level)

Realised inside the existing `src/` tree, under a `knowledge-engine` namespace so it does not entangle with the student-facing KPSS-OS tables that already live in `src/db/schema`.

```
src/
  db/schema/knowledge-engine/     ← KE tables (Drizzle)
  domain/knowledge-engine/        ← pure rule logic (validation, atomicity, density, edges, versioning)
  repositories/knowledge-engine/  ← persistence access (one repository per aggregate)
  services/knowledge-engine/      ← use-case orchestration + authorization
  actions/knowledge-engine/       ← server actions (+ .schema.ts Zod siblings)
  app/(knowledge-engine)/         ← authoring/review UI routes
```

> **Note on the two data domains.** The existing `kpss-os` tables (`subjects`, `topics`, `tasks`, `sr-items`, …) are **student-owned** data (RLS on `user_id = auth.uid()`, see `src/db/schema/common.ts`). Knowledge Engine content (Fact Nodes, Concepts, Blocks, Pages) is **authored editorial/platform content**, owned by roles (Unit Owner / Domain Owner — Content Spec §18.5), not by end users. The two domains therefore use **different ownership and RLS models** (§12). This distinction is inherited from the frozen ownership model, not invented here.

---

## 2. Domain Mapping (Business Concept → Technical Entities)

Every business concept below is mapped to technical entities **without changing its meaning, responsibility, or boundary**. Where the frozen document assigns a responsibility to a concept, the same responsibility is assigned to exactly one technical component (SSoT); it is never split or duplicated.

### 2.1 Fact Node — `Content Spec §4.5, §6.4`

| Layer | Realisation |
|-------|-------------|
| Entity / table | `fact_node`, `fact_node_version` (immutable versions, Content Spec §9.3/§19.2) |
| Repository | `FactNodeRepository` — persistence only |
| Service | `FactNodeService` — create/version, owner assignment, volatility-tier assignment (§19.5) |
| Validation | Domain rules `M-06` (fact → node, no inline copy), `M-07` (PINNED refs), §5.9 Canonical-Fact-vs-Contextual-Data classification |
| Meaning preserved | A Fact Node remains the single canonical record of one verifiable fact (SSoT). It carries exactly one Concept binding, its own identity + version + owner. Its **canonical source is not a `fact_node` column**: it is represented by a `reference` block (`source_identity` = name + authority + date, `REF-01`) that cites the fact via `cited_fact_nodes` (`REF-02`, Block Types §6.7), and its presence/validity is enforced by validation rule `M-05` — not by a stored pointer on the Fact Node. Blocks **reference** it; they never rewrite it. |

### 2.2 Concept + Concept Registry — `Content Spec §7, §7.5`

| Layer | Realisation |
|-------|-------------|
| Entity / table | `concept` (immutable `concept_id`), `concept_alias`, `concept_lifecycle_event` (rename/merge/split/deprecate/redirect/alias, §7.5) |
| Repository | `ConceptRepository` |
| Cache | Read-through cache of canonical name/definition/lifecycle state keyed by `concept_id` (invalidated on lifecycle event via fan-out, §19.6) |
| Service | `ConceptService` + `ConceptLifecycleService` (the six operations; `concept_id` is immutable across all of them) |
| Meaning preserved | Concept Registry is the SSoT of concept identity, canonical name, and definition. Concept ID never changes in any lifecycle operation (§7.5 general rule 1). |

### 2.3 Terminology (Lexical Index) — `Glossary §4, §10`

| Layer | Realisation |
|-------|-------------|
| Entity / table | `glossary_entry` (`surface_term`, `concept_ref`, `role` ∈ {canonical, alias}, `scope`, `subject_context`) — a **separate versioned index store**, per Glossary §10.1 (data ≠ specification) |
| Repository | `GlossaryRepository` — O(1) lookup `(surface_term, scope, subject_context) → concept_id` (Glossary §5.1, §10.1.2) |
| Boundary (frozen) | Stores **no** meaning, definition, relation, fact, lifecycle status, or redirect target (Glossary §4.2, §4.3, RT2-02/RT2-03). Lifecycle/redirect are **read from the Concept Registry** at resolution time. |
| Meaning preserved | "Names, not meanings." Deterministic lexical resolution only; never semantic search (Glossary §9). |

### 2.4 Block — `Content Spec §8; Block Types §3, §5`

| Layer | Realisation |
|-------|-------------|
| Entity / table | `block`, `block_version` (immutable published versions); type-specific required fields live inside the versioned `body`, not in per-type tables (§3.3) |
| Repository | `BlockRepository` |
| Renderer | `BlockRenderer` — obeys the **semantic render contract** (Block Types §5.6), not a UI design; renders the block as an independent unit that must not sit in a fixed page template, and shows facts verbatim from the Fact Node |
| Validation | Universal S/M/P + type-specific families (`DEF-*`, `FRM-*`, `TBL-*`, …), plus cross-cutting `SUP-*`, `PLN-*`, `DRV-*`, `DUP-*`, `PRJ-*`, `DER-*` |
| Service | `BlockService` — creation (after Duplicate Prevention Check, §17.6), versioning, ownership |
| Meaning preserved | Block = independent, identified, versioned, owned reusable unit with **exactly one** type; carries ≥1 LO, ≥1 Concept, PINNED Fact Node refs for facts, ≥1 typed edge; never embeds another block. |

### 2.5 Page — `Content Spec §10`

| Layer | Realisation |
|-------|-------------|
| Entity / table | `page`, `page_block` (ordered composition rows referencing `block` at a resolved version) |
| Service | `PageService` — composition only |
| Meaning preserved | A Page is a **composition recipe**: ordered references to published/approved Blocks. It stores no inline text/fact/edge and never contains two `contradicts`-linked blocks (§10.3, `M-03`). |

### 2.6 Learning Objective — `Content Spec §5`

| Layer | Realisation |
|-------|-------------|
| Entity / table | `learning_objective` (action verb, object → concept, condition, criterion) |
| Domain | `bloomVerb` guard implementing the allowed/forbidden verb table (§5.3) and rule `P-06` (banned verbs → reject) |
| Meaning preserved | LO stays a measurable behaviour testable by ≥1 quiz item; the LO–Block–Quiz closed chain (§5.5) is enforced by references, not re-described. |

### 2.7 Edge (typed, directed) — `Content Spec §3.3`

| Layer | Realisation |
|-------|-------------|
| Entity / table | `edge` (`from_id`, `to_id`, `edge_type`, `taxonomy_tier` ∈ {core, extended}) |
| Domain | `M-01` acyclic `requires`, `M-02` no isolated block, `M-08` only ratified core/extended types (reserved/invented forbidden) |
| Meaning preserved | Only the frozen edge set — `requires`, `relatedTo`, `contradicts`, `elaborates`, `exampleOf` (core); `misconception`, `formulaOf` (extended). Reserved names (`strategyFor`, `questionTypeFor`) are persisted as forbidden until Governance ratifies (§3.3). `lowerCamelCase` edge ids (Block Types §2.1). |

### 2.8 Supporting references & derivations (non-graph bindings)

| Concept | Realisation | Frozen source |
|---------|-------------|---------------|
| `supports_ref` (LO inheritance for supporting blocks) | A **binding field** on `block` with referential integrity + cascade (`SUP-01`, `SUP-02`), **not** a graph edge (avoids graph pollution) | Block Types §5.1, §5.13 |
| Block plane (Knowledge/Data vs Meta-Content/Control) | `plane` enum on `block`; excludes meta-content blocks from learning-path/fan-out queries (`PLN-01`, `PLN-02`) | Block Types §5.10 |
| Derived Block (`summary`) | `derived_source` rows + Stale-Queue trigger on MAJOR/MINOR (`DRV-01`) | Block Types §5.11 |
| Projection Type (`prerequisite`) | **Not materialised** — computed at query time from `requires` edges (`PRJ-01`, `PRJ-02`) | Block Types §5.15 |
| Version pinning | `resolution_mode` ∈ {pinned, tracking} on every reference (`M-07`) | Content Spec §9.4 |

### 2.9 Cross-cutting operational entities

| Concept | Entity | Frozen source |
|---------|--------|---------------|
| Stale Dependency Queue | `stale_dependency_queue` | Content Spec §9.5 |
| Duplicate Prevention Check outcome | recorded on `block`/`fact_node` creation gate (`M-10`) | Content Spec §17.6 |
| Validation registry mapping | `validation_rule` (`VAL-####` immutable audit ID ↔ source code) | Validation §7.0 |
| Validation run result | `validation_result` (result + violated codes + loci) | Validation §11 |
| Review record | `review_record` | Review §24 |
| Governance record (RFC/ADR/exception/override/audit) | `rfc`, `adr`, `exception_record`, `override_record`, `audit_log` | Governance §11, §14, §20; Validation §12.3 |
| Ownership | `unit_owner`/`domain_owner` bindings; roles | Content Spec §18.5; Governance §4 |

---

## 3. Database Architecture

> This section defines **persistence only**. It invents no business data. Every column exists to store a value the frozen documents already require an entity to carry. Numeric thresholds that the frozen documents defer to implementation (SLA, retry limits, similarity thresholds, revalidation periods — Validation §15 FV-1; AI Contract §22.3; Content Spec §19.5) are **not** hard-coded into the schema; they are configuration (§13.6).

### 3.1 Conventions (reused from the repository)

- Column names `snake_case`, Drizzle fields `camelCase` (as in `src/db/schema/subjects.ts`).
- `pgEnum` for **state machines** (lifecycle status, review outcome), matching `src/db/schema/enums.ts` policy; **text + `check`** for open/registry-backed taxonomies (block type, edge type, subject) so that Governance-ratified additions (Block Types §12, Content Spec §3.3) do not require an enum migration.
- **Ownership columns apply to owned content aggregates only** (Fact Node, Concept, Block, Page, Learning Objective — Content Spec §18.2, §18.5). Operational and governance records (validation registry, results, review records, RFC/ADR, audit log) are **not** owned content; they carry `actor`/`approver` columns instead of Unit/Domain Owner. Applying a Unit/Domain owner to, e.g., `audit_log` would misrepresent the frozen ownership model, so it is deliberately not done.
- **`scope` is a presentation-layer field, not a universal column.** Content Spec §21.4 and Glossary §7.1.2 make Fact Nodes and Concepts **locale-neutral**; only the Block presentation layer (and the Glossary entry / Page composition that present it) localize. Therefore `scope` lives on `block`, `glossary_entry`, and `page` — **never** on `fact_node` or `concept`. Putting `scope` on a Fact Node would contradict the frozen extension-point model.

```ts
// src/db/schema/knowledge-engine/common.ts  (illustrative — realises Content Spec §8.2, §18.5, §13.2)

// Owned content aggregates (fact_node, concept, block, page, learning_objective):
export function keOwnedColumns() {
  return {
    id: uuid("id").primaryKey().defaultRandom(),
    unitOwnerId: uuid("unit_owner_id").notNull(),          // Content Spec §18.5 (falls back to domain owner)
    domainOwnerId: uuid("domain_owner_id").notNull(),      // Content Spec §18.5
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  };
}

// Presentation-layer scope (block, glossary_entry, page ONLY — NOT fact_node/concept):
export const scopeColumn = () =>
  text("scope").notNull().default("KPSS/tr-TR");           // Content Spec §21.4 single reserved scope

// Operational/governance records (validation_*, review_record, rfc, adr, audit_log):
// carry actor/approver + timestamps, NOT Unit/Domain owner (they are not owned content).
```

### 3.2 Enumerations (state machines — `pgEnum`)

| Enum | Values | Frozen source |
|------|--------|---------------|
| `ke_status` | draft, review, approved, published, deprecated, archived | Content Spec §17.1 (exact set, exact order) |
| `ke_subject` | matematik, tarih, cografya, vatandaslik, turkce | Content Spec §7.3, §10.2 |
| `resolution_mode` | pinned, tracking | Content Spec §9.4 |
| `block_plane` | knowledge, meta_content | Block Types §5.10 |
| `edge_taxonomy_tier` | core, extended | Content Spec §3.3 |
| `validation_result_kind` | pass, warn, fail, not_evaluated | Validation §6, §9.1.4.1 |
| `review_outcome` | approve, rework, reject | Review §17 |
| `volatility_tier` | stable, slow, fast | Content Spec §19.5 |
| `concept_lifecycle_op` | rename, alias, merge, split, deprecate, redirect | Content Spec §7.5 |

Block **type** and **edge type** are `text` + `check` referencing the ratified registries (Block Types §3; Content Spec §3.3), not enums — because the registries are extensible by Governance ratification (Block Types §12) and reserved values must be storable-but-rejected.

### 3.3 Core tables

Primary keys are `uuid`. Foreign keys use `references(...)` with explicit `onDelete` chosen to preserve the frozen "no hard delete / traceability" rule (Content Spec §19, AP-29): content references use `restrict`/`no action` (never `cascade`-delete published content); only child *detail* rows of an unpublished aggregate cascade.

**Concept Registry**

| Table | Key columns | Constraints / indexes | Frozen source |
|-------|-------------|------------------------|---------------|
| `concept` | `id` (= immutable concept_id), `canonical_name`, `short_definition` (≤2 sentences), `subject`, `lifecycle_status`, owner cols (no `scope` — locale-neutral) | unique(`canonical_name`, `subject`); index(`subject`) | Content Spec §7.3; locale-neutral §21.4 |
| `concept_alias` | `concept_id`→concept, `alias` (registry search alias — the scoped surface form lives in `glossary_entry`) | unique(`concept_id`, `alias`); subject-scoped surface-form uniqueness is enforced by `glossary_entry` (`unique(surface_term, scope, subject_context)`), per this row's note; alias ≠ canonical (§7.5 A6, validation-layer) | Content Spec §7.4, §7.5 |
| `concept_lifecycle_event` | `concept_id`, `op`, `payload`, `actor`, `reason`, `created_at` | append-only; index(`concept_id`) | Content Spec §7.5, §13.2 |
| `concept_redirect` | `from_concept_id`, `to_concept_id` | check acyclic + single-hop (`M-09`); unique(`from_concept_id`) | Content Spec §7.5 |

**Knowledge Graph — facts, blocks, pages, edges**

| Table | Key columns | Constraints / indexes | Frozen source |
|-------|-------------|------------------------|---------------|
| `fact_node` | `id`, `concept_id`→concept, `volatility_tier`, `latest_published_version` (derived pointer, §3.4), owner cols (no `scope` — locale-neutral) | index(`concept_id`); index(`volatility_tier`) | Content Spec §4.5, §19.5, §21.4 |
| `fact_node_version` | `fact_node_id`, `version` (semver), `canonical_value`, `created_at` | unique(`fact_node_id`,`version`); immutable | Content Spec §9.3, §19.2 |
| `block` | `id`, `type`, `plane`, `subject`, `status`, `scope`, `latest_published_version` (derived pointer), `supports_ref` (nullable), owner cols | check(`type` in registry) `S-02`; index(`type`), index(`status`), index(`subject`,`status`) | Content Spec §8.4, §21.4; Block Types §3, §5.10 |
| `block_version` | `block_id`, `version` (semver), `body`, `created_at` | unique(`block_id`,`version`); immutable | Content Spec §9.3, §19.2 |
| — | Type-specific required fields (`DEF-*` genus/differentia, `FRM-*` variables, `TBL-*` cells, …) are persisted **within** the versioned `body` of their block; the frozen documents forbid mandating the field/JSON structure (Content Spec §1.4), so no separate per-type detail table is prescribed here. Validation of those fields is behavioural (Block Types §6–§10), not schema-shaped. | Block Types §2.2, §6–§10; Content Spec §1.4 |
| `block_learning_objective` | `block_id`, `learning_objective_id` | ≥1 per block enforced in service (`P-01`) | Content Spec §5.5, §8.4 |
| `block_concept` | `block_id`, `concept_id` | ≥1 per block (`M-04`) | Content Spec §8.4 |
| `block_fact_ref` | `block_id`, `fact_node_id`, `resolution_mode` | fact refs default `pinned` (`M-07`); index(`fact_node_id`) for fan-out | Content Spec §6.4, §9.4 |
| `learning_objective` | `id`, `action_verb`, `concept_id`, `condition`, `criterion` | check verb ∉ banned set (`P-06`) | Content Spec §5.2, §5.3 |
| `edge` | `id`, `from_id`, `to_id`, `edge_type`, `taxonomy_tier` | check(`edge_type` ratified) `M-08`; unique(`from_id`,`to_id`,`edge_type`); index(`from_id`,`edge_type`), index(`to_id`,`edge_type`) | Content Spec §3.3 |
| `page` | `id`, `status`, `scope`, owner cols | — | Content Spec §10, §21.4 |
| `page_learning_objective` | `page_id`, `learning_objective_id` | ≥1 per page (§10.3) | Content Spec §10.3 |
| `page_block` | `page_id`, `block_id`, `block_version`, `position`, `resolution_mode` | unique(`page_id`,`position`); only published/approved blocks | Content Spec §10.3 |
| `quiz_assessment` | `quiz_block_id`→block, `assessment_block_id`→block, `position` | quiz composes published `assessment` blocks; no inline items (`QIZ-01/QIZ-02`); no two `contradicts`-linked assessments (`QIZ-03`) | Block Types §5.10 (Control Plane), QIZ family |

**Derived / projection / support**

| Table | Purpose | Frozen source |
|-------|---------|---------------|
| `derived_source` | `derived_block_id` → source block ids for `summary` (Stale-Queue trigger on source MAJOR/MINOR) | Block Types §5.11 |
| (no table) `prerequisite` | **Projection** — computed from `requires` edges at query time; never persisted | Block Types §5.15 |

**Operational**

| Table | Purpose | Frozen source |
|-------|---------|---------------|
| `stale_dependency_queue` | ref source, target, pinned version, latest version, change magnitude (MAJOR/MINOR/PATCH), owner, sla_state | Content Spec §9.5 |
| `duplicate_check` | outcome of Duplicate Prevention Check at creation (`M-10`): none / exact / semantic-soft-gate / concept-alias | Content Spec §17.6; Block Types §5.14 |
| `editorial_blacklist` | Governance-owned, versioned register of forbidden subjective/exaggeration expressions; feeds the deterministic editorial layer (`EG·BLACKLIST`) | Editorial §3.4 (versioned register, same pattern as validation register) |
| `spelling_authority` | Governance-owned, versioned pinned-spelling (TDK) register; feeds `EG·SPELLING` | Editorial §4.1 (pinned spelling authority) |
| `validation_rule` | `val_id` (`VAL-####` immutable), `source_code`, `level`, `category`, `overridable` | Validation §7.0 |
| `validation_result` | entity ref + version, overall (`validation_result_kind`), violated codes[], loci[], registry version | Validation §11, §16.3 |
| `review_record` | content+version, reviewer, outcome, violated codes[], rule versions, timestamp (append-only) | Review §24.1 |
| `rfc`, `adr` | change management records | Governance §11, §24 |
| `exception_record` | rule, scope, reason, approver, review_date (no open-ended) | Governance §14.1; Content Spec §18.4 |
| `override_record` | rule (`VAL-####`), scope, reason, approver, review_date | Validation §12.3 |
| `audit_log` | append-only, references `VAL-####` (never mutable source code) | Governance §20; Validation §7.0.1 |
| `content_health_metric` | orphan/ownerless/stale/broken-ref counters | Content Spec §19.7 |

### 3.4 Relationship / integrity summary

- **Fact → Block → Page** direction is enforced structurally (Content Spec §6.4): `page_block` references only `block`; `block_fact_ref` references only `fact_node`; there is **no** `page → fact_node` or `page → text` path.
- **Immutability**: `fact_node_version`, `block_version`, `review_record`, `audit_log`, `concept_lifecycle_event` are append-only; published versions are never updated in place (Content Spec §19.2; AP-25).
- **`latest_published_version` is a derived pointer, not a second source of truth.** The version rows are authoritative; the pointer is a transactionally-maintained cache of "which immutable version is currently published," updated in the same transaction as the publish. It exists to avoid a max-version subquery on every read; it never diverges because it is only written inside the publish transaction (SSoT preserved — the truth is the version row set).
- **No isolated block** (`M-02`): every `block` must appear in ≥1 `edge`; enforced at publish (service + `check` via trigger is an implementation choice, §13).
- **Acyclic `requires`** (`M-01`) and **acyclic single-hop redirect** (`M-09`): validated in the domain layer on write. Because the affected node already sits in a known-acyclic graph, the check is **incremental** — a bounded traversal from the new edge's endpoints looking for a back-path — not a full-graph scan; this keeps write cost bounded at 100k+ nodes (§13.2). The graph shape cannot be guaranteed by a single-row FK, so it is a validation gate, not a column constraint (documented as such, no new rule).

---

## 4. Drizzle ORM Mapping

### 4.1 Schema organization

One file per aggregate under `src/db/schema/knowledge-engine/`, re-exported from a barrel that is added to the existing `src/db/schema/index.ts` so a single `drizzle-kit` run covers both domains.

```
src/db/schema/knowledge-engine/
  common.ts        keOwnedColumns(), scopeColumn(), shared checks
  enums.ts         ke_status, block_plane, resolution_mode, ... (§3.2)
  concept.ts       concept, concept_alias, concept_lifecycle_event, concept_redirect
  fact-node.ts     fact_node, fact_node_version
  block.ts         block, block_version, block_learning_objective, block_concept, block_fact_ref
  learning-objective.ts
  edge.ts
  page.ts          page, page_learning_objective, page_block
  derived.ts       derived_source
  validation.ts    validation_rule, validation_result
  editorial.ts     editorial_blacklist, spelling_authority (Governance-owned versioned registers)
  review.ts        review_record
  governance.ts    rfc, adr, exception_record, override_record, audit_log
  operational.ts   stale_dependency_queue, duplicate_check, content_health_metric
  index.ts         re-exports all of the above
```

### 4.2 Migration strategy

- **Generation:** `drizzle-kit generate` → SQL migrations in `src/db/migrations` (existing `db:generate` script). Applied via the existing `src/db/migrate.ts` runner (`db:migrate`).
- **Immutability / versioning parity:** because the frozen model forbids in-place edits of published content (Content Spec §19.2), migrations that touch `*_version`, `review_record`, `audit_log`, or `concept_lifecycle_event` are **additive only** (new columns nullable/defaulted; no destructive rewrite of historical rows). This is the schema-level expression of "no hard delete" (AP-29) — not a new rule.
- **Registry-backed check constraints** (block type, edge type) reference a ratified-values list maintained by Governance ratification (Block Types §12); adding a ratified type is a data + `check`-update migration, never an enum alter.
- **Seeding:** the `validation_rule` table (`VAL-#### ↔ source code`, level, category, overridable) is seeded from the Validation Rules registry as versioned reference data (Validation §7.0.2, §16.2), through the existing `src/db/seed` mechanism. The seed carries the **mapping only**, never rule *content* (Validation §"Zero New Rules").

### 4.3 Naming conventions

- Tables: singular `snake_case` (repo convention is plural for student data, but KE aggregates are referenced as singular concepts in the frozen docs — either is acceptable; the barrel keeps it consistent). Columns `snake_case`; Drizzle keys `camelCase`.
- Version columns store semantic `MAJOR.MINOR.PATCH` text with a `check` on format (`S-03`).
- Audit identifiers use the `VAL-####` string form (Validation §7.0.4 range scheme: `VAL-1xxx` Syntax … `VAL-9xxx` Governance); exact numbers live in the seeded mapping, not in code.

---

## 5. Repository Layer

Repositories are the **only** components that touch Drizzle. They expose intent-revealing methods and return domain-shaped data; they contain **no** business rule (rules live in the domain layer). One repository per aggregate.

| Repository | Responsibilities | Never does |
|-----------|------------------|------------|
| `FactNodeRepository` | load/insert fact node + versions; fan-out lookup (`byConceptId`, `dependentsOf`) | decide whether a fact may change (that is `FactNodeService` + validation) |
| `ConceptRepository` | load/insert concept, aliases, lifecycle events, redirect resolution (single-hop) | decide lifecycle legality (`ConceptLifecycleService`) |
| `GlossaryRepository` | O(1) `resolve(surface_term, scope, subject)`; alias/canonical listing | semantic similarity (forbidden, Glossary §9) |
| `BlockRepository` | load/insert block + versions + join rows (LO/concept/fact refs); by type/status/subject | validate block (domain) |
| `EdgeRepository` | insert/read edges; adjacency for path & fan-out | check acyclicity (domain `M-01`) |
| `PageRepository` | load/insert page + ordered composition | compose pedagogically (service) |
| `StaleQueueRepository` | enqueue/dequeue, list by magnitude/owner | set SLA policy (Governance config) |
| `ValidationResultRepository` | persist/read results; registry-version stamping | run rules (Validation Engine) |
| `ReviewRepository` | append review records (immutable) | decide outcome (Review Service) |
| `GovernanceRepository` | RFC/ADR/exception/override/audit append | grant exceptions (Governance Service) |

**Transaction ownership:** repositories accept a transaction handle so a service can wrap multiple repository calls in one transaction (`withRlsDb` / `db.transaction`, mirroring `src/db/rls-client.ts`). Repositories never open their own top-level transaction.

---

## 6. Service Layer

Services orchestrate use-cases: they load via repositories, run domain rules, enforce authorization (RACI, §12), manage transactions, and emit governance/audit records. They own **no** rule content and change **no** technical truth.

| Service | Business responsibility (frozen owner) |
|---------|----------------------------------------|
| `FactNodeService` | Create/version fact nodes after Duplicate Prevention Check; assign owner + volatility tier; on MAJOR change, enqueue dependents to Stale Queue and escalate to mandatory review (Content Spec §9.5, §19.5, §19.6) |
| `ConceptService` / `ConceptLifecycleService` | Registry CRUD; the six lifecycle operations preserving referential integrity and immutable `concept_id` (Content Spec §7.5); records every op to `concept_lifecycle_event` |
| `BlockService` | Create (post-dedup gate), version (semver decision table §9.3), assign type/plane/owner; enforce `supports_ref` binding for supporting blocks (Block Types §5.13) |
| `PageService` | Compose ordered blocks; reject `contradicts` co-publish (`M-03`); published/approved blocks only (§10.3) |
| `GraphService` | Edge creation/validation orchestration; learning-path generation over `requires`; fan-out enumeration; **projection** of `prerequisite` at query time (Block Types §5.15) |
| `ValidationService` | Run the Validation Engine (§8) for the entity's lifecycle phase; persist results (Validation §5) |
| `AiAuthoringService` | Drive the AI pipeline (§9): assemble Grounding Set, invoke transformer, run pre-validation, map to signals (AI Contract §3, §19, §21) |
| `ReviewService` | Orchestrate the review lifecycle (§10): entry/exit gates, outcomes, rework, source-defect escalation (Review §4, §8, §9, §21.2) |
| `GovernanceService` | RFC/ADR flow, exceptions (non-overridable refusal), overrides, ownership transfer, audit (Governance §11, §14, §8.2) |
| `LifecycleService` | Content lifecycle transitions (state machine §17.1), deprecation policy (§19.3), revalidation cadence enqueue (§19.5) |

**Determinism boundary.** A service is allowed non-determinism only in IO ordering; the **rule outcome** it obtains from the domain layer is deterministic for a given input + registry version (Validation §3.1). AI is the sole probabilistic component and is confined to `AiAuthoringService`, itself constrained to constraint-level determinism (AI Contract §1.6).

---

## 7. Server Actions / API (Responsibilities, not endpoints)

Mutations are Next.js **Server Actions** (repo convention, `src/actions`), each with a Zod `.schema.ts` sibling for input validation. This section defines **responsibilities**, not endpoint implementations.

| Action group | Responsibility | Authority gate |
|--------------|----------------|----------------|
| `blocks.*` | create/version/submit-for-review a block | Author/AI produce; cannot self-approve (Review §RP-3) |
| `facts.*` | create/version a fact node | Author + owner; MAJOR change triggers fan-out (§19.6) |
| `concepts.*` | registry edits + lifecycle ops | Domain Owner authority (Content Spec §18.5) |
| `pages.*` | compose/reorder pages | Author; validation `M-03` |
| `edges.*` | propose edges | AI may only *suggest*, never persist (AI Contract §2.2) |
| `review.*` | submit outcome (approve/rework/reject), open source-defect escalation | independent Reviewer (Review §6.1) |
| `governance.*` | RFC/ADR, exception, override, ownership transfer, release | Governance Board (Governance §7) |
| `validation.run` | run validation for an entity/phase | any producer; result is deterministic |

**Contract-level rules the action layer must honour (all frozen):**
1. Actions enforce the **state machine** — no state skipping (Content Spec §17.1; AP-26); a draft cannot jump to published.
2. AI output arrives as **review-pending**, never self-approved (AI Contract §26.2, OC-10).
3. Every mutating action writes an **audit entry** referencing `VAL-####` where a rule decision was involved (Governance §20; Validation §7.0.1).
4. Actions return **structured, machine-readable results** with violated rule codes (Validation §11.1); "invalid" with no codes is forbidden (Content Spec §15.5).
5. Serialization format is an implementation choice; the frozen documents forbid mandating it (Content Spec §1.4; AI Contract §26.1).

---

## 8. Validation Engine Architecture

Translates **Validation_Rules.md** into runtime modules. The engine **runs and positions** rules; it **owns none** and **invents none** (Validation §"Zero New Rules", §17.4.0 Authority Boundary).

### 8.1 Structure

```
domain/knowledge-engine/validation/
  levels/            L1 Syntax … L9 Governance — one module per level (§4.1)
  rules/             pure rule functions keyed by source code (S-*, M-*, P-*, BT·*, EG·*, AI·*, GOV·*)
  registry.ts        VAL-#### ↔ source code, level, category, overridable (loaded from validation_rule)
  engine.ts          ordering, batch + dependency-aware short-circuit, result assembly
  report.ts          PASS/WARN/FAIL/not-evaluated + violated codes + loci
```

### 8.2 Nine levels (fixed) — `Validation §4.1`

`L1 Syntax → L2 Structure → L3 Semantic → L4 Reference → L5 Graph → L6 Pedagogical → L7 Editorial → L8 AI → L9 Governance`. Each rule is assigned to **exactly one** primary level (no double-listing, DRY). The engine module for each level pulls its rules from the seeded registry; it does not encode rule content twice.

The **L7 Editorial** deterministic sub-layer (`EG·BLACKLIST`, `EG·SPELLING`, `EG·TERM`) reads its match sets from the Governance-owned versioned registers `editorial_blacklist` and `spelling_authority` (§3.3) and the Concept Registry — exactly as L-levels read the validation mapping. The register content (word lists, pinned spellings) is data owned by Governance (Editorial §3.4, §4.1), never hard-coded in the engine; the judgement sub-layer (blacklist-external subjectivity) is Assisted/Informational (§8.4).

### 8.3 Execution order & short-circuit — `Validation §9`

Deterministic run order (dependency-aware, cheap-first):

```
L1 → L2 → L4 → L5 → L3 → L6 → L7 → L8 (AI output only) → L9
```

- **Batch** reporting for **independent** violations (Validation §9.1.2, §11.2).
- **Dependency-aware short-circuit is mandatory** for dependent rules: if a prerequisite FAILs (e.g. `UNRESOLVED_REFERENCE` at L4, or a Syntax FAIL), dependent L3/L5 (or all of L2–L9) are **not evaluated** and reported as `not-evaluated (blocked by <VAL-####>)` — never silently passed (Validation §9.1.4, §9.1.4.1).

### 8.4 Three planes of enforcement — `Validation §3.2, §3.3`

| Plane | Realisation |
|-------|-------------|
| **Automatic (Machine)** | Pure deterministic functions; return PASS/FAIL |
| **Assisted (hybrid)** | Two-phase execution under **one** `VAL-####`: synchronous **Machine Detection** (flag/WARN, never blocks the sync pass) + asynchronous **Human Resolution** in the Review phase (Validation §3.3). The rule identity is never split. |
| **Manual / Governance** | Editorial judgement layer, semantic conflict resolution, governance decisions — surfaced to reviewers, engine emits INFO/flag, decision is human |

### 8.5 Categories & severity mapping — `Validation §6, §6.4`

- Categories: **Mandatory** → FAIL, **Warning** → WARN, **Informational** → INFO.
- The engine maps severity **from the source**; it invents none. For source **disjunctions** (e.g. `P-02` "flag/reject"), the registry surfaces the disjunction, marks it **Governance-pending**, and applies the source's stricter option as a transparent, reversible interim default (Validation §6.4b). This interim default is stored as a registry attribute, not as a code branch, so Governance can flip it without a deploy.

### 8.6 Non-overridable set — `Validation §12.2`

The engine refuses override for the frozen non-overridable set: physical-integrity rules (`S-01..05`, `BT·nesting`), structural (`M-06`, `M-01`), and absolute guardrails (`AI·OC-2`, `AI·GROUND`, `AI·DERIV`, `GOV·RATIFY`). Physical-integrity override requests are rejected as errors and **do not** reach Governance (Validation §12.2.1). Only policy rules may receive a recorded, time-boxed Governance exception (§12.2.2).

### 8.7 Lifecycle phases — `Validation §5`

The engine is invoked per phase with a cumulative level set: **Draft** (L1–L2 + L8 for AI) → **Review** (L1–L7 + L8) → **Publish** (L1–L9 + `GOV·DoD`) → **Update** (changed unit L1–L9 + fan-out) → **Deprecate** (`GOV·DEPRECATE` + L4 reference impact). No phase is skipped; a later phase never loosens an earlier rule.

### 8.8 Determinism guarantee

Same content + same registry version ⇒ byte-identical violation set (codes + level + category + not-evaluated), independent of engine implementation (Validation §11.4). This is guaranteed by (a) pure rule functions, (b) the seeded immutable registry version stamped onto each `validation_result` (Validation §16.3).

---

## 9. AI Pipeline Architecture

Translates **AI_Authoring_Contract.md** into runtime components. The AI is a **deterministic transformer of a Grounding Set**, never a knowledge source (AI Contract §1). The pipeline is a closed, single-block loop.

### 9.1 Runtime components

```
services/knowledge-engine/ai/
  grounding.ts     assemble Grounding Set from the Knowledge Graph (§3, §14.7)
  transformer.ts   invoke LLM under constraint-level determinism (§1.6)
  derivation.ts    Deterministic Derivation guard — 4 conditions (§8, Block Types §5.12)
  preValidation.ts PRE-1..8 self-check (§19)
  signals.ts       closed signal set emitter (§21)
  outputContract.ts OC-1..10 assembly (§26)
```

### 9.2 Pipeline stages — `Content Spec §14.7; AI Contract model`

```
INPUT (contract input: target LO(s), concept defs, Fact Nodes, block type, subject)
  → GROUNDING SET assembly            (only KG-sourced verified units; §3.1–3.2)
  → DUPLICATE PREVENTION CHECK        (§17.6 / M-10 before generation)
  → CONSTRAINED GENERATION            (transform Grounding Set only; §14.1)
  → TRACEABILITY binding              (every fact → a specific Fact Node; §3.3)
  → PRE-VALIDATION (PRE-1..8)         (self-check; §19)
  → OUTPUT (OC-1..10) | SIGNAL        (§26 | §21)
  → SYSTEM VALIDATION (L1–L8)         (§15)
  → HUMAN REVIEW (mandatory)          (§17.5, §28)
```

### 9.3 Guardrails as code — `Content Spec §14.2 (G1–G10); AI Contract §9, §27`

Guardrails are enforced at two points: **generation constraints** (the transformer prompt is built only from the Grounding Set) and **post-generation checks** (`preValidation.ts` + validation L8). Facts, dates, formulas, names, numeric values, sources, and terminology are copied verbatim from grounding; none may be produced or altered.

### 9.4 Allowed reasoning — Deterministic Derivation — `AI Contract §8; Block Types §5.12`

The **only** permitted inference is deterministic derivation meeting all four conditions (deterministic, verifiable, entailed, marked). `derivation.ts` enforces the four conditions and stamps results `derived` with their source facts + operation. Empirical content (date/name/source/measurement) can never be "derived" (`AI·DERIV`, non-overridable).

### 9.5 Closed signal set — `AI Contract §21`

Failure is expressed only as `INSUFFICIENT_INPUT`, `UNRESOLVED_REFERENCE`, `CONFLICTING_FACTS`, `TYPE_CONSTRAINT_VIOLATION`, `OUT_OF_SCOPE`. These are **not content**: they are blocked at the Review entry gate (`EN-7` hard gate, Review §8.2) and routed to the input/owner side, never into the review queue. Signals map to validation levels per Validation §11.3.

### 9.6 Retry vs grounding-expansion — `AI Contract §22`

Retry is finite, bounded (limit is implementation config, §22.3), deterministic, and **forbidden** when the root cause is input (`INSUFFICIENT_INPUT` etc.). Genuinely expanding the Grounding Set and re-running is a **new production cycle**, not a retry (§22.6). The pipeline distinguishes the two by whether the Grounding Set actually changed.

### 9.7 Human review is not optional

AI output is always review-pending (OC-10); a human confirms traceability before publish (§17.5, §28). The pipeline marks output accordingly and cannot transition state itself (AI Contract §2.1, §20.2).

---

## 10. Review Pipeline Architecture

Translates **Review_Workflow.md** into a technical workflow. Review **orchestrates**; it produces no rule and changes no technical truth (Review §RP-1, §RP-2).

### 10.1 State transitions — `Review §4, §5; Content Spec §17.1`

```
draft → [Entry gate §8] → in_review
     → [Automatic: Validation L1–L7 (+L8 AI)]
     → [Human judgement only: Technical · Editorial · Pedagogical · (AI)]
     → [Content-consistency M-03..M-07: DETERMINISTIC via Validation — no separate human pass §15]
     → Quality Gates §16
     → Outcome: approve → approved → published | rework → draft | reject
```

State transitions reuse the frozen state machine (Content Spec §17.1); rework is a return to `draft`, not a new state (Review §5.2). Source-defect discovery **suspends** review (content stays `in_review`) and opens a Source Defect escalation to the Fact/Concept owner (Review §21.2); it is not one of the three content outcomes.

### 10.2 Gates as services — `Review §8, §9, §16`

| Gate | Implementation | Frozen source |
|------|----------------|---------------|
| Entry gate | `ReviewService.assertEntry` — EN-1..7; AI failure signals hard-blocked (`EN-7`) | Review §8 |
| Validation gate | `ValidationService` result must be all-Mandatory-PASS | Review §16; Validation §5 |
| Review gate | independent human reviewer (four-eyes) | Content Spec §17.3 |
| DoD gate | Acceptance Criteria + DoD + Editorial DoD complete | Content Spec §16; Editorial §12 |
| AI traceability gate | human confirms every fact → Fact Node | AI Contract §28 |
| Exit gate | `ReviewService.assertExit` — EX-1..7 all met | Review §9 |

### 10.3 Deterministic consistency is machine, not human — `Review §15, RT-01`

`M-03..M-07` are deterministic and verified by the Validation Engine inside the Validation gate; reviewers do **not** re-check them by hand. Human review is confined to judgement (editorial subjectivity, pedagogical value calls, AI traceability confirmation).

### 10.4 Outcomes & audit — `Review §17, §24`

Every outcome names the violated rule codes (Review §17.1.1). Every review record is append-only and stores content+version, reviewer, outcome, violated codes, and the immutable `VAL-####` rule versions used (Review §24.1) — answering "who approved what, under which rule version, 10 years later" (§24.1.3).

---

## 11. Governance Integration (technical enforcement)

Translates **Governance.md** into enforcement mechanisms. Governance manages **process and authority**, never technical truth (Governance §"Governance manages process, not content").

### 11.1 Authority as authorization — `Governance §3, §6, §7`

The two-axis authority model becomes an authorization matrix in `GovernanceService` + service-layer guards:

- **Technical truth** (what a rule is) → owned by the source document + Document Owner; the system never lets the Board mutate rule content directly.
- **Process/decision** (how/who changes it) → Governance Board, enforced as the only path (RFC) to alter registry-backed reference data (validation mapping, ratified block/edge types).

The RACI matrix (Governance §6; Content Spec §18.3) is the **permission source**: each action's `Accountable`/`Responsible` role is the authorization predicate (§12.2). No permission is invented beyond RACI.

### 11.2 RFC / ADR as records — `Governance §10, §11, §24`

Every change to registry-backed reference data (validation mapping, ratified types, non-overridable set membership) requires an `rfc` row progressing through the fixed stages (Draft → Review → Consistency Check → Decision → ADR → Apply+Fan-Out → Release) and an `adr` record. Direct, unrecorded change is blocked (Governance §10.1; AP-25). The system does not execute a registry change without a linked accepted RFC.

### 11.3 Exceptions & overrides — `Governance §14; Validation §12`

- `GovernanceService.grantException` refuses any rule flagged non-overridable by Validation §12.2 / AI Contract §27 (the non-overridable set is **read** from those SSoTs, never duplicated — Governance §14.2.0). Every granted exception is time-boxed with a mandatory review date (no open-ended, §14.1.1).
- `override_record` requires rule (`VAL-####`), scope, reason, approver, review date (Validation §12.3).

### 11.4 Ownership enforcement — `Governance §8; Content Spec §18.5`

Ownerless content is forbidden. On unit-owner departure, ownership auto-falls to the Domain Owner (Content Spec §18.5); `GovernanceService` records the transfer and the `content_health_metric` "ownerless count" must stay 0 (Content Spec §19.7).

### 11.5 Fan-out & release coupling — `Governance §10.2, §17`

Release type is determined **deterministically** by fan-out scope (Governance §17.1): empty fan-out + no version-compat impact → Independent Release; otherwise Coordinated Release. Version compatibility is recorded only in each document's "Bound … Version" pins (Governance §12.2, §22.1.2) — the system stores no separate compatibility matrix.

### 11.6 Audit — `Governance §20; Validation §7.0`

`audit_log` is append-only and references immutable `VAL-####` audit IDs (never the mutable source code), satisfying the 10-year auditability requirement.

---

## 12. Security

### 12.1 Authentication

Supabase Auth (existing `src/lib/supabase`, `@supabase/ssr`). Authoring users are authenticated identities; the same session mechanism as the student app is reused, but authoring identities carry **roles** (§12.2).

### 12.2 Authorization (role-based, from frozen RACI)

Authorization is the technical enforcement of the frozen role model (Governance §4) and RACI (Governance §6; Content Spec §18.3). Roles: Author, AI Agent (Producer), Reviewer, Unit Owner, Domain Owner, Knowledge Architect, Document Owner, Release Manager, Auditor, Governance Board.

- Each server action's required role(s) come **directly** from the RACI `Responsible`/`Accountable` cell — no permission is defined beyond RACI.
- Structural constraints enforced as authorization: four-eyes — an author cannot be the sole reviewer of their own content (Content Spec §17.3; Review §6.1); AI Agent may produce but never approve/decide/except (Governance §4.2; AI Contract §2).

> **IMPLEMENTATION BLOCKED — role-to-identity binding.** The frozen set defines the **roles** and their **RACI authority** (Governance §4, §6) but does **not** define how a concrete user acquires a role (assignment mechanism, role store, or per-role permission on each entity beyond RACI). Governance §4.1 states roles are defined "by task, not person," and a person may hold several — but the binding mechanism is unspecified. This is required to implement authorization concretely. **Missing detail belongs in Governance.md (role assignment / identity model), which currently specifies roles and RACI but not their binding to authenticated identities.** The role *set* and RACI *matrix* are used as-is; only the assignment substrate is blocked and must be supplied before authorization can be built. (This does not block schema/graph/validation work.)

### 12.3 Row-Level Security (RLS)

The student-facing tables keep their `user_id = auth.uid()` RLS (`src/db/rls-client.ts`). Knowledge Engine content tables are **not** student-scoped; their access is governed by role (§12.2), so their RLS predicate is role-based, not `auth.uid()`-based. Because the concrete predicate depends on the role store (§12.2 blocked), the RLS **policy shape** is defined here (read: authenticated authoring roles; write: role satisfying the action's RACI cell; audit/version tables: append-only, no update/delete) but the exact predicate awaits the role model. Published content, when read for delivery, is exposed as a read-only projection (the delivery/personalization surface itself is out of scope, §13.1 / Content Spec §21.3).

### 12.4 Secrets

`DATABASE_URL` and Supabase keys via environment (existing `src/lib/env.ts`, `drizzle.config.ts`). The LLM provider credentials for the AI pipeline are environment secrets, never in code or content. Service-role DB access (RLS bypass) is confined to migrations/seed/cron exactly as today (`src/db/client.ts`), never used for user-driven authoring writes.

---

## 13. Performance

All numeric thresholds referenced here are configuration, because the frozen documents defer them (Validation §15 FV-1; Content Spec §19.5; AI Contract §22.3). The architecture provides the mechanisms; values are Governance/ops-set (§13.6).

### 13.1 Caching

- **Concept Registry read-through cache** (§2.2): canonical name/definition/lifecycle status keyed by `concept_id`, invalidated by lifecycle fan-out (§19.6). Justified by Glossary §4.3/§10.1.2 (resolution reads Registry, must be O(1)).
- **Glossary lexical index**: O(1) `(surface_term, scope, subject) → concept_id` lookup (Glossary §10.1.2), backed by the composite unique index (§14).
- **Projection cache** for `prerequisite` views computed from `requires` edges (Block Types §5.15) — cache is derived, never a stored block.
- Read cache for published content (published versions are immutable, so cache invalidation is version-keyed and safe). This concerns serving already-published content only; personalization, ranking, and student-progress logic are **out of scope** of the frozen set (Content Spec §21.3) and are not modelled here.

### 13.2 Indexes

Chosen to serve the frozen query patterns: learning-path traversal over `requires`, Fact-Node fan-out, duplicate/consistency checks, and search.

| Index | Serves | Frozen source |
|-------|--------|---------------|
| `edge(from_id, edge_type)`, `edge(to_id, edge_type)` | learning-path + fan-out traversal | Content Spec §6.1 |
| `block_fact_ref(fact_node_id)` | Fact-Node fan-out on MAJOR change | Content Spec §6.4, §19.6 |
| `fact_node(concept_id)`, `block_concept(concept_id)` | concept-scoped lookup / consistency | Content Spec §7 |
| `block(type)`, `block(status)`, `block(subject, status)` | type/status queries, publish gating | Content Spec §8.4 |
| unique `glossary_entry(surface_term, scope, subject_context)` | O(1) term resolution | Glossary §5.1 |
| `fact_node(volatility_tier)` | revalidation scheduling | Content Spec §19.5 |
| `stale_dependency_queue(magnitude, owner)` | queue processing by SLA | Content Spec §9.5 |

### 13.3 Transactions

Bounded multi-row operations (block + versions + join rows; lifecycle op + event log; publish + `latest_published_version` pointer) run in a single transaction via the service layer (`db.transaction`, as in `src/db/rls-client.ts`), preserving invariants like "no isolated block" and "append-only lineage."

**High-fan-out is deliberately *not* one giant transaction.** A Fact Node MAJOR change at 1M+ facts may have thousands of dependents (Content Spec §6.4, §19.6). Wrapping the version bump **and** the enqueue of every dependent in one transaction would hold locks far too long and risk timeouts. Instead: the Fact Node version bump is transactional (small, atomic); the **dependent enqueue into the Stale Dependency Queue is chunked and processed asynchronously** (background worker over the `block_fact_ref(fact_node_id)` index). This does not weaken any rule — until the queue drains, dependents are marked "unverified" and cannot carry the "current/trusted" badge (Content Spec §9.5, §19.6); the frozen guarantee is met by state, not by a single lock.

### 13.4 Batching

- Fan-out enqueue is **chunked** (§13.3) rather than a single statement; high-fan-out MAJOR changes additionally require Governance Board approval and cannot be applied by a single editor (Content Spec §19.6) — enforced in `FactNodeService` before any enqueue begins.
- Validation runs report **all** independent violations in one pass (batch, Validation §11.2) while honouring dependency short-circuit (§8.3).

### 13.5 Pagination & lazy loading

- Authoring lists (blocks by status/subject, stale queue, review queue) are cursor-paginated over indexed columns.
- Pages lazy-load block bodies by resolved version; the composition (`page_block`) loads first, bodies on demand. Projection views (`prerequisite`) are computed lazily at render (Block Types §5.15).

### 13.6 Deferred numeric thresholds (frozen)

| Threshold | Owner of value | Frozen deferral |
|-----------|----------------|-----------------|
| Stale-Queue SLA (MAJOR) | Governance | Content Spec §9.5 |
| Revalidation periods per volatility tier | Governance | Content Spec §19.5 |
| Semantic near-duplicate similarity threshold | Implementation | Block Types §5.14; Validation §15 FV-1 |
| AI retry upper bound | Implementation | AI Contract §22.3 |
| RFC quorum / review SLA | Governance Board | Governance §11.3 |

These are read from a Governance-owned config table/service, never hard-coded — so changing them needs no deploy and no rule change.

---

## 14. Search

The frozen model separates **deterministic lexical** resolution from **probabilistic semantic** retrieval and forbids overlap (Glossary §9). The search architecture keeps them as distinct components.

| Lookup | Mechanism | Frozen source |
|--------|-----------|---------------|
| **Concept lookup** | Glossary O(1) `(surface_term, scope, subject) → concept_id`, then Concept Registry read | Glossary §5.1, §10.1.2 |
| **Fact lookup** | Indexed by Fact Node id and by `concept_id`; the same fact indexed **once** (`M-06`) | Content Spec §6.4; Block Types §5.7 |
| **Block lookup** | Indexed by bound concepts' **canonical names + registered aliases** and by Fact Node id; deprecated blocks not surfaced in new searches | Block Types §5.7; Content Spec §19.3 |
| **Glossary lookup** | The lexical index itself; homonymy resolved deterministically by `subject_context` (never RAG, Glossary §5.3) | Glossary §5 |

**Boundaries (frozen):**
- The Glossary performs **no** semantic similarity; that belongs to a separate retrieval component (Glossary §9.1.2).
- Semantic/vector search **may not** auto-write aliases; it may only propose candidates for Governance-recorded curation (Glossary §9.1.1, §6 A5).
- Meta-Content Plane blocks (`quiz`, `question_type`) are excluded from student-knowledge search (Block Types §5.10).
- RAG grounding for AI (§9) traces to **Fact Node/Concept**, not to the Glossary (Glossary §9.1.3).

> **Semantic/vector retrieval** (the probabilistic layer that assembles a Grounding Set beyond exact lexical match) is referenced by the frozen set (AI Contract §3.8; Glossary §9) but its mechanism, index, and thresholds are explicitly **out of scope** of the frozen documents (Content Spec §1.4; AI Contract §3.8.3 OQ-6; Validation §15 FV-4). It is therefore an implementation choice, not a blocker: the architecture only requires that whatever retrieval is built preserves the **traceability invariant** — every output fact traces to an original canonical Fact Node, never laundered through an intermediate summary (AI Contract §3.8.1).

---

## 15. Folder Structure (production)

```
src/
  app/
    (knowledge-engine)/
      authoring/                block & fact authoring UI
      review/                   review queue + review screens
      concepts/                 concept registry + lifecycle ops UI
      governance/               RFC/ADR/exception/audit UI
  actions/
    knowledge-engine/
      blocks.ts   blocks.schema.ts
      facts.ts    facts.schema.ts
      concepts.ts concepts.schema.ts
      pages.ts    pages.schema.ts
      edges.ts    edges.schema.ts
      review.ts   review.schema.ts
      governance.ts governance.schema.ts
      validation.ts
  services/
    knowledge-engine/
      fact-node.service.ts
      concept.service.ts  concept-lifecycle.service.ts
      block.service.ts
      page.service.ts
      graph.service.ts
      validation.service.ts
      review.service.ts
      governance.service.ts
      lifecycle.service.ts
      ai/  grounding.ts transformer.ts derivation.ts preValidation.ts signals.ts outputContract.ts
  domain/
    knowledge-engine/
      validation/  levels/  rules/  registry.ts  engine.ts  report.ts
      atomicity.ts          (Content Spec §4.2 test A1–A5)
      density.ts            (Content Spec §11.2)
      cognitive-load.ts     (Content Spec §11.3)
      bloom-verb.ts         (Content Spec §5.3)
      versioning.ts         (Content Spec §9.3 semver decision table)
      edges.ts              (Content Spec §3.3 taxonomy + acyclic requires)
      lifecycle-invariants.ts (Content Spec §7.5, §17.1)
  repositories/
    knowledge-engine/
      fact-node.repository.ts  concept.repository.ts  glossary.repository.ts
      block.repository.ts      edge.repository.ts     page.repository.ts
      stale-queue.repository.ts validation-result.repository.ts
      review.repository.ts     governance.repository.ts
  db/
    schema/knowledge-engine/   (§4.1)
    migrations/                (drizzle-kit output; additive for version/audit tables)
    seed/knowledge-engine/     validation-registry.seed.ts (VAL-#### mapping), block-type-registry.seed.ts
```

---

## 16. Dependency Graph

Module dependencies are acyclic and flow inward toward the pure domain layer.

```
app/(knowledge-engine)          → actions
actions/knowledge-engine        → services
services/knowledge-engine       → domain, repositories
services/knowledge-engine/ai    → domain(validation, derivation), repositories(graph), services(validation)
domain/knowledge-engine         → (nothing framework-specific)      ← leaf, pure
repositories/knowledge-engine   → db/schema (Drizzle) only
db/schema/knowledge-engine      → (nothing)                          ← leaf
```

Context-level dependencies (from §1.1) are respected in code: `services/validation` depends on the seeded registry (which mirrors Validation Rules), `services/ai` depends on validation + graph, `services/review` depends on validation, and `services/governance` is depended-upon by all mutating services for audit/exception — but Governance owns no technical rule (a governance service call never mutates a domain rule function). No cycle exists between Concept Registry, Glossary (subordinate), and Knowledge Graph.

---

## 17. Error Handling Strategy

Aligned with the frozen determinism and reporting requirements (Validation §11; Content Spec §15.5).

- **Validation failures are results, not exceptions.** A validation run returns a structured `{ kind: pass|warn|fail, violations: [{ code, level, category, locus }], notEvaluated: [...] }`. "Invalid" without codes is forbidden (Content Spec §15.5). The UI and callers act on codes.
- **AI failures are signals, not errors.** The pipeline returns one of the closed signals (§9.5); free-text errors are forbidden (AI Contract §21.1). Signals are typed and machine-readable.
- **Authorization violations** throw a typed `ForbiddenError` carrying the RACI cell that denied the action (traceable to Governance §6).
- **Referential/integrity breakage** (dangling `supports_ref`, unresolved reference, redirect cycle) surfaces as the corresponding validation code (`SUP-02`, `UNRESOLVED_REFERENCE`, `M-09`), not as a raw DB error. This is a **mechanical error-code mapping** at the persistence boundary (a DB constraint name → a known rule code), not a rule *decision*: the authoritative check still runs in the domain/validation layer on write; the DB constraint is a last-resort guard, and its translation carries no business logic. This keeps the repository free of rule content while never leaking a raw driver error to callers.
- **Source Defect** (canonical source itself wrong) is not a content error: it suspends review and opens an escalation (Review §21.2); the system never lets a reviewer edit the source.
- **Transactions** roll back on any invariant breach so partial, invalid state (e.g. block without its mandatory edge) is never persisted.
- **Idempotency & audit:** every failed mutating action still records an audit entry where a rule decision occurred (Governance §20).

---

## 18. Testing Strategy

Uses the repo's Vitest + Playwright setup. The frozen requirement of **determinism** makes the domain layer exhaustively unit-testable.

### 18.1 Unit (Vitest) — domain layer

- Each validation rule function: table-driven tests from the frozen determinant (e.g. `P-04` sentence ≤35 words with the verbatim escape hatch, Editorial §3.5; `M-01` acyclic `requires`; `P-06` banned verbs).
- Atomicity test A1–A5 (Content Spec §4.2), density ≥80% (§11.2), cognitive-load thresholds (§11.3), semver decision table (§9.3), Bloom verb guard (§5.3), redirect single-hop/acyclic (§7.5/`M-09`).
- **Determinism assertion:** same input + registry version ⇒ identical result set (Validation §11.4).

### 18.2 Integration (Vitest + test DB)

- Repository + schema round-trips against a real Postgres (constraints, immutability of version/audit tables).
- Validation Engine end-to-end per lifecycle phase, including dependency-aware short-circuit producing `not-evaluated` (Validation §9.1.4).
- AI pipeline with a stubbed transformer: grounding assembly, traceability binding, signal emission, pre-validation.
- Lifecycle/fan-out: Fact MAJOR change → Stale-Queue enqueue + mandatory review escalation (§9.5, §19.6).

### 18.3 E2E (Playwright)

- Authoring → validation → review → publish happy path, asserting no state skipping (§17.1).
- Four-eyes enforcement (author cannot approve own content).
- AI failure signal blocked at review entry gate (`EN-7`, Review §8.2).
- Duplicate Prevention Check blocks a second creation of the same fact (`M-10`).

### 18.4 Verification of this architecture

A dedicated consistency test suite asserts the **cross-document mapping** (§20) stays intact: every seeded `VAL-####` maps to a real source code; every schema table cites a frozen source in its module doc-comment; no rule content is duplicated from a source document into code (rules load from the seeded registry).

---

## 19. Deployment Considerations

- **Runtime:** Next.js 15 on the existing hosting; Server Actions and route handlers run server-side only (Drizzle is server-only, per `src/db/client.ts`).
- **Database:** Supabase Postgres; migrations via `drizzle-kit` + `src/db/migrate.ts`. Version/audit tables migrate **additively** (§4.2) to preserve immutability (Content Spec §19.2).
- **Registry seeding as a release step:** the `validation_rule` mapping and ratified block/edge type lists are seeded/updated as part of release, versioned, and stamped onto validation results (Validation §16.2, §16.3). A registry change follows **Independent vs Coordinated Release** determined by fan-out (Governance §17.1).
- **AI provider:** LLM access is an external service behind `services/knowledge-engine/ai`; credentials via env; the provider is swappable because the contract is constraint-level, not lexical (AI Contract §1.6).
- **Config not deploy:** deferred thresholds (§13.6) live in a Governance-owned config store so Governance can change SLAs, retry limits, and similarity thresholds without a deploy.
- **Auditability:** append-only `audit_log`, `review_record`, and immutable versions must be backed up with point-in-time recovery to honour the 10-year audit requirement (Governance §20; Review §24.1.3).
- **Cron/service-role** writes (e.g. revalidation scheduling from volatility tiers, §19.5) use the existing service-role client (`src/db/client.ts`) and set owner explicitly, never relying on `auth.uid()` (repo convention, RT2-07).

---

## 20. Cross-Document Mapping

Every section maps to the frozen document(s) it implements. This table is the audit surface: if a section cannot cite a frozen source, it is a violation of the mandate.

| § | Section | Implements (frozen source) |
|---|---------|----------------------------|
| 1 | Overall Technical Architecture | Content Spec §1–§3; Validation §10.1; Glossary §3; Governance §"Six SoT" |
| 2 | Domain Mapping | Content Spec §3–§10; Block Types §3, §5; Glossary §4 |
| 3 | Database Architecture | Content Spec §4.5, §7–§10, §9, §17.1, §19, §21.4 (persistence of); Block Types §3, §5; Editorial §3.4, §4.1 (registers) |
| 4 | Drizzle ORM Mapping | Content Spec §9.3, §19.2 (immutability); Validation §7.0, §16.2; Block Types §12 |
| 5 | Repository Layer | Content Spec §3.1 layering; Glossary §9 (no semantic in lexical) |
| 6 | Service Layer | Content Spec §9.5, §17.6, §19.6; §7.5; Block Types §5.11–§5.14; AI Contract §3 |
| 7 | Server Actions / API | Content Spec §17.1; AI Contract §26; Validation §11; Governance §7 |
| 8 | Validation Engine | Validation Rules (whole): §3, §4, §5, §6, §9, §11, §12; Editorial §3.4, §4.1, §4.2 (L7 registers) |
| 9 | AI Pipeline | AI Authoring Contract (whole); Content Spec §14 |
| 10 | Review Pipeline | Review Workflow (whole); Content Spec §17 |
| 11 | Governance Integration | Governance (whole); Content Spec §18; Validation §12 |
| 12 | Security | Governance §4, §6; Content Spec §18.3, §18.5; §17.3 |
| 13 | Performance | Content Spec §6.1, §6.4, §9.5, §19.5, §19.6; Block Types §5.15; Validation §11.2, §15 |
| 14 | Search | Glossary §5, §9, §10; Block Types §5.7, §5.10; Content Spec §6.4, §19.3; AI Contract §3.8 |
| 15 | Folder Structure | Content Spec §1.4 (impl. separation); repo conventions |
| 16 | Dependency Graph | Validation §10.1; Glossary §3; Content Spec §3.1 |
| 17 | Error Handling | Validation §11; Content Spec §15.5; AI Contract §21; Review §21.2 |
| 18 | Testing | Validation §11.4 (determinism); Content Spec §4.2, §11; Review §8 |
| 19 | Deployment | Content Spec §19.2; Validation §16; Governance §17; repo conventions |
| 20 | Cross-Document Mapping | this table |

---

## Implementation-Blocked & Deferred Register

Per the mandate, missing implementation detail is not invented. Two classes are distinguished.

### A. IMPLEMENTATION BLOCKED (frozen set lacks required detail)

| # | Blocked item | Why blocked | Which frozen document lacks it |
|---|--------------|-------------|--------------------------------|
| B-1 | **Role-to-identity binding / role store** | Authorization (§12.2) and role-based RLS (§12.3) cannot be concretely built. Roles and RACI authority exist, but how an authenticated user acquires/holds a role, and any per-entity permission beyond RACI, is undefined. | **Governance.md** defines the role set (§4) and RACI (§6) but not the assignment mechanism or identity binding. (Content Spec §18.5 defines ownership fallback, not identity binding.) |
| B-2 | **Fact Node "canonical source" record structure** | `fact_node.canonical_source_ref` must point at *something*; the schema needs the shape of a canonical source. The frozen set requires every Fact Node to reference a canonical source and defines a `reference` block's citation fields (name+authority+date, `REF-01`), but does not state whether a Fact Node's canonical source **is** a `reference` block, an external citation record, or another structure. | **Content Specification** (§4.4, §4.5) requires "reference to a canonical source" without defining the source entity; **Block Types §6.7** defines the `reference` block but not its identity relationship to a Fact Node's source. This ambiguity must be resolved (in Content Spec) before the source persistence is fixed. |

Both blocked items concern **binding/identity substrate**, not business rules. They do not block the graph, validation, AI, review, or governance-record architecture, which are fully specified. They must be resolved in the cited frozen documents (via the RFC process, Governance §11) before the dependent slice is implemented.

### B. Deferred by the frozen documents themselves (implementation may choose; not blocked)

| Deferred item | Frozen deferral |
|---------------|-----------------|
| Serialization/format of validation results & AI output | Content Spec §1.4; AI Contract §26.1 |
| Exact numeric thresholds (SLA, retry, similarity, revalidation) | Validation §15 FV-1; AI Contract §22.3; Content Spec §19.5 |
| Semantic/vector retrieval mechanism & indexes | AI Contract §3.8.3 (OQ-6); Validation §15 FV-4; Content Spec §1.4 |
| Duplicate-similarity engine internals (only the gate is normative) | Content Spec §17.6; Block Types §5.14 |
| Physical representation of `supports_ref` (field vs edge table) | Block Types §5.13 (integrity + cascade mandatory; representation free) |
| RFC quorum / Board meeting cadence | Governance §11.3 |

These are explicitly left to implementation by the frozen set and are realised as configuration or engineering choices without adding any rule.

---

## Self-Review — Architectural Audit

Performed against the frozen set before delivery.

| Check | Result | Evidence |
|-------|--------|----------|
| ✓ Every decision comes from an existing document | **Pass** | §20 cross-document mapping; every table/section cites a frozen source |
| ✓ No new business rule | **Pass** | No rule invented; validation loads rule *content* from the registry seeded from Validation Rules; domain functions transcribe existing determinants |
| ✓ No new workflow | **Pass** | Review state machine = Content Spec §17.1 / Review §4; RFC flow = Governance §11 |
| ✓ No new validation rule | **Pass** | Engine (§8) runs/positions only; "Zero New Rules" preserved (Validation §17.4.0) |
| ✓ No new AI behaviour | **Pass** | Pipeline (§9) mirrors AI Contract stages, guardrails, signals verbatim |
| ✓ No new governance rule / permission | **Pass** | Authorization = RACI (Governance §6); non-overridable set read from SSoT, not duplicated |
| ✓ No new block type / concept / lifecycle state | **Pass** | Block types from Block Types §3; states = Content Spec §17.1 enum; edges = §3.3 |
| ✓ No authority-boundary violation | **Pass** | Governance owns no technical rule; Glossary subordinate to Concept Registry; validation owns no rule content |
| ✓ No duplicated source of truth | **Pass** | Rule content in registry (not code); term meaning only in Registry (Glossary holds names); precedence not duplicated (obeys §1.6) |
| ✓ No hidden assumptions | **Pass** | Gaps surfaced as IMPLEMENTATION BLOCKED (B-1, B-2), not silently filled |
| ✓ No implementation contradicts frozen architecture | **Pass** | Fact→Block→Page direction, immutability, PINNED refs, no-isolated-block, four-eyes, human review of AI — all enforced structurally |

**Two open items (B-1 role binding, B-2 canonical-source structure)** are flagged as IMPLEMENTATION BLOCKED rather than guessed, in compliance with the non-negotiable rules. They require resolution in the cited frozen documents before the dependent implementation slices proceed; all other slices (schema, graph, validation engine, AI pipeline, review pipeline, governance records) are fully specified by the frozen set and ready to build.

---

## Red Team Review — Round 2 (Independent Re-Audit of This Document)

A second, adversarial pass over this document, as an independent Principal Software Architect, looking for hidden assumptions, invented architecture, authority/SSoT/DRY violations, missing mappings, implementation leaks, DB mistakes, runtime bottlenecks, transaction issues, scalability risks, and AI/governance inconsistencies. Each finding was then independently re-evaluated; **only ACCEPT and PARTIAL findings were applied** to this document. No business rule was invented and no frozen document was modified. Findings applied are marked ✅ and are already reflected in §§1–20 above.

### Decision table

| # | Category | Finding (short) | Decision |
|---|----------|-----------------|----------|
| R2-01 | SSoT / architecture | `scope` placed on `fact_node`/`concept` (locale-neutral entities) | **ACCEPT** ✅ |
| R2-02 | Missing mapping | Editorial blacklist & spelling (TDK) registers not persisted | **ACCEPT** ✅ |
| R2-03 | DB / ownership modelling | `keColumns()` (Unit/Domain owner) applied to non-owned operational/governance rows | **ACCEPT** ✅ |
| R2-04 | Transaction / scalability | High-fan-out MAJOR change enqueued in one transaction | **PARTIAL** ✅ |
| R2-05 | Runtime bottleneck | `M-01`/`M-09` acyclicity implied full-graph scan on write | **PARTIAL** ✅ |
| R2-06 | Internal inconsistency | §2.4 promised per-type detail tables; §3.3 stored only `body` | **PARTIAL** ✅ |
| R2-07 | Missing mapping | No quiz→assessment composition (Control Plane) | **PARTIAL** ✅ |
| R2-08 | SSoT | `current_version` denormalization could become a 2nd source of truth | **PARTIAL** ✅ |
| R2-09 | Boundary blur | Repository translating DB errors to rule codes looked like rule logic | **PARTIAL** ✅ |
| R2-10 | Hidden assumption | Student-delivery/read path assumed (personalization is out of scope) | **PARTIAL** ✅ |
| R2-11 | Implementation leak | TypeScript/SQL snippets in the document | **REJECT** |
| R2-12 | Over-engineering | `ke_subject` should be text+check, not `pgEnum` | **REJECT** |
| R2-13 | AI inconsistency | §9.2 shows L1–L8, not L1–L9 | **REJECT** |

### Findings (Problem / Impact / Recommendation / Decision + re-evaluation)

**R2-01 — `scope` on locale-neutral entities.**
- *Problem:* `keColumns()` added `scope` to every table, including `fact_node` and `concept`, and the `concept` uniqueness used `scope`.
- *Impact:* Contradicts the frozen extension-point model — Content Spec §21.4 and Glossary §7.1.2 make Fact Nodes and Concepts **locale-neutral**; only Block presentation localizes. A `scope` column on a Fact Node would let the same canonical fact fork per locale, breaking SSoT.
- *Recommendation:* Remove `scope` from `fact_node`/`concept`; place it only on `block`, `glossary_entry`, `page`.
- *Decision:* **ACCEPT.** *Re-evaluation:* Directly traceable to §21.4; correcting it strengthens SSoT and invents nothing. Applied in §3.1, §3.3.

**R2-02 — Editorial registers missing.**
- *Problem:* Editorial §3.4 (blacklist) and §4.1 (pinned spelling authority) define Governance-owned versioned registers, but the schema modelled none; the L7 editorial layer had no data source.
- *Impact:* Missing mapping — the deterministic editorial checks (`EG·BLACKLIST`, `EG·SPELLING`) could not be implemented without inventing where their word/spelling lists live, risking hard-coding (a DRY/SSoT violation).
- *Recommendation:* Add `editorial_blacklist` and `spelling_authority` register tables (same pattern as the validation register); wire L7 to read them.
- *Decision:* **ACCEPT.** *Re-evaluation:* The frozen docs explicitly call these versioned Governance registers; persisting them is transcription, not invention. Applied in §3.3, §4.1, §8.2, §20.

**R2-03 — Ownership columns over-applied.**
- *Problem:* "Every KE row carries Unit/Domain owner columns" — but `audit_log`, `validation_rule`, `rfc`, etc. are not owned content.
- *Impact:* Misrepresents the frozen ownership model (Content Spec §18.2 is about content assets); an "owner" on an audit row is meaningless and could confuse the ownerless-count health metric (§19.7).
- *Recommendation:* Restrict owner columns to owned content aggregates; give operational/governance records `actor`/`approver` columns instead.
- *Decision:* **ACCEPT.** *Re-evaluation:* Aligns the schema with the frozen ownership scope; no rule changed. Applied in §3.1.

**R2-04 — High-fan-out single transaction.**
- *Problem:* §13.3 wrapped "fact MAJOR change + Stale-Queue enqueue" in one transaction; §13.4 called enqueue "batched."
- *Impact:* At 1M+ facts a MAJOR change can touch thousands of dependents; one transaction holds locks too long → timeouts, contention, blocked authoring.
- *Recommendation:* Keep only the version bump transactional; chunk and process dependent enqueue asynchronously; dependents remain "unverified" until drained (the frozen guarantee is by state, not by lock).
- *Decision:* **PARTIAL.** *Re-evaluation:* Accept the decoupling (it removes a real bottleneck and still satisfies §9.5/§19.6 by state); reject any change to *what* the queue guarantees (that is frozen). Applied in §13.3, §13.4.

**R2-05 — Acyclicity scan cost.**
- *Problem:* "validated in the domain layer on write" without saying how; implied a full-graph scan for `M-01`/`M-09`.
- *Impact:* A full scan per edge insert is O(V+E) on a 100k+ node graph → unacceptable write latency.
- *Recommendation:* Incremental check — the graph is already acyclic, so only a bounded back-path search from the new edge's endpoints is needed.
- *Decision:* **PARTIAL.** *Re-evaluation:* This is an implementation-efficiency clarification of an existing rule (`M-01`/`M-09`), not a rule change. Applied in §3.4, §13.2.

**R2-06 — Type-detail table inconsistency.**
- *Problem:* §2.4 said "plus type-detail rows per family"; §3.3 stored only a `body` column — contradiction, and the frozen docs forbid mandating field structure (§1.4).
- *Impact:* Internal inconsistency and a latent implementation leak (prescribing JSON/field shape the frozen docs deliberately leave open).
- *Recommendation:* State that type-specific required fields live inside the versioned `body`; their validation is behavioural (Block Types §6–§10), not schema-shaped; no per-type table prescribed.
- *Decision:* **PARTIAL.** *Re-evaluation:* Removing the prescription respects §1.4; keeping behavioural validation respects Block Types. Applied in §2.4, §3.3.

**R2-07 — Missing quiz composition.**
- *Problem:* Meta-Content/Control-Plane `quiz` composes published `assessment` blocks (QIZ-01), but no composition table existed.
- *Impact:* Missing mapping — quiz composition could not be persisted, and the `contradicts` exclusion (QIZ-03) had nowhere to live.
- *Recommendation:* Add `quiz_assessment` composition table (analogous to `page_block`).
- *Decision:* **PARTIAL.** *Re-evaluation:* This is transcription of an existing Control-Plane relationship, not a new rule; added minimally. Applied in §3.3.

**R2-08 — `current_version` denormalization.**
- *Problem:* `current_version` on `fact_node`/`block` duplicates state derivable from version rows → potential second source of truth.
- *Impact:* If it can drift, it violates SSoT.
- *Recommendation:* Rename to `latest_published_version`, state explicitly it is a transactionally-maintained derived pointer (written only in the publish transaction), truth remains the version rows.
- *Decision:* **PARTIAL.** *Re-evaluation:* A guarded denormalization for read performance is legitimate and common; documenting the guarantee removes the SSoT risk. Applied in §3.3, §3.4.

**R2-09 — Repository/rule-code boundary blur.**
- *Problem:* "the repository translates constraint violations into rule codes" read as putting rule logic in the repository.
- *Impact:* Apparent layering violation (repositories must hold no business rule).
- *Recommendation:* Clarify it is a mechanical error-code mapping (DB constraint name → known code), with the authoritative check still in the domain/validation layer; the DB constraint is a last-resort guard.
- *Decision:* **PARTIAL.** *Re-evaluation:* Clarification only; no behaviour change, boundary preserved. Applied in §17.

**R2-10 — Student-delivery assumption.**
- *Problem:* §12.3/§13.1 referenced serving published content to students.
- *Impact:* Personalization/ranking/progress are explicitly out of scope (Content Spec §21.3); an unqualified delivery path is a hidden scope assumption.
- *Recommendation:* Keep the immutable-published read projection, but explicitly mark personalization/delivery surface out of scope.
- *Decision:* **PARTIAL.** *Re-evaluation:* Narrowing to "read-only projection of published content, delivery surface out of scope" removes the assumption without dropping the legitimate read path. Applied in §12.3, §13.1.

**R2-11 — Code snippets = implementation leak? → REJECT.** *Re-evaluation:* The frozen documents forbid code **inside the frozen documents** and mandate that implementation live in a **separate** document (Content Spec §1.4, §21.1). This *is* that separate document; illustrative Drizzle/SQL is appropriate and is what the task requested. No change.

**R2-12 — `ke_subject` should be text+check, not enum? → REJECT.** *Re-evaluation:* The five subjects are a **fixed** frozen set (Content Spec §7.3, §10.2), not a Governance-extensible registry like block/edge types. `pgEnum` correctly encodes a closed, stable set and matches the repo's `enums.ts` policy for fixed state/category sets. Block type and edge type remain text+check precisely because they *are* extensible. No change.

**R2-13 — AI pipeline shows L1–L8 not L1–L9? → REJECT.** *Re-evaluation:* §9.2's "SYSTEM VALIDATION (L1–L8)" is the **pre-publish** (review-phase) run; per Validation §5 the Review phase runs L1–L7 + L8 (AI), and L9 Governance is added at the **Publish** phase (§8.7). The diagram ends at human review, before publish, so L1–L8 is correct and consistent. No change.

### Round-2 consistency re-check (after applying ACCEPT/PARTIAL)

- **SSoT strengthened:** locale-neutrality restored (R2-01); denormalized pointer documented as derived (R2-08); editorial lists live in Governance registers, not code (R2-02).
- **No new rule / no frozen edit:** every applied change is transcription, correction, or efficiency clarification of an existing frozen rule; the frozen documents were not touched.
- **Authority boundaries intact:** Governance still owns no technical rule; Glossary still subordinate to Concept Registry; validation still owns no rule content.
- **Blocked items unchanged:** B-1 (role binding) and B-2 (canonical-source structure) remain IMPLEMENTATION BLOCKED — Round 2 found no basis to resolve them without modifying frozen documents.

---

*Knowledge Engine Technical Architecture — derived from the frozen Knowledge Engine documentation. Non-authoritative; the frozen documents prevail in any conflict (Content Specification §1.6).*

