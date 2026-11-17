/**
 * W6-M — the DELIVERY_READY rule v1 (WAVE6_EXECUTION_BRIEF §2 T5; D-W6-7: DELIVERY_READY = a READY manifest entry).
 * Pure: decides, for every materialized version of the next generation (carried-forward entries and new ones alike),
 * whether its manifest entry is READY or HELD.
 *
 * A version is READY iff
 *   1. the owner delivered verified bytes (an owner answer NOT_DELIVERABLE is a HELD entry without bytes — never served,
 *      never an incident);
 *   2. its per-artifact `publishSequence` has no gap: every sequence 1..n−1 of the same artifact is present in the
 *      generation (any status). Transitive: a version behind a gap is HELD even when its direct predecessor is present
 *      (that predecessor is itself held for the gap). A gap is HELD, not skipped, and released once the missing version
 *      arrives;
 *   3. (KE page) closure: every `resolvedBlocks[*].contentVersionId` is itself a READY entry of the same generation — a
 *      page whose block has not arrived (or is held) is HELD until it is.
 * Leak / hash failures never reach this rule: they are incidents in `verify.ts`.
 *
 * Held reasons are machine-readable so a later run can re-evaluate them without the bytes:
 *   `<CODE> artifact=<artifactId> publishSequence=<n>[: <detail>]`, CODE ∈ {@link HELD_REASON_CODES}, ≤ 500 characters.
 */

export const HELD_REASON_CODES = ["NOT_DELIVERABLE", "SEQUENCE_GAP", "PAGE_BLOCK_NOT_READY"] as const;
export type HeldReasonCode = (typeof HELD_REASON_CODES)[number];

export const HELD_REASON_MAX_LENGTH = 500;

export type MaterializedArtifactKind = "ke_content_version" | "learner_question";

export interface DeliveryCandidate {
  readonly artifactKind: MaterializedArtifactKind;
  /** ContentVersion / QuestionVersion id (= the entry's `logicalKey` and `sourceVersionId`). */
  readonly versionId: string;
  /** KE artifact id / QB question id (the publish-sequence key). */
  readonly artifactId: string;
  readonly publishSequence: number;
  /** The event payload `contentHash` (= the entry's `sourceContentHash`). */
  readonly contentHash: string;
  /** The verified artifact key, or null when the owner answered NOT_DELIVERABLE. */
  readonly artifactKey: string | null;
  /** The owner's NOT_DELIVERABLE reason (set iff `artifactKey` is null). */
  readonly notDeliverableReason: string | null;
  /** KE page closure set (block ContentVersion ids); `[]` for every other version. */
  readonly requiredContentVersionIds: readonly string[];
}

export interface DeliveryDecision {
  readonly candidate: DeliveryCandidate;
  readonly status: "READY" | "HELD";
  readonly heldReason: string | null;
}

export function formatHeldReason(code: HeldReasonCode, artifactId: string, publishSequence: number, detail?: string): string {
  const head = `${code} artifact=${artifactId} publishSequence=${publishSequence}`;
  const full = detail ? `${head}: ${detail.replace(/[^\x20-\x7e]/g, "?")}` : head;
  return full.length > HELD_REASON_MAX_LENGTH ? `${full.slice(0, HELD_REASON_MAX_LENGTH - 3)}...` : full;
}

const HELD_REASON_RE = /^(NOT_DELIVERABLE|SEQUENCE_GAP|PAGE_BLOCK_NOT_READY) artifact=([0-9a-f-]{36}) publishSequence=([1-9][0-9]*)(?::|$)/;

/** Parses a held reason written by {@link formatHeldReason}; null for any other text. */
export function parseHeldReason(reason: string | null): { code: HeldReasonCode; artifactId: string; publishSequence: number } | null {
  if (reason === null) return null;
  const m = HELD_REASON_RE.exec(reason);
  if (!m) return null;
  return { code: m[1] as HeldReasonCode, artifactId: m[2]!, publishSequence: Number(m[3]) };
}

/** Decides READY / HELD for every candidate (input order preserved). Candidates must be unique per (kind, versionId). */
export function decideDeliveryReady(candidates: readonly DeliveryCandidate[]): DeliveryDecision[] {
  // per (kind, artifact): the present sequences; version n is gap-free iff 1..n−1 are ALL present (transitive — a
  // version behind a gap stays HELD even when its direct predecessor is present, because that predecessor is itself held)
  const sequencesByArtifact = new Map<string, Set<number>>();
  for (const c of candidates) {
    const artifactKey = `${c.artifactKind}\u0000${c.artifactId}`;
    let seqs = sequencesByArtifact.get(artifactKey);
    if (!seqs) sequencesByArtifact.set(artifactKey, (seqs = new Set<number>()));
    seqs.add(c.publishSequence);
  }
  const firstMissingBefore = (c: DeliveryCandidate): number | null => {
    const seqs = sequencesByArtifact.get(`${c.artifactKind}\u0000${c.artifactId}`)!;
    for (let n = 1; n < c.publishSequence; n++) if (!seqs.has(n)) return n;
    return null;
  };
  const seen = new Set<string>();
  for (const c of candidates) {
    const key = `${c.artifactKind}\u0000${c.versionId}`;
    if (seen.has(key)) throw new Error(`duplicate delivery candidate ${c.artifactKind}/${c.versionId}`);
    seen.add(key);
  }

  const held = new Map<string, string>();
  const eligible: DeliveryCandidate[] = [];
  for (const c of candidates) {
    const key = `${c.artifactKind}\u0000${c.versionId}`;
    if (c.artifactKey === null) {
      held.set(key, formatHeldReason("NOT_DELIVERABLE", c.artifactId, c.publishSequence, c.notDeliverableReason ?? undefined));
      continue;
    }
    const missingSequence = firstMissingBefore(c);
    if (missingSequence !== null) {
      held.set(key, formatHeldReason("SEQUENCE_GAP", c.artifactId, c.publishSequence, `sequence ${missingSequence} not delivered`));
      continue;
    }
    eligible.push(c);
  }

  // closure fixpoint: READY = eligible versions whose required ContentVersions are all READY
  const ready = new Set<string>(); // key: kind + "|" + versionId
  const keKey = (id: string) => `ke_content_version|${id}`;
  const own = (c: DeliveryCandidate) => `${c.artifactKind}|${c.versionId}`;
  let changed = true;
  while (changed) {
    changed = false;
    for (const c of eligible) {
      if (ready.has(own(c))) continue;
      if (c.requiredContentVersionIds.every((id) => ready.has(keKey(id)))) {
        ready.add(own(c));
        changed = true;
      }
    }
  }
  for (const c of eligible) {
    if (ready.has(own(c))) continue;
    const missing = c.requiredContentVersionIds.filter((id) => !ready.has(keKey(id)));
    held.set(
      `${c.artifactKind}\u0000${c.versionId}`,
      formatHeldReason("PAGE_BLOCK_NOT_READY", c.artifactId, c.publishSequence, `block versions not ready: ${missing.join(",")}`),
    );
  }

  return candidates.map((candidate) => {
    const heldReason = held.get(`${candidate.artifactKind}\u0000${candidate.versionId}`) ?? null;
    return { candidate, status: heldReason === null ? "READY" : "HELD", heldReason };
  });
}
