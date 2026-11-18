/**
 * W7-K (WAVE7_EXECUTION_BRIEF §4 "W7-K", §2 T12) — the LOCAL-only operator launcher of the Learning reconciliation:
 * runs the platform-app entry point `dev.kpssos.platform.app.learning.parity.LearningParityCli` (a fresh
 * `progress.get-learning-baseline` page against the Spring Learning datastore) and relays its exit code.
 *
 *   0 = CLEAN, 1 = drift (MISMATCH / LAGGING), 2 = refused (missing / unknown argument, a non-local URL, a missing
 *   secret), 3 = failed (incl. a missing or stale recorded classpath: never a skip, T17), 4 = NO_COMPARABLE_LEARNERS.
 *
 * Safety:
 *  - OFF unless invoked explicitly; every JDBC URL must name ONE local host and the baseline URL a loopback host — refused
 *    here BEFORE anything is spawned, and again by the Java side;
 *  - it opens no connection itself and reads no database URL from the environment: URLs are arguments only (C25);
 *  - the baseline credential and the three passwords are only passed through from the environment, never placed on a
 *    command line.
 *
 * The Java classpath is the one platform-app's own build recorded (`services/spring-platform/platform-app/target/w7k/
 * classpath.txt`, written by `LearningParityClasspathExportTest`); the JVM is the one that ran that build
 * (`java-home.txt` next to it) unless `--java` names another. No Maven run, no download.
 *
 * Usage:
 *   KPSS_PLATFORM_LEARNING_BASELINE_CREDENTIAL=... KPSS_LEARNING_PARITY_DB_PASSWORD=... \
 *   KPSS_CURRICULUM_PARITY_DB_PASSWORD=... [KPSS_KE_PARITY_DB_PASSWORD=...] npx tsx scripts/learning/run-parity.ts \
 *     --baseline-url http://127.0.0.1:<port> --learning-jdbc-url jdbc:postgresql://127.0.0.1:<port>/<db> --learning-user <role> \
 *     --curriculum-jdbc-url ... --curriculum-user ... [--ke-jdbc-url ... --ke-user ...] --consumer <shadow consumer> \
 *     --out <report.json> [--sample-out <file>] [--record] [--test-profile] [--page-size n] [--lag-retries n]
 *     [--classpath-file <file>] [--java <java executable>]
 */

import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { assertLocalJdbcUrl } from "../ke/run-parity";

export const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
export const LEARNING_PARITY_CLI_CLASS = "dev.kpssos.platform.app.learning.parity.LearningParityCli";
export const DEFAULT_CLASSPATH_FILE = path.join(REPO_ROOT, "services/spring-platform/platform-app/target/w7k/classpath.txt");
export const SECRET_ENVS = [
  "KPSS_PLATFORM_LEARNING_BASELINE_CREDENTIAL",
  "KPSS_LEARNING_PARITY_DB_PASSWORD",
  "KPSS_CURRICULUM_PARITY_DB_PASSWORD",
  "KPSS_KE_PARITY_DB_PASSWORD",
] as const;
export const EXIT_REFUSED = 2;
export const EXIT_FAILED = 3;
export const RESULT_PREFIX = "LEARNING-PARITY ";

export class LearningParityRefusedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "LearningParityRefusedError";
  }
}

const LOOPBACK = new Set(["127.0.0.1", "localhost", "[::1]"]);

