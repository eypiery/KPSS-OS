/**
 * W9-R (WAVE9_EXECUTION_BRIEF §4 "W9-R") — the LOCAL-only operator launcher of the Assessment parity reconciliation:
 * runs `dev.kpssos.platform.app.assessment.parity.AssessmentParityCli` (`--historical`, `--grading`, `--trend`) and
 * relays its exit code.
 *
 *   0 = CLEAN, 1 = not clean (DRIFT, AMBIGUOUS, SKIPPED_INELIGIBLE), 2 = refused (missing/unknown arg, non-local URL,
 *   missing secret), 3 = failed (incl. missing/stale recorded classpath: never a skip), 4 = NO_COMPARABLE_LEARNERS.
 *
 * Safety:
 *  - OFF unless invoked explicitly; every JDBC URL must name ONE local host and every HTTP URL a loopback host —
 *    refused here BEFORE anything is spawned, and again by the Java side;
 *  - opens no DB connection itself and reads no DB URL from the environment: URLs are arguments only;
 *  - credentials and DB passwords are only passed through from the environment, never placed on a command line.
 */

import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { assertLocalJdbcUrl } from "../ke/run-parity";

export const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
export const ASSESSMENT_PARITY_CLI_CLASS = "dev.kpssos.platform.app.assessment.parity.AssessmentParityCli";
export const DEFAULT_CLASSPATH_FILE = path.join(REPO_ROOT, "services/spring-platform/platform-app/target/w9r/classpath.txt");
export const DEFAULT_GRADING_FIXTURES = path.join(
  REPO_ROOT,
  "services/exams-api/src/__tests__/fixtures/w9-grading-fixtures.v1.json",
);
export const DEFAULT_PINNED_FIXTURE = path.join(
  REPO_ROOT,
  "services/spring-platform/platform-assessment/src/test/resources/w9e/pinned-baseline-questions.v1.json",
);
export const SECRET_ENVS = [
  "KPSS_PLATFORM_ASSESSMENT_BASELINE_CREDENTIAL",
  "KPSS_ASSESSMENT_PARITY_BACKFILL_PASSWORD",
  "KPSS_ASSESSMENT_PARITY_DB_PASSWORD",
  "KPSS_ASSESSMENT_PARITY_GRADER_PASSWORD",
  "KPSS_CORE_TO_EXAMS_CREDENTIAL",
] as const;
export const EXIT_REFUSED = 2;
export const EXIT_FAILED = 3;
export const RESULT_PREFIX = "ASSESSMENT-PARITY ";

export class AssessmentParityRefusedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AssessmentParityRefusedError";
  }
}

const LOOPBACK = new Set(["127.0.0.1", "localhost", "[::1]"]);

/** Accepts only `http://<loopback host>[:port][/path]` with no credentials, query or fragment. */
export function assertLocalAssessmentHttpUrl(url: string | undefined, flag: string = "--baseline-url"): string {
  const refuse = (reason: string): never => {
    throw new AssessmentParityRefusedError(`${flag} refused: ${reason}. Only a LOCAL exams-api is allowed.`);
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
  if (parsed.username || parsed.password || parsed.search || parsed.hash) {
    return refuse("the URL carries credentials, a query or a fragment");
  }
  return url.trim();
}

const FLAGS = new Set(["--historical", "--grading", "--trend"]);
const PASSTHROUGH_VALUED = [
  "--baseline-url",
  "--trend-url",
  "--backfill-jdbc-url",
  "--backfill-user",
  "--assessment-jdbc-url",
  "--assessment-user",
  "--grader-jdbc-url",
  "--grader-user",
  "--run-key",
  "--page-size",
  "--grading-fixtures",
  "--pinned-fixture",
  "--out",
] as const;
const VALUED = new Set<string>([...PASSTHROUGH_VALUED, "--classpath-file", "--java"]);

export interface AssessmentParityOptions {
  readonly values: ReadonlyMap<string, string>;
  readonly flags: ReadonlySet<string>;
  readonly classpathFile: string;
  readonly java?: string;
}

/** Parses and validates launcher arguments (no file system or process access). */
export function parseAssessmentParityArgs(argv: readonly string[]): AssessmentParityOptions {
  const values = new Map<string, string>();
  const flags = new Set<string>();
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]!;
    if (FLAGS.has(a)) {
      flags.add(a);
    } else if (VALUED.has(a)) {
      const value = argv[i + 1];
      if (value === undefined || value.startsWith("--")) {
        throw new AssessmentParityRefusedError(`${a} needs a value`);
      }
      if (values.has(a)) {
        throw new AssessmentParityRefusedError(`${a} is given twice`);
      }
      values.set(a, value);
      i++;
    } else {
      throw new AssessmentParityRefusedError(`unknown argument ${a.startsWith("--") ? a : "(positional)"}`);
    }
  }
  if (!flags.has("--historical") && !flags.has("--grading") && !flags.has("--trend")) {
    throw new AssessmentParityRefusedError("at least one check (--historical, --grading, --trend) is required");
  }
  if (!values.has("--out")) {
    throw new AssessmentParityRefusedError("--out is required");
  }
  if (flags.has("--historical") || flags.has("--trend")) {
    for (const required of ["--baseline-url", "--backfill-jdbc-url", "--backfill-user"]) {
      if (!values.has(required)) {
        throw new AssessmentParityRefusedError(`${required} is required when --historical or --trend is enabled`);
      }
    }
  }
  if (flags.has("--historical") && !values.has("--run-key")) {
    throw new AssessmentParityRefusedError("--run-key is required when --historical is enabled");
  }
  if (flags.has("--grading")) {
    if (!values.has("--grading-fixtures")) values.set("--grading-fixtures", DEFAULT_GRADING_FIXTURES);
    if (!values.has("--pinned-fixture")) values.set("--pinned-fixture", DEFAULT_PINNED_FIXTURE);
  }
  const hasAssessment = values.has("--assessment-jdbc-url") || values.has("--assessment-user");
  const hasGrader = values.has("--grader-jdbc-url") || values.has("--grader-user");
  if (values.has("--assessment-jdbc-url") !== values.has("--assessment-user")) {
    throw new AssessmentParityRefusedError("--assessment-jdbc-url and --assessment-user go together");
  }
  if (values.has("--grader-jdbc-url") !== values.has("--grader-user")) {
    throw new AssessmentParityRefusedError("--grader-jdbc-url and --grader-user go together");
  }
  if (hasAssessment !== hasGrader) {
    throw new AssessmentParityRefusedError("--assessment-* and --grader-* database options go together");
  }
  if (values.has("--baseline-url")) assertLocalAssessmentHttpUrl(values.get("--baseline-url"), "--baseline-url");
  if (values.has("--trend-url")) assertLocalAssessmentHttpUrl(values.get("--trend-url"), "--trend-url");
  for (const flag of ["--backfill-jdbc-url", "--assessment-jdbc-url", "--grader-jdbc-url"]) {
    if (values.has(flag)) assertLocalJdbcUrl(values.get(flag), flag);
  }
  return {
    values,
    flags,
    classpathFile: values.get("--classpath-file") ?? DEFAULT_CLASSPATH_FILE,
    java: values.get("--java"),
  };
}

