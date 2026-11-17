/**
 * W6-F — the DELIVERY scan semantics (WAVE6_EXECUTION_BRIEF §4 W6-F; §2 T5, T9; Risk 3; D-W6-13). Used by F's route
 * tests and W6-D's `content-api.test.ts` test 15 over every delivery-route payload (the public manifest projection,
 * every public artifact, content-version lookups).
 *
 * The delivery routes legitimately serve KE assessment projections that carry `options` (and the legacy public routes'
 * test-13 key ban `options?|prompt|items?` would reject them), so the delivery plane has its OWN scan:
 *
 *   1. FORBIDDEN_KEY — the learner answer-key ban `findForbiddenLearnerKeys` (`QUESTION_DELIVERY_FORBIDDEN_LEARNER_KEY`,
 *      the one key set mirrored verbatim by Spring's `DeliveryScan.java`, T9) — any member name at any depth;
 *   2. SENTINEL — the synthetic leak-canary marker `LEAK-CANARY` (mirror of `KE_DELIVERY_SENTINEL_MARKER` /
 *      `DeliveryScan.SENTINEL_MARKER`, ASCII case-insensitive) in any member name or string value;
 *   3. SECRET_VALUE / SECRET_TEXT — a caller-supplied secret set (the test-13 `secretValues`: every pool `prompt`,
 *      `correct`, post-answer `hata` explanation, challenge answer / question, why-wrong): a string value EQUAL to a
 *      secret value, or CONTAINING a secret text of at least {@link DELIVERY_SECRET_TEXT_MIN_LENGTH} characters.
 *
 * Pure and data-free: the secret set is passed in (the HTTP server never imports `@kpss/study-content`); the structural
 * builder {@link buildPoolSecretValues} mirrors test 13's rules over data the caller loads.
 */

import { findForbiddenLearnerKeys } from "@kpss/contracts";

/** The synthetic leak-canary marker (mirror of `KE_DELIVERY_SENTINEL_MARKER`; pinned by `delivery-leak-scan.test.ts`). */
export const DELIVERY_SENTINEL_MARKER = "LEAK-CANARY" as const;
const SENTINEL_RE = /LEAK-CANARY/i;

/** A secret TEXT shorter than this is matched only by equality (test 13: `t.length >= 20`), never by containment. */
export const DELIVERY_SECRET_TEXT_MIN_LENGTH = 20;

export type DeliveryScanHitKind = "FORBIDDEN_KEY" | "SENTINEL" | "SECRET_VALUE" | "SECRET_TEXT";

export interface DeliveryScanHit {
  readonly kind: DeliveryScanHitKind;
  /** JSON path of the offending member or value (`$.deliveryBody.options[1].correct`). Never the value itself. */
  readonly path: string;
}

/** The caller-supplied answer material of the corpus. */
export interface DeliverySecretSet {
  /** Matched by exact string equality against every string value. */
  readonly values: ReadonlySet<string>;
  /** Matched by containment (texts shorter than {@link DELIVERY_SECRET_TEXT_MIN_LENGTH} are ignored here). */
  readonly texts: readonly string[];
}

export const EMPTY_DELIVERY_SECRET_SET: DeliverySecretSet = Object.freeze({ values: new Set<string>(), texts: [] });

/**
 * Every DELIVERY scan hit in `value`, in a deterministic order (forbidden keys, then sentinels / secrets in document
 * order). `[]` = clean. Hit paths never carry the matched secret text.
 */
export function scanDeliveryPayload(value: unknown, secrets: DeliverySecretSet = EMPTY_DELIVERY_SECRET_SET): DeliveryScanHit[] {
  const hits: DeliveryScanHit[] = findForbiddenLearnerKeys(value).map((path) => ({ kind: "FORBIDDEN_KEY" as const, path }));
  const texts = secrets.texts.filter((t) => t.length >= DELIVERY_SECRET_TEXT_MIN_LENGTH);
  const walk = (node: unknown, where: string): void => {
    if (Array.isArray(node)) {
      node.forEach((child, i) => walk(child, `${where}[${i}]`));
      return;
    }
    if (node !== null && typeof node === "object") {
      for (const [key, child] of Object.entries(node)) {
        const at = `${where}.${key}`;
        if (SENTINEL_RE.test(key)) hits.push({ kind: "SENTINEL", path: at });
        walk(child, at);
      }
      return;
    }
    if (typeof node !== "string") return;
    if (SENTINEL_RE.test(node)) hits.push({ kind: "SENTINEL", path: where });
    if (secrets.values.has(node)) hits.push({ kind: "SECRET_VALUE", path: where });
    else if (texts.some((t) => node.includes(t))) hits.push({ kind: "SECRET_TEXT", path: where });
  };
  walk(value, "$");
  return hits;
}

/** Throws (naming paths only) when `value` has any DELIVERY scan hit. */
export function assertDeliveryPayloadClean(value: unknown, what: string, secrets: DeliverySecretSet = EMPTY_DELIVERY_SECRET_SET): void {
  const hits = scanDeliveryPayload(value, secrets);
  if (hits.length > 0) {
    throw new Error(`${what}: DELIVERY scan found ${hits.length} hit(s): ${hits.map((h) => `${h.kind} ${h.path}`).join(", ")}`);
  }
}

// ---------------------------------------------------------------------------------------------------------------------
// The test-13 secret set, built structurally (no study-content import here)
// ---------------------------------------------------------------------------------------------------------------------

/** The structural slice of a study-content `PlayableLesson` the secret set reads. */
export interface SecretSourceLesson {
  readonly sections: ReadonlyArray<{
    readonly challenge?: { readonly answer: string; readonly question: string } | null;
    readonly whyWrong?: string | null;
  }>;
}

/** The structural slice of a pool item (`ItemCandidate` / `DeliveryGamePoolItem`) the secret set reads. */
export interface SecretSourcePoolItem {
  readonly prompt: string;
  readonly correct: string;
  readonly explanation: { readonly kind: string; readonly text: string };
}

/**
 * The answer material exactly as `content-api.test.ts` test 13 collects it: challenge answers and questions, why-wrong
 * feedback (also a containment text), pool `correct` and `prompt`, and the post-answer (`hata`) explanations (also a
 * containment text). `kural` explanations are NOT secret (they restate the public section rule).
 */
export function buildPoolSecretValues(input: {
  lessons?: readonly SecretSourceLesson[];
  pool: readonly SecretSourcePoolItem[];
}): DeliverySecretSet {
  const values = new Set<string>();
  const texts: string[] = [];
  for (const lesson of input.lessons ?? []) {
    for (const section of lesson.sections) {
      if (section.challenge) {
        values.add(section.challenge.answer);
        values.add(section.challenge.question);
      }
      if (section.whyWrong) {
        values.add(section.whyWrong);
        texts.push(section.whyWrong);
      }
    }
  }
  for (const item of input.pool) {
    values.add(item.correct);
    values.add(item.prompt);
    if (item.explanation.kind === "hata") {
      values.add(item.explanation.text);
      texts.push(item.explanation.text);
    }
  }
  return Object.freeze({ values, texts: Object.freeze(texts) });
}
