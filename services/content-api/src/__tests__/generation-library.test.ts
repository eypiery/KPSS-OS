/**
 * W6-A (WAVE6_EXECUTION_BRIEF §4 "W6-A", commits 2–3) — the generation-store library and the committed baseline g0.
 *
 * Proves: g0 rebuilds byte-identically from `@kpss/study-content` (pointer `switchedAt` masked) and the `--check` drift
 * guard is green; every committed g0 file validates with Ajv against the REGISTERED `content-delivery.v1` schema
 * (contracts/schema, W6-C); counts 5 / 64 / 487 = 116/157/105/109/0; every artifact file name = sha256(JCS(content)) and
 * the file is canonical; public artifacts pass the recursive key + value leak scan; no public entry references a
 * `secure/` key; any tampered byte, swapped folder, orphan or missing file fails the load (fail closed); and every
 * legacy content-api route is derivable from the g0 artifacts ALONE (re-derived bodies hash to the W6-A golden digests).
 */

import { execFile } from "node:child_process";
import { cp, mkdtemp, readFile, readdir, rename, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import Ajv2020 from "ajv/dist/2020.js";
import addFormats from "ajv-formats";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { findForbiddenLearnerKeys, keCanonicalJson } from "@kpss/contracts";
import { getCatalog, getPlayableLessons, getQuestionPool, materializeRun, type GameScope, type ItemCandidate } from "@kpss/study-content";
import { loadRegistry } from "../../../../contracts/codegen/registry.mjs";
import { checkG0, buildG0 } from "../../../../scripts/content-delivery/build-generation-from-study-content";
import { artifactKeyOf, generationIdOf, manifestKeyOf, sha256HexOfText } from "../delivery/artifact-key.js";
import { loadCurrentGeneration, loadGeneration } from "../delivery/file-generation-store.js";
import { staticGenerationSource, type GenerationStoreView } from "../delivery/generation-store.js";
import { GenerationIntegrityError, verifyCanonicalBytes } from "../delivery/integrity.js";
import type {
  DeliveryCatalogArtifact,
  DeliveryManifest,
  DeliveryPointer,
  DeliverySecureGamePoolArtifact,
  DeliveryTopicArtifact,
} from "../delivery/model.js";
import { BAKED_GENERATIONS_DIR, POINTER_FILE_NAME } from "../delivery/pointer.js";
import {
  GOLDEN_APP_CONFIG,
  LEGACY_OUTPUT_FIXTURE,
  normalizeLegacyBody,
  parseLegacyOutput,
  sha256OfCanonical,
  type LegacyOutputCapture,
} from "./support/legacy-output.js";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../..");
const G0_DIR = path.join(REPO_ROOT, "services/content-api/generations");
const SCHEMA_ID = "https://contracts.kpss-os.dev/schema/shared/content-delivery.v1.json";
const run = promisify(execFile);
/** Rebuild / full-scan cases take seconds alone and more under the parallel window-gate run; never the 30 s default. */
const HEAVY_TIMEOUT_MS = 120_000;
const UTF8_BOM = Buffer.from([0xef, 0xbb, 0xbf]);

/** The public-route key ban of `content-api.test.ts` test 13, verbatim. */
const FORBIDDEN_PUBLIC_KEY =
  /^(answer.*|correct.*|is_?correct|challenge.*|why_?wrong|options?|distractors?|explanation.*|prompt|rubric.*|solution.*|grading.*|items?)$/i;

function walk(node: unknown, where: string, keys: string[], strings: Array<[string, string]>): void {
  if (Array.isArray(node)) node.forEach((c, i) => walk(c, `${where}[${i}]`, keys, strings));
  else if (node && typeof node === "object") {
    for (const [k, c] of Object.entries(node)) {
      if (FORBIDDEN_PUBLIC_KEY.test(k)) keys.push(`${where}.${k}`);
      walk(c, `${where}.${k}`, keys, strings);
    }
  } else if (typeof node === "string") strings.push([where, node]);
}

async function filesUnder(dir: string): Promise<string[]> {
  try {
    return (await readdir(dir)).sort();
  } catch {
    return [];
  }
}

let view: GenerationStoreView;
let pointer: DeliveryPointer;
let manifestText: string;
let golden: LegacyOutputCapture;
const temps: string[] = [];

async function tempCopyOfG0(): Promise<string> {
  const dir = await mkdtemp(path.join(os.tmpdir(), "w6a-lib-"));
  temps.push(dir);
  await cp(G0_DIR, dir, { recursive: true });
  return dir;
}

beforeAll(async () => {
  ({ view, pointer } = await loadCurrentGeneration(G0_DIR));
  manifestText = await readFile(path.join(G0_DIR, "000000", "manifest.json"), "utf8");
  golden = parseLegacyOutput(await readFile(path.join(REPO_ROOT, LEGACY_OUTPUT_FIXTURE), "utf8"));
});

afterAll(async () => {
  for (const t of temps) await rm(t, { recursive: true, force: true });
});

describe("W6-A g0: committed, reproducible, drift-guarded", () => {
  it("BAKED_GENERATIONS_DIR resolves to the directory that holds the committed CURRENT.json", async () => {
    expect(path.resolve(BAKED_GENERATIONS_DIR)).toBe(path.resolve(G0_DIR));
    expect((await filesUnder(BAKED_GENERATIONS_DIR)).includes(POINTER_FILE_NAME)).toBe(true);
    const fromBaked = await loadCurrentGeneration(BAKED_GENERATIONS_DIR);
    expect(fromBaked.view.generationId).toBe(view.generationId);
  });

  it("rebuild is byte-identical to the committed g0 (pointer switchedAt masked) — the --check drift guard is green", async () => {
    expect(await checkG0(G0_DIR)).toEqual([]);
  }, HEAVY_TIMEOUT_MS);

  it("the --check CLI exits 0 on the committed g0", async () => {
    const tsxCli = path.join(REPO_ROOT, "node_modules/tsx/dist/cli.mjs");
    const { stdout } = await run(process.execPath, [tsxCli, "scripts/content-delivery/build-generation-from-study-content.ts", "--check"], {
      cwd: REPO_ROOT,
      timeout: 120_000,
    });
    expect(stdout).toContain("baked g0 is current");
  }, 150_000);

  it("--check bites: a drifted copy with one topic artifact deleted reports it missing", async () => {
    const root = await tempCopyOfG0();
    const topicEntry = view.manifest.entries.find((e) => e.artifactKind === "topic")!;
    const file = path.join(root, "000000", "artifacts", `${topicEntry.artifactKey}.json`);
    await rm(file);
    const problems = await checkG0(root);
    expect(problems).toContain(`missing 000000/artifacts/${topicEntry.artifactKey}.json`);
  }, HEAVY_TIMEOUT_MS);

  it("--check bites: a drifted copy with one topic artifact byte-rewritten reports it as differs", async () => {
    const root = await tempCopyOfG0();
    const topicEntry = view.manifest.entries.find((e) => e.artifactKind === "topic")!;
    const rel = `000000/artifacts/${topicEntry.artifactKey}.json`;
    const file = path.join(root, rel);
    const bytes = await readFile(file);
    await writeFile(file, Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), bytes])); // same text, one BOM prepended
    const problems = await checkG0(root);
    expect(problems).toContain(`differs ${rel}`);
  }, HEAVY_TIMEOUT_MS);

  it("g0 identity: origin, fixed createdAt, revision, generationId = g0-<manifestKey[0:12]>, pointer at g0", () => {
    const m = view.manifest;
    expect(m.generationSequence).toBe(0);
    expect(m.parentManifestKey).toBeNull();
    expect(m.origin).toBe("STUDY_CONTENT_BASELINE");
    expect(m.createdAt).toBe("1970-01-01T00:00:00.000Z");
    expect(m.sources).toEqual({ studyContentRevision: "rev-c46701e1", backbone: null });
    expect(view.manifestKey).toBe(sha256HexOfText(manifestText));
    expect(view.manifestKey).toBe(manifestKeyOf(JSON.parse(manifestText) as DeliveryManifest));
    expect(view.generationId).toBe(generationIdOf(0, view.manifestKey));
    expect(view.generationId).toMatch(/^g0-[0-9a-f]{12}$/);
    expect(pointer).toEqual({
      pointerVersion: "content-delivery.pointer.v1",
      generationSequence: 0,
      manifestKey: view.manifestKey,
      previousManifestKey: null,
      pinned: false,
      switchedAt: "1970-01-01T00:00:00.000Z",
      reason: "baseline: g0 built from @kpss/study-content",
    });
  });

  it("counts: 1 catalog, 64 topics, 1 secure pool of 487 items = 116/157/105/109/0; 5 subjects", () => {
    const entries = view.manifest.entries;
    expect(entries.length).toBe(66);
    expect(entries.filter((e) => e.artifactKind === "catalog").length).toBe(1);
    expect(entries.filter((e) => e.artifactKind === "topic").length).toBe(64);
    expect(entries.filter((e) => e.artifactKind === "secure_game_pool").length).toBe(1);
    expect(entries.every((e) => e.status === "READY" && e.heldReason === null)).toBe(true);
    const catalog = view.resolve("catalog", "catalog")!.artifact.body as DeliveryCatalogArtifact;
    expect(catalog.subjects.map((s) => [s.slug, s.itemCount])).toEqual([
      ["turkce", 116],
      ["matematik", 157],
      ["tarih", 105],
      ["cografya", 109],
      ["vatandaslik", 0],
    ]);
    expect(catalog.totalItems).toBe(487);
    expect(catalog.totalTopics).toBe(64);
    expect(catalog.contentVersion).toEqual({ version: "1.0.0", revision: "rev-c46701e1", totalQuestions: 487, totalTopics: 64 });
    const pool = view.resolve("secure_game_pool", "secure_game_pool")!;
    expect(pool.artifact.visibility).toBe("secure");
    const items = (pool.artifact.body as DeliverySecureGamePoolArtifact).items;
    expect(items.length).toBe(487);
    // exact getQuestionPool() order, verbatim
    expect(items.map((i) => i.id)).toEqual(getQuestionPool().map((i) => i.id));
    expect(keCanonicalJson(items)).toBe(keCanonicalJson(getQuestionPool()));
    const bySubject = ["turkce", "matematik", "tarih", "cografya", "vatandaslik"].map((s) => items.filter((i) => i.subjectSlug === s).length);
    expect(bySubject).toEqual([116, 157, 105, 109, 0]);
    // topics: one per playable lesson, keyed by slug
    expect(entries.filter((e) => e.artifactKind === "topic").map((e) => e.logicalKey).sort()).toEqual(
      getPlayableLessons().map((l) => l.topicSlug).sort(),
    );
  });
});

