/**
 * W6-E (WAVE6_EXECUTION_BRIEF §2 T8, §4 W6-E) — `delivery-generation-cli.ts`: exit-code mapping (0 ok / 2 refused /
 * 3 integrity failure / 4 pinned), proof-based rollback (refuses unsealed, missing, corrupt targets and no-ops; sets
 * `pinned`), pin / unpin, the single-writer lock, the baked-root write guard and the real entry module as a child process
 * (the way W6-X0's driver `rollback` step runs it).
 */

import { execFile } from "node:child_process";
import { cp, mkdir, mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { afterAll, describe, expect, it } from "vitest";
import { CLI_EXIT, SINGLE_WRITER_LOCK_FILE, runDeliveryGenerationCli } from "../delivery-generation-cli.js";
import { loadGeneration } from "../delivery/file-generation-store.js";
import { switchPointer, writeGeneration, type SealedGeneration } from "../delivery/generation-writer.js";
import { BAKED_GENERATIONS_DIR, generationDir, pointerPath, readPointer } from "../delivery/pointer.js";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../..");
const CLI_FILE = path.join(REPO_ROOT, "services/content-api/src/delivery-generation-cli.ts");
const TSX_CLI = path.join(REPO_ROOT, "node_modules/tsx/dist/cli.mjs");
const run = promisify(execFile);
const temps: string[] = [];

afterAll(async () => {
  for (const t of temps) await rm(t, { recursive: true, force: true });
});

async function tempDir(prefix: string): Promise<string> {
  const d = await mkdtemp(path.join(os.tmpdir(), prefix));
  temps.push(d);
  return d;
}

interface CliRun {
  code: number;
  out: unknown[];
  err: Array<{ ok: false; exitCode: number; code: string | null; message: string }>;
}

async function cliIn(root: string | undefined, argv: string[], extraEnv: Record<string, string | undefined> = {}): Promise<CliRun> {
  const vars: Record<string, string | undefined> = { CONTENT_GENERATIONS_DIR: root, ...extraEnv };
  const saved: Record<string, string | undefined> = {};
  for (const k of Object.keys(vars)) {
    saved[k] = process.env[k];
    if (vars[k] === undefined) delete process.env[k];
    else process.env[k] = vars[k];
  }
  const out: string[] = [];
  const err: string[] = [];
  try {
    const code = await runDeliveryGenerationCli(argv, { out: (l) => out.push(l), err: (l) => err.push(l) });
    return { code, out: out.map((l) => JSON.parse(l)), err: err.map((l) => JSON.parse(l)) };
  } finally {
    for (const k of Object.keys(saved)) {
      if (saved[k] === undefined) delete process.env[k];
      else process.env[k] = saved[k];
    }
  }
}

/** Writes generation `seq` = g0 with every topic title suffixed (a distinct, valid generation). */
async function writeVariant(root: string, seq: number, suffix: string): Promise<SealedGeneration> {
  const g0 = await loadGeneration(root, 0);
  const entries = g0.manifest.entries.map((e) => {
    const body = e.artifactKey ? (JSON.parse(g0.getArtifact(e.artifactKey)!.canonicalText) as Record<string, unknown>) : null;
    if (body && e.artifactKind === "topic") body.title = `${String(body.title)} ${suffix}`;
    return { artifactKind: e.artifactKind, logicalKey: e.logicalKey, body };
  });
  return writeGeneration(root, {
    generationSequence: seq,
    parentManifestKey: g0.manifestKey,
    createdAt: "2026-11-18T00:00:00.000Z",
    origin: "MATERIALIZED",
    sources: { studyContentRevision: g0.manifest.sources.studyContentRevision, backbone: null },
    entries,
  });
}

async function corrupt(root: string, sealed: SealedGeneration): Promise<void> {
  const entry = sealed.manifest.entries.find((e) => e.artifactKind === "topic")!;
  const file = path.join(generationDir(root, sealed.generationSequence), "artifacts", `${entry.artifactKey}.json`);
  await writeFile(file, (await readFile(file, "utf8")).replace(`"title":"`, `"title":"X`), "utf8");
}

async function g0Root(prefix: string): Promise<string> {
  const root = await tempDir(prefix);
  await cp(BAKED_GENERATIONS_DIR, root, { recursive: true });
  return root;
}

async function exists(p: string): Promise<boolean> {
  return stat(p).then(
    () => true,
    () => false,
  );
}

describe("W6-E delivery-generation-cli — exit codes", () => {
  it("pins the exit-code constants", () => {
    expect(CLI_EXIT).toEqual({ OK: 0, REFUSED: 2, INTEGRITY: 3, PINNED: 4 });
    expect(SINGLE_WRITER_LOCK_FILE).toBe(".materializer.lock");
  });

  it("bad usage → 2", async () => {
    const root = await g0Root("w6e-cli-usage-");
    for (const argv of [[], ["nope"], ["status", "--x"], ["rollback", "--to"], ["rollback", "--to", "abc"], ["rollback", "--to", "1", "--to", "0"], ["pin", "--to", "0"]]) {
      const r = await cliIn(root, argv);
      expect(r.code, argv.join(" ")).toBe(2);
      expect(r.err[0]!.code).toBe("USAGE");
    }
  });

  it("a malformed CONTENT_GENERATION_POLL_MS is a configuration refusal → 2", async () => {
    const root = await g0Root("w6e-cli-config-");
    const r = await cliIn(root, ["status"], { CONTENT_GENERATION_POLL_MS: "fast" });
    expect(r.code).toBe(2);
    expect(r.err[0]!.code).toBe("CONFIG");
  });

  it("status: 0 when the pointed generation verifies; 2 missing root; 3 missing / invalid pointer or corrupt generation", async () => {
    const root = await g0Root("w6e-cli-status-");
    const ok = await cliIn(root, ["status"]);
    expect(ok.code).toBe(0);
    expect(ok.out[0]).toMatchObject({ command: "status", ok: true, verified: true, pointer: { generationSequence: 0, pinned: false } });

    const parent = await tempDir("w6e-cli-status-missing-");
    expect((await cliIn(path.join(parent, "nope"), ["status"])).code).toBe(2);

    const noPointer = await g0Root("w6e-cli-status-nopointer-");
    await rm(pointerPath(noPointer));
    const np = await cliIn(noPointer, ["status"]);
    expect(np.code).toBe(3);
    expect(np.err[0]!.code).toBe("POINTER_MISSING");

    const badPointer = await g0Root("w6e-cli-status-badpointer-");
    await writeFile(pointerPath(badPointer), "{}", "utf8");
    expect((await cliIn(badPointer, ["status"])).code).toBe(3);

    const corruptRoot = await g0Root("w6e-cli-status-corrupt-");
    const g1 = await writeVariant(corruptRoot, 1, "(g1)");
    await switchPointer(corruptRoot, g1, { reason: "test" });
    await corrupt(corruptRoot, g1);
    const c = await cliIn(corruptRoot, ["status"]);
    expect(c.code).toBe(3);
    expect(c.err[0]!.code).toBe("ARTIFACT_HASH_MISMATCH");
  });

  it("list: every generation with sealed / verified / current; a corrupt one is listed unverified with its code (exit 0)", async () => {
    const root = await g0Root("w6e-cli-list-");
    const g1 = await writeVariant(root, 1, "(g1)");
    const g2 = await writeVariant(root, 2, "(g2)");
    await corrupt(root, g2);
    await mkdir(generationDir(root, 3)); // an unsealed directory (no manifest.json)
    await switchPointer(root, g1, { reason: "test" });
    const r = await cliIn(root, ["list"]);
    expect(r.code).toBe(0);
    const listed = (r.out[0] as { generations: Array<Record<string, unknown>> }).generations;
    expect(listed.map((g) => [g.generationSequence, g.sealed, g.verified, g.current, g.code])).toEqual([
      [0, true, true, false, null],
      [1, true, true, true, null],
      [2, true, false, false, "ARTIFACT_HASH_MISMATCH"],
      [3, false, false, false, "GENERATION_MISSING"],
    ]);
    expect(listed[1]!.generationId).toBe(g1.generationId);
    expect((await cliIn(path.join(root, "missing"), ["list"])).code).toBe(2);
  });

  it("rollback: refuses without a previous generation (2); repoints to the verified previous one and pins (0); plain rollback while pinned → 4", async () => {
    const root = await g0Root("w6e-cli-rollback-");
    const g0 = await readPointer(root);
    const none = await cliIn(root, ["rollback"]);
    expect(none.code).toBe(2);
    expect(none.err[0]!.code).toBe("NO_PREVIOUS");

    const g1 = await writeVariant(root, 1, "(g1)");
    await switchPointer(root, g1, { reason: "test: g1" });
    const r = await cliIn(root, ["rollback"]);
    expect(r.code).toBe(0);
    const p = await readPointer(root);
    expect(p).toMatchObject({ generationSequence: 0, manifestKey: g0.manifestKey, previousManifestKey: g1.manifestKey, pinned: true });
    expect(p.reason).toContain("rollback");
    expect(r.out[0]).toMatchObject({ command: "rollback", ok: true, from: g1.generationId, to: (await loadGeneration(root, 0)).generationId });
    expect(await exists(path.join(root, SINGLE_WRITER_LOCK_FILE))).toBe(false); // lock released

    const again = await cliIn(root, ["rollback"]);
    expect(again.code).toBe(4);
    expect(await readPointer(root)).toEqual(p); // nothing changed
  });

  it("rollback --to: refuses no-op, newer, missing and unsealed targets (2) and corrupt targets (3); goes further back while pinned (0)", async () => {
    const root = await g0Root("w6e-cli-rollback-to-");
    const g1 = await writeVariant(root, 1, "(g1)");
    const g2 = await writeVariant(root, 2, "(g2)");
    const g3 = await writeVariant(root, 3, "(g3)");
    await mkdir(generationDir(root, 4));
    await switchPointer(root, g3, { reason: "test: g3" });
    await corrupt(root, g2);

    expect((await cliIn(root, ["rollback", "--to", "3"])).err[0]!.code).toBe("NO_OP");
    expect((await cliIn(root, ["rollback", "--to", "4"])).err[0]!.code).toBe("NOT_OLDER");
    const newerMissing = await cliIn(root, ["rollback", "--to", "9"]);
    expect(newerMissing.code).toBe(2);
    expect(newerMissing.err[0]!.code).toBe("NOT_OLDER");
    const corruptTarget = await cliIn(root, ["rollback", "--to=2"]);
    expect(corruptTarget.code).toBe(3);
    expect(corruptTarget.err[0]!.code).toBe("ARTIFACT_HASH_MISMATCH");
    expect((await readPointer(root)).generationSequence).toBe(3);

    await rm(generationDir(root, 1), { recursive: true });
    const gone = await cliIn(root, ["rollback", "--to", "1"]);
    expect(gone.code).toBe(2);
    expect(gone.err[0]!.code).toBe("GENERATION_MISSING");

    // an unsealed (manifest-less) older directory
    await mkdir(generationDir(root, 1));
    const unsealed = await cliIn(root, ["rollback", "--to", "1"]);
    expect(unsealed.code).toBe(2);
    expect(unsealed.err[0]!.code).toBe("GENERATION_MISSING");

    // pin first: `--to <seq>` must still work while pinned (plain `rollback` would exit 4 here)
    expect((await cliIn(root, ["pin"])).code).toBe(0);
    expect(await readPointer(root)).toMatchObject({ generationSequence: 3, pinned: true });
    expect((await cliIn(root, ["rollback"])).code).toBe(4);
    const ok = await cliIn(root, ["rollback", "--to", "0"]);
    expect(ok.code).toBe(0);
    expect(await readPointer(root)).toMatchObject({ generationSequence: 0, pinned: true, previousManifestKey: g3.manifestKey });
    expect(g1.generationSequence).toBe(1);
  });

  it("rollback to a previous generation that fails verification → 3, pointer unchanged", async () => {
    const root = await g0Root("w6e-cli-rollback-corrupt-prev-");
    const g1 = await writeVariant(root, 1, "(g1)");
    const g2 = await writeVariant(root, 2, "(g2)");
    await switchPointer(root, g1, { reason: "test: g1" });
    await switchPointer(root, g2, { reason: "test: g2" });
    await corrupt(root, g1);
    const before = await readFile(pointerPath(root), "utf8");
    const r = await cliIn(root, ["rollback"]);
    expect(r.code).toBe(3);
    expect(await readFile(pointerPath(root), "utf8")).toBe(before);
  });

  it("pin / unpin: 0, pin twice → 4, unpin twice → 2; only `pinned` changes", async () => {
    const root = await g0Root("w6e-cli-pin-");
    const before = await readPointer(root);
    expect((await cliIn(root, ["pin"])).code).toBe(0);
    expect(await readPointer(root)).toEqual({ ...before, pinned: true });
    expect((await cliIn(root, ["pin"])).code).toBe(4);
    expect((await cliIn(root, ["unpin"])).code).toBe(0);
    expect(await readPointer(root)).toEqual(before);
    const noop = await cliIn(root, ["unpin"]);
    expect(noop.code).toBe(2);
    expect(noop.err[0]!.code).toBe("NO_OP");
  });

  it("writes refuse while the single-writer lock is held (2) and never remove someone else's lock", async () => {
    const root = await g0Root("w6e-cli-lock-");
    const lock = path.join(root, SINGLE_WRITER_LOCK_FILE);
    await writeFile(lock, "held by a materializer", "utf8");
    for (const argv of [["pin"], ["unpin"], ["rollback"], ["rollback", "--to", "0"]]) {
      const r = await cliIn(root, argv);
      expect(r.code, argv.join(" ")).toBe(2);
      expect(r.err[0]!.code).toBe("LOCK_HELD");
    }
    expect(await readFile(lock, "utf8")).toBe("held by a materializer");
    expect((await cliIn(root, ["status"])).code).toBe(0); // reads need no lock
    await rm(lock);
    expect((await cliIn(root, ["pin"])).code).toBe(0);
  });

  it("never writes the baked (git-tracked) root: default root → writes refused (2), reads allowed", async () => {
    const bakedPointer = await readFile(pointerPath(BAKED_GENERATIONS_DIR));
    for (const argv of [["pin"], ["unpin"], ["rollback"], ["rollback", "--to", "0"]]) {
      const r = await cliIn(undefined, argv);
      expect(r.code, argv.join(" ")).toBe(2);
      expect(r.err[0]!.code).toBe("BAKED_ROOT");
    }
    expect((await cliIn(undefined, ["status"])).code).toBe(0);
    expect((await cliIn(BAKED_GENERATIONS_DIR, ["pin"])).err[0]!.code).toBe("BAKED_ROOT");
    expect(await readFile(pointerPath(BAKED_GENERATIONS_DIR))).toEqual(bakedPointer);
    expect(await exists(path.join(BAKED_GENERATIONS_DIR, SINGLE_WRITER_LOCK_FILE))).toBe(false);
  });
});

describe("W6-E delivery-generation-cli — real entry module (child process)", () => {
  const child = (root: string, ...argv: string[]) =>
    run(process.execPath, [TSX_CLI, CLI_FILE, ...argv], {
      cwd: REPO_ROOT,
      timeout: 120_000,
      env: { ...process.env, CONTENT_GENERATIONS_DIR: root },
    }).then(
      (r) => ({ code: 0, stdout: r.stdout, stderr: r.stderr }),
      (e: { code?: number; stdout?: string; stderr?: string }) => ({ code: e.code ?? -1, stdout: e.stdout ?? "", stderr: e.stderr ?? "" }),
    );

  it("exits with the mapped process exit code (0 status, 2 refused rollback, 0 rollback, 4 pinned rollback)", async () => {
    const root = await g0Root("w6e-cli-child-");
    const status = await child(root, "status");
    expect(status.code).toBe(0);
    expect(JSON.parse(status.stdout.trim())).toMatchObject({ command: "status", ok: true });

    const refused = await child(root, "rollback");
    expect(refused.code).toBe(2);
    expect(JSON.parse(refused.stderr.trim().split("\n").pop()!)).toMatchObject({ ok: false, exitCode: 2, code: "NO_PREVIOUS" });

    const g1 = await writeVariant(root, 1, "(g1)");
    await switchPointer(root, g1, { reason: "test" });
    expect((await child(root, "rollback")).code).toBe(0);
    expect((await readPointer(root)).pinned).toBe(true);
    expect((await child(root, "rollback")).code).toBe(4);
  });
});
