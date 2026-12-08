/**
 * W7-X — launches and talks to the SPRING half of the cross-runtime Learning shadow e2e (WAVE7_EXECUTION_BRIEF §4 W7-X):
 * the test-only Java driver `dev.kpssos.platform.app.it.support.LearningShadowE2EDriver` (platform-app test classes),
 * started with the classpath and JVM that platform-app's own build recorded (`services/spring-platform/platform-app/
 * target/w7k/classpath.txt`, written by W7-K's `LearningParityClasspathExportTest`; resolved by
 * `scripts/learning/run-parity.ts` → `resolveLearningJavaRuntime`). No Maven run, no download.
 *
 * Protocol (the `CrossRuntimeNode` one, with Node as the driving side): the driver prints ONE `XRT-READY <json>` line once
 * its PostgreSQL 17 container exists, then answers each JSON command written to its stdin (one per line) with ONE
 * `XRT-RESULT <json>` line. Commands are sent one at a time. Every other JVM output goes to its stderr.
 *
 * T17: nothing here skips. A missing classpath record, a missing driver class in it or no Docker engine is a FAILURE
 * reason ({@link learningDriverPrerequisites}); the e2e fails with it, it never prints a skip.
 * Placement: under `__tests__` (Core-runtime boundary scan treats it as test code); not a vitest file.
 */

import { spawn, spawnSync, type ChildProcessWithoutNullStreams } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import readline from "node:readline";
import { DEFAULT_CLASSPATH_FILE, REPO_ROOT, resolveLearningJavaRuntime, writeClasspathArgFile } from "../../../../scripts/learning/run-parity";

export const LEARNING_DRIVER_CLASS = "dev.kpssos.platform.app.it.support.LearningShadowE2EDriver";
const DRIVER_CLASS_FILE = `${LEARNING_DRIVER_CLASS.replace(/\./g, "/")}.class`;

/** What the driver announces once ready (local URLs and synthetic credentials of its throwaway container). */
export interface LearningDriverReady {
  /** postgres:// admin URL of the container's `postgres` database (Node creates its own databases from it). */
  readonly adminUrl: string;
  /** The fixed loopback base URL every `startApp {http: true}` application listens on. */
  readonly springBaseUrl: string;
  readonly coreCredential: string;
  readonly readApiCredential: string;
  /** The `platform-learning` Stage-1 credential the backfill sends to progress-api's baseline route. */
  readonly baselineCredential: string;
  readonly learningRole: string;
  readonly curriculumRole: string;
  readonly keRole: string;
  readonly rolePassword: string;
  /** The shadow consumer name (the cursor key K's `--consumer` must name). */
  readonly consumer: string;
}

export type LearningDriverResult = Record<string, unknown> & { ok: boolean; error?: string };

export type JavaRuntime = { readonly java: string; readonly classpath: string };

/** True when a Docker engine answers (the driver's PostgreSQL 17 is a Testcontainers container). */
export function dockerAvailable(): boolean {
  try {
    const r = spawnSync("docker", ["version", "--format", "{{.Server.Version}}"], { encoding: "utf-8", timeout: 20_000, windowsHide: true });
    return r.status === 0 && r.stdout.trim() !== "";
  } catch {
    return false;
  }
}

/**
 * The JVM + classpath to launch the driver with, or the FAILURE reason (never a skip, T17): no recorded classpath, a stale
 * entry, the driver class absent from the recorded test classes, or no Docker engine.
 */
export function learningDriverPrerequisites(classpathFile: string = DEFAULT_CLASSPATH_FILE): JavaRuntime | { readonly missing: string } {
  const runtime = resolveLearningJavaRuntime(classpathFile);
  if ("missing" in runtime) return runtime;
  const entries = runtime.classpath.split(path.delimiter).filter((e) => e !== "");
  const hasDriver = entries.some((entry) => fs.existsSync(path.join(entry, DRIVER_CLASS_FILE)));
  if (!hasDriver) {
    return { missing: `${LEARNING_DRIVER_CLASS} is not on the recorded platform-app test classpath — rebuild platform-app (node mvn-fast.mjs platform-app)` };
  }
  if (!dockerAvailable()) return { missing: "no Docker engine answers (the Spring half needs PostgreSQL 17 via Testcontainers)" };
  return runtime;
}

