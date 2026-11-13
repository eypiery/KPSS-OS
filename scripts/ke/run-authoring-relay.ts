/**
 * W5-E (WAVE5_EXECUTION_BRIEF §4 "W5-E") — the ONE-SHOT Core Knowledge Engine authoring-fact relay drain: publishes
 * every unprocessed `ke_authoring_fact` row, in sequence order, to `platform_event_backbone`
 * (src/application/ke-authoring-relay.ts), then exits. No scheduler, no loop beyond the bounded drain.
 *
 * Environment (no dotenv; both URLs must be LOCAL — localhost / 127.0.0.0/8 / ::1 / *.localhost / unix socket — and are
 * refused before any connection is opened; running against a provider database is an EXTERNAL item):
 *   DATABASE_URL                           the Core database (reads + marks `ke_authoring_fact`)
 *   PLATFORM_EVENT_BACKBONE_DATABASE_URL   the platform backbone database (`kpss_platform_backbone`; the table must
 *                                          already exist — the Spring foundation provisions it)
 *
 * Exit codes:
 *   0 = drained; or another relay held the single-flight lock (`busyReason: LOCK_HELD`, a stderr line says so — that
 *       relay is draining the stream);
 *   1 = halted on a fact / error (details on stderr; the fact keeps `last_error` and is retried by the next run);
 *   2 = STALLED: this run held the lock but could not claim the lowest unprocessed fact (`HEAD_NOT_CLAIMABLE` — row-locked
 *       by another session or not an allow-listed fact); stderr names the remaining count and the head sequence.
 *
 * Usage:  DATABASE_URL=... PLATFORM_EVENT_BACKBONE_DATABASE_URL=... \
 *           npx tsx scripts/ke/run-authoring-relay.ts [--batch-size 1-500] [--max-passes N]
 */

import postgres from "postgres";
import { drainKeAuthoringFacts } from "../../src/application/ke-authoring-relay";
import { assertLocalPostgresUrl, kePostgresJsRunner } from "../../src/lib/knowledge-engine/authoring-snapshot";

function intFlag(argv: readonly string[], flag: string, min: number, max: number): number | undefined {
  const index = argv.indexOf(flag);
  if (index < 0) return undefined;
  const value = Number(argv[index + 1]);
  if (!Number.isInteger(value) || value < min || value > max) throw new Error(`${flag} needs an integer ${min}-${max}`);
  return value;
}

async function main(argv: readonly string[]): Promise<number> {
  const batchSize = intFlag(argv, "--batch-size", 1, 500);
  const maxPasses = intFlag(argv, "--max-passes", 1, 1_000_000);
  const coreUrl = process.env.DATABASE_URL;
  const backboneUrl = process.env.PLATFORM_EVENT_BACKBONE_DATABASE_URL;
  assertLocalPostgresUrl(coreUrl, "run-authoring-relay (Core)");
  assertLocalPostgresUrl(backboneUrl, "run-authoring-relay (backbone)");

  const core = postgres(coreUrl as string, { max: 1, prepare: false, onnotice: () => undefined });
  const backbone = postgres(backboneUrl as string, { max: 1, prepare: false, onnotice: () => undefined });
  try {
    const result = await drainKeAuthoringFacts(kePostgresJsRunner(core), kePostgresJsRunner(backbone), { batchSize, maxPasses });
    process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
    if (result.halt !== null) {
      console.error(`relay halted at sequence ${result.halt.sequence}: ${result.halt.error}`);
      return 1;
    }
    if (result.busy) {
      const [left] = await core<{ remaining: string; head: string | null }[]>`
        SELECT count(*)::text AS remaining, min(sequence)::text AS head FROM public.ke_authoring_fact WHERE processed_at IS NULL`;
      const remaining = `${left?.remaining ?? "?"} fact(s) remain unprocessed from sequence ${left?.head ?? "-"}`;
      if (result.busyReason === "LOCK_HELD") {
        console.error(`relay busy: another relay holds the single-flight lock; ${remaining}`);
        return 0;
      }
      console.error(`relay STALLED: the head fact is row-locked by another session or not claimable; ${remaining}`);
      return 2;
    }
    return 0;
  } finally {
    await core.end({ timeout: 1 });
    await backbone.end({ timeout: 1 });
  }
}

if (process.argv[1]?.replace(/\\/g, "/").endsWith("scripts/ke/run-authoring-relay.ts")) {
  main(process.argv.slice(2)).then(
    (code) => process.exit(code),
    (err: unknown) => {
      console.error(err instanceof Error ? err.message : "run-authoring-relay failed");
      process.exit(1);
    },
  );
}