/** The arguments forwarded to `AssessmentParityCli` (always includes `--enable`). */
export function assessmentParityCliArgs(options: AssessmentParityOptions): string[] {
  const args = ["--enable"];
  for (const flag of [...options.flags].sort()) args.push(flag);
  for (const flag of PASSTHROUGH_VALUED) {
    const v = options.values.get(flag);
    if (v !== undefined) args.push(flag, v);
  }
  return args;
}

export type AssessmentJavaRuntime = { readonly java: string; readonly classpath: string } | { readonly missing: string };

export function resolveAssessmentJavaRuntime(
  classpathFile: string = DEFAULT_CLASSPATH_FILE,
  javaOverride?: string,
): AssessmentJavaRuntime {
  const rebuild = "re-run `node mvn-fast.mjs platform-app -Dtest=AssessmentParityClasspathExportTest`";
  if (!fs.existsSync(classpathFile)) {
    return { missing: `no recorded classpath at ${path.relative(REPO_ROOT, classpathFile)} — ${rebuild}` };
  }
  const classpath = fs.readFileSync(classpathFile, "utf-8").trim();
  if (classpath === "") return { missing: "the recorded classpath is empty" };
  const gone = classpath.split(path.delimiter).filter((entry) => entry !== "" && !fs.existsSync(entry));
  if (gone.length > 0) {
    return {
      missing: `${gone.length} recorded classpath entr${gone.length === 1 ? "y no longer exists" : "ies no longer exist"} — ${rebuild}`,
    };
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

export function writeClasspathArgFile(classpath: string, dir: string = os.tmpdir()): string {
  const file = path.join(dir, `assessment-parity-cp-${process.pid}-${Date.now()}.args`);
  fs.writeFileSync(file, `-cp\n"${classpath.replace(/\\/g, "/").replace(/"/g, "")}"\n`, "utf-8");
  return file;
}

export interface AssessmentParityRun {
  readonly code: number;
  readonly stdout: string;
  readonly stderr: string;
  readonly result: Record<string, unknown> | null;
}

export type LauncherEnv = Readonly<Record<string, string | undefined>>;

export async function runAssessmentParity(argv: readonly string[], env: LauncherEnv = process.env): Promise<AssessmentParityRun> {
  let options: AssessmentParityOptions;
  try {
    options = parseAssessmentParityArgs(argv);
  } catch (error) {
    return { code: EXIT_REFUSED, stdout: "", stderr: `run-parity: ${(error as Error).message}\n`, result: null };
  }
  const runtime = resolveAssessmentJavaRuntime(options.classpathFile, options.java);
  if ("missing" in runtime) {
    return { code: EXIT_FAILED, stdout: "", stderr: `run-parity: ${runtime.missing}\n`, result: null };
  }

  const argFile = writeClasspathArgFile(runtime.classpath);
  const childEnv: Record<string, string | undefined> = { PATH: env.PATH, SystemRoot: env.SystemRoot, TEMP: env.TEMP, TMP: env.TMP };
  for (const name of SECRET_ENVS) if (env[name]) childEnv[name] = env[name];
  try {
    return await new Promise<AssessmentParityRun>((resolve, reject) => {
      const child = spawn(runtime.java, [`@${argFile}`, ASSESSMENT_PARITY_CLI_CLASS, ...assessmentParityCliArgs(options)], {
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
        resolve({
          code: code ?? EXIT_FAILED,
          stdout,
          stderr,
          result: line ? (JSON.parse(line.slice(RESULT_PREFIX.length)) as Record<string, unknown>) : null,
        });
      });
    });
  } finally {
    fs.rmSync(argFile, { force: true });
  }
}

async function main(argv: readonly string[]): Promise<number> {
  const run = await runAssessmentParity(argv);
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
