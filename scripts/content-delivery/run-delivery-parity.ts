/**
 * W6-P (WAVE6_EXECUTION_BRIEF §4 "W6-P") — delivery-ready reconciliation CLI.
 *
 * Thin CLI over `services/content-api/src/parity/`: reads the PublishedSet from the platform event backbone (connection
 * string given as an ARGUMENT, opened by `published-set-reader.ts` through W6-M's injected-connection reader; no env is
 * read here) and the generation the root's `CURRENT.json` names (or `--generation <seq>`), reconciles them and writes one
 * deterministic JSON report.
 *
 * Usage:
 *   npx tsx scripts/content-delivery/run-delivery-parity.ts --backbone-url <postgres url> --generations-root <dir>
 *       [--generation <seq>] [--out <report.json>]
 *
 * W6-X's driver `parity` step passes `--backbone-url` and `--generations-root` from the IT's stdin config and
 * `--out SP/platform-app/target/w6-evidence/delivery-parity.json`. Without `--out` the report goes to stdout.
 * Exit 0 = CLEAN, 1 = findings, 2 = usage error or the inputs could not be read (own refusal; no report is written).
 * Messages never print the backbone URL (it may carry credentials).
 */

import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { formatDeliveryParityReport, readDeliveryReadySet, reconcileDelivery } from "../../services/content-api/src/parity/delivery-parity";
import { readPublishedSet } from "../../services/content-api/src/parity/published-set-reader";

const FLAGS = ["--backbone-url", "--generations-root", "--generation", "--out"] as const;

export function parseArgs(argv: readonly string[]): { backboneUrl: string; root: string; generation?: number; out?: string } {
  const values = new Map<string, string>();
  for (let i = 0; i < argv.length; i += 2) {
    const flag = argv[i]!;
    const value = argv[i + 1];
    if (!(FLAGS as readonly string[]).includes(flag)) throw new Error(`unknown argument '${flag}'`);
    if (value === undefined || value.startsWith("--")) throw new Error(`${flag} needs a value`);
    if (values.has(flag)) throw new Error(`${flag} given twice`);
    values.set(flag, value);
  }
  const backboneUrl = values.get("--backbone-url");
  const root = values.get("--generations-root");
  if (!backboneUrl) throw new Error("--backbone-url is required");
  if (!/^postgres(ql)?:\/\//.test(backboneUrl)) throw new Error("--backbone-url must be a postgres:// or postgresql:// URL");
  if (!root) throw new Error("--generations-root is required");
  const seq = values.get("--generation");
  if (seq !== undefined && !/^\d{1,6}$/.test(seq)) throw new Error("--generation must be a generation sequence");
  return { backboneUrl, root: path.resolve(root), generation: seq === undefined ? undefined : Number(seq), out: values.get("--out") };
}

async function main(argv: readonly string[]): Promise<number> {
  const args = parseArgs(argv);
  const ready = await readDeliveryReadySet(args.root, args.generation);
  const published = await readPublishedSet(args.backboneUrl);
  const report = reconcileDelivery(published, ready);
  const text = formatDeliveryParityReport(report);
  if (args.out) {
    await mkdir(path.dirname(path.resolve(args.out)), { recursive: true });
    await writeFile(args.out, text, "utf8");
    process.stdout.write(`DELIVERY_PARITY ${JSON.stringify({ status: report.status, findings: report.counts.findings, out: args.out })}\n`);
  } else {
    process.stdout.write(text);
  }
  return report.status === "CLEAN" ? 0 : 1;
}

if (process.argv[1]?.replace(/\\/g, "/").endsWith("scripts/content-delivery/run-delivery-parity.ts")) {
  main(process.argv.slice(2)).then(
    (code) => {
      process.exitCode = code;
    },
    (err: unknown) => {
      const message = err instanceof Error ? err.message : String(err);
      // never echo a connection string
      process.stderr.write(`run-delivery-parity: ${message.replace(/postgres(ql)?:\/\/\S+/g, "<backbone-url>")}\n`);
      process.exitCode = 2;
    },
  );
}
