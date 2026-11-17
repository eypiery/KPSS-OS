/**
 * W9-L (WAVE9_EXECUTION_BRIEF §4 "W9-L") — the drift guard and the regeneration CLI of the frozen Wave 9 fixtures.
 *
 * Thin CLI over the ONE shared capture/oracle module `services/exams-api/src/__tests__/support/w9-legacy-capture.ts`.
 * The seed (`w9-legacy-seed.v1.json`) is the hand-authored INPUT and is never written here; the four derived files are:
 *   - `w9-legacy-output-golden.json`            the unmodified exams-api output over the seed (PGlite, pinned clock);
 *   - `w9-historical-record-hashes.v1.json`     the T7 hash of every live seed record (from the seed, not routes);
 *   - `w9-net-fixtures.v1.json`                 (correct, wrong, blank) -> net from BOTH legacy formula copies;
 *   - `w9-grading-fixtures.v1.json`             >= 20 attempts over the QB baseline pool rev-c46701e1.
 *
 * Usage:
 *   npx tsx scripts/assessment/generate-w9-fixtures.ts --check     # regenerate in memory, exit 1 on any drift
 *   W9_REGENERATE_FIXTURES=1 npx tsx scripts/assessment/generate-w9-fixtures.ts --write
 *                                                                  # rewrite the four files (refused without the flag,
 *                                                                  # and refused unless the source is the capture source)
 *
 * The golden must be captured from the UNMODIFIED exams-api (before W9-B's route lands). Rewriting it after an
 * exams-api edit would make every later parity check self-referential, so `--write` runs read-only git and refuses when:
 *   1. services/exams-api/src has any uncommitted change other than W9-L's own untracked files;
 *   2. HEAD differs from W9_CAPTURE_SOURCE_COMMIT (recorded in the golden as `source.commit`) anywhere under
 *      W9_CAPTURE_SOURCE_PATHS (exams-api/src, packages/service-core/src, packages/contracts/src), apart from W9-L's own
 *      files and package `__tests__/` files, so a COMMITTED exams-api / service-core / contracts change refuses too;
 *   3. packages/service-core/src or packages/contracts/src carry an uncommitted change outside `__tests__/` that is not
 *      named, file by file, in W9_ACCEPT_UNCOMMITTED_PACKAGE_PATHS (comma-separated exact paths; only for a parallel
 *      window where a sibling's in-progress package edit was inspected and shown not to reach the exams routes). There
 *      is no such escape for exams-api or for committed changes.
 * Moving W9_CAPTURE_SOURCE_COMMIT is an explicit lead decision (WAVE9 §7), never part of a regeneration.
 */

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { calculateNet as coreCalculateNet } from "../../src/domain/net";
import { calculateNet as examsApiCalculateNet } from "../../services/exams-api/src/domain/net-calculator";
import {
  W9_CAPTURE_SOURCE_COMMIT,
  W9_CAPTURE_SOURCE_PATHS,
  W9_CORE_NET_COPY,
  W9_EXAMS_NET_COPY,
  W9_GOLDEN_FIXTURE,
  W9_GRADING_FIXTURE,
  W9_HASHES_FIXTURE,
  W9_NET_FIXTURE,
  W9_POOL_RESOURCE,
  W9_SEED_FIXTURE,
  buildW9GradingFixtures,
  buildW9HistoricalRecordHashes,
  buildW9NetFixtures,
  captureW9LegacyGolden,
  parseW9Seed,
  serializeW9Json,
} from "../../services/exams-api/src/__tests__/support/w9-legacy-capture";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const read = (repoPath: string) => fs.readFileSync(path.join(REPO_ROOT, repoPath), "utf8");

/** W9-L's own paths under services/exams-api/src (the only changes `--write` tolerates there). */
const W9L_EXAMS_API_PATHS = [/^services\/exams-api\/src\/__tests__\/(w9-[^/]+|fixtures\/(w9-[^/]+|W9_FIXTURES_README\.md)|support\/w9-[^/]+)$/];

/** Regenerates every derived fixture in memory: repo path -> exact file text. */
async function generateW9Fixtures(): Promise<Map<string, string>> {
  const seed = parseW9Seed(read(W9_SEED_FIXTURE));
  const golden = await captureW9LegacyGolden(seed);
  const files = new Map<string, string>();
  files.set(W9_GOLDEN_FIXTURE, serializeW9Json(golden));
  files.set(W9_HASHES_FIXTURE, serializeW9Json(buildW9HistoricalRecordHashes(seed)));
  files.set(
    W9_NET_FIXTURE,
    serializeW9Json(
      buildW9NetFixtures([
        { source: W9_EXAMS_NET_COPY, calculateNet: examsApiCalculateNet },
        { source: W9_CORE_NET_COPY, calculateNet: coreCalculateNet },
      ]),
    ),
  );
  files.set(W9_GRADING_FIXTURE, serializeW9Json(buildW9GradingFixtures(read(W9_POOL_RESOURCE))));
  return files;
}

const git = (args: readonly string[]) => execFileSync("git", args, { cwd: REPO_ROOT, encoding: "utf8" });
const isW9LOwn = (p: string) => W9L_EXAMS_API_PATHS.some((re) => re.test(p));
const isPackageTest = (p: string) => /^packages\/[^/]+\/src\/(.+\/)?__tests__\//.test(p);
/** Porcelain v1 line -> every path it names (both sides of a rename). */
const porcelainPaths = (line: string) => line.slice(3).trim().split(" -> ").map((p) => p.replace(/^"|"$/g, ""));
const PACKAGE_SOURCE_PATHS = W9_CAPTURE_SOURCE_PATHS.filter((p) => p.startsWith("packages/"));

