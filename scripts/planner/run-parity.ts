/**
 * W8-K (WAVE8_EXECUTION_BRIEF §4 "W8-K", §2 T12) — the LOCAL-only operator launcher of the §M33 Planner reconciliation:
 * runs the platform-app entry point `dev.kpssos.platform.app.planner.parity.PlannerParityCli` (a fresh
 * `planner.get-planner-baseline` page against the Spring Planner datastore, plus the recorded facts on the local event
 * backbone) and relays its exit code.
 *
 *   0 = CLEAN, 1 = not clean (DRIFT, or NOT_COMPARED when a learner still lags), 2 = refused (missing / unknown argument,
 *   a non-local URL, a missing secret), 3 = failed (incl. a missing or stale recorded classpath: never a skip, T17),
 *   4 = NO_COMPARABLE_LEARNERS.
 *
 * Safety:
 *  - OFF unless invoked explicitly; every JDBC URL must name ONE local host and the baseline URL a loopback host — refused
 *    here BEFORE anything is spawned, and again by the Java side;
 *  - it opens no connection itself and reads no database URL from the environment: URLs are arguments only;
 *  - the baseline credential and the two passwords are only passed through from the environment, never placed on a
 *    command line.
 *
 * The Java classpath is the one platform-app's own build recorded (`services/spring-platform/platform-app/target/w8k/
 * classpath.txt`, written by `PlannerParityClasspathExportTest`); the JVM is the one that ran that build
 * (`java-home.txt` next to it) unless `--java` names another. No Maven run, no download.
 *
 * Usage:
 *   KPSS_PLATFORM_PLANNER_BASELINE_CREDENTIAL=... KPSS_PLANNER_PARITY_DB_PASSWORD=... KPSS_PLANNER_PARITY_BACKBONE_PASSWORD=... \
 *   npx tsx scripts/planner/run-parity.ts \
 *     --baseline-url http://127.0.0.1:<port> --planner-jdbc-url jdbc:postgresql://127.0.0.1:<port>/<db> --planner-user <role> \
 *     --backbone-jdbc-url ... --backbone-user ... --consumer <shadow consumer> --run-key <backfill run key> \
 *     --as-of <YYYY-MM-DD> --program-corpus <planner-differential-corpus.json> --out <report.json> \
 *     [--record] [--page-size n] [--lag-retries n] [--classpath-file <file>] [--java <java executable>]
 */

import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { assertLocalJdbcUrl } from "../ke/run-parity";

export const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
export const PLANNER_PARITY_CLI_CLASS = "dev.kpssos.platform.app.planner.parity.PlannerParityCli";
export const DEFAULT_CLASSPATH_FILE = path.join(REPO_ROOT, "services/spring-platform/platform-app/target/w8k/classpath.txt");
export const DEFAULT_PROGRAM_CORPUS = path.join(
  REPO_ROOT,
  "services/spring-platform/platform-planner/src/test/resources/w8q/planner-differential-corpus.json",
);
export const SECRET_ENVS = [
  "KPSS_PLATFORM_PLANNER_BASELINE_CREDENTIAL",
  "KPSS_PLANNER_PARITY_DB_PASSWORD",
  "KPSS_PLANNER_PARITY_BACKBONE_PASSWORD",
] as const;
export const EXIT_REFUSED = 2;
export const EXIT_FAILED = 3;
export const RESULT_PREFIX = "PLANNER-PARITY ";

export class PlannerParityRefusedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PlannerParityRefusedError";
  }
}

const LOOPBACK = new Set(["127.0.0.1", "localhost", "[::1]"]);

/** Accepts only `http://<loopback host>[:port][/path]` with no credentials, query or fragment. */
export function assertLocalPlannerBaselineUrl(url: string | undefined): string {
  const refuse = (reason: string): never => {
    throw new PlannerParityRefusedError(`--baseline-url refused: ${reason}. Only a LOCAL planner-api is allowed.`);
  };
  if (!url || !url.trim()) return refuse("the URL is not set");
  let parsed: URL;
  try {
    parsed = new URL(url.trim());
  } catch {
    return refuse("not a URL");
  }
  if (parsed.protocol !== "http:") return refuse("not an http:// URL");
  if (!LOOPBACK.has(parsed.hostname.toLowerCase())) return refuse("the URL names a non-loopback host");
  if (parsed.username || parsed.password || parsed.search || parsed.hash) return refuse("the URL carries credentials, a query or a fragment");
  return url.trim();
}