describe("W6-A g0: Ajv against the registered content-delivery.v1 schema (W6-C)", () => {
  type Validate = ((v: unknown) => boolean) & { errors?: unknown };
  let get: (def: string) => Validate;

  beforeAll(async () => {
    const reg = (await loadRegistry()) as { modules: Array<{ id: string; doc: object }> };
    expect(reg.modules.some((m) => m.id === SCHEMA_ID), "content-delivery.v1 must be registered (W6-C)").toBe(true);
    const ajv = new Ajv2020({ strict: false, allErrors: true });
    addFormats(ajv);
    for (const mod of reg.modules) ajv.addSchema(mod.doc);
    get = (def: string) => {
      const v = ajv.getSchema(`${SCHEMA_ID}#/$defs/${def}`) as Validate | undefined;
      if (!v) throw new Error(`content-delivery.v1 has no $defs/${def}`);
      return v;
    };
  });

  const expectValid = (validate: Validate, value: unknown, what: string) => {
    const ok = validate(value);
    expect(ok, `${what}: ${JSON.stringify(validate.errors)}`).toBe(true);
  };

  it("the committed manifest, the pointer and every artifact validate", async () => {
    expectValid(get("DeliveryManifest"), JSON.parse(manifestText), "manifest.json");
    expectValid(get("DeliveryPointer"), JSON.parse(await readFile(path.join(G0_DIR, POINTER_FILE_NAME), "utf8")), "CURRENT.json");
    const def = { catalog: "DeliveryCatalogArtifact", topic: "DeliveryTopicArtifact", secure_game_pool: "DeliverySecureGamePoolArtifact" } as const;
    let checked = 0;
    for (const entry of view.manifest.entries) {
      expectValid(get("DeliveryManifestEntry"), JSON.parse(JSON.stringify(entry)), `entry ${entry.logicalKey}`);
      const kind = entry.artifactKind as keyof typeof def;
      const folder = entry.visibility === "public" ? "artifacts" : "secure";
      const body = JSON.parse(await readFile(path.join(G0_DIR, "000000", folder, `${entry.artifactKey}.json`), "utf8"));
      expectValid(get(def[kind]), body, `${entry.artifactKind} ${entry.logicalKey}`);
      checked += 1;
    }
    expect(checked).toBe(66);
  });

  it("the schema bites: a public secure_game_pool entry and an extra artifact key are rejected", () => {
    const pool = view.manifest.entries.find((e) => e.artifactKind === "secure_game_pool")!;
    expect(get("DeliveryManifestEntry")({ ...pool, visibility: "public" })).toBe(false);
    const topic = view.resolve("topic", view.manifest.entries.find((e) => e.artifactKind === "topic")!.logicalKey)!;
    expect(get("DeliveryTopicArtifact")({ ...(topic.artifact.body as object), extra: 1 })).toBe(false);
  });
});

