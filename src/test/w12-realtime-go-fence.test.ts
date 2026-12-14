/**
 * @fileoverview W12-F — Realtime Game Go tree & env-name fence
 * (WAVE12_EXECUTION_BRIEF §2 D-W12-10, D-W12-12, D-W12-13; §4 "W12-F" bullets 1 & 3).
 *
 * Enforces:
 *  1. `services/realtime-game/**` (`.go`, `go.mod`) holds NO DB credential, driver (`database/sql`, `lib/pq`, `pgx`),
 *     `postgres://` URI, Game Core DB name (`kpss_game`), `GAME_DATABASE_URL`, or any `DATABASE_URL` token, and no
 *     `x-service-caller` value other than `realtime-game`.
 *  2. Carve-out: `DATABASE_URL` may appear ONLY in `services/realtime-game/internal/config/forbidden_env.go`, ONLY once,
 *     inside one string-literal `const`. Every other banned token stays banned even in that file.
 *  3. `go.mod`'s `require` set equals `docs/architecture/WAVE12_GO_MODULES.json` (absent file => empty list).
 *  4. Env names: no `REALTIME_GAME_*` or `W12_*` env var name ends in `DATABASE_URL`.
 *  5. Every rule bites on real planted fixtures under `src/test/w12-realtime-fence-fixtures/`.
 */

import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const GO_TREE_DIR = path.join(REPO_ROOT, "services/realtime-game");
const GO_MODULES_FILE = path.join(REPO_ROOT, "docs/architecture/WAVE12_GO_MODULES.json");
const FIXTURES_DIR = path.join(REPO_ROOT, "src/test/w12-realtime-fence-fixtures");

const CARVE_OUT_REL = "services/realtime-game/internal/config/forbidden_env.go";

export interface GoTreeFile {
  /** Repo-relative posix path (e.g. `services/realtime-game/internal/config/forbidden_env.go`). */
  readonly path: string;
  readonly text: string;
}

export interface GoTreeViolation {
  readonly file: string;
  readonly rule: string;
  readonly detail: string;
}

