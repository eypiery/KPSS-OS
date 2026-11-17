/**
 * W6-A (WAVE6_EXECUTION_BRIEF §4 "W6-A", commit 3) — build the baseline generation g0 from `@kpss/study-content`.
 *
 * Writes `services/content-api/generations/` (= `BAKED_GENERATIONS_DIR`, baked into the content-api image):
 *   000000/manifest.json              origin STUDY_CONTENT_BASELINE, sources.studyContentRevision = getContentVersion().revision,
 *                                     createdAt = G0_CREATED_AT ("1970-01-01T00:00:00.000Z") so manifestKey / generationId
 *                                     are reproducible
 *   000000/artifacts/<sha256>.json    1 `catalog` artifact + 64 `topic` artifacts (public)
 *   000000/secure/<sha256>.json       1 `secure_game_pool` artifact: the 487 pool items in EXACT getQuestionPool() order
 *                                     (server-only, D-W6-13 / T7)
 *   CURRENT.json                      pointer to g0 (switchedAt = G0_CREATED_AT, pinned false)
 *
 * Every legacy content-api route is derivable from these artifacts alone (proven by generation-library.test.ts against
 * the W6-A legacy golden). Topics are enumerated through getPlayableLessons() and sections pass the explicit
 * { step, title, rule } allow-list — never a challenge, an answer or a why-wrong text.
 *
 * Usage:
 *   npx tsx scripts/content-delivery/build-generation-from-study-content.ts --check   # exit 1 on drift from lessons-data.ts
 *   npx tsx scripts/content-delivery/build-generation-from-study-content.ts --write   # (re)write the baked g0
 * `--check` also runs inside the normal vitest gate (services/content-api/src/__tests__/generation-library.test.ts).
 */

import { mkdtemp, readFile, readdir, rm, stat } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {
  getCatalog,
  getContentVersion,
  getPlayableLessons,
  getQuestionPool,
} from "../../packages/study-content/src/index";
import { BAKED_GENERATIONS_DIR, POINTER_FILE_NAME, generationDirName } from "../../services/content-api/src/delivery/pointer";
import { swapPointer, writeGeneration, type GenerationEntryInput, type SealedGeneration } from "../../services/content-api/src/delivery/generation-writer";
import {
  CATALOG_LOGICAL_KEY,
  DELIVERY_POINTER_VERSION,
  G0_CREATED_AT,
  SECURE_GAME_POOL_LOGICAL_KEY,
  type DeliveryCatalogArtifact,
  type DeliverySecureGamePoolArtifact,
  type DeliveryTopicArtifact,
} from "../../services/content-api/src/delivery/model";

export const G0_SEQUENCE = 0;
export const G0_POINTER_REASON = "baseline: g0 built from @kpss/study-content";

/** The g0 catalog artifact: getCatalog() plus the legacy content version (getContentVersion()). */
export function buildCatalogArtifact(): DeliveryCatalogArtifact {
  const cv = getContentVersion();
  const catalog = getCatalog();
  return {
    contentVersion: { version: cv.version, revision: cv.revision, totalQuestions: cv.totalQuestions, totalTopics: cv.totalTopics },
    totalItems: catalog.totalItems,
    totalTopics: catalog.totalTopics,
    subjects: catalog.subjects.map((s) => ({
      slug: s.slug,
      label: s.label,
      itemCount: s.itemCount,
      topics: s.topics.map((t) => ({ slug: t.slug, title: t.title, itemCount: t.itemCount })),
    })),
  };
}

/** One topic artifact per playable lesson (= the legacy `/v1/topics/:slug` body), in getPlayableLessons() order. */
export function buildTopicArtifacts(): DeliveryTopicArtifact[] {
  const catalog = getCatalog();
  return getPlayableLessons().map((lesson) => {
    const subject = catalog.subjects.find((s) => s.slug === lesson.subjectSlug);
    const topicEntry = subject?.topics.find((t) => t.slug === lesson.topicSlug);
    return {
      slug: lesson.topicSlug,
      title: lesson.topicTitle,
      subjectSlug: lesson.subjectSlug,
      subjectLabel: lesson.subjectLabel,
      itemCount: topicEntry?.itemCount ?? 0,
      sections: lesson.sections.map((s) => ({ step: s.step, title: s.title, rule: s.rule })),
    };
  });
}

/** The server-only pool artifact: every ItemCandidate, verbatim, in exact getQuestionPool() order. */
export function buildSecureGamePoolArtifact(): DeliverySecureGamePoolArtifact {
  return {
    items: getQuestionPool().map((item) => ({
      id: item.id,
      subjectSlug: item.subjectSlug,
      subjectLabel: item.subjectLabel,
      topicSlug: item.topicSlug,
      topicTitle: item.topicTitle,
      sectionTitle: item.sectionTitle,
      prompt: item.prompt,
      correct: item.correct,
      distractors: [...item.distractors],
      shape: item.shape,
      explanation: { kind: item.explanation.kind, text: item.explanation.text },
    })),
  };
}

/** The g0 entries (catalog, 64 topics, the secure pool). */
export function buildG0Entries(): GenerationEntryInput[] {
  return [
    { artifactKind: "catalog", logicalKey: CATALOG_LOGICAL_KEY, body: buildCatalogArtifact() },
    ...buildTopicArtifacts().map((t): GenerationEntryInput => ({ artifactKind: "topic", logicalKey: t.slug, body: t })),
    { artifactKind: "secure_game_pool", logicalKey: SECURE_GAME_POOL_LOGICAL_KEY, body: buildSecureGamePoolArtifact() },
  ];
}

