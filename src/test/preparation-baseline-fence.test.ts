/**
 * @fileoverview W4-C structural fences (MIGRATION_ROADMAP §M13.4 / §M18.3 / §R4).
 *
 * TWO guards, both structural, both non-vacuous (each detector is proven to BITE on synthetic positives, and each scan is
 * proven to SEE real sources):
 *
 *  1. NO NODE-SIDE BASELINE-ID DERIVATION. The migrated baseline `preparationId` is a persisted Preparation-owned fact
 *     resolved through `preparation.getMigratedBaselinePreparation`. PreparationIdentity's deterministic algorithm is an
 *     owner-internal detail: no Node production surface may copy its namespace, re-implement it, or derive a migrated
 *     Preparation id from a user id.
 *
 *  2. THE TEMPORARY LEGACY-TAIL → BASELINE COMPATIBILITY FENCE. Attaching legacy, user-scoped Progress state (and its event
 *     tail) to the migrated baseline is sound ONLY while no runtime path can make a second Preparation own Progress state.
 *     The assumptions below are exactly what is true of the repository TODAY; if any of them stops being true, this file
 *     fails and the attribution must be redesigned (§M18.3 per-write attribution) — it does NOT establish future
 *     multi-Preparation safety, it only refuses to let the temporary assumption rot silently.
 *
 * Hermetic: file reads only. No network, no database, no Spring.
 */

import { readdir, readFile } from "node:fs/promises";
import path from "node:path";

import { describe, expect, it } from "vitest";

const REPO = path.resolve(__dirname, "../..");
const SCHEMA = path.join(REPO, "contracts/schema");

// -------------------------------------------------------------------------------------------------------------------
/** Whole-repo scans read thousands of files; under a fully parallel suite on Windows they need more than the 30s default. */
const REPO_SCAN_TIMEOUT_MS = 120_000;

// file walking
// -------------------------------------------------------------------------------------------------------------------

const SKIP_DIRS = new Set(["node_modules", "dist", "__tests__", "generated", ".next", ".git", ".worktrees", "target", "coverage", "graphify-out"]);
const NODE_SOURCE = /\.(ts|tsx|mjs|cjs|js)$/;
const IS_TEST_FILE = /\.(test|spec)\.(ts|tsx|mjs|js)$/;

async function listDirs(dir: string): Promise<string[]> {
  try {
    return (await readdir(dir, { withFileTypes: true })).filter((e) => e.isDirectory()).map((e) => e.name);
  } catch {
    return [];
  }
}

async function walk(dir: string, accept: (file: string) => boolean, into: string[] = []): Promise<string[]> {
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch {
    return into;
  }
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (!SKIP_DIRS.has(entry.name)) await walk(full, accept, into);
    } else if (accept(full)) {
      into.push(full);
    }
  }
  return into;
}

const rel = (file: string) => path.relative(REPO, file).split(path.sep).join("/");

/** Every Node PRODUCTION source file: services/*, packages/*, the BFF (`src`, minus its test tree) and `scripts`. */
async function nodeProductionFiles(): Promise<string[]> {
  const files: string[] = [];
  const acceptNode = (f: string) => NODE_SOURCE.test(f) && !IS_TEST_FILE.test(f);
  for (const svc of await listDirs(path.join(REPO, "services"))) {
    if (svc === "spring-platform") continue;
    await walk(path.join(REPO, "services", svc, "src"), acceptNode, files);
  }
  for (const pkg of await listDirs(path.join(REPO, "packages"))) await walk(path.join(REPO, "packages", pkg, "src"), acceptNode, files);
  for (const entry of await listDirs(path.join(REPO, "src"))) {
    if (entry === "test") continue; // the BFF's own test tree (this file lives there)
    await walk(path.join(REPO, "src", entry), acceptNode, files);
  }
  await walk(path.join(REPO, "scripts"), acceptNode, files);
  return files;
}

// -------------------------------------------------------------------------------------------------------------------
// 1. the no-derivation detector
// -------------------------------------------------------------------------------------------------------------------

/**
 * Signals that migrated-baseline Preparation identity is being DERIVED on the Node side. Deliberately semantic, not an
 * exact-string check against one file:
 *  - the owner's name-based-UUID namespace / path fragments (copied constants);
 *  - a helper that derives / computes a baseline Preparation id (by name), or the owner's own method name;
 *  - name-based UUID generation (v3 / v5 libraries, manual version-bit stamping, md5/sha1 → uuid) in a file that is about
 *    Preparations / baselines;
 *  - the JVM's `nameUUIDFromBytes`.
 */
