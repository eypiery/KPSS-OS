/**
 * @fileoverview W10-D — the refusal rules and document extraction for one published generation (WAVE10 §4 W10-D,
 * D-W10-9, §AI12 / §AI17).
 *
 * A generation is REFUSED (an incident; the served index N is kept) when:
 *   - its manifest lists a server-only kind (`learner_question`, `secure_game_pool`), an unknown kind, or any entry whose
 *     `visibility` is not `"public"` — checked over the WHOLE manifest before a single artifact is fetched;
 *   - the manifest is not the public projection shape (a non-READY entry, a READY entry without a sha256 key, …);
 *   - a fetched artifact's `sha256(JCS(body))` differs from the `artifactKey` it was fetched by;
 *   - a fetched artifact carries an answer-key member (`correct_answer`, `answerKey`, an option `isCorrect`, or any other
 *     member of the accepted learner key ban `findForbiddenLearnerKeys`) or the synthetic leak-canary marker;
 *   - a fetched artifact does not have the shape of its kind (or names another logical key).
 *
 * Pure: no I/O. Errors name the rule and the generation / artifact key, never content.
 */

import { createHash } from "node:crypto";
import { DELIVERY_SECURE_ARTIFACT_KINDS, findForbiddenLearnerKeys, keCanonicalJson } from "@kpss/contracts";

import type { RetrievalDocumentInput } from "./lexical-index.js";

/** The kinds that may be indexed (public by contract, D-W6-13). */
export const RETRIEVAL_PUBLIC_KINDS = ["catalog", "topic", "ke_content_version"] as const;
export type RetrievalPublicKind = (typeof RETRIEVAL_PUBLIC_KINDS)[number];

/** The server-only kinds that are never indexed (the contract constant plus the literal names, belt and braces). */
export const RETRIEVAL_REFUSED_KINDS: ReadonlySet<string> = new Set<string>([
  ...DELIVERY_SECURE_ARTIFACT_KINDS,
  "learner_question",
  "secure_game_pool",
]);

const LEAK_CANARY = /LEAK-CANARY/i;
const SHA256_HEX = /^[0-9a-f]{64}$/;
const GENERATION_ID = /^g\d+-[0-9a-f]{12}$/;
const UUID_LIKE = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;
const VERSION_LIKE = /^\d+\.\d+\.\d+$/;
/** Member names of a content-version body that hold identifiers or bookkeeping, never learner text. */
const NON_TEXT_MEMBERS = new Set(["kind", "type", "artifactId", "conceptId", "volatilityTier", "version", "blockId", "blockVersion", "resolutionMode", "contentVersionId", "redirectToConceptId", "subject"]);
/** Bound on the text extracted from one content-version body. */
const MAX_CONTENT_VERSION_TEXT_CHARS = 4_000;

export type RetrievalIncidentCode =
  | "SECURE_KIND_LISTED_PUBLIC"
  | "NON_PUBLIC_VISIBILITY"
  | "UNKNOWN_KIND"
  | "MANIFEST_INVALID"
  | "ARTIFACT_HASH_MISMATCH"
  | "ANSWER_KEY_SENTINEL"
  | "ARTIFACT_INVALID";

/** A refusal of a whole generation. Carries the rule and identifiers only. */
export class GenerationRefusedError extends Error {
  constructor(
    readonly code: RetrievalIncidentCode,
    readonly generationId: string | null,
    readonly artifactKey: string | null = null,
  ) {
    super(`Published generation ${generationId ?? "(unknown)"} refused: ${code}${artifactKey ? ` (artifact ${artifactKey})` : ""}.`);
    this.name = "GenerationRefusedError";
  }
}

export interface PublicManifestEntry {
  readonly artifactKind: RetrievalPublicKind;
  readonly logicalKey: string;
  readonly artifactKey: string;
}