describe("W6-A g0: content addressing, visibility and leak scan", () => {
  it("every artifact file name = sha256(JCS(content)) and every file is in canonical form", async () => {
    let n = 0;
    for (const folder of ["artifacts", "secure"]) {
      for (const name of await filesUnder(path.join(G0_DIR, "000000", folder))) {
        const text = await readFile(path.join(G0_DIR, "000000", folder, name), "utf8");
        const body = JSON.parse(text) as unknown;
        expect(name).toBe(`${artifactKeyOf(body)}.json`);
        expect(keCanonicalJson(body)).toBe(text);
        n += 1;
      }
    }
    expect(n).toBe(66);
    expect(keCanonicalJson(JSON.parse(manifestText))).toBe(manifestText);
  });

  it("no public manifest entry references a secure/ key; the pool lives only under secure/", async () => {
    const pub = new Set((await filesUnder(path.join(G0_DIR, "000000", "artifacts"))).map((n) => n.replace(/\.json$/, "")));
    const sec = new Set((await filesUnder(path.join(G0_DIR, "000000", "secure"))).map((n) => n.replace(/\.json$/, "")));
    expect(sec.size).toBe(1);
    for (const e of view.manifest.entries) {
      if (e.visibility === "public") {
        expect(pub.has(e.artifactKey!), e.logicalKey).toBe(true);
        expect(sec.has(e.artifactKey!), e.logicalKey).toBe(false);
      } else {
        expect(e.artifactKind).toBe("secure_game_pool");
        expect(sec.has(e.artifactKey!)).toBe(true);
        expect(pub.has(e.artifactKey!)).toBe(false);
      }
    }
  });

  it("public artifacts pass the recursive key + value leak scan (test-13 key ban, findForbiddenLearnerKeys, answer values)", () => {
    const secretValues = new Set<string>();
    const secretTexts: string[] = [];
    for (const l of getPlayableLessons()) {
      for (const s of l.sections) {
        if (s.challenge) {
          secretValues.add(s.challenge.answer);
          secretValues.add(s.challenge.question);
        }
        if (s.whyWrong) {
          secretValues.add(s.whyWrong);
          secretTexts.push(s.whyWrong);
        }
      }
    }
    for (const item of getQuestionPool()) {
      secretValues.add(item.correct);
      secretValues.add(item.prompt);
      if (item.explanation.kind === "hata") {
        secretValues.add(item.explanation.text);
        secretTexts.push(item.explanation.text);
      }
    }
    expect(secretValues.size).toBeGreaterThan(400);
    let scanned = 0;
    for (const e of view.manifest.entries.filter((x) => x.visibility === "public")) {
      const body = view.getArtifact(e.artifactKey!)!.body;
      const keys: string[] = [];
      const strings: Array<[string, string]> = [];
      walk(body, "$", keys, strings);
      expect(keys, `${e.logicalKey} forbidden keys`).toEqual([]);
      expect(findForbiddenLearnerKeys(body), e.logicalKey).toEqual([]);
      for (const [where, value] of strings) {
        expect(secretValues.has(value), `${e.logicalKey} ${where}`).toBe(false);
        for (const t of secretTexts) if (t.length >= 20) expect(value.includes(t), `${e.logicalKey} ${where}`).toBe(false);
      }
      scanned += 1;
    }
    expect(scanned).toBe(65);
    // the scan bites on the secure pool (positive control)
    const poolKeys: string[] = [];
    walk(view.resolve("secure_game_pool", "secure_game_pool")!.artifact.body, "$", poolKeys, []);
    expect(poolKeys.some((k) => k.endsWith(".correct"))).toBe(true);
  }, HEAVY_TIMEOUT_MS);
});

