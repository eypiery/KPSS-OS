/**
 * W6-A (WAVE6_EXECUTION_BRIEF §4 "W6-A", commit 1) — capture the legacy content-api output golden.
 *
 * Thin CLI over the ONE shared capture function `services/content-api/src/__tests__/support/legacy-output.ts`
 * (`captureLegacyOutput`: the app booted in-process with the fixed golden config, `LEGACY_NORMALIZATION` applied before
 * hashing and storing). No logic lives here.
 *
 * Usage:
 *   npx tsx scripts/content-delivery/capture-legacy-output.ts            # compare the live app with the fixture (exit 1 on drift)
 *   W6_REGENERATE_GOLDEN=1 npx tsx scripts/content-delivery/capture-legacy-output.ts --write
 *                                                                       # (re)write the fixture — refused without the flag
 *
 * The golden must be captured from the UNMODIFIED content-api (R1, before any W6-D route edit); regenerating it after
 * the static → generation switch would make the parity check self-referential (WAVE6 brief Risk 5).
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  LEGACY_OUTPUT_FIXTURE,
  captureLegacyOutput,
  diffLegacyOutput,
  parseLegacyOutput,
  serializeLegacyOutput,
} from "../../services/content-api/src/__tests__/support/legacy-output";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

async function main(argv: readonly string[]): Promise<number> {
  const fixturePath = path.join(REPO_ROOT, LEGACY_OUTPUT_FIXTURE);
  const capture = await captureLegacyOutput();
  if (argv.includes("--write")) {
    if (process.env.W6_REGENERATE_GOLDEN !== "1") {
      console.error("[capture-legacy-output] refused: --write needs W6_REGENERATE_GOLDEN=1 (the golden is captured once, from the unmodified app)");
      return 2;
    }
    fs.mkdirSync(path.dirname(fixturePath), { recursive: true });
    fs.writeFileSync(fixturePath, serializeLegacyOutput(capture), "utf8");
    console.log(
      `[capture-legacy-output] wrote ${LEGACY_OUTPUT_FIXTURE}: ${capture.public.length} public, ${capture.notFound.length} not-found, ${capture.internalGame.length} internal-game cases (revision ${capture.revision})`,
    );
    return 0;
  }
  if (!fs.existsSync(fixturePath)) {
    console.error(`[capture-legacy-output] fixture missing: ${LEGACY_OUTPUT_FIXTURE}`);
    return 1;
  }
  const diffs = diffLegacyOutput(parseLegacyOutput(fs.readFileSync(fixturePath, "utf8")), capture);
  if (diffs.length > 0) {
    console.error(`[capture-legacy-output] DRIFT (${diffs.length}):\n  ${diffs.slice(0, 50).join("\n  ")}`);
    return 1;
  }
  console.log("[capture-legacy-output] live output equals the golden fixture (normalized)");
  return 0;
}

main(process.argv.slice(2)).then(
  (code) => process.exit(code),
  (err: unknown) => {
    console.error("[capture-legacy-output] failed:", err instanceof Error ? err.message : err);
    process.exit(1);
  },
);
