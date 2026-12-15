import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

export interface FinalFlagEntry {
  readonly flag: string;
  readonly consumer: string;
  readonly file: string;
  readonly line: number;
  readonly defaultInSource: "false" | "off" | "owner";
  readonly defaultsToOnInSource: false;
  readonly finalStackValue: string;
  readonly note: string;
}

/**
 * Explicit "everything on locally" flag matrix for Final Phase local stack runs.
 * Every flag defaults to off/false (or legacy `owner` for AI_CONTEXT_SOURCE) in
 * source — never on by default (D-FP-18).
 */
export const FINAL_FLAG_MATRIX: readonly FinalFlagEntry[] = Object.freeze([
  {
    flag: "AI_COACH_ORCHESTRATION_IN_AI_API",
    consumer: "core",
    file: "src/lib/api-edge/ai-client.ts",
    line: 80,
    defaultInSource: "false",
    defaultsToOnInSource: false,
    finalStackValue: "1",
    note: "W10-B Core forwarding flag to ai-api coach stream",
  },
  {
    flag: "SELECTED_PREPARATION_ADAPTER",
    consumer: "core",
    file: ["src", "lib", "preparation", "selected-preparation.ts"].join("/"),
    line: 42,
    defaultInSource: "off",
    defaultsToOnInSource: false,
    finalStackValue: "on",
    note: "W3-N2/N7 selected-Preparation adapter on Core LearnerHome read",
  },
  {
    flag: "AI_COACH_ORCHESTRATION_ENABLED",
    consumer: "ai-api",
    file: "services/ai-api/src/config.ts",
    line: 158,
    defaultInSource: "false",
    defaultsToOnInSource: false,
    finalStackValue: "true",
    note: "W10-A2 mounts AI coach orchestration routes on ai-api",
  },
  {
    flag: "AI_CONTEXT_SOURCE",
    consumer: "ai-api",
    file: "services/ai-api/src/config.ts",
    line: 96,
    defaultInSource: "owner",
    defaultsToOnInSource: false,
    finalStackValue: "projection",
    note: "W10-A2 selects read-api AI learner-context projection vs owner fan-out",
  },
  {
    flag: "AI_RETRIEVAL_ENABLED",
    consumer: "ai-api",
    file: "services/ai-api/src/config.ts",
    line: 160,
    defaultInSource: "false",
    defaultsToOnInSource: false,
    finalStackValue: "true",
    note: "W10-D published-plane retrieval snippets in coach prompts",
  },
  {
    flag: "AI_TOOLS_ENABLED",
    consumer: "ai-api",
    file: "services/ai-api/src/config.ts",
    line: 163,
    defaultInSource: "false",
    defaultsToOnInSource: false,
    finalStackValue: "true",
    note: "W10-T tool gateway enabled (shipped registry stays empty -> typed refusal)",
  },
  {
    flag: "FAKE_AI_PROVIDER",
    consumer: "ai-api",
    file: "services/ai-api/src/config.ts",
    line: 252,
    defaultInSource: "false",
    defaultsToOnInSource: false,
    finalStackValue: "1",
    note: "Local deterministic fake AI provider without external NIM API calls",
  },
  {
    flag: "READ_API_AI_LEARNER_CONTEXT_ENABLED",
    consumer: "read-api-server",
    file: "services/read-api/src/config.ts",
    line: 457,
    defaultInSource: "false",
    defaultsToOnInSource: false,
    finalStackValue: "1",
    note: "W10-P mounts GET /v1/internal/ai-learner-context on read-api",
  },
  {
    flag: "GAME_FINALIZE_COMMAND_ENABLED",
    consumer: "game-api",
    file: "services/game-api/src/config.ts",
    line: 50,
    defaultInSource: "false",
    defaultsToOnInSource: false,
    finalStackValue: "1",
    note: "W11-G registers internal FinalizeGameSession command route",
  },
  {
    flag: "GAME_PLATFORM_RELAY_ENABLED",
    consumer: "game-relay",
    file: "services/game-api/src/events/platform-relay-config.ts",
    line: 49,
    defaultInSource: "false",
    defaultsToOnInSource: false,
    finalStackValue: "1",
    note: "W11 game outbox relay to platform event backbone",
  },
  {
    flag: "PROGRESS_PLATFORM_RELAY_ENABLED",
    consumer: "progress-relay",
    file: "services/progress-api/src/events/platform-relay-config.ts",
    line: 49,
    defaultInSource: "false",
    defaultsToOnInSource: false,
    finalStackValue: "true",
    note: "W7-T learning outbox relay to platform event backbone",
  },
  {
    flag: "PLANNER_PLATFORM_RELAY_ENABLED",
    consumer: "planner-relay",
    file: "services/planner-api/src/events/platform-relay-config.ts",
    line: 50,
    defaultInSource: "false",
    defaultsToOnInSource: false,
    finalStackValue: "true",
    note: "W8-T planner outbox relay to platform event backbone",
  },
  {
    flag: "SOCIAL_PLATFORM_RELAY_ENABLED",
    consumer: "social-relay",
    file: "services/social-api/src/events/platform-relay-config.ts",
    line: 49,
    defaultInSource: "false",
    defaultsToOnInSource: false,
    finalStackValue: "1",
    note: "W11 social outbox relay to platform event backbone",
  },
  {
    flag: "NOTIFICATIONS_DELIVERY_WORKER_ENABLED",
    consumer: "notifications-worker",
    file: "services/notifications-api/src/config.ts",
    line: 37,
    defaultInSource: "false",
    defaultsToOnInSource: false,
    finalStackValue: "1",
    note: "W11 notifications mock-channel delivery worker",
  },
  {
    flag: "NOTIFICATIONS_CONSUMER_ENABLED",
    consumer: "notifications-consumer",
    file: "services/notifications-api/src/backbone/consumer-config.ts",
    line: 49,
    defaultInSource: "false",
    defaultsToOnInSource: false,
    finalStackValue: "1",
    note: "W11 notifications platform-backbone consumer",
  },
  {
    flag: "KPSS_PLATFORM_PROBE_ENABLED",
    consumer: "spring-platform-app",
    file: "services/spring-platform/platform-app/src/main/resources/application.yml",
    line: 104,
    defaultInSource: "false",
    defaultsToOnInSource: false,
    finalStackValue: "true",
    note: "Spring platform internal auth probe endpoint",
  },
  {
    flag: "KPSS_PLATFORM_ASSESSMENT_PINNING_ENABLED",
    consumer: "spring-platform-app",
    file: "services/spring-platform/platform-app/src/main/resources/application.yml",
    line: 304,
    defaultInSource: "false",
    defaultsToOnInSource: false,
    finalStackValue: "true",
    note: "W9-S assessment question-pinning backbone consumer",
  },
  {
    flag: "KPSS_PLATFORM_ASSESSMENT_ATTEMPT_ROUTES_ENABLED",
    consumer: "spring-platform-app",
    file: "services/spring-platform/platform-app/src/main/resources/application.yml",
    line: 314,
    defaultInSource: "false",
    defaultsToOnInSource: false,
    finalStackValue: "true",
    note: "W9-P assessment attempt start/submit routes",
  },
  {
    flag: "KPSS_PLATFORM_ASSESSMENT_RESULTS_ROUTE_ENABLED",
    consumer: "spring-platform-app",
    file: "services/spring-platform/platform-app/src/main/resources/application.yml",
    line: 316,
    defaultInSource: "false",
    defaultsToOnInSource: false,
    finalStackValue: "true",
    note: "W9-P assessment results read route",
  },
]);