/** Accepts only `http://<loopback host>[:port][/path]` with no credentials, query or fragment. */
export function assertLocalBaselineUrl(url: string | undefined): string {
  const refuse = (reason: string): never => {
    throw new LearningParityRefusedError(`--baseline-url refused: ${reason}. Only a LOCAL progress-api is allowed.`);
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

const FLAGS = new Set(["--record", "--test-profile"]);
const PASSTHROUGH_VALUED = [
  "--baseline-url", "--learning-jdbc-url", "--learning-user", "--curriculum-jdbc-url", "--curriculum-user", "--ke-jdbc-url", "--ke-user",
  "--consumer", "--out", "--sample-out", "--page-size", "--lag-retries",
] as const;
const VALUED = new Set<string>([...PASSTHROUGH_VALUED, "--classpath-file", "--java"]);
const REQUIRED = ["--baseline-url", "--learning-jdbc-url", "--learning-user", "--curriculum-jdbc-url", "--curriculum-user", "--consumer", "--out"];

export interface LearningParityOptions {
  readonly values: ReadonlyMap<string, string>;
  readonly flags: ReadonlySet<string>;
  readonly classpathFile: string;
  readonly java?: string;
}

/** Parses and validates the launcher arguments (no file system or process access). */
export function parseLearningParityArgs(argv: readonly string[]): LearningParityOptions {
  const values = new Map<string, string>();
  const flags = new Set<string>();
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]!;
    if (FLAGS.has(a)) {
      flags.add(a);
    } else if (VALUED.has(a)) {
      const value = argv[i + 1];
      if (value === undefined || value.startsWith("--")) throw new LearningParityRefusedError(`${a} needs a value`);
      if (values.has(a)) throw new LearningParityRefusedError(`${a} is given twice`);
      values.set(a, value);
      i++;
    } else {
      throw new LearningParityRefusedError(`unknown argument ${a.startsWith("--") ? a : "(positional)"}`);
    }
  }
  for (const required of REQUIRED) {
    if (!values.has(required)) throw new LearningParityRefusedError(`${required} is required`);
  }
  if (values.has("--ke-jdbc-url") !== values.has("--ke-user")) throw new LearningParityRefusedError("--ke-jdbc-url and --ke-user go together");
  assertLocalBaselineUrl(values.get("--baseline-url"));
  for (const flag of ["--learning-jdbc-url", "--curriculum-jdbc-url", "--ke-jdbc-url"]) {
    if (values.has(flag)) assertLocalJdbcUrl(values.get(flag), flag);
  }
  return { values, flags, classpathFile: values.get("--classpath-file") ?? DEFAULT_CLASSPATH_FILE, java: values.get("--java") };
}

/** The arguments of `LearningParityCli` (always `--enable`: this launcher IS the explicit invocation). */
export function learningParityCliArgs(options: LearningParityOptions): string[] {
  const args = ["--enable"];
  for (const flag of PASSTHROUGH_VALUED) {
    const v = options.values.get(flag);
    if (v !== undefined) args.push(flag, v);
  }
  for (const flag of [...options.flags].sort()) args.push(flag);
  return args;
}

/** The JVM and classpath platform-app's build recorded, or why they are unavailable. */
export type LearningJavaRuntime = { readonly java: string; readonly classpath: string } | { readonly missing: string };

export function resolveLearningJavaRuntime(classpathFile: string = DEFAULT_CLASSPATH_FILE, javaOverride?: string): LearningJavaRuntime {
  const rebuild = "re-run `node mvn-fast.mjs platform-app -Dtest=LearningParityClasspathExportTest` (or `mvnw -pl platform-app -am verify`)";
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
  const file = path.join(dir, `learning-parity-cp-${process.pid}-${Date.now()}.args`);
  fs.writeFileSync(file, `-cp\n"${classpath.replace(/\\/g, "/").replace(/"/g, "")}"\n`, "utf-8");
  return file;
}

export interface LearningParityRun {
  readonly code: number;
  readonly stdout: string;
  readonly stderr: string;
  /** The parsed `LEARNING-PARITY <json>` line, or null when the CLI printed none. */
  readonly result: Record<string, unknown> | null;
}

export type LauncherEnv = Readonly<Record<string, string | undefined>>;

/** Runs the launcher: validates, then spawns the Java CLI with the secrets passed through from `env`. */
export async function runLearningParity(argv: readonly string[], env: LauncherEnv = process.env): Promise<LearningParityRun> {
  let options: LearningParityOptions;
  try {
    options = parseLearningParityArgs(argv);
  } catch (error) {
    return { code: EXIT_REFUSED, stdout: "", stderr: `run-parity: ${(error as Error).message}\n`, result: null };
  }
  const runtime = resolveLearningJavaRuntime(options.classpathFile, options.java);
  if ("missing" in runtime) return { code: EXIT_FAILED, stdout: "", stderr: `run-parity: ${runtime.missing}\n`, result: null };

  const argFile = writeClasspathArgFile(runtime.classpath);
  const childEnv: Record<string, string | undefined> = { PATH: env.PATH, SystemRoot: env.SystemRoot, TEMP: env.TEMP, TMP: env.TMP };
  for (const name of SECRET_ENVS) if (env[name]) childEnv[name] = env[name];
  try {
    return await new Promise<LearningParityRun>((resolve, reject) => {
      const child = spawn(runtime.java, [`@${argFile}`, LEARNING_PARITY_CLI_CLASS, ...learningParityCliArgs(options)], {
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
  const run = await runLearningParity(argv);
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