/** Every reason `--write` must refuse (empty = the capture source is the recorded one). Read-only git only. */
function captureSourceRefusals(acceptedPackagePaths: ReadonlySet<string>): string[] {
  const refusals: string[] = [];
  // 1. Uncommitted exams-api changes: only W9-L's own untracked files are tolerated.
  for (const line of git(["status", "--porcelain", "--untracked-files=all", "--", "services/exams-api/src"]).split("\n")) {
    if (line.trim().length === 0) continue;
    if (line.startsWith("?? ") && porcelainPaths(line).every(isW9LOwn)) continue;
    refusals.push(`uncommitted exams-api change: ${line.trim()}`);
  }
  // 2. Committed changes since the capture commit, in exams-api and the two workspace packages the app imports.
  try {
    git(["cat-file", "-e", `${W9_CAPTURE_SOURCE_COMMIT}^{commit}`]);
  } catch {
    return [...refusals, `capture commit ${W9_CAPTURE_SOURCE_COMMIT} is not in this repository`];
  }
  for (const p of git(["diff", "--name-only", W9_CAPTURE_SOURCE_COMMIT, "HEAD", "--", ...W9_CAPTURE_SOURCE_PATHS]).split("\n")) {
    const file = p.trim();
    if (file.length === 0 || isW9LOwn(file) || isPackageTest(file)) continue;
    refusals.push(`committed since the capture commit ${W9_CAPTURE_SOURCE_COMMIT.slice(0, 7)}: ${file}`);
  }
  // 3. Uncommitted package source changes, unless each one is named exactly.
  for (const line of git(["status", "--porcelain", "--untracked-files=all", "--", ...PACKAGE_SOURCE_PATHS]).split("\n")) {
    if (line.trim().length === 0) continue;
    for (const file of porcelainPaths(line)) {
      if (isPackageTest(file) || acceptedPackagePaths.has(file)) continue;
      refusals.push(`uncommitted package source change: ${line.slice(0, 2)} ${file}`);
    }
  }
  return refusals;
}

/** W9_ACCEPT_UNCOMMITTED_PACKAGE_PATHS: exact package file paths only (never exams-api, a directory or a glob). */
function acceptedUncommittedPackagePaths(): Set<string> {
  const paths = (process.env.W9_ACCEPT_UNCOMMITTED_PACKAGE_PATHS ?? "")
    .split(",")
    .map((p) => p.trim())
    .filter((p) => p.length > 0);
  for (const p of paths) {
    if (!PACKAGE_SOURCE_PATHS.some((root) => p.startsWith(`${root}/`)) || /[*?]|\/$/.test(p)) {
      throw new Error(`W9_ACCEPT_UNCOMMITTED_PACKAGE_PATHS may name only exact files under ${PACKAGE_SOURCE_PATHS.join(", ")}: ${p}`);
    }
  }
  return new Set(paths);
}

async function main(argv: readonly string[]): Promise<number> {
  const mode = argv.includes("--write") ? "write" : argv.includes("--check") ? "check" : null;
  if (mode === null) {
    console.error("usage: generate-w9-fixtures.ts --check | --write (with W9_REGENERATE_FIXTURES=1)");
    return 2;
  }
  if (mode === "write") {
    if (process.env.W9_REGENERATE_FIXTURES !== "1") {
      console.error("[generate-w9-fixtures] refused: --write needs W9_REGENERATE_FIXTURES=1 (the fixtures are frozen)");
      return 2;
    }
    const accepted = acceptedUncommittedPackagePaths();
    const refusals = captureSourceRefusals(accepted);
    if (refusals.length > 0) {
      console.error(
        `[generate-w9-fixtures] refused: the golden must come from the capture source ${W9_CAPTURE_SOURCE_COMMIT.slice(0, 7)} (exams-api unmodified):\n  ${refusals.join("\n  ")}`,
      );
      return 2;
    }
    for (const p of [...accepted].sort()) console.warn(`[generate-w9-fixtures] accepted uncommitted package change (named): ${p}`);
  }
  const files = await generateW9Fixtures();
  let drift = 0;
  for (const [repoPath, text] of files) {
    const absolute = path.join(REPO_ROOT, repoPath);
    if (mode === "write") {
      fs.mkdirSync(path.dirname(absolute), { recursive: true });
      fs.writeFileSync(absolute, text, "utf8");
      console.log(`[generate-w9-fixtures] wrote ${repoPath}`);
      continue;
    }
    const committed = fs.existsSync(absolute) ? fs.readFileSync(absolute, "utf8") : null;
    if (committed === text) {
      console.log(`[generate-w9-fixtures] OK     ${repoPath}`);
    } else {
      drift += 1;
      console.error(`[generate-w9-fixtures] ${committed === null ? "MISSING" : "DRIFT  "} ${repoPath}`);
    }
  }
  if (mode === "check") {
    console.log(drift === 0 ? "[generate-w9-fixtures] no drift (golden, hashes, net, grading)" : `[generate-w9-fixtures] ${drift} file(s) drifted`);
  }
  return drift === 0 ? 0 : 1;
}

main(process.argv.slice(2)).then(
  (code) => process.exit(code),
  (err: unknown) => {
    console.error("[generate-w9-fixtures] failed:", err instanceof Error ? err.message : err);
    process.exit(1);
  },
);
