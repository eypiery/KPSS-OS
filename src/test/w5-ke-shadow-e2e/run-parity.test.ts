/**
 * W5-I — `scripts/ke/run-parity.ts`, the local-only launcher of the parity CLI: argument validation, the local-URL
 * guard, the forwarded CLI arguments, the recorded-runtime lookup and the refusals that happen before anything is
 * spawned. Pure / file-system only — no Java, no database.
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  EXIT_REFUSED,
  KE_PASSWORD_ENV,
  RunParityRefusedError,
  assertLocalJdbcUrl,
  keParityCliArgs,
  parseRunParityArgs,
  resolveKeJavaRuntime,
  runKeParity,
  writeClasspathArgFile,
} from "../../../scripts/ke/run-parity";

const BASE = ["--snapshot-dir", "snap", "--ke-jdbc-url", "jdbc:postgresql://127.0.0.1:54371/ke", "--ke-user", "kpss_knowledge_engine_app", "--out", "out.json"];
const temps: string[] = [];

function tempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "w5i-run-parity-"));
  temps.push(dir);
  return dir;
}

afterEach(() => {
  for (const dir of temps.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

describe("run-parity: the local-only parity launcher", () => {
  it("accepts one local host and refuses everything else without echoing the URL", () => {
    for (const ok of [
      "jdbc:postgresql://localhost/ke",
      "jdbc:postgresql://127.0.0.1:54371/ke?sslmode=disable",
      "jdbc:postgresql://127.10.20.30/ke",
      "jdbc:postgresql://[::1]:5432/ke",
      "jdbc:postgresql://ke.localhost/ke",
      "jdbc:postgresql://localhost/ke?",
      "jdbc:postgresql://localhost/ke?ApplicationName=ke-parity&SSLMODE=disable&loggerLevel=OFF&connectTimeout=5",
    ]) {
      expect(assertLocalJdbcUrl(ok, "t")).toBe(ok);
    }
    for (const bad of [
      undefined,
      "",
      "postgres://127.0.0.1/ke",
      "jdbc:postgresql:///ke",
      "jdbc:postgresql://db.example.com/ke",
      "jdbc:postgresql://127.0.0.1,db.example.com/ke",
      "jdbc:postgresql://u:p@127.0.0.1/ke",
      "jdbc:postgresql://127.0.0.256/ke",
      "jdbc:postgresql://localhost.example.com/ke",
      // pgjdbc lets query parameters override the target: a local authority must not be enough
      "jdbc:postgresql://127.0.0.1:5432/ke?host=db.example.com",
      "jdbc:postgresql://localhost/ke?PGHOST=10.0.0.5&PGPORT=5432",
      "jdbc:postgresql://127.0.0.1:5432/db?PGHOST=evil.example.com&PGPORT=6543",
      "jdbc:postgresql://localhost/ke?sslmode=disable&Host=db.example.com",
      "jdbc:postgresql://localhost/ke?pgport=6543",
      "jdbc:postgresql://localhost/ke?PGDBNAME=other",
      "jdbc:postgresql://localhost/ke?service=prod",
      "jdbc:postgresql://localhost/ke?socketFactory=x.Y&socketFactoryArg=/tmp/s",
      "jdbc:postgresql://localhost/ke?&host=db.example.com",
      "jdbc:postgresql://localhost/ke?%68ost=db.example.com",
      "jdbc:postgresql://localhost/ke#host=db.example.com",
    ]) {
      expect(() => assertLocalJdbcUrl(bad, "t")).toThrow(RunParityRefusedError);
      try {
        assertLocalJdbcUrl(bad, "t");
      } catch (error) {
        if (bad) expect((error as Error).message).not.toContain(bad);
      }
    }
  });

  it("parses a complete invocation and forwards it to the CLI with --enable", () => {
    const o = parseRunParityArgs([...BASE, "--record"]);
    expect(o.record).toBe(true);
    expect(keParityCliArgs(o)).toEqual([
      "--enable",
      "--snapshot-dir",
      "snap",
      "--ke-jdbc-url",
      "jdbc:postgresql://127.0.0.1:54371/ke",
      "--ke-user",
      "kpss_knowledge_engine_app",
      "--out",
      "out.json",
      "--record",
    ]);
    expect(keParityCliArgs(parseRunParityArgs(BASE))).not.toContain("--record");
  });

  it("refuses missing, unknown, duplicated, valueless and non-local arguments", () => {
    for (const flag of ["--snapshot-dir", "--ke-jdbc-url", "--ke-user", "--out"]) {
      const i = BASE.indexOf(flag);
      expect(() => parseRunParityArgs([...BASE.slice(0, i), ...BASE.slice(i + 2)])).toThrow(flag);
    }
    expect(() => parseRunParityArgs([...BASE, "--force"])).toThrow("--force");
    expect(() => parseRunParityArgs([...BASE, "stray"])).toThrow("positional");
    expect(() => parseRunParityArgs([...BASE, "--ke-user", "again"])).toThrow("twice");
    expect(() => parseRunParityArgs([...BASE, "--out"])).toThrow("needs a value");
    // the launcher never drives the shadow consumer: there is no drain flag
    expect(() => parseRunParityArgs([...BASE, "--drain-backbone-jdbc-url", "jdbc:postgresql://localhost/bb"])).toThrow("unknown argument");
    const i = BASE.indexOf("--ke-jdbc-url");
    expect(() => parseRunParityArgs([...BASE.slice(0, i + 1), "jdbc:postgresql://db.example.com/ke", ...BASE.slice(i + 2)])).toThrow("non-local");
  });

  it("refuses before spawning: bad arguments, a missing password, a missing build", async () => {
    expect((await runKeParity([...BASE, "--force"], { [KE_PASSWORD_ENV]: "x" })).code).toBe(EXIT_REFUSED);
    const noPassword = await runKeParity(BASE, {});
    expect(noPassword.code).toBe(EXIT_REFUSED);
    expect(noPassword.stderr).toContain(KE_PASSWORD_ENV);
    const noBuild = await runKeParity([...BASE, "--classpath-file", path.join(tempDir(), "missing.txt")], { [KE_PASSWORD_ENV]: "x" });
    expect(noBuild.code).toBe(EXIT_REFUSED);
    expect(noBuild.stderr).toContain("mvnw -pl platform-knowledge-engine -am verify");
    expect(noBuild.result).toBeNull();
  });

  it("resolves the recorded classpath and JVM and writes a forward-slash @argfile", () => {
    const dir = tempDir();
    const cpFile = path.join(dir, "classpath.txt");
    const classes = path.join(dir, "classes");
    const jar = path.join(dir, "lib.jar");
    fs.mkdirSync(classes);
    fs.writeFileSync(jar, "");
    const classpath = [classes, jar].join(path.delimiter);
    fs.writeFileSync(cpFile, classpath);
    const home = path.join(dir, "jdk");
    const javaName = process.platform === "win32" ? "java.exe" : "java";
    fs.mkdirSync(path.join(home, "bin"), { recursive: true });
    fs.writeFileSync(path.join(home, "bin", javaName), "");
    fs.writeFileSync(path.join(dir, "java-home.txt"), home);
    const runtime = resolveKeJavaRuntime(cpFile);
    expect(runtime).toEqual({ java: path.join(home, "bin", javaName), classpath });
    expect(resolveKeJavaRuntime(cpFile, "/opt/java")).toMatchObject({ java: "/opt/java" });
    expect(resolveKeJavaRuntime(path.join(dir, "none.txt"))).toHaveProperty("missing");

    // a recorded classpath whose entries were cleaned since (e.g. target/classes) is "missing", never a hard failure later
    fs.rmSync(classes, { recursive: true });
    const stale = resolveKeJavaRuntime(cpFile);
    expect(stale).toHaveProperty("missing");
    expect((stale as { missing: string }).missing).toContain("no longer exists");

    const argFile = writeClasspathArgFile("C:\\a\\classes;C:\\b\\lib.jar", dir);
    expect(fs.readFileSync(argFile, "utf-8")).toBe('-cp\n"C:/a/classes;C:/b/lib.jar"\n');
  });
});
