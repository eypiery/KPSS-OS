/**
 * W6-M — the ONE-SHOT materializer entry point (WAVE6_EXECUTION_BRIEF §2 T4; §4 W6-M "Invocation contract"). Separate
 * from the HTTP server (`index.ts` never imports `materializer/**`, W6-E fence); no scheduler; no CLI flags.
 *
 * Inputs: exactly the four environment variables named and read ONLY by `materializer/config.ts` (the backbone URL, the
 * platform base URL, the `content-api` credential and the writable generations root — all required, no default). They
 * are deliberately not repeated here: no other content-api file may name a materializer input (W6-E fence, W6-M
 * `dbConnectionOwnership` allowance).
 *
 * Exit codes: 0 drained (one new generation sealed and switched; stdout carries exactly one line
 * `MATERIALIZED {"generationId":"<id>"}`) / 2 nothing new / 3 incident (record under `<root>/incidents/`, nothing sealed)
 * / 4 pinned (rollback hold) / 5 source unavailable (backbone or owner route; also: another writer holds the lock) /
 * 6 configuration refused (missing or malformed input, checked before any read, connection or lock; or a root without a
 * pointer). Diagnostics go to stderr and never carry a credential or URL.
 *
 * Usage:  <the four inputs of materializer/config.ts> npx tsx services/content-api/src/materializer-index.ts
 */

import { loadMaterializerConfig, MaterializerConfigError } from "./materializer/config.js";
import { MATERIALIZER_EXIT_CODES, materialize, type MaterializeOutcome } from "./materializer/materializer.js";
import { createPlatformBackboneReader, openBackboneConnection } from "./materializer/platform-backbone-reader.js";
import { createPublishedVersionHttpClient } from "./materializer/published-version-http-client.js";

export const MATERIALIZED_STDOUT_PREFIX = "MATERIALIZED " as const;

export interface MaterializerCliIo {
  stdout(line: string): void;
  stderr(line: string): void;
}

const processIo: MaterializerCliIo = {
  stdout: (line) => process.stdout.write(`${line}\n`),
  stderr: (line) => process.stderr.write(`${line}\n`),
};

function describe(outcome: MaterializeOutcome): string {
  switch (outcome.status) {
    case "MATERIALIZED":
      return `materializer: sealed ${outcome.generationId} (${outcome.newEntries} new entries; ${outcome.readyEntries} READY, ${outcome.heldEntries} HELD materialized entries)`;
    case "NOTHING_NEW":
      return `materializer: nothing new after ${outcome.generationId}`;
    case "INCIDENT":
      return `materializer: INCIDENT ${outcome.incident.kind} — recorded at ${outcome.incidentPath}; nothing sealed`;
    case "PINNED":
      return "materializer: the generation pointer is pinned (rollback hold); refusing to seal until unpin";
    case "SOURCE_UNAVAILABLE":
      return `materializer: source unavailable — ${outcome.reason}; nothing written`;
    case "CONFIGURATION_REFUSED":
      return `materializer: configuration refused — ${outcome.reason}`;
    case "LOCK_HELD":
      return `materializer: ${outcome.reason}; nothing written`;
  }
}

/** Runs one drain from `process.env`; returns the exit code (never calls `process.exit`). */
export async function runMaterializerCli(io: MaterializerCliIo = processIo): Promise<number> {
  let config;
  try {
    config = loadMaterializerConfig();
  } catch (err) {
    if (err instanceof MaterializerConfigError) {
      io.stderr(`materializer: configuration refused — ${err.message}`);
      return MATERIALIZER_EXIT_CODES.CONFIGURATION_REFUSED;
    }
    throw err;
  }
  const sql = openBackboneConnection(config.backboneDatabaseUrl);
  const reader = createPlatformBackboneReader(sql);
  try {
    const outcome = await materialize({
      generationsDir: config.generationsDir,
      reader,
      source: createPublishedVersionHttpClient({ baseUrl: config.platformBaseUrl, serviceSecret: config.platformServiceSecret }),
    });
    io.stderr(describe(outcome));
    if (outcome.status === "MATERIALIZED") io.stdout(`${MATERIALIZED_STDOUT_PREFIX}${JSON.stringify({ generationId: outcome.generationId })}`);
    return MATERIALIZER_EXIT_CODES[outcome.status];
  } finally {
    await sql.end({ timeout: 2 }).catch(() => undefined);
  }
}

const entry = process.argv[1]?.replace(/\\/g, "/") ?? "";
if (/services\/content-api\/(src|dist)\/materializer-index\.(ts|js)$/.test(entry) || /(^|\/)materializer-index\.(ts|js)$/.test(entry)) {
  runMaterializerCli().then(
    (code) => {
      process.exitCode = code;
    },
    (err: unknown) => {
      process.stderr.write(`materializer: unexpected failure — ${err instanceof Error ? err.name : "Error"}\n`);
      process.exitCode = 1;
    },
  );
}
