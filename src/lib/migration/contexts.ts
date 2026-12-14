/**
 * @fileoverview The migration context registry.
 *
 * Wave 0 / W0-C1. A small, explicit, inspectable list of the bounded contexts
 * that have BOTH a current (legacy) authoritative owner in this repo today AND
 * a Phase 14 target owner they will migrate to in a later wave.
 *
 * This is NOT a service catalogue and it introduces NO runtime. `targetOwner`
 * is a conceptual label taken verbatim from the CLOSED architecture
 * (PLATFORM_ARCHITECTURE Phase 13/14). `targetProvisioned` is `false` for every
 * entry in Wave 0 — flipping it is a deliberate later-wave change, gated by the
 * M8 state machine and the M34/M35 cutover gates.
 *
 * Wave 6 / W6-O note (WAVE6_EXECUTION_BRIEF C13, D-W6-10): `DEV_READY(5)` and
 * the Wave 6 serving-readiness gate are LOCAL qualifications only and flip no
 * entry here — every `targetProvisioned` stays `false`, and no context is
 * `TARGET_AUTHORITY`. `content-delivery` is deliberately NOT registered: its
 * target runtime (Node, `content-api`) is already the runtime that serves, so
 * there is no routed authority to flip. The `knowledge-engine` legacy owner
 * label `core:knowledge_engine` names the Core Knowledge Engine tables, which
 * live in Core schema `public` (the Spring mirror is schema `knowledge_engine`).
 *
 * Wave 7 / W7-O note (WAVE7_EXECUTION_BRIEF C16, D-W7-17): `DEV_READY(7)` is a
 * local qualification only and flips no entry here — `learning.targetProvisioned`
 * stays `false` and every context stays `LEGACY_AUTHORITY`.
 *
 * Wave 8 / W8-O note (WAVE8_EXECUTION_BRIEF §5 W8-O, WAVE8_CLOSURE.md): `DEV_READY(8)` is a
 * local qualification only and flips no entry here — `planner.targetProvisioned`
 * stays `false` and `planner` remains `LEGACY_AUTHORITY` on `planner-api`.
 *
 * Wave 9 / W9-O note (WAVE9_EXECUTION_BRIEF §5 W9-O, WAVE9_CLOSURE.md): `DEV_READY(9)` is a
 * local qualification only and flips no entry here — `assessment.targetProvisioned`
 * stays `false` and `assessment` remains `LEGACY_AUTHORITY` on `exams-api`.
 *
 * Wave 11 / W11-O note (WAVE11_EXECUTION_BRIEF §4 W11-O): `DEV_READY(11)` is a
 * local qualification only and flips no entry here — all six Wave 11 Node
 * contexts (`content-delivery`, `social`, `notifications`, `game-core`,
 * `preferences`, `external-integrations`) stay on Node (`LEGACY_AUTHORITY`, no
 * routed authority flip), and every `targetProvisioned` stays `false`.
 */

export interface MigrationContext {
  /** Stable, URL-safe key. */
  key: string;
  /** Display label. */
  label: string;
  /** The current authoritative owner that exists in the repo today. */
  legacyOwner: string;
  /** The Phase 14 target owner — conceptual until a later wave provisions it. */
  targetOwner: string;
  /**
   * Whether a real, safe-to-route target implementation exists.
   *
   * WAVE 0 INVARIANT: every context is `false`. The routing control plane
   * refuses to resolve `authority: "target"` while this is `false`, so a
   * misconfiguration cannot move authoritative traffic to a service that does
   * not exist.
   */
  targetProvisioned: boolean;
  /** The roadmap wave that owns this context's migration (for operator context). */
  wave: string;
}

export const MIGRATION_CONTEXTS = {
  "account-lifecycle": {
    key: "account-lifecycle",
    label: "Account Lifecycle",
    legacyOwner: "core:profiles (Next.js)",
    targetOwner: "spring:account-lifecycle",
    targetProvisioned: false,
    wave: "W2",
  },
  "knowledge-engine": {
    key: "knowledge-engine",
    label: "Knowledge Engine / Authoring",
    legacyOwner: "core:knowledge_engine (Next.js)",
    targetOwner: "spring:knowledge-engine",
    targetProvisioned: false,
    wave: "W5",
  },
  learning: {
    key: "learning",
    label: "Learning (Progress / Mastery / Spaced Repetition)",
    legacyOwner: "node:progress-api",
    targetOwner: "spring:learning",
    targetProvisioned: false,
    wave: "W7",
  },
  planner: {
    key: "planner",
    label: "Planner",
    legacyOwner: "node:planner-api",
    targetOwner: "spring:planner",
    targetProvisioned: false,
    wave: "W8",
  },
  assessment: {
    key: "assessment",
    label: "Assessment / Exams",
    legacyOwner: "node:exams-api",
    targetOwner: "spring:assessment",
    targetProvisioned: false,
    wave: "W9",
  },
} as const satisfies Record<string, MigrationContext>;

export type MigrationContextKey = keyof typeof MIGRATION_CONTEXTS;

/** All registered context keys. */
export const MIGRATION_CONTEXT_KEYS = Object.keys(MIGRATION_CONTEXTS) as MigrationContextKey[];

/** Returns the context definition, or null when the key is not registered. */
export function getMigrationContext(key: string): MigrationContext | null {
  return (MIGRATION_CONTEXTS as Record<string, MigrationContext>)[key] ?? null;
}

export function isKnownMigrationContext(key: unknown): key is MigrationContextKey {
  return typeof key === "string" && key in MIGRATION_CONTEXTS;
}