const FLAGS = new Set(["--record"]);
const PASSTHROUGH_VALUED = [
  "--baseline-url", "--planner-jdbc-url", "--planner-user", "--backbone-jdbc-url", "--backbone-user", "--consumer", "--run-key",
  "--as-of", "--program-corpus", "--out", "--page-size", "--lag-retries",
] as const;
const VALUED = new Set<string>([...PASSTHROUGH_VALUED, "--classpath-file", "--java"]);
const REQUIRED = [
  "--baseline-url", "--planner-jdbc-url", "--planner-user", "--backbone-jdbc-url", "--backbone-user", "--consumer", "--run-key", "--as-of", "--out",
];

export interface PlannerParityOptions {
  readonly values: ReadonlyMap<string, string>;
  readonly flags: ReadonlySet<string>;
  readonly classpathFile: string;
  readonly java?: string;
}

/** Parses and validates the launcher arguments (no file system or process access). `--program-corpus` defaults to W8-Q's. */
export function parsePlannerParityArgs(argv: readonly string[]): PlannerParityOptions {
  const values = new Map<string, string>();
  const flags = new Set<string>();
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]!;
    if (FLAGS.has(a)) {
      flags.add(a);
    } else if (VALUED.has(a)) {
      const value = argv[i + 1];
      if (value === undefined || value.startsWith("--")) throw new PlannerParityRefusedError(`${a} needs a value`);
      if (values.has(a)) throw new PlannerParityRefusedError(`${a} is given twice`);
      values.set(a, value);
      i++;
    } else {
      throw new PlannerParityRefusedError(`unknown argument ${a.startsWith("--") ? a : "(positional)"}`);
    }
  }
  for (const required of REQUIRED) {
    if (!values.has(required)) throw new PlannerParityRefusedError(`${required} is required`);
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(values.get("--as-of")!)) throw new PlannerParityRefusedError("--as-of must be an ISO date (YYYY-MM-DD)");
  if (!values.has("--program-corpus")) values.set("--program-corpus", DEFAULT_PROGRAM_CORPUS);
  assertLocalPlannerBaselineUrl(values.get("--baseline-url"));
  for (const flag of ["--planner-jdbc-url", "--backbone-jdbc-url"]) assertLocalJdbcUrl(values.get(flag), flag);
  return { values, flags, classpathFile: values.get("--classpath-file") ?? DEFAULT_CLASSPATH_FILE, java: values.get("--java") };
}

/** The arguments of `PlannerParityCli` (always `--enable`: this launcher IS the explicit invocation). */
export function plannerParityCliArgs(options: PlannerParityOptions): string[] {
  const args = ["--enable"];
  for (const flag of PASSTHROUGH_VALUED) {
    const v = options.values.get(flag);
    if (v !== undefined) args.push(flag, v);
  }
  for (const flag of [...options.flags].sort()) args.push(flag);
  return args;
}

/** The JVM and classpath platform-app's build recorded, or why they are unavailable. */
export type PlannerJavaRuntime = { readonly java: string; readonly classpath: string } | { readonly missing: string };

