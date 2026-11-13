/**
 * W5-I (WAVE5_EXECUTION_BRIEF §4 "W5-I", §7 W6-3) — the LOCAL-only operator launcher of the Knowledge Engine parity
 * harness: runs the Spring entry point `dev.kpssos.platform.knowledgeengine.parity.KeParityCli` (watermark
 * reconciliation of a Core authoring-snapshot export against the Spring Knowledge Engine datastore; it never drives the
 * unwired shadow consumer) and relays its exit code.
 *
 *   0 = CLEAN, 1 = DRIFT, 2 = refused (missing / unknown argument, a non-local URL, no password, no build), 3 = failed.
 *
 * Safety:
 *  - OFF unless invoked explicitly; every URL must name ONE local host (localhost / 127.0.0.0/8 / ::1 / *.localhost) and
 *    is refused here BEFORE anything is spawned (and again by the Java side);
 *  - it opens no database connection itself and reads no database URL from the environment: Spring never connects to
 *    Core — the Core side is the snapshot directory `scripts/ke/export-authoring-snapshot.ts` wrote;
 *  - the password is only passed through from the environment (`KPSS_KE_PARITY_DB_PASSWORD`), never placed on a
 *    command line.
 *
 * The Java classpath is the one the Knowledge Engine module's own build recorded
 * (`services/spring-platform/platform-knowledge-engine/target/w5i-e2e/classpath.txt`, written by
 * `KeShadowE2EClasspathExportTest` during `mvnw -pl platform-knowledge-engine -am verify`); the JVM is the one that ran
 * that build (`java-home.txt` next to it) unless `--java` names another. No Maven run, no download.
 *
 * Usage (after a shadow drain: the W5-I exit check; before a re-backfill / rebase: the OPTIONAL operator check of W6-3):
 *   KPSS_KE_PARITY_DB_PASSWORD=... npx tsx scripts/ke/run-parity.ts \
 *     --snapshot-dir <export dir> --ke-jdbc-url jdbc:postgresql://127.0.0.1:<port>/<ke db> --ke-user <runtime role> \
 *     --out <artifact.json> [--record] [--classpath-file <file>] [--java <java executable>]
 */

import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

export const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
export const KE_PARITY_CLI_CLASS = "dev.kpssos.platform.knowledgeengine.parity.KeParityCli";
export const DEFAULT_CLASSPATH_FILE = path.join(REPO_ROOT, "services/spring-platform/platform-knowledge-engine/target/w5i-e2e/classpath.txt");
export const KE_PASSWORD_ENV = "KPSS_KE_PARITY_DB_PASSWORD";
export const EXIT_REFUSED = 2;
export const RESULT_PREFIX = "KE-PARITY ";

export class RunParityRefusedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "RunParityRefusedError";
  }
}

const LOCAL_HOSTNAMES = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);

function isLocalHostname(hostname: string): boolean {
  const host = hostname.toLowerCase();
  if (LOCAL_HOSTNAMES.has(host) || host.endsWith(".localhost")) return true;
  return /^127\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.test(host) && host.split(".").every((part) => Number(part) <= 255);
}

/**
 * The only query parameters accepted (lower-cased). pgjdbc lets URL parameters override the connection target (`host`,
 * `PGHOST`, `PGPORT`, `PGDBNAME`, `service`, `socketFactory`, ...), so every other parameter is refused — the same
 * allow-list as the Java side (`KeLocalJdbcUrl.ALLOWED_QUERY_PARAMETERS`).
 */
export const ALLOWED_QUERY_PARAMETERS: ReadonlySet<string> = new Set(["sslmode", "applicationname", "connecttimeout", "sockettimeout", "logintimeout", "loggerlevel"]);

/**
 * Accepts only `jdbc:postgresql://<one local host>[:port]/<db>[?<allow-listed parameters>]`; throws
 * {@link RunParityRefusedError} otherwise (never echoes the URL).
 */