const BANNED_ALWAYS_RULES: ReadonlyArray<{ readonly rule: string; readonly pattern: RegExp }> = [
  { rule: "banned-driver:database/sql", pattern: /\bdatabase\/sql\b/ },
  { rule: "banned-driver:lib/pq", pattern: /\blib\/pq\b/ },
  { rule: "banned-driver:pgx", pattern: /\bpgx\b/ },
  { rule: "banned-uri:postgres", pattern: /postgres(?:ql)?:\/\//i },
  { rule: "banned-db-name:kpss_game", pattern: /\bkpss_game\b/i },
  { rule: "banned-env:GAME_DATABASE_URL", pattern: /\bGAME_DATABASE_URL\b/ },
];

const DATABASE_URL_RE = /DATABASE_URL/g;
const CONST_DATABASE_URL_LINE_RE = /^\s*(?:const\s+[A-Za-z_][A-Za-z0-9_]*\s*(?:string\s*)?=\s*"[^"\n]*DATABASE_URL[^"\n]*"\s*|[A-Za-z_][A-Za-z0-9_]*\s*(?:string\s*)?=\s*"[^"\n]*DATABASE_URL[^"\n]*"\s*)$/;
const CALLER_HEADER_RE = /x-service-caller/i;
const QUOTED_LITERAL_RE = /"([^"\n\\]*(?:\\.[^"\n\\]*)*)"|`([^`\n]*)`/g;

/** Scans `.go` files against the W12-F Go tree rules and the single `forbidden_env.go` carve-out. */
export function scanGoFiles(files: readonly GoTreeFile[]): GoTreeViolation[] {
  const violations: GoTreeViolation[] = [];

  for (const file of files) {
    if (!file.path.endsWith(".go")) continue;

    for (const { rule, pattern } of BANNED_ALWAYS_RULES) {
      if (pattern.test(file.text)) {
        violations.push({ file: file.path, rule, detail: `Matched ${rule}` });
      }
    }

    // Check `x-service-caller` pairings on lines mentioning the header.
    const lines = file.text.split(/\r?\n/);
    for (let idx = 0; idx < lines.length; idx++) {
      const line = lines[idx]!;
      if (CALLER_HEADER_RE.test(line)) {
        const literals = [...line.matchAll(QUOTED_LITERAL_RE)]
          .map((m) => m[1] ?? m[2] ?? "")
          .filter((lit) => lit.toLowerCase() !== "x-service-caller");
        for (const lit of literals) {
          if (lit !== "realtime-game") {
            violations.push({
              file: file.path,
              rule: "banned-service-caller",
              detail: `Line ${idx + 1} pairs x-service-caller with ${JSON.stringify(lit)} (only "realtime-game" allowed)`,
            });
          }
        }
      }
    }

    // Check DATABASE_URL occurrences with narrow carve-out in `internal/config/forbidden_env.go`.
    const dbUrlMatches = file.text.match(DATABASE_URL_RE) ?? [];
    if (dbUrlMatches.length > 0) {
      if (file.path !== CARVE_OUT_REL) {
        violations.push({
          file: file.path,
          rule: "banned-token:DATABASE_URL",
          detail: `DATABASE_URL is forbidden outside ${CARVE_OUT_REL}`,
        });
      } else if (dbUrlMatches.length !== 1) {
        violations.push({
          file: file.path,
          rule: "carveout-multiple:DATABASE_URL",
          detail: `DATABASE_URL may appear at most once in ${CARVE_OUT_REL} (found ${dbUrlMatches.length})`,
        });
      } else {
        const matchingLines = lines.filter((l) => l.includes("DATABASE_URL"));
        const line = matchingLines[0] ?? "";
        const inConstBlock = isInsideGoConst(lines, lines.indexOf(line));
        const looksLikeConstString = CONST_DATABASE_URL_LINE_RE.test(line) && (line.trimStart().startsWith("const ") || inConstBlock);
        if (!looksLikeConstString) {
          violations.push({
            file: file.path,
            rule: "carveout-non-const:DATABASE_URL",
            detail: `DATABASE_URL in ${CARVE_OUT_REL} must appear inside a single string-literal const declaration`,
          });
        }
      }
    }
  }

  return violations;
}

function isInsideGoConst(lines: readonly string[], targetIdx: number): boolean {
  let inConst = false;
  for (let i = 0; i <= targetIdx; i++) {
    const trimmed = lines[i]!.trim();
    if (/^const\s*\($/.test(trimmed)) inConst = true;
    else if (inConst && trimmed === ")") inConst = false;
  }
  return inConst;
}

/** Parses required module paths from a `go.mod` file (both single-line `require` and `require ( ... )` blocks). */
export function parseGoModRequires(goModText: string): string[] {
  const modules: string[] = [];
  let inBlock = false;
  for (const rawLine of goModText.split(/\r?\n/)) {
    const noComment = rawLine.replace(/\/\/.*$/, "").trim();
    if (!noComment) continue;
    if (/^require\s*\($/.test(noComment)) {
      inBlock = true;
      continue;
    }
    if (inBlock) {
      if (noComment === ")") {
        inBlock = false;
        continue;
      }
      const mod = noComment.split(/\s+/)[0];
      if (mod) modules.push(mod);
      continue;
    }
    const single = /^require\s+([^\s(]+)\s+\S+/.exec(noComment);
    if (single?.[1]) modules.push(single[1]);
  }
  return modules.sort();
}

/** Loads the approved Go module allow-list (`[]` when `docs/architecture/WAVE12_GO_MODULES.json` is absent). */
export function loadApprovedGoModules(filePath = GO_MODULES_FILE): string[] {
  if (!existsSync(filePath)) return [];
  const parsed = JSON.parse(readFileSync(filePath, "utf8")) as unknown;
  if (Array.isArray(parsed)) return parsed.map(String).sort();
  if (parsed && typeof parsed === "object") {
    const obj = parsed as { modules?: unknown; require?: unknown };
    const list = Array.isArray(obj.modules) ? obj.modules : Array.isArray(obj.require) ? obj.require : [];
    return list.map(String).sort();
  }
  return [];
}

/** Scans text for forbidden `REALTIME_GAME_*DATABASE_URL` or `W12_*DATABASE_URL` env variable names. */
export function findForbiddenW12EnvNames(files: readonly GoTreeFile[]): GoTreeViolation[] {
  const out: GoTreeViolation[] = [];
  const forbiddenEnvRe = /\b((?:REALTIME_GAME|W12)_[A-Z0-9_]*DATABASE_URL)\b/g;
  for (const file of files) {
    for (const m of file.text.matchAll(forbiddenEnvRe)) {
      out.push({
        file: file.path,
        rule: "banned-env-name",
        detail: `Forbidden env name ${m[1]} (no REALTIME_GAME_* or W12_* env may end in DATABASE_URL)`,
      });
    }
  }
  return out;
}

function walkFiles(dir: string, accept: (abs: string) => boolean, acc: string[] = []): string[] {
  if (!existsSync(dir)) return acc;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === "node_modules" || entry.name === ".git" || entry.name === "dist" || entry.name === ".next") continue;
    const abs = path.join(dir, entry.name);
    if (entry.isDirectory()) walkFiles(abs, accept, acc);
    else if (accept(abs)) acc.push(abs);
  }
  return acc;
}

const toPosixRel = (abs: string) => path.relative(REPO_ROOT, abs).split(path.sep).join("/");

describe("W12-F — Go tree & env-name fence (§SEC28.2, §M43, D-W12-10, D-W12-13)", () => {
  it("real services/realtime-game tree (if present) obeys every DB/driver/caller/module fence; otherwise absence is asserted", () => {
    const approvedModules = loadApprovedGoModules();
    if (!existsSync(GO_TREE_DIR)) {
      expect(existsSync(GO_TREE_DIR)).toBe(false);
      return;
    }

    const goFiles: GoTreeFile[] = walkFiles(GO_TREE_DIR, (f) => f.endsWith(".go")).map((abs) => ({
      path: toPosixRel(abs),
      text: readFileSync(abs, "utf8"),
    }));
    expect(goFiles.length).toBeGreaterThan(0);
    expect(scanGoFiles(goFiles)).toEqual([]);

    const goModPath = path.join(GO_TREE_DIR, "go.mod");
    expect(existsSync(goModPath)).toBe(true);
    const actualModules = parseGoModRequires(readFileSync(goModPath, "utf8"));
    expect(actualModules).toEqual(approvedModules);
  });

  it("no REALTIME_GAME_* or W12_* env var in services/, scripts/, or src/test/w12-realtime/ ends in DATABASE_URL", () => {
    const scanRoots = [
      path.join(REPO_ROOT, "services"),
      path.join(REPO_ROOT, "scripts"),
      path.join(REPO_ROOT, "src/test/w12-realtime"),
    ];
    const files: GoTreeFile[] = [];
    for (const root of scanRoots) {
      for (const abs of walkFiles(root, (f) => /\.(ts|tsx|mts|js|mjs|go)$/.test(f))) {
        const rel = toPosixRel(abs);
        if (rel.startsWith("services/spring-platform/")) continue;
        files.push({ path: rel, text: readFileSync(abs, "utf8") });
      }
    }
    expect(findForbiddenW12EnvNames(files)).toEqual([]);
  });

  describe("BITE proofs on planted fixtures under src/test/w12-realtime-fence-fixtures/", () => {
    const loadBite = (name: string) => readFileSync(path.join(FIXTURES_DIR, "go-bites", name), "utf8");

    it("passes on the clean fixture tree (valid carve-out + realtime-game caller + approved go.mod)", () => {
      const cleanRoot = path.join(FIXTURES_DIR, "go-clean");
      const cleanFiles: GoTreeFile[] = walkFiles(cleanRoot, (f) => f.endsWith(".go")).map((abs) => ({
        path: `services/realtime-game/${path.relative(cleanRoot, abs).split(path.sep).join("/")}`,
        text: readFileSync(abs, "utf8"),
      }));
      expect(cleanFiles.length).toBe(2);
      expect(scanGoFiles(cleanFiles)).toEqual([]);
      expect(parseGoModRequires(readFileSync(path.join(cleanRoot, "go.mod"), "utf8"))).toEqual([]);
    });

    it.each([
      ["bad-database-sql.go", "services/realtime-game/internal/bad/sql.go", "banned-driver:database/sql"],
      ["bad-lib-pq.go", "services/realtime-game/internal/bad/pq.go", "banned-driver:lib/pq"],
      ["bad-pgx.go", "services/realtime-game/internal/bad/pgx.go", "banned-driver:pgx"],
      ["bad-postgres-uri.go", "services/realtime-game/internal/bad/uri.go", "banned-uri:postgres"],
      ["bad-kpss-game.go", "services/realtime-game/internal/bad/dbname.go", "banned-db-name:kpss_game"],
      ["bad-game-db-url.go", "services/realtime-game/internal/bad/gamedb.go", "banned-env:GAME_DATABASE_URL"],
      ["bad-db-url-other-file.go", "services/realtime-game/internal/other/leak.go", "banned-token:DATABASE_URL"],
      ["bad-carveout-twice.go", CARVE_OUT_REL, "carveout-multiple:DATABASE_URL"],
      ["bad-carveout-nonconst.go", CARVE_OUT_REL, "carveout-non-const:DATABASE_URL"],
      ["bad-carveout-plus-pgx.go", CARVE_OUT_REL, "banned-driver:pgx"],
      ["bad-caller-other.go", "services/realtime-game/internal/gamecore/bad.go", "banned-service-caller"],
    ] as const)("flags %s (%s)", (fixtureFile, simulatedPath, expectedRule) => {
      const violations = scanGoFiles([{ path: simulatedPath, text: loadBite(fixtureFile) }]);
      expect(violations.map((v) => v.rule)).toContain(expectedRule);
    });

    it("flags an unlisted module in go.mod when WAVE12_GO_MODULES allow-list is empty", () => {
      const reqs = parseGoModRequires(loadBite("bad-go.mod"));
      expect(reqs).toEqual(["github.com/gorilla/websocket"]);
      expect(reqs).not.toEqual([]);
    });

    it("flags forbidden REALTIME_GAME_*DATABASE_URL and W12_*DATABASE_URL env names while allowing W12_LIVE_PG_URL", () => {
      expect(
        findForbiddenW12EnvNames([
          { path: "services/realtime-game/internal/config/bad.go", text: loadBite("bad-env-realtime-db.go") },
          { path: "src/test/w12-realtime/bad.ts", text: 'const x = process.env.W12_LIVE_PG_DATABASE_URL;' },
        ]).map((v) => v.rule),
      ).toEqual(["banned-env-name", "banned-env-name"]);

      expect(
        findForbiddenW12EnvNames([
          {
            path: "src/test/w12-realtime/good.ts",
            text: "const url = process.env.W12_LIVE_PG_URL; const req = process.env.W12_LIVE_PG_REQUIRED; const goReq = process.env.W12_GO_REQUIRED;",
          },
          {
            path: "services/realtime-game/internal/config/good.go",
            text: 'const dir = "REALTIME_GAME_CHECKPOINT_DIR"; const j = "REALTIME_GAME_FINALIZE_JOURNAL_DIR";',
          },
        ]),
      ).toEqual([]);
    });
  });
});