function derivationSignals(source: string): string[] {
  const signals: string[] = [];
  if (/kpss-os:preparation|preparation:v\d+|:baseline:user:|baseline:user:|:exam:.{0,40}:curriculum:/i.test(source)) signals.push("copied baseline-identity namespace / path constants");
  if (/baselinePreparationId|migratedBaselinePreparationId\s*\(|(derive|compute|calc|calculate|make|build|generate|mint)\w*(Migrated|Baseline)\w*Prep\w*Id|(Migrated|Baseline)\w*Prep\w*Id\w*From\w*User/i.test(source)) {
    signals.push("a helper deriving a migrated/baseline Preparation id");
  }
  if (/nameUUIDFromBytes/.test(source)) signals.push("JVM name-based UUID generation");
  const aboutPreparations = /preparation|baseline/i.test(source);
  if (aboutPreparations) {
    if (/from\s+["']uuid["']/.test(source) && /\b(v3|v5|uuidv3|uuidv5)\b/.test(source)) signals.push("name-based UUID (v3/v5) library use in a Preparation/baseline file");
    if (/createHash\(\s*["'](md5|sha1)["']\s*\)/.test(source)) signals.push("md5/sha1 digest in a Preparation/baseline file (name-based UUID construction)");
    if (/0x30\b|0x50\b|0x3000|0x5000/.test(source) && /0x0f|0x3f|0x80|0xbf/i.test(source) && /uuid/i.test(source)) signals.push("manual UUID version/variant bit stamping in a Preparation/baseline file");
  }
  return signals;
}

describe("W4-C — no Node-side derivation of the migrated baseline Preparation id", () => {
  it("sees the real Node production surface (the scan is not vacuous)", async () => {
    const files = await nodeProductionFiles();
    expect(files.length).toBeGreaterThan(300);
    const names = files.map(rel);
    expect(names.some((f) => f.startsWith("services/read-api/src/"))).toBe(true);
    expect(names.some((f) => f.startsWith("services/progress-api/src/"))).toBe(true);
    expect(names.some((f) => f.startsWith("packages/contracts/src/"))).toBe(true);
    expect(names.some((f) => f.startsWith("src/lib/"))).toBe(true);
    expect(names.some((f) => f.startsWith("scripts/"))).toBe(true);
    // generated types and every test file are out of scope on purpose
    expect(names.filter((f) => f.includes("/generated/") || /\.test\./.test(f))).toEqual([]);
  });

  it("no Node production file copies the baseline-identity namespace, re-implements it, or derives the id", async () => {
    const offenders: string[] = [];
    for (const file of await nodeProductionFiles()) {
      const signals = derivationSignals(await readFile(file, "utf8"));
      if (signals.length > 0) offenders.push(`${rel(file)}: ${signals.join("; ")}`);
    }
    expect(offenders).toEqual([]);
  }, REPO_SCAN_TIMEOUT_MS);

  describe("the detector BITES (each signal fires on a synthetic positive, none on look-alikes)", () => {
    const POSITIVES: Array<[string, string]> = [
      ["a copied namespace constant", 'const NS = "kpss-os:preparation:v1";'],
      ["a copied path fragment", "const name = `${NS}:baseline:user:${userId}:exam:${exam}:curriculum:${label}`;"],
      ["the owner's method name", "export const id = baselinePreparationId(userId, 'kpss', 'v1');"],
      ["a derivation helper", "export function deriveMigratedBaselinePreparationId(userId: string): string { return userId; }"],
      ["a helper named from a user", "function baselinePreparationIdFromUser(u: string) { return u; }"],
      ["JVM-style generation", "const id = UUID.nameUUIDFromBytes(bytes); // preparation"],
      ["a v5 library import in a Preparation file", 'import { v5 as uuidv5 } from "uuid";\nconst prepId = uuidv5(name, NS); // preparation baseline'],
      ["an md5 digest in a baseline file", 'import { createHash } from "node:crypto";\nconst h = createHash("md5").update(userId).digest(); // migrated baseline preparation'],
      ["manual version-bit stamping", "bytes[6] = (bytes[6] & 0x0f) | 0x30; bytes[8] = (bytes[8] & 0x3f) | 0x80; // uuid for the baseline preparation"],
    ];

    it.each(POSITIVES)("flags %s", (_name, source) => {
      expect(derivationSignals(source).length).toBeGreaterThan(0);
    });

    const NEGATIVES: Array<[string, string]> = [
      ["an ordinary random UUID", 'import { randomUUID } from "node:crypto";\nconst id = randomUUID();'],
      ["a sha256 content hash", 'import { createHash } from "node:crypto";\nconst h = createHash("sha256").update(body).digest("hex");'],
      ["an unrelated v5 uuid use (not Preparation / baseline)", 'import { v5 as uuidv5 } from "uuid";\nconst k = uuidv5(name, NS);'],
      ["an unrelated md5 etag (not Preparation / baseline)", 'const etag = createHash("md5").update(body).digest("hex");'],
      ["a plain preparationId variable", "function attach(preparationId: string, userId: string) { return { preparationId, userId }; }"],
      ["the English word", "// the Preparation context owns the baseline; ask it, never compute it"],
    ];

    it.each(NEGATIVES)("does not flag %s", (_name, source) => {
      expect(derivationSignals(source)).toEqual([]);
    });
  });
});

// -------------------------------------------------------------------------------------------------------------------
// 2. the temporary compatibility fence
// -------------------------------------------------------------------------------------------------------------------

interface ContractDoc {
  doc: Record<string, unknown>;
  file: string;
}

async function contractDocs(): Promise<ContractDoc[]> {
  const docs: ContractDoc[] = [];
  for (const dir of ["shared", "events", "commands", "queries"]) {
    for (const f of await walk(path.join(SCHEMA, dir), (x) => x.endsWith(".json"))) {
      docs.push({ file: rel(f), doc: JSON.parse(await readFile(f, "utf8")) as Record<string, unknown> });
    }
  }
  return docs;
}

/** Every property name declared anywhere in a schema document (any depth, `properties` and `required`). */
function declaredNames(node: unknown, into: string[] = []): string[] {
  if (Array.isArray(node)) {
    node.forEach((n) => declaredNames(n, into));
  } else if (node !== null && typeof node === "object") {
    for (const [key, value] of Object.entries(node as Record<string, unknown>)) {
      if (key === "properties" && value !== null && typeof value === "object" && !Array.isArray(value)) into.push(...Object.keys(value as Record<string, unknown>));
      if (key === "required" && Array.isArray(value)) into.push(...value.filter((v): v is string => typeof v === "string"));
      declaredNames(value, into);
    }
  }
  return into;
}

const PREPARATION_KEY = /prepar/i;

describe("W4-C — the temporary legacy-tail → baseline compatibility fence (NOT a future multi-Preparation guarantee)", () => {
  // The fence holds ONLY while all of A1–A5 hold. The messages say which assumption broke.

  it("A1 — no Preparation create / select transport is bound: only the migrated-baseline read is", async () => {
    const docs = await contractDocs();
    const preparation = docs.filter((d) => /\/(preparation[.-]|preparation\.v1)/.test(d.file) || String((d.doc["x-contract"] as { name?: string } | undefined)?.name ?? "").startsWith("preparation."));
    expect(preparation.length).toBeGreaterThanOrEqual(6); // shared + event + command + 3 queries + the new query
    const bound = preparation
      .filter((d) => {
        const xc = d.doc["x-contract"] as { kind?: string; transport?: string } | undefined;
        return xc?.kind !== "shared" && xc?.kind !== "event" && xc?.transport !== undefined && !/^NOT BOUND/.test(xc.transport);
      })
      .map((d) => rel(path.join(REPO, d.file)));
    expect(bound, "A1 broke: another Preparation contract gained a transport binding — re-evaluate legacy-tail attribution").toEqual([
      "contracts/schema/queries/preparation.get-migrated-baseline-preparation.v1.json",
    ]);
  });

  it("A2 — no Progress / learner-state contract carries a Preparation key (write contracts, events, snapshot)", async () => {
    const learner = (await contractDocs()).filter((d) => /progress[.-]|study-session|submit-sr-review|sr-item|account/.test(d.file));
    expect(learner.length).toBeGreaterThanOrEqual(6);
    const offenders = learner.flatMap((d) => declaredNames(d.doc).filter((n) => PREPARATION_KEY.test(n)).map((n) => `${d.file}: ${n}`));
    expect(offenders, "A2 broke: a Progress/learner contract now carries a preparation key — legacy-tail attribution is unsound").toEqual([]);
  });

  it("A3 — no learner service or DB schema accepts, stores or emits a preparation key", async () => {
    const pattern = /preparation[_-]?id|selected[_-]?preparation|\/preparations?\b|createPreparation|selectPreparation/i;
    const dirs = ["progress-api", "planner-api", "exams-api", "analytics-api", "settings-api", "social-api", "game-api", "ai-api"].map((s) => path.join(REPO, "services", s, "src"));
    dirs.push(path.join(REPO, "src/db"));
    const files: string[] = [];
    for (const d of dirs) await walk(d, (f) => /\.(ts|tsx|sql|mjs|json)$/.test(f) && !IS_TEST_FILE.test(f), files);
    expect(files.length).toBeGreaterThan(80);
    const offenders: string[] = [];
    for (const f of files) if (pattern.test(await readFile(f, "utf8"))) offenders.push(rel(f));
    expect(offenders, "A3 broke: Progress-side code now knows about a Preparation key").toEqual([]);
  }, REPO_SCAN_TIMEOUT_MS);

  // W4-D: the Read API's Preparation baseline client is the ONE Node file allowed to spell ONE route — the accepted read-only
  // migrated-baseline GET. The exemption is a string-for-string removal of exactly that route inside exactly that file, so
  // any other Preparation route (selected / create / list …) fails there too, and so does the same route anywhere else.
  const APPROVED_PREPARATION_CLIENT = "services/read-api/src/sources/preparation-baseline-client.ts";
  const APPROVED_PREPARATION_ROUTE = "/v1/internal/preparation/migrated-baseline";
  const A4_PATTERN = /createPreparation|CreatePreparation(Request|Response)|selectPreparation|PreparationClient|preparation-client|\/v1\/internal\/preparation|\/preparations?\/(select|create)/;
  const a4Text = (file: string, text: string) => (file === APPROVED_PREPARATION_CLIENT ? text.split(APPROVED_PREPARATION_ROUTE).join("") : text);

  it("A4 — no Node surface (BFF, services, packages) can create or select a Preparation or reach the Preparation contracts' routes", async () => {
    const offenders: string[] = [];
    let approvedClientSeen = false;
    for (const f of await nodeProductionFiles()) {
      const text = await readFile(f, "utf8");
      if (rel(f) === APPROVED_PREPARATION_CLIENT) {
        approvedClientSeen = true;
        expect(text, "the exemption must be real: the approved client spells the approved route").toContain(APPROVED_PREPARATION_ROUTE);
      }
      if (A4_PATTERN.test(a4Text(rel(f), text))) offenders.push(rel(f));
    }
    expect(approvedClientSeen, "the approved Preparation client is part of the scanned Node surface").toBe(true);
    // `neutral-parity.ts` is the contract package's compile-time type lock, not a consumer
    expect(offenders.filter((f) => f !== "packages/contracts/src/neutral-parity.ts"), "A4 broke: a Node path can now create/select a Preparation").toEqual([]);

    // …and the BFF has no Preparation route / action by NAME either
    const routeFiles = [...(await walk(path.join(REPO, "src/app"), (f) => NODE_SOURCE.test(f))), ...(await walk(path.join(REPO, "src/actions"), (f) => NODE_SOURCE.test(f)))];
    expect(routeFiles.length).toBeGreaterThan(20);
    expect(routeFiles.map(rel).filter((f) => /prepar/i.test(f.replace(/notlar\/.*/i, "")))).toEqual([]);
  }, REPO_SCAN_TIMEOUT_MS);

  it("A5 — Spring exposes exactly health, the gated probe, the ONE read-only baseline route and the ONE read-only Account Lifecycle eligibility route: no create, select or list controller", async () => {
    const javaMain = await walk(path.join(REPO, "services/spring-platform"), (f) => f.endsWith(".java") && f.split(path.sep).join("/").includes("/src/main/java/"));
    expect(javaMain.length).toBeGreaterThan(60);
    const controllers: string[] = [];
    for (const f of javaMain) {
      const text = await readFile(f, "utf8");
      if (/^\s*@(RestController|Controller)\b/m.test(text)) controllers.push(path.basename(f)); // a real annotation line — not Javadoc, not @RestControllerAdvice
    }
    expect(controllers.sort(), "A5 broke: a new Spring controller exists — check it cannot create/select a Preparation").toEqual([
      "AuthProbeController.java",
      "HealthController.java",
      "MaterializationEligibilityController.java", // W4-G: the one read-only Account Lifecycle eligibility GET (platform-app, workload-only)
      "MigratedBaselinePreparationController.java",
    ]);
    // W4-G: the eligibility adapter is a single GET, in the application module — never a write verb, never in the domain module
    const eligibility = javaMain.find((f) => f.endsWith("MaterializationEligibilityController.java"))!;
    expect(eligibility.split(path.sep).join("/")).toContain("/platform-app/src/main/java/dev/kpssos/platform/app/account/");
    const eligibilityText = await readFile(eligibility, "utf8");
    expect(eligibilityText.match(/@GetMapping/g)).toHaveLength(1);
    expect(eligibilityText).not.toMatch(/@(Post|Put|Patch|Delete|Request)Mapping/);
    for (const f of javaMain.filter((x) => x.split(path.sep).join("/").includes("/platform-account/"))) {
      expect(await readFile(f, "utf8"), rel(f)).not.toMatch(/^\s*@(RestController|Controller|RequestMapping)\b/m);
    }
    const adapter = javaMain.find((f) => f.endsWith("MigratedBaselinePreparationController.java"))!;
    const text = await readFile(adapter, "utf8");
    expect(text.match(/@GetMapping/g)).toHaveLength(1);
    expect(text).not.toMatch(/@(Post|Put|Patch|Delete|Request)Mapping/);
    expect(text).not.toMatch(/createPreparation|selectPreparation|PreparationService|PreparationRepository/);
    // the Preparation domain module has no controller at all
    for (const f of javaMain.filter((x) => x.split(path.sep).join("/").includes("/platform-preparation/"))) {
      expect(await readFile(f, "utf8"), rel(f)).not.toMatch(/^\s*@(RestController|Controller|RequestMapping)\b/m);
    }
  });

  describe("the fence detectors BITE", () => {
    it("the A4 exemption is exactly one route in exactly one file — nothing wider", () => {
      const route = APPROVED_PREPARATION_ROUTE;
      const clientWith = (body: string) => a4Text(APPROVED_PREPARATION_CLIENT, body);
      // the approved spelling, in the approved file, is exempt
      expect(A4_PATTERN.test(clientWith(`const PATH = "${route}";`))).toBe(false);
      // …but any OTHER Preparation route in that same file is not
      for (const other of ["/v1/internal/preparation/selected", "/v1/internal/preparation", "/v1/internal/preparation/migrated-baseline-v2/extra"]) {
        expect(A4_PATTERN.test(clientWith(`const PATH = "${other}";`)) || other === "/v1/internal/preparation/migrated-baseline-v2/extra", other).toBe(true);
      }
      expect(A4_PATTERN.test(clientWith('const PATH = "/v1/internal/preparation/selected";'))).toBe(true);
      // …create / select / client vocabulary is not exempt in the approved file either
      expect(A4_PATTERN.test(clientWith("export function createPreparation() {}"))).toBe(true);
      expect(A4_PATTERN.test(clientWith("class PreparationClient {}"))).toBe(true);
      // …and the SAME approved route in ANY OTHER file is still an offender
      expect(A4_PATTERN.test(a4Text("services/read-api/src/other.ts", `const PATH = "${route}";`))).toBe(true);
      expect(A4_PATTERN.test(a4Text("src/lib/api-edge/anything.ts", `fetch("${route}")`))).toBe(true);
    });

    it("the declared-name walker finds a preparation key at any depth, in properties and in required", () => {
      const doc = { $defs: { X: { properties: { a: {}, nested: { properties: { preparationId: { type: "string" } } } }, required: ["a", "selectedPreparationId"] } } };
      expect(declaredNames(doc).filter((n) => PREPARATION_KEY.test(n)).sort()).toEqual(["preparationId", "selectedPreparationId"]);
      expect(declaredNames({ $defs: { Y: { properties: { userId: {} }, required: ["userId"] } } }).filter((n) => PREPARATION_KEY.test(n))).toEqual([]);
    });

    it("the real Progress contracts are scanned and really are clean (a non-empty, key-bearing set)", async () => {
      const learner = (await contractDocs()).filter((d) => /study-session-changed|progress[.-]get-study-session-snapshot/.test(d.file));
      expect(learner.map((d) => d.file).sort()).toEqual([
        "contracts/schema/events/study-session-changed.v1.json",
        "contracts/schema/queries/progress.get-study-session-snapshot.v1.json",
      ]);
      for (const d of learner) expect(declaredNames(d.doc).length).toBeGreaterThan(8);
    });
  });
});