describe("W6-A store: load fails closed on any defect", () => {
  let shared: string;

  beforeAll(async () => {
    shared = await tempCopyOfG0();
  });

  /** Runs `fn` on the shared g0 copy and restores the listed files (repo-relative to the root) afterwards. */
  async function mutateShared(files: string[], fn: (root: string) => Promise<void>): Promise<void> {
    const saved = new Map<string, Buffer | null>();
    for (const f of files) saved.set(f, await readFile(path.join(shared, f)).catch(() => null));
    try {
      await fn(shared);
    } finally {
      for (const [f, bytes] of saved) {
        if (bytes === null) await rm(path.join(shared, f), { force: true });
        else await writeFile(path.join(shared, f), bytes);
      }
    }
    expect((await loadCurrentGeneration(shared)).view.generationId).toBe(view.generationId); // restored
  }

  const expectCode = async (p: Promise<unknown>, code: string) => {
    await expect(p).rejects.toBeInstanceOf(GenerationIntegrityError);
    await expect(p).rejects.toMatchObject({ code });
  };
  const keyOf = (kind: string) => view.manifest.entries.find((e) => e.artifactKind === kind)!.artifactKey!;

  it("a tampered artifact byte → ARTIFACT_HASH_MISMATCH", async () => {
    const f = `000000/artifacts/${keyOf("catalog")}.json`;
    await mutateShared([f], async (root) => {
      const text = await readFile(path.join(root, f), "utf8");
      expect(text).toContain('"totalItems":487');
      await writeFile(path.join(root, f), text.replace('"totalItems":487', '"totalItems":488'), "utf8");
      await expectCode(loadCurrentGeneration(root), "ARTIFACT_HASH_MISMATCH");
    });
  });

  it("a tampered secure pool byte → ARTIFACT_HASH_MISMATCH", async () => {
    const f = `000000/secure/${keyOf("secure_game_pool")}.json`;
    await mutateShared([f], async (root) => {
      const bytes = await readFile(path.join(root, f));
      bytes[bytes.length - 3] = bytes[bytes.length - 3]! ^ 0x01;
      await writeFile(path.join(root, f), bytes);
      await expectCode(loadCurrentGeneration(root), "ARTIFACT_HASH_MISMATCH");
    });
  });

  it("a BOM prepended to an artifact (text otherwise unchanged) → ARTIFACT_HASH_MISMATCH; with no key to check → ARTIFACT_NOT_CANONICAL", async () => {
    const f = `000000/artifacts/${keyOf("catalog")}.json`;
    await mutateShared([f], async (root) => {
      const bytes = await readFile(path.join(root, f));
      await writeFile(path.join(root, f), Buffer.concat([UTF8_BOM, bytes]));
      await expectCode(loadCurrentGeneration(root), "ARTIFACT_HASH_MISMATCH");
      const withBom = Buffer.concat([UTF8_BOM, bytes]);
      expect(() => verifyCanonicalBytes(withBom, "probe", null)).toThrow(/ARTIFACT_NOT_CANONICAL/);
      expect(verifyCanonicalBytes(bytes, "probe", keyOf("catalog")).text).toBe(bytes.toString("utf8"));
    });
  });

  it("a BOM prepended to manifest.json → MANIFEST_KEY_MISMATCH (never loaded under a different manifestKey)", async () => {
    const f = "000000/manifest.json";
    await mutateShared([f], async (root) => {
      const bytes = await readFile(path.join(root, f));
      await writeFile(path.join(root, f), Buffer.concat([UTF8_BOM, bytes]));
      await expectCode(loadCurrentGeneration(root), "MANIFEST_KEY_MISMATCH");
      await expectCode(loadGeneration(root, 0), "ARTIFACT_NOT_CANONICAL"); // no pointer key: the canonical check bites
    });
  });

  it("a BOM-prefixed or duplicate-member pointer, or an impossible switchedAt date → POINTER_INVALID", async () => {
    await mutateShared([POINTER_FILE_NAME], async (root) => {
      const text = await readFile(path.join(root, POINTER_FILE_NAME), "utf8");
      await writeFile(path.join(root, POINTER_FILE_NAME), Buffer.concat([UTF8_BOM, Buffer.from(text, "utf8")]));
      await expectCode(loadCurrentGeneration(root), "POINTER_INVALID");
      await writeFile(path.join(root, POINTER_FILE_NAME), text.replace(/\}$/, `,"reason":"dup"}`), "utf8");
      await expectCode(loadCurrentGeneration(root), "POINTER_INVALID");
      await writeFile(path.join(root, POINTER_FILE_NAME), JSON.stringify({ ...pointer, switchedAt: "2026-13-45T00:00:00Z" }), "utf8");
      await expectCode(loadCurrentGeneration(root), "POINTER_INVALID");
      await writeFile(path.join(root, POINTER_FILE_NAME), JSON.stringify({ ...pointer, switchedAt: "2026-02-29T00:00:00Z" }), "utf8");
      await expectCode(loadCurrentGeneration(root), "POINTER_INVALID");
    });
  });

  it("a manifest that no longer hashes to the pointer's manifestKey → MANIFEST_KEY_MISMATCH", async () => {
    const f = "000000/manifest.json";
    await mutateShared([f], async (root) => {
      await writeFile(path.join(root, f), (await readFile(path.join(root, f), "utf8")).replace("rev-c46701e1", "rev-00000000"), "utf8");
      await expectCode(loadCurrentGeneration(root), "MANIFEST_KEY_MISMATCH");
    });
  });

  it("a secure artifact moved into the public folder → VISIBILITY_VIOLATION", async () => {
    const key = keyOf("secure_game_pool");
    const from = `000000/secure/${key}.json`;
    const to = `000000/artifacts/${key}.json`;
    await mutateShared([from, to], async (root) => {
      await rename(path.join(root, from), path.join(root, to));
      await expectCode(loadCurrentGeneration(root), "VISIBILITY_VIOLATION");
    });
  });

  it("a missing artifact → ARTIFACT_MISSING; an orphan file → MANIFEST_INVALID", async () => {
    const missing = `000000/artifacts/${keyOf("topic")}.json`;
    await mutateShared([missing], async (root) => {
      await rm(path.join(root, missing));
      await expectCode(loadCurrentGeneration(root), "ARTIFACT_MISSING");
    });
    const orphan = `000000/artifacts/${"0".repeat(64)}.json`;
    await mutateShared([orphan], async (root) => {
      await writeFile(path.join(root, orphan), "{}", "utf8");
      await expectCode(loadCurrentGeneration(root), "MANIFEST_INVALID");
    });
  });

  it("missing root / pointer → POINTER_MISSING; garbage pointer → POINTER_INVALID; pointer to a missing generation → GENERATION_MISSING", async () => {
    await expectCode(loadCurrentGeneration(path.join(os.tmpdir(), "w6a-no-such-root-xyz")), "POINTER_MISSING");
    await mutateShared([POINTER_FILE_NAME], async (root) => {
      await rm(path.join(root, POINTER_FILE_NAME));
      await expectCode(loadCurrentGeneration(root), "POINTER_MISSING");
      await writeFile(path.join(root, POINTER_FILE_NAME), "{not json", "utf8");
      await expectCode(loadCurrentGeneration(root), "POINTER_INVALID");
      await writeFile(path.join(root, POINTER_FILE_NAME), JSON.stringify({ ...pointer, extra: true }), "utf8");
      await expectCode(loadCurrentGeneration(root), "POINTER_INVALID");
      await writeFile(path.join(root, POINTER_FILE_NAME), JSON.stringify({ ...pointer, generationSequence: 7 }), "utf8");
      await expectCode(loadCurrentGeneration(root), "GENERATION_MISSING");
      await expectCode(loadGeneration(root, 3), "GENERATION_MISSING");
    });
  });

  it("a loaded view is immutable and resolves only READY entries; staticGenerationSource reports readiness", () => {
    const catalog = view.resolve("catalog", "catalog")!;
    expect(Object.isFrozen(catalog.artifact.body)).toBe(true);
    expect(view.resolve("topic", "no-such-topic")).toBeNull();
    expect(view.getArtifact("not-a-key")).toBeNull();
    expect(staticGenerationSource(view).readiness()).toEqual({ ok: true });
    expect(staticGenerationSource(view).current()).toBe(view);
    expect(staticGenerationSource(null).readiness().ok).toBe(false);
    expect(staticGenerationSource(null).current()).toBeNull();
  });

  it("buildG0 into a fresh root loads to the same generationId as the committed g0", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "w6a-fresh-"));
    temps.push(dir);
    const sealed = await buildG0(dir);
    expect(sealed.generationId).toBe(view.generationId);
    expect((await loadCurrentGeneration(dir)).view.manifestKey).toBe(view.manifestKey);
  }, HEAVY_TIMEOUT_MS);
});