export function resolvePlannerJavaRuntime(classpathFile: string = DEFAULT_CLASSPATH_FILE, javaOverride?: string): PlannerJavaRuntime {
  const rebuild = "re-run `node mvn-fast.mjs platform-app -Dtest=PlannerParityClasspathExportTest`";
  if (!fs.existsSync(classpathFile)) return { missing: `no recorded classpath at ${path.relative(REPO_ROOT, classpathFile)} — ${rebuild}` };
  const classpath = fs.readFileSync(classpathFile, "utf-8").trim();
  if (classpath === "") return { missing: "the recorded classpath is empty" };
  const gone = classpath.split(path.delimiter).filter((entry) => entry !== "" && !fs.existsSync(entry));
  if (gone.length > 0) return { missing: `${gone.length} recorded classpath entr${gone.length === 1 ? "y no longer exists" : "ies no longer exist"} — ${rebuild}` };
  let java = javaOverride;
  if (java === undefined) {
    const homeFile = path.join(path.dirname(classpathFile), "java-home.txt");
    const home = fs.existsSync(homeFile) ? fs.readFileSync(homeFile, "utf-8").trim() : "";
    const candidate = home === "" ? "" : path.join(home, "bin", process.platform === "win32" ? "java.exe" : "java");
    java = candidate !== "" && fs.existsSync(candidate) ? candidate : "java";
  }
  return { java, classpath };
}

/** A JDK `@argfile` holding `-cp <classpath>` (a long classpath exceeds the Windows command-line limit). */
export function writeClasspathArgFile(classpath: string, dir: string = os.tmpdir()): string {
  const file = path.join(dir, `planner-parity-cp-${process.pid}-${Date.now()}.args`);
  fs.writeFileSync(file, `-cp\n"${classpath.replace(/\\/g, "/").replace(/"/g, "")}"\n`, "utf-8");
  return file;
}

export interface PlannerParityRun {
  readonly code: number;
  readonly stdout: string;
  readonly stderr: string;
  /** The parsed `PLANNER-PARITY <json>` line, or null when the CLI printed none. */
  readonly result: Record<string, unknown> | null;
}

export type LauncherEnv = Readonly<Record<string, string | undefined>>;

/** Runs the launcher: validates, then spawns the Java CLI with the secrets passed through from `env`. */
export async function runPlannerParity(argv: readonly string[], env: LauncherEnv = process.env): Promise<PlannerParityRun> {
  let options: PlannerParityOptions;
  try {
    options = parsePlannerParityArgs(argv);
  } catch (error) {
    return { code: EXIT_REFUSED, stdout: "", stderr: `run-parity: ${(error as Error).message}\n`, result: null };
  }
  const runtime = resolvePlannerJavaRuntime(options.classpathFile, options.java);
  if ("missing" in runtime) return { code: EXIT_FAILED, stdout: "", stderr: `run-parity: ${runtime.missing}\n`, result: null };

  const argFile = writeClasspathArgFile(runtime.classpath);
  const childEnv: Record<string, string | undefined> = { PATH: env.PATH, SystemRoot: env.SystemRoot, TEMP: env.TEMP, TMP: env.TMP };
  for (const name of SECRET_ENVS) if (env[name]) childEnv[name] = env[name];
  try {
    return await new Promise<PlannerParityRun>((resolve, reject) => {
      const child = spawn(runtime.java, [`@${argFile}`, PLANNER_PARITY_CLI_CLASS, ...plannerParityCliArgs(options)], {
        env: childEnv as NodeJS.ProcessEnv,
        windowsHide: true,
      });
      let stdout = "";
      let stderr = "";
      child.stdout.setEncoding("utf-8").on("data", (chunk: string) => (stdout += chunk));
      child.stderr.setEncoding("utf-8").on("data", (chunk: string) => (stderr += chunk));
      child.on("error", reject);
      child.on("close", (code) => {
        const line = stdout.split(/\r?\n/).find((l) => l.startsWith(RESULT_PREFIX));
        resolve({ code: code ?? EXIT_FAILED, stdout, stderr, result: line ? (JSON.parse(line.slice(RESULT_PREFIX.length)) as Record<string, unknown>) : null });
      });
    });
  } finally {
    fs.rmSync(argFile, { force: true });
  }
}

async function main(argv: readonly string[]): Promise<number> {
  const run = await runPlannerParity(argv);
  if (run.stdout) process.stdout.write(run.stdout);
  if (run.stderr) process.stderr.write(run.stderr);
  return run.code;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  main(process.argv.slice(2)).then(
    (code) => process.exit(code),
    (error: unknown) => {
      console.error(error instanceof Error ? `${error.name}: ${error.message}` : String(error));
      process.exit(EXIT_FAILED);
    },
  );
}