export function assertLocalJdbcUrl(url: string | undefined, what: string): string {
  const refuse = (reason: string): never => {
    throw new RunParityRefusedError(`${what} refused: ${reason}. Only a LOCAL, disposable database is allowed.`);
  };
  if (!url || !url.trim()) return refuse("the JDBC URL is not set");
  const trimmed = url.trim();
  if (!trimmed.toLowerCase().startsWith("jdbc:postgresql://")) return refuse("the URL is not a jdbc:postgresql:// URL");
  const rest = trimmed.slice("jdbc:postgresql://".length);
  const authority = rest.split(/[/?]/, 1)[0] ?? "";
  if (authority === "") return refuse("the URL names no host");
  if (authority.includes(",")) return refuse("the URL names more than one host");
  if (authority.includes("@")) return refuse("the URL carries credentials");
  const host = authority.startsWith("[") ? authority.slice(0, authority.indexOf("]") + 1) : authority.split(":")[0]!;
  if (!host || !isLocalHostname(host)) return refuse("the URL names a non-local host");
  if (rest.includes("#")) return refuse("the URL carries a fragment");
  const q = rest.indexOf("?");
  const query = q < 0 ? "" : rest.slice(q + 1);
  if (query !== "") {
    for (const parameter of query.split("&")) {
      const eq = parameter.indexOf("=");
      const name = (eq < 0 ? parameter : parameter.slice(0, eq)).trim().toLowerCase();
      if (name === "") return refuse("the URL carries an empty query parameter");
      if (!ALLOWED_QUERY_PARAMETERS.has(name)) return refuse(`the URL carries a query parameter outside the allow-list [${[...ALLOWED_QUERY_PARAMETERS].sort().join(", ")}]`);
    }
  }
  return trimmed;
}

export interface RunParityOptions {
  readonly snapshotDir: string;
  readonly keJdbcUrl: string;
  readonly keUser: string;
  readonly out: string;
  readonly record: boolean;
  readonly classpathFile: string;
  readonly java?: string;
}

const FLAGS = new Set(["--record"]);
const VALUED = new Set(["--snapshot-dir", "--ke-jdbc-url", "--ke-user", "--out", "--classpath-file", "--java"]);

/** Parses and validates the launcher arguments (no file system or process access). */
export function parseRunParityArgs(argv: readonly string[]): RunParityOptions {
  const values = new Map<string, string>();
  let record = false;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]!;
    if (FLAGS.has(a)) {
      record = true;
    } else if (VALUED.has(a)) {
      const value = argv[i + 1];
      if (value === undefined || value.startsWith("--")) throw new RunParityRefusedError(`${a} needs a value`);
      if (values.has(a)) throw new RunParityRefusedError(`${a} is given twice`);
      values.set(a, value);
      i++;
    } else {
      throw new RunParityRefusedError(`unknown argument ${a.startsWith("--") ? a : "(positional)"}`);
    }
  }
  for (const required of ["--snapshot-dir", "--ke-jdbc-url", "--ke-user", "--out"]) {
    if (!values.has(required)) throw new RunParityRefusedError(`${required} is required`);
  }
  return {
    snapshotDir: values.get("--snapshot-dir")!,
    keJdbcUrl: assertLocalJdbcUrl(values.get("--ke-jdbc-url"), "--ke-jdbc-url"),
    keUser: values.get("--ke-user")!,
    out: values.get("--out")!,
    record,
    classpathFile: values.get("--classpath-file") ?? DEFAULT_CLASSPATH_FILE,
    java: values.get("--java"),
  };
}

/** The arguments of `KeParityCli` for `options` (always `--enable`: this launcher IS the explicit invocation). */
export function keParityCliArgs(options: RunParityOptions): string[] {
  const args = ["--enable", "--snapshot-dir", options.snapshotDir, "--ke-jdbc-url", options.keJdbcUrl, "--ke-user", options.keUser, "--out", options.out];
  if (options.record) args.push("--record");
  return args;
}

/** The JVM and classpath the Knowledge Engine build recorded, or the reason they are unavailable. */
export type KeJavaRuntime = { readonly java: string; readonly classpath: string } | { readonly missing: string };

