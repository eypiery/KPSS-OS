/**
 * @fileoverview W10-D — the in-process lexical index of ONE published generation (WAVE10 §4 W10-D, D-W10-9).
 *
 * Immutable once built: the engine (`published-plane-retrieval.ts`) builds generation N+1 aside and swaps the whole
 * object in only when it is complete (`RETRIEVAL_INDEX_READY`), so a search never sees a half-built index.
 *
 * Ranking is deterministic (no randomness, no clock, insertion-ordered maps):
 *   score(doc) = Σ over the unique query terms of
 *                  exact match:  idf(term)  × (1 + ln tf)
 *                  else stem:    0.5 × idf(stem) × (1 + ln tf_stem)      (suffix-tolerant, `stemOf`)
 *   idf(x)     = ln(1 + N / df(x))
 * Ties break by `artifactKey` ascending, then by document ordinal (manifest order, then position in the artifact).
 *
 * Metadata kept per document: the artifact kind, subject slug and topic slug (when the artifact has them). The query is
 * matched here only; it is never sent anywhere.
 */

import { stemOf, tokenize } from "./text.js";

/** Bounds on a query (the learner message can be long; only its first terms are used). */
export const RETRIEVAL_MAX_QUERY_CHARS = 2_000;
export const RETRIEVAL_MAX_QUERY_TERMS = 32;
/** Bound on `limit`. */
export const RETRIEVAL_MAX_LIMIT = 20;
/** Bound on one stored snippet (the prompt slot bounds it again). */
export const RETRIEVAL_SNIPPET_MAX_CHARS = 600;

const STEM_WEIGHT = 0.5;

/** One searchable unit of a public artifact (a topic section, a catalog subject, a content-version text). */
export interface RetrievalDocumentInput {
  readonly artifactKey: string;
  readonly artifactKind: string;
  readonly subject: string | null;
  readonly topic: string | null;
  /** The text that is matched; the snippet is its bounded prefix. */
  readonly text: string;
}

export interface RetrievalDocument extends RetrievalDocumentInput {
  readonly ordinal: number;
  readonly snippet: string;
}

export interface LexicalSearchHit {
  readonly document: RetrievalDocument;
  readonly score: number;
}

export interface LexicalSearchOptions {
  readonly text: string;
  readonly limit: number;
  /** Optional metadata filters (exact match). The port's search uses none. */
  readonly subject?: string;
  readonly artifactKind?: string;
}

interface Posting {
  readonly ordinal: number;
  readonly tf: number;
}

export interface LexicalIndex {
  readonly generationId: string;
  readonly documentCount: number;
  readonly artifactCount: number;
  readonly documents: readonly RetrievalDocument[];
  search(options: LexicalSearchOptions): LexicalSearchHit[];
}

function countInto(map: Map<string, number>, key: string): void {
  map.set(key, (map.get(key) ?? 0) + 1);
}

function addPostings(target: Map<string, Posting[]>, counts: Map<string, number>, ordinal: number): void {
  for (const [term, tf] of counts) {
    let list = target.get(term);
    if (!list) {
      list = [];
      target.set(term, list);
    }
    list.push({ ordinal, tf });
  }
}

function idf(total: number, df: number): number {
  return Math.log(1 + total / df);
}

/** Clamps a requested limit into [0, RETRIEVAL_MAX_LIMIT]; a non-integer or negative limit yields 0. */
export function clampLimit(limit: number): number {
  if (!Number.isInteger(limit) || limit <= 0) return 0;
  return Math.min(limit, RETRIEVAL_MAX_LIMIT);
}

/** The unique, bounded query terms of `text` (first occurrence order). */
export function queryTerms(text: string): string[] {
  const unique: string[] = [];
  const seen = new Set<string>();
  for (const token of tokenize(text.slice(0, RETRIEVAL_MAX_QUERY_CHARS))) {
    if (seen.has(token)) continue;
    seen.add(token);
    unique.push(token);
    if (unique.length >= RETRIEVAL_MAX_QUERY_TERMS) break;
  }
  return unique;
}

/** Builds the immutable index of one generation from its documents (in the order given). */
export function buildLexicalIndex(
  generationId: string,
  inputs: readonly RetrievalDocumentInput[],
  artifactCount: number,
): LexicalIndex {
  const documents: RetrievalDocument[] = [];
  const exact = new Map<string, Posting[]>();
  const stems = new Map<string, Posting[]>();

  for (const input of inputs) {
    const ordinal = documents.length;
    const text = input.text.replace(/\s+/g, " ").trim();
    if (text.length === 0) continue;
    documents.push(
      Object.freeze({
        artifactKey: input.artifactKey,
        artifactKind: input.artifactKind,
        subject: input.subject,
        topic: input.topic,
        text,
        ordinal,
        snippet: text.slice(0, RETRIEVAL_SNIPPET_MAX_CHARS),
      }),
    );
    const termCounts = new Map<string, number>();
    const stemCounts = new Map<string, number>();
    for (const token of tokenize(text)) {
      countInto(termCounts, token);
      const stem = stemOf(token);
      if (stem !== null) countInto(stemCounts, stem);
    }
    addPostings(exact, termCounts, ordinal);
    addPostings(stems, stemCounts, ordinal);
  }

  const total = documents.length;
  const frozenDocuments = Object.freeze(documents.slice());

  function search(options: LexicalSearchOptions): LexicalSearchHit[] {
    const limit = clampLimit(options.limit);
    if (limit === 0 || total === 0) return [];
    const scores = new Map<number, number>();
    for (const term of queryTerms(options.text)) {
      const exactList = exact.get(term);
      const matched = new Set<number>();
      if (exactList) {
        const weight = idf(total, exactList.length);
        for (const posting of exactList) {
          matched.add(posting.ordinal);
          scores.set(posting.ordinal, (scores.get(posting.ordinal) ?? 0) + weight * (1 + Math.log(posting.tf)));
        }
      }
      const stem = stemOf(term);
      const stemList = stem === null ? undefined : stems.get(stem);
      if (stemList) {
        const weight = STEM_WEIGHT * idf(total, stemList.length);
        for (const posting of stemList) {
          if (matched.has(posting.ordinal)) continue;
          scores.set(posting.ordinal, (scores.get(posting.ordinal) ?? 0) + weight * (1 + Math.log(posting.tf)));
        }
      }
    }
    const hits: LexicalSearchHit[] = [];
    for (const [ordinal, score] of scores) {
      const document = frozenDocuments[ordinal];
      if (options.subject !== undefined && document.subject !== options.subject) continue;
      if (options.artifactKind !== undefined && document.artifactKind !== options.artifactKind) continue;
      hits.push({ document, score });
    }
    hits.sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      if (a.document.artifactKey !== b.document.artifactKey) return a.document.artifactKey < b.document.artifactKey ? -1 : 1;
      return a.document.ordinal - b.document.ordinal;
    });
    return hits.slice(0, limit);
  }

  return Object.freeze({
    generationId,
    documentCount: total,
    artifactCount,
    documents: frozenDocuments,
    search,
  });
}