describe("W6-A g0: every legacy route is derivable from the g0 artifacts alone (re-derived ≡ W6-A golden digests)", () => {
  const goldenDigest = (p: string) => {
    const hit = golden.public.find((c) => c.path === p);
    if (!hit) throw new Error(`golden has no ${p}`);
    return hit.sha256;
  };

  it("public routes: version, catalog, subjects, subject topics, every topic, meta", () => {
    const catalog = view.resolve("catalog", "catalog")!.artifact.body as DeliveryCatalogArtifact;
    const derived = new Map<string, unknown>();
    derived.set("/v1/content/version", catalog.contentVersion);
    derived.set("/v1/content/catalog", {
      totalItems: catalog.totalItems,
      totalTopics: catalog.totalTopics,
      subjects: catalog.subjects.map((s) => ({ slug: s.slug, label: s.label, itemCount: s.itemCount, topics: s.topics })),
    });
    derived.set("/v1/subjects", catalog.subjects.map((s) => ({ slug: s.slug, label: s.label, itemCount: s.itemCount, topicsCount: s.topics.length })));
    for (const s of catalog.subjects) {
      derived.set(`/v1/subjects/${encodeURIComponent(s.slug)}/topics`, s.topics.map((t) => ({ ...t, subjectSlug: s.slug })));
    }
    for (const e of view.manifest.entries.filter((x) => x.artifactKind === "topic")) {
      derived.set(`/v1/topics/${encodeURIComponent(e.logicalKey)}`, view.getArtifact(e.artifactKey!)!.body as DeliveryTopicArtifact);
    }
    derived.set(
      "/v1/meta",
      normalizeLegacyBody("/v1/meta", 200, {
        service: GOLDEN_APP_CONFIG.serviceName,
        version: "1.0.0",
        environment: GOLDEN_APP_CONFIG.environment,
        uptimeSeconds: 0,
        contentVersion: catalog.contentVersion,
        capabilities: { subjects: true, topics: true, outlines: true, gameQuestionSets: true },
      }),
    );
    expect(derived.size).toBe(golden.public.length);
    for (const [p, body] of derived) expect(sha256OfCanonical(body), p).toBe(goldenDigest(p));
  });

  it("internal-game: every matrix case re-derived from the secure pool + catalog scope label hashes to its golden digest", () => {
    const catalog = view.resolve("catalog", "catalog")!.artifact.body as DeliveryCatalogArtifact;
    const pool = (view.resolve("secure_game_pool", "secure_game_pool")!.artifact.body as DeliverySecureGamePoolArtifact).items as unknown as ItemCandidate[];
    // describeScope semantics recomputed from the catalog artifact (T7): "Karışık" for karisik or an unknown subject,
    // the subject label for ders or an unknown topic, else the topic title
    const label = (scope: GameScope): string => {
      if (scope.mode === "karisik") return "Karışık";
      const subject = catalog.subjects.find((s) => s.slug === scope.subjectSlug);
      if (!subject) return "Karışık";
      if (scope.mode === "ders") return subject.label;
      return subject.topics.find((t) => t.slug === scope.topicSlug)?.title ?? subject.label;
    };
    let compared = 0;
    for (const c of golden.internalGame) {
      const r = c.request;
      const scope: GameScope =
        r.mode === "karisik" ? { mode: "karisik" } : r.mode === "ders" ? { mode: "ders", subjectSlug: r.subjectSlug! } : { mode: "konu", subjectSlug: r.subjectSlug!, topicSlug: r.topicSlug! };
      const scopeLabel = label(scope);
      const blueprint = materializeRun(pool, scope, scopeLabel, r.runId, r.count);
      let body: unknown;
      let status: number;
      if (blueprint.items.length === 0) {
        status = 400;
        body = { success: false, error: { code: "BAD_REQUEST", message: `Bu kapsamda yeterli soru bulunamadı: ${scopeLabel}`, statusCode: 400 } };
      } else {
        status = 200;
        body = {
          runId: blueprint.runId,
          scope: blueprint.scope,
          scopeLabel: blueprint.scopeLabel,
          items: blueprint.items.map((item) => ({
            id: item.id,
            subjectSlug: item.subjectSlug,
            subjectLabel: item.subjectLabel,
            topicSlug: item.topicSlug,
            topicTitle: item.topicTitle,
            sectionTitle: item.sectionTitle,
            prompt: item.prompt,
            options: item.options,
            correctIndex: item.correctIndex,
            shape: item.shape,
            explanation: item.explanation,
            timeLimitMs: item.timeLimitMs,
            href: item.href,
          })),
          contentVersion: catalog.contentVersion.revision,
        };
      }
      expect(status, c.caseId).toBe(c.status);
      expect(sha256OfCanonical(body), c.caseId).toBe(c.sha256);
      compared += 1;
    }
    expect(compared).toBe(72);
    // sanity: the catalog artifact agrees with the live catalog the label used to come from
    expect(catalog.subjects.map((s) => s.slug)).toEqual(getCatalog().subjects.map((s) => s.slug));
  });
});