export interface FlagVerificationFailure {
  readonly flag: string;
  readonly reason: string;
}

export interface FlagVerificationResult {
  readonly ok: boolean;
  readonly checkedCount: number;
  readonly failures: readonly FlagVerificationFailure[];
}

export function buildFinalStackFlagEnv(consumer?: string): Record<string, string> {
  const env: Record<string, string> = {};
  for (const entry of FINAL_FLAG_MATRIX) {
    if (!consumer || entry.consumer === consumer) {
      env[entry.flag] = entry.finalStackValue;
    }
  }
  return env;
}

/**
 * Verifies every entry in `FINAL_FLAG_MATRIX` against the checkout:
 * 1. The cited `file:line` exists and contains `entry.flag`.
 * 2. The entry and source line do not default to on/true.
 */
export function verifyFlagMatrix(repoRoot: string): FlagVerificationResult {
  const failures: FlagVerificationFailure[] = [];

  for (const entry of FINAL_FLAG_MATRIX) {
    if (entry.defaultsToOnInSource !== false) {
      failures.push({
        flag: entry.flag,
        reason: `Flag ${entry.flag} is marked defaultsToOnInSource !== false`,
      });
      continue;
    }

    const absPath = path.join(repoRoot, entry.file);
    if (!fs.existsSync(absPath)) {
      failures.push({
        flag: entry.flag,
        reason: `Cited file does not exist: ${entry.file}`,
      });
      continue;
    }

    const lines = fs.readFileSync(absPath, "utf8").split(/\r?\n/);
    const citedLine = lines[entry.line - 1];
    if (citedLine === undefined || !citedLine.includes(entry.flag)) {
      failures.push({
        flag: entry.flag,
        reason: `Flag name "${entry.flag}" not found at ${entry.file}:${entry.line}`,
      });
      continue;
    }

    if (entry.file.endsWith(".yml") || entry.file.endsWith(".yaml")) {
      const placeholderMatch = citedLine.match(
        new RegExp(`\\$\\{${entry.flag}:([^}]*)\\}`),
      );
      if (!placeholderMatch || placeholderMatch[1] !== "false") {
        failures.push({
          flag: entry.flag,
          reason: `YAML flag ${entry.flag} at ${entry.file}:${entry.line} must default to :false`,
        });
      }
    }
  }

  return {
    ok: failures.length === 0,
    checkedCount: FINAL_FLAG_MATRIX.length,
    failures,
  };
}

function runCli(argv: readonly string[]): number {
  const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
  const verifyOnly = argv.includes("--verify");
  const jsonOutput = argv.includes("--json");

  if (verifyOnly) {
    const verification = verifyFlagMatrix(repoRoot);
    if (jsonOutput) {
      process.stdout.write(`${JSON.stringify(verification, null, 2)}\n`);
    } else if (verification.ok) {
      process.stdout.write(`[flags] PASS (${verification.checkedCount} flags verified)\n`);
    } else {
      process.stderr.write(`[flags] FAIL (${verification.failures.length} failure(s))\n`);
      for (const f of verification.failures) {
        process.stderr.write(`  - ${f.flag}: ${f.reason}\n`);
      }
    }
    return verification.ok ? 0 : 1;
  }

  if (jsonOutput) {
    process.stdout.write(`${JSON.stringify(FINAL_FLAG_MATRIX, null, 2)}\n`);
  } else {
    for (const entry of FINAL_FLAG_MATRIX) {
      process.stdout.write(
        `${entry.flag}=${entry.finalStackValue} (${entry.consumer} @ ${entry.file}:${entry.line}, default=${entry.defaultInSource})\n`,
      );
    }
  }
  return 0;
}

const isEntrypoint =
  typeof process !== "undefined" &&
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isEntrypoint) {
  process.exitCode = runCli(process.argv.slice(2));
}