/** Writes g0 + its pointer under `root` (which must not already hold generation 000000). */
export async function buildG0(root: string): Promise<SealedGeneration> {
  const sealed = await writeGeneration(root, {
    generationSequence: G0_SEQUENCE,
    parentManifestKey: null,
    createdAt: G0_CREATED_AT,
    origin: "STUDY_CONTENT_BASELINE",
    sources: { studyContentRevision: getContentVersion().revision, backbone: null },
    entries: buildG0Entries(),
  });
  await swapPointer(root, {
    pointerVersion: DELIVERY_POINTER_VERSION,
    generationSequence: G0_SEQUENCE,
    manifestKey: sealed.manifestKey,
    previousManifestKey: null,
    pinned: false,
    switchedAt: G0_CREATED_AT,
    reason: G0_POINTER_REASON,
  });
  return sealed;
}

/** Every file under `dir` as `relative/posix/path → bytes` (stable order). */
export async function readTree(dir: string, rel = "", acc = new Map<string, Buffer>()): Promise<Map<string, Buffer>> {
  for (const entry of (await readdir(path.join(dir, rel), { withFileTypes: true })).sort((a, b) => (a.name < b.name ? -1 : 1))) {
    const childRel = rel ? `${rel}/${entry.name}` : entry.name;
    if (entry.isDirectory()) await readTree(dir, childRel, acc);
    else acc.set(childRel, await readFile(path.join(dir, childRel)));
  }
  return acc;
}

/** The pointer text with `switchedAt` masked (the determinism check compares pointers this way). */
export function maskPointerSwitchedAt(text: string): string {
  const pointer = JSON.parse(text) as Record<string, unknown>;
  return JSON.stringify({ ...pointer, switchedAt: "<masked>" });
}

/**
 * Rebuilds g0 into a temp root and compares it with `root` file by file (pointer with `switchedAt` masked; only
 * `CURRENT.json` and the `000000/` tree are compared). Returns the drift list (empty = current).
 */
export async function checkG0(root: string = BAKED_GENERATIONS_DIR): Promise<string[]> {
  const tmp = await mkdtemp(path.join(os.tmpdir(), "w6a-g0-check-"));
  try {
    await buildG0(tmp);
    const expected = await readTree(tmp);
    const problems: string[] = [];
    let actual: Map<string, Buffer>;
    try {
      await stat(root);
      actual = await readTree(root);
    } catch {
      return [`generations root missing: ${root}`];
    }
    const g0 = generationDirName(G0_SEQUENCE);
    const relevant = (p: string) => p === POINTER_FILE_NAME || p.startsWith(`${g0}/`);
    for (const [p, bytes] of expected) {
      const got = actual.get(p);
      if (!got) problems.push(`missing ${p}`);
      else if (p === POINTER_FILE_NAME) {
        if (maskPointerSwitchedAt(got.toString("utf8")) !== maskPointerSwitchedAt(bytes.toString("utf8"))) problems.push(`differs ${p}`);
      } else if (!got.equals(bytes)) problems.push(`differs ${p}`);
    }
    for (const p of actual.keys()) if (relevant(p) && !expected.has(p)) problems.push(`unexpected ${p}`);
    return problems;
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
}

async function main(argv: string[]): Promise<number> {
  const mode = argv[0];
  if (argv.length !== 1 || (mode !== "--check" && mode !== "--write")) {
    process.stderr.write("usage: build-generation-from-study-content.ts --check | --write\n");
    return 2;
  }
  const problems = await checkG0(BAKED_GENERATIONS_DIR);
  if (mode === "--check") {
    if (problems.length > 0) {
      process.stderr.write(`baked g0 is stale (${problems.length}):\n- ${problems.slice(0, 40).join("\n- ")}\nrun: npx tsx scripts/content-delivery/build-generation-from-study-content.ts --write\n`);
      return 1;
    }
    process.stdout.write("baked g0 is current\n");
    return 0;
  }
  if (problems.length === 0) {
    process.stdout.write("baked g0 is already current; nothing written\n");
    return 0;
  }
  // replace only g0 and its pointer (a sealed generation is immutable; regenerating the BASELINE is an authoring act)
  await rm(path.join(BAKED_GENERATIONS_DIR, generationDirName(G0_SEQUENCE)), { recursive: true, force: true });
  await rm(path.join(BAKED_GENERATIONS_DIR, POINTER_FILE_NAME), { force: true });
  const sealed = await buildG0(BAKED_GENERATIONS_DIR);
  process.stdout.write(`wrote g0 ${sealed.generationId} (${sealed.manifest.entries.length} entries) under services/content-api/generations/\n`);
  return 0;
}

if (process.argv[1]?.replace(/\\/g, "/").endsWith("scripts/content-delivery/build-generation-from-study-content.ts")) {
  main(process.argv.slice(2)).then(
    (code) => {
      process.exitCode = code;
    },
    (err: unknown) => {
      process.stderr.write(`build-generation-from-study-content failed: ${err instanceof Error ? err.message : String(err)}\n`);
      process.exitCode = 1;
    },
  );
}