export interface ValidatedPublicManifest {
  readonly generationId: string;
  /** READY public entries in manifest order. */
  readonly entries: readonly PublicManifestEntry[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

const isString = (value: unknown): value is string => typeof value === "string";

/**
 * Validates the body of the public manifest route (fetched by `content-delivery-client.ts`). The secure-kind / visibility rules run over every entry first, so a
 * manifest that lists a server-only kind as public is refused before any artifact is fetched.
 */
export function validatePublicManifest(body: unknown): ValidatedPublicManifest {
  if (!isRecord(body)) throw new GenerationRefusedError("MANIFEST_INVALID", null);
  const generationId = isString(body.generationId) && GENERATION_ID.test(body.generationId) ? body.generationId : null;
  if (!Array.isArray(body.entries)) throw new GenerationRefusedError("MANIFEST_INVALID", generationId);
  const raw = body.entries as unknown[];

  // 1. Server-only material listed as public: refused before anything else (and before any fetch).
  for (const entry of raw) {
    if (!isRecord(entry)) throw new GenerationRefusedError("MANIFEST_INVALID", generationId);
    if (isString(entry.artifactKind) && RETRIEVAL_REFUSED_KINDS.has(entry.artifactKind)) {
      throw new GenerationRefusedError("SECURE_KIND_LISTED_PUBLIC", generationId);
    }
    if (entry.visibility !== "public") throw new GenerationRefusedError("NON_PUBLIC_VISIBILITY", generationId);
  }
  for (const entry of raw as Record<string, unknown>[]) {
    if (!isString(entry.artifactKind) || !(RETRIEVAL_PUBLIC_KINDS as readonly string[]).includes(entry.artifactKind)) {
      throw new GenerationRefusedError("UNKNOWN_KIND", generationId);
    }
  }

  // 2. The public projection shape: READY entries with a content key only.
  if (generationId === null) throw new GenerationRefusedError("MANIFEST_INVALID", null);
  const entries: PublicManifestEntry[] = [];
  for (const entry of raw as Record<string, unknown>[]) {
    if (entry.status !== "READY") throw new GenerationRefusedError("MANIFEST_INVALID", generationId);
    if (!isString(entry.artifactKey) || !SHA256_HEX.test(entry.artifactKey)) {
      throw new GenerationRefusedError("MANIFEST_INVALID", generationId);
    }
    if (!isString(entry.logicalKey) || entry.logicalKey.length === 0) {
      throw new GenerationRefusedError("MANIFEST_INVALID", generationId);
    }
    entries.push(
      Object.freeze({
        artifactKind: entry.artifactKind as RetrievalPublicKind,
        logicalKey: entry.logicalKey,
        artifactKey: entry.artifactKey,
      }),
    );
  }
  return Object.freeze({ generationId, entries: Object.freeze(entries) });
}

/** `sha256(JCS(body))` as lowercase hex, or `null` when the body is outside the JSON data model. */
export function artifactKeyOfBody(body: unknown): string | null {
  try {
    return createHash("sha256").update(keCanonicalJson(body), "utf8").digest("hex");
  } catch {
    return null;
  }
}

function containsLeakCanary(node: unknown): boolean {
  if (isString(node)) return LEAK_CANARY.test(node);
  if (Array.isArray(node)) return node.some(containsLeakCanary);
  if (isRecord(node)) return Object.entries(node).some(([key, child]) => LEAK_CANARY.test(key) || containsLeakCanary(child));
  return false;
}

/** Throws unless `body` hashes to `artifactKey` and carries no answer-key member or leak canary. */
export function verifyArtifact(generationId: string, artifactKey: string, body: unknown): void {
  if (artifactKeyOfBody(body) !== artifactKey) {
    throw new GenerationRefusedError("ARTIFACT_HASH_MISMATCH", generationId, artifactKey);
  }
  if (findForbiddenLearnerKeys(body).length > 0 || containsLeakCanary(body)) {
    throw new GenerationRefusedError("ANSWER_KEY_SENTINEL", generationId, artifactKey);
  }
}

function collectText(node: unknown, member: string | null, out: string[], budget: { left: number }): void {
  if (budget.left <= 0) return;
  if (isString(node)) {
    if (member !== null && NON_TEXT_MEMBERS.has(member)) return;
    const value = node.trim();
    if (value.length === 0 || UUID_LIKE.test(value) || SHA256_HEX.test(value) || VERSION_LIKE.test(value)) return;
    out.push(value);
    budget.left -= value.length;
    return;
  }
  if (Array.isArray(node)) {
    for (const child of node) collectText(child, member, out, budget);
    return;
  }
  if (isRecord(node)) {
    for (const [key, child] of Object.entries(node)) {
      if (NON_TEXT_MEMBERS.has(key)) continue;
      collectText(child, key, out, budget);
    }
  }
}

function invalid(generationId: string, entry: PublicManifestEntry): never {
  throw new GenerationRefusedError("ARTIFACT_INVALID", generationId, entry.artifactKey);
}

/** The searchable documents of one verified public artifact (may be empty, e.g. a page that only composes blocks). */
export function extractDocuments(generationId: string, entry: PublicManifestEntry, body: unknown): RetrievalDocumentInput[] {
  if (!isRecord(body)) invalid(generationId, entry);
  const base = { artifactKey: entry.artifactKey, artifactKind: entry.artifactKind };

  if (entry.artifactKind === "catalog") {
    if (!Array.isArray(body.subjects)) invalid(generationId, entry);
    const documents: RetrievalDocumentInput[] = [];
    for (const subject of body.subjects as unknown[]) {
      if (!isRecord(subject) || !isString(subject.slug) || !isString(subject.label) || !Array.isArray(subject.topics)) {
        invalid(generationId, entry);
      }
      const titles: string[] = [];
      for (const topic of subject.topics as unknown[]) {
        if (!isRecord(topic) || !isString(topic.title)) invalid(generationId, entry);
        titles.push(topic.title);
      }
      documents.push({ ...base, subject: subject.slug, topic: null, text: `${subject.label}: ${titles.join(", ")}` });
    }
    return documents;
  }

  if (entry.artifactKind === "topic") {
    if (
      !isString(body.slug) ||
      body.slug !== entry.logicalKey ||
      !isString(body.title) ||
      !isString(body.subjectSlug) ||
      !Array.isArray(body.sections)
    ) {
      invalid(generationId, entry);
    }
    const documents: RetrievalDocumentInput[] = [];
    for (const section of body.sections as unknown[]) {
      if (!isRecord(section) || !isString(section.title) || !isString(section.rule)) invalid(generationId, entry);
      documents.push({
        ...base,
        subject: body.subjectSlug as string,
        topic: body.slug as string,
        text: `${body.title as string} — ${section.title}: ${section.rule}`,
      });
    }
    return documents;
  }

  // ke_content_version: the delivered body of one published content version.
  if (!isString(body.contentVersionId) || body.contentVersionId !== entry.logicalKey || !isRecord(body.deliveryBody)) {
    invalid(generationId, entry);
  }
  const deliveryBody = body.deliveryBody as Record<string, unknown>;
  const parts: string[] = [];
  collectText(deliveryBody, null, parts, { left: MAX_CONTENT_VERSION_TEXT_CHARS });
  if (parts.length === 0) return [];
  return [
    {
      ...base,
      subject: isString(deliveryBody.subject) ? deliveryBody.subject : null,
      topic: null,
      text: parts.join(" — "),
    },
  ];
}