export class LearningDriver {
  private readonly pending: ((line: string) => void)[] = [];
  private stderr = "";
  private exited = false;

  private constructor(
    private readonly child: ChildProcessWithoutNullStreams,
    private readonly argFile: string,
    readonly ready: LearningDriverReady,
  ) {}

  /** Starts the driver and waits (bounded) for its `XRT-READY` line. */
  static async start(runtime: JavaRuntime, timeoutMs = 300_000): Promise<LearningDriver> {
    const argFile = writeClasspathArgFile(runtime.classpath);
    // cwd = the repository root: the driver resolves W7-D2's fixtures and W7-C's golden by repo-relative path (T9)
    const child = spawn(runtime.java, [`@${argFile}`, LEARNING_DRIVER_CLASS], { windowsHide: true, env: process.env, cwd: REPO_ROOT });
    let stderr = "";
    const keep = (chunk: string) => {
      stderr += chunk;
      if (stderr.length > 400_000) stderr = stderr.slice(-200_000);
    };
    child.stderr.setEncoding("utf-8").on("data", keep);
    const rl = readline.createInterface({ input: child.stdout });
    let ready: LearningDriverReady;
    try {
      ready = await new Promise<LearningDriverReady>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error(`the Learning driver never became ready:\n${stderr.slice(-4000)}`)), timeoutMs);
        const onLine = (line: string) => {
          if (line.startsWith("XRT-READY ")) {
            clearTimeout(timer);
            rl.off("line", onLine);
            resolve(JSON.parse(line.slice("XRT-READY ".length)) as LearningDriverReady);
          }
        };
        rl.on("line", onLine);
        child.on("exit", (code) => {
          clearTimeout(timer);
          reject(new Error(`the Learning driver exited (${code}) before ready:\n${stderr.slice(-4000)}`));
        });
      });
    } catch (err) {
      child.kill();
      fs.rmSync(argFile, { force: true });
      throw err;
    }
    const driver = new LearningDriver(child, argFile, ready);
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

  /** The tail of the driver's stderr (Spring / Testcontainers logs), for failure messages. */
  stderrTail(chars = 6000): string {
    return this.stderr.slice(-chars);
  }

  /** Sends one command and returns its result; a driver-side failure ({@code ok: false}) throws. */
  async send(command: Record<string, unknown>, timeoutMs = 600_000): Promise<LearningDriverResult> {
    if (this.exited) throw new Error(`the Learning driver is not running:\n${this.stderrTail()}`);
    const line = await new Promise<string>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`the Learning driver did not answer ${String(command.cmd)}:\n${this.stderrTail()}`)), timeoutMs);
      this.pending.push((l) => {
        clearTimeout(timer);
        resolve(l);
      });
      this.child.stdin.write(`${JSON.stringify(command)}\n`);
    });
    if (line === "") throw new Error(`the Learning driver exited during ${String(command.cmd)}:\n${this.stderrTail()}`);
    const result = JSON.parse(line.slice("XRT-RESULT ".length)) as LearningDriverResult;
    if (!result.ok) throw new Error(`the Learning driver failed ${String(command.cmd)}: ${result.error}\n${this.stderrTail(3000)}`);
    return result;
  }

  /** Asks the driver to clean up (applications, container) and exit; kills it if it does not within a bounded time. */
  async stop(): Promise<void> {
    try {
      if (!this.exited) await this.send({ cmd: "shutdown" }, 120_000);
    } catch {
      // fall through to the kill
    } finally {
      if (!this.exited) this.child.kill();
      fs.rmSync(this.argFile, { force: true });
    }
  }
}
