/**
 * W5-I — launches and talks to the SPRING half of the cross-runtime shadow e2e: the test-only Java driver
 * `dev.kpssos.platform.knowledgeengine.parity.KeShadowE2EDriver` (platform-knowledge-engine test classes), started with
 * the classpath and JVM the Knowledge Engine build recorded (`scripts/ke/run-parity.ts` → `resolveKeJavaRuntime`).
 *
 * Protocol (the `CrossRuntimeNode` one, with Node as the driving side): the driver prints ONE `XRT-READY <json>` line
 * when its throwaway databases exist, then answers each JSON command written to its stdin (one per line) with ONE
 * `XRT-RESULT <json>` line. Commands are sent one at a time.
 */

import { spawn, spawnSync, type ChildProcessWithoutNullStreams } from "node:child_process";
import fs from "node:fs";
import readline from "node:readline";
import { writeClasspathArgFile, type KeJavaRuntime } from "../../../scripts/ke/run-parity";

export const DRIVER_CLASS = "dev.kpssos.platform.knowledgeengine.parity.KeShadowE2EDriver";

/** What the driver announces once ready (local URLs and synthetic credentials of its throwaway databases). */
export interface DriverReady {
  readonly adminUrl: string;
  readonly backboneUrl: string;
  readonly backboneJdbcUrl: string;
  readonly backboneReaderUser: string;
  readonly backboneReaderPassword: string;
  readonly keJdbcUrl: string;
  readonly keDatabase: string;
  readonly runtimeUser: string;
  readonly runtimePassword: string;
}

export type DriverResult = Record<string, unknown> & { ok: boolean; error?: string };

/** True when a Docker engine answers (the driver's PostgreSQL 17 is a Testcontainers container). */
export function dockerAvailable(): boolean {
  try {
    const r = spawnSync("docker", ["version", "--format", "{{.Server.Version}}"], { encoding: "utf-8", timeout: 20_000, windowsHide: true });
    return r.status === 0 && r.stdout.trim() !== "";
  } catch {
    return false;
  }
}

export class SpringDriver {
  private readonly pending: ((line: string) => void)[] = [];
  private stderr = "";
  private exited = false;

  private constructor(
    private readonly child: ChildProcessWithoutNullStreams,
    private readonly argFile: string,
    readonly ready: DriverReady,
  ) {}

  /** Starts the driver and waits (bounded) for its `XRT-READY` line. */
  static async start(runtime: Extract<KeJavaRuntime, { java: string }>, timeoutMs = 240_000): Promise<SpringDriver> {
    const argFile = writeClasspathArgFile(runtime.classpath);
    const child = spawn(runtime.java, [`@${argFile}`, DRIVER_CLASS], { windowsHide: true, env: process.env });
    let stderr = "";
    child.stderr.setEncoding("utf-8").on("data", (chunk: string) => {
      stderr += chunk;
      if (stderr.length > 200_000) stderr = stderr.slice(-100_000);
    });
    const rl = readline.createInterface({ input: child.stdout });
    const ready = await new Promise<DriverReady>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`the Spring driver never became ready:\n${stderr.slice(-4000)}`)), timeoutMs);
      const onLine = (line: string) => {
        if (line.startsWith("XRT-READY ")) {
          clearTimeout(timer);
          rl.off("line", onLine);
          resolve(JSON.parse(line.slice("XRT-READY ".length)) as DriverReady);
        }
      };
      rl.on("line", onLine);
      child.on("exit", (code) => {
        clearTimeout(timer);
        reject(new Error(`the Spring driver exited (${code}) before ready:\n${stderr.slice(-4000)}`));
      });
    });
    const driver = new SpringDriver(child, argFile, ready);
    driver.stderr = stderr;
    child.stderr.on("data", (chunk: string) => {
      driver.stderr = (driver.stderr + chunk).slice(-100_000);
    });
    child.on("exit", () => {
      driver.exited = true;
      for (const waiter of driver.pending.splice(0)) waiter("");
    });
    rl.on("line", (line) => {
      if (!line.startsWith("XRT-RESULT ")) return;
      driver.pending.shift()?.(line); // an unsolicited result line has no waiter and is dropped
    });
    return driver;
  }

  /** Sends one command and returns its result; a driver-side failure ({@code ok: false}) throws. */
  async send(command: Record<string, unknown>, timeoutMs = 300_000): Promise<DriverResult> {
    if (this.exited) throw new Error(`the Spring driver is not running:\n${this.stderr.slice(-4000)}`);
    const line = await new Promise<string>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`the Spring driver did not answer ${String(command.cmd)}:\n${this.stderr.slice(-4000)}`)), timeoutMs);
      this.pending.push((l) => {
        clearTimeout(timer);
        resolve(l);
      });
      this.child.stdin.write(`${JSON.stringify(command)}\n`);
    });
    if (line === "") throw new Error(`the Spring driver exited during ${String(command.cmd)}:\n${this.stderr.slice(-4000)}`);
    const result = JSON.parse(line.slice("XRT-RESULT ".length)) as DriverResult;
    if (!result.ok) throw new Error(`the Spring driver failed ${String(command.cmd)}: ${result.error}`);
    return result;
  }

  /** Asks the driver to clean up and exit; kills it if it does not within a bounded time. */
  async stop(): Promise<void> {
    try {
      if (!this.exited) await this.send({ cmd: "shutdown" }, 60_000);
    } catch {
      // fall through to the kill
    } finally {
      if (!this.exited) this.child.kill();
      fs.rmSync(this.argFile, { force: true });
    }
  }
}
