/**
 * W9-X — launches and drives the SPRING half of the cross-runtime Assessment E2E proof (WAVE9_EXECUTION_BRIEF §4 "W9-X"):
 * the test-only Java driver `dev.kpssos.platform.app.it.support.AssessmentE2EDriver`, launched with the recorded
 * `platform-app` test classpath (`services/spring-platform/platform-app/target/w9r/classpath.txt`, exported by W9-R's
 * `AssessmentParityClasspathExportTest`; resolved by `scripts/assessment/run-parity.ts`).
 *
 * T17 fail-never-skip: missing classpath, missing driver class, or missing Docker engine is a FAILURE reason.
 * Placement: under `__tests__` (never scanned as Core runtime or test file).
 */

import { spawn, spawnSync, type ChildProcessWithoutNullStreams } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import readline from "node:readline";
import {
  DEFAULT_CLASSPATH_FILE,
  REPO_ROOT,
  resolveAssessmentJavaRuntime,
  writeClasspathArgFile,
} from "../../../../scripts/assessment/run-parity";

export const ASSESSMENT_DRIVER_CLASS = "dev.kpssos.platform.app.it.support.AssessmentE2EDriver";
const DRIVER_CLASS_FILE = `${ASSESSMENT_DRIVER_CLASS.replace(/\./g, "/")}.class`;

export interface AssessmentDriverReady {
  readonly adminUrl: string;
  readonly springBaseUrl: string;
  readonly coreCredential: string;
  readonly baselineCredential: string;
  readonly assessmentRole: string;
  readonly graderRole: string;
  readonly backfillRole: string;
  readonly rolePassword: string;
  readonly backboneReaderRole: string;
  readonly backboneReaderPassword: string;
}

export type AssessmentDriverResult = Record<string, unknown> & { ok: boolean; error?: string };

export type JavaRuntime = { readonly java: string; readonly classpath: string };

export function dockerAvailable(): boolean {
  try {
    const r = spawnSync("docker", ["version", "--format", "{{.Server.Version}}"], {
      encoding: "utf-8",
      timeout: 20_000,
      windowsHide: true,
    });
    return r.status === 0 && r.stdout.trim() !== "";
  } catch {
    return false;
  }
}

/** Resolves JVM + classpath or returns a failure reason (never skips, T17). */
export function assessmentDriverPrerequisites(
  classpathFile: string = DEFAULT_CLASSPATH_FILE,
): JavaRuntime | { readonly missing: string } {
  const runtime = resolveAssessmentJavaRuntime(classpathFile);
  if ("missing" in runtime) return runtime;
  const entries = runtime.classpath.split(path.delimiter).filter((e) => e !== "");
  const hasDriver = entries.some((entry) => fs.existsSync(path.join(entry, DRIVER_CLASS_FILE)));
  if (!hasDriver) {
    return {
      missing: `${ASSESSMENT_DRIVER_CLASS} is not on the recorded platform-app test classpath — rebuild platform-app (node mvn-fast.mjs platform-app)`,
    };
  }
  if (!dockerAvailable()) {
    return { missing: "no Docker engine answers (AssessmentE2EDriver needs PostgreSQL 17 via Testcontainers)" };
  }
  return runtime;
}

export class AssessmentDriver {
  private readonly pending: ((line: string) => void)[] = [];
  private stderr = "";
  private exited = false;

  private constructor(
    private readonly child: ChildProcessWithoutNullStreams,
    private readonly argFile: string,
    readonly ready: AssessmentDriverReady,
  ) {}

  static async start(runtime: JavaRuntime, timeoutMs = 300_000): Promise<AssessmentDriver> {
    const argFile = writeClasspathArgFile(runtime.classpath);
    const child = spawn(runtime.java, [`@${argFile}`, ASSESSMENT_DRIVER_CLASS], {
      windowsHide: true,
      env: process.env,
      cwd: REPO_ROOT,
    });
    let stderr = "";
    const keep = (chunk: string) => {
      stderr += chunk;
      if (stderr.length > 400_000) stderr = stderr.slice(-200_000);
    };
    child.stderr.setEncoding("utf-8").on("data", keep);
    const rl = readline.createInterface({ input: child.stdout });
    let ready: AssessmentDriverReady;
    try {
      ready = await new Promise<AssessmentDriverReady>((resolve, reject) => {
        const timer = setTimeout(
          () => reject(new Error(`AssessmentE2EDriver never became ready:\n${stderr.slice(-4000)}`)),
          timeoutMs,
        );
        const onLine = (line: string) => {
          if (line.startsWith("XRT-READY ")) {
            clearTimeout(timer);
            rl.off("line", onLine);
            resolve(JSON.parse(line.slice("XRT-READY ".length)) as AssessmentDriverReady);
          }
        };
        rl.on("line", onLine);
        child.on("exit", (code) => {
          clearTimeout(timer);
          reject(new Error(`AssessmentE2EDriver exited (${code}) before ready:\n${stderr.slice(-4000)}`));
        });
      });
    } catch (err) {
      child.kill();
      fs.rmSync(argFile, { force: true });
      throw err;
    }

    const driver = new AssessmentDriver(child, argFile, ready);
    driver.stderr = stderr;
    child.stderr.off("data", keep);
    child.stderr.on("data", (chunk: string) => {
      driver.stderr = (driver.stderr + chunk).slice(-200_000);
    });
    child.on("exit", () => {
      driver.exited = true;
      for (const waiter of driver.pending.splice(0)) waiter("");
    });
    rl.on("line", (line) => {
      if (!line.startsWith("XRT-RESULT ")) return;
      driver.pending.shift()?.(line);
    });
    return driver;
  }

  stderrTail(chars = 6000): string {
    return this.stderr.slice(-chars);
  }

  async send(command: Record<string, unknown>, timeoutMs = 600_000): Promise<AssessmentDriverResult> {
    if (this.exited) throw new Error(`AssessmentE2EDriver is not running:\n${this.stderrTail()}`);
    const line = await new Promise<string>((resolve, reject) => {
      const timer = setTimeout(
        () => reject(new Error(`AssessmentE2EDriver timed out on ${String(command.cmd)}:\n${this.stderrTail()}`)),
        timeoutMs,
      );
      this.pending.push((l) => {
        clearTimeout(timer);
        resolve(l);
      });
      this.child.stdin.write(`${JSON.stringify(command)}\n`);
    });
    if (line === "") throw new Error(`AssessmentE2EDriver exited during ${String(command.cmd)}:\n${this.stderrTail()}`);
    const result = JSON.parse(line.slice("XRT-RESULT ".length)) as AssessmentDriverResult;
    if (!result.ok) {
      throw new Error(`AssessmentE2EDriver failed ${String(command.cmd)}: ${result.error}\n${this.stderrTail(3000)}`);
    }
    return result;
  }

  async stop(): Promise<void> {
    try {
      if (!this.exited) await this.send({ cmd: "shutdown" }, 120_000);
    } catch {
      // fall through to kill
    } finally {
      if (!this.exited) this.child.kill();
      fs.rmSync(this.argFile, { force: true });
    }
  }
}