export function resolveKeJavaRuntime(classpathFile: string = DEFAULT_CLASSPATH_FILE, javaOverride?: string): KeJavaRuntime {
  if (!fs.existsSync(classpathFile)) {
    return { missing: `no recorded classpath at ${path.relative(REPO_ROOT, classpathFile)} — run \`mvnw -pl platform-knowledge-engine -am verify\` first` };
  }
  const classpath = fs.readFileSync(classpathFile, "utf-8").trim();
  if (classpath === "") return { missing: "the recorded classpath is empty" };
  const gone = classpath.split(path.delimiter).filter((entry) => entry !== "" && !fs.existsSync(entry));
  if (gone.length > 0) {
    return { missing: `${gone.length} recorded classpath entr${gone.length === 1 ? "y no longer exists" : "ies no longer exist"} (a cleaned target/?) — re-run \`mvnw -pl platform-knowledge-engine -am verify\`` };
  }
  let java = javaOverride;
  if (java === undefined) {
    const homeFile = path.join(path.dirname(classpathFile), "java-home.txt");
    const home = fs.existsSync(homeFile) ? fs.readFileSync(homeFile, "utf-8").trim() : "";
    const candidate = home === "" ? "" : path.join(home, "bin", process.platform === "win32" ? "java.exe" : "java");
    java = candidate !== "" && fs.existsSync(candidate) ? candidate : "java";
  }
  return { java, classpath };
}

/**
 * Writes a JDK `@argfile` holding `-cp <classpath>` (a long classpath exceeds the Windows command-line limit) and
 * returns its path. Forward slashes only, so the argfile's backslash escaping never applies.
 */
export function writeClasspathArgFile(classpath: string, dir: string = os.tmpdir()): string {
  const file = path.join(dir, `ke-parity-cp-${process.pid}-${Date.now()}.args`);
  const quoted = `"${classpath.replace(/\\/g, "/").replace(/"/g, "")}"`;
  fs.writeFileSync(file, `-cp\n${quoted}\n`, "utf-8");
  return file;
}

/** The outcome of one launch. */
export interface KeParityRun {
  readonly code: number;
  readonly stdout: string;
  readonly stderr: string;
  /** The parsed `KE-PARITY <json>` line, or null when the CLI printed none. */
  readonly result: Record<string, unknown> | null;
}

/** The environment the launcher reads (only the password variable and the process basics are used). */
export type LauncherEnv = Readonly<Record<string, string | undefined>>;

/** Runs the launcher: validates, then spawns the Java CLI with the password passed through from `env`. */
export async function runKeParity(argv: readonly string[], env: LauncherEnv = process.env): Promise<KeParityRun> {
  let options: RunParityOptions;
  try {
    options = parseRunParityArgs(argv);
  } catch (error) {
    return { code: EXIT_REFUSED, stdout: "", stderr: `run-parity: ${(error as Error).message}\n`, result: null };
  }
  const refused = (message: string): KeParityRun => ({ code: EXIT_REFUSED, stdout: "", stderr: `run-parity: ${message}\n`, result: null });
  if (!env[KE_PASSWORD_ENV]) return refused(`${KE_PASSWORD_ENV} is not set`);
  const runtime = resolveKeJavaRuntime(options.classpathFile, options.java);
  if ("missing" in runtime) return refused(runtime.missing);

  const argFile = writeClasspathArgFile(runtime.classpath);
  const childEnv: Record<string, string | undefined> = { PATH: env.PATH, SystemRoot: env.SystemRoot, TEMP: env.TEMP, TMP: env.TMP, [KE_PASSWORD_ENV]: env[KE_PASSWORD_ENV] };
  try {
    return await new Promise<KeParityRun>((resolve, reject) => {
      const child = spawn(runtime.java, [`@${argFile}`, KE_PARITY_CLI_CLASS, ...keParityCliArgs(options)], { env: childEnv as NodeJS.ProcessEnv, windowsHide: true });
      let stdout = "";
      let stderr = "";
      child.stdout.setEncoding("utf-8").on("data", (chunk: string) => (stdout += chunk));
      child.stderr.setEncoding("utf-8").on("data", (chunk: string) => (stderr += chunk));
      child.on("error", reject);
      child.on("close", (code) => {
        const line = stdout.split(/\r?\n/).find((l) => l.startsWith(RESULT_PREFIX));
        resolve({ code: code ?? 3, stdout, stderr, result: line ? (JSON.parse(line.slice(RESULT_PREFIX.length)) as Record<string, unknown>) : null });
      });
    });
  } finally {
    fs.rmSync(argFile, { force: true });
  }
}

async function main(argv: readonly string[]): Promise<number> {
  const run = await runKeParity(argv);
  if (run.stdout) process.stdout.write(run.stdout);
  if (run.stderr) process.stderr.write(run.stderr);
  return run.code;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  main(process.argv.slice(2)).then(
    (code) => process.exit(code),
    (error: unknown) => {
      console.error(error instanceof Error ? `${error.name}: ${error.message}` : String(error));
      process.exit(3);
    },
  );
}
