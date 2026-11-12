/**
 * W2 gap 3 — the NODE half of the cross-runtime registration proof, driven as a child process by the Spring IT
 * `services/spring-platform/platform-account/src/test/java/dev/kpssos/platform/account/shadow/CrossRuntimeRegistrationRelayIT.java`.
 *
 *   auth.users INSERT → the REAL Core trigger handle_new_user() (every committed Core migration, 0053 included)
 *   → ONE Core domain_outbox row → the REAL Node relay (`src/lib/account-lifecycle/registration-relay.ts`, postgres.js)
 *   → platform_event_backbone (the backbone database the Spring foundation provisions, real PostgreSQL 17)
 *
 * The Java test then runs the REAL Spring registration shadow consumer on the rows written here. Nothing in this file is
 * a stand-in for either half: the Core schema is the committed migration chain, the relay is the production module.
 *
 * Protocol (no environment variables: the connection strings arrive on STDIN, so no database env name is introduced):
 *   stdin  = one JSON object { coreUrl, backboneUrl, users?: string[], resetProcessed?: string[] }
 *   argv   = one step: `provision` | `register` | `relay` | `golden`
 *   stdout = exactly one line `XRT-RESULT <json>` (anything else on stdout is ignored by the caller)
 * Any failure exits non-zero with the error on stderr. Disposable local databases and synthetic ids only.
 *
 * Placement: under `__tests__` so the Core-runtime boundary scan treats it as test code (it imports a `src/lib` module and
 * opens two local test connections); it is not a vitest file (no `.test.ts`).
 */

import fs from "node:fs";
import path from "node:path";
import type postgres from "postgres";
import {
  buildAccountRegisteredEnvelope,
  canonicalJson,
  relayAccountRegisteredOnce,
  type SqlRunner,
} from "../../../lib/account-lifecycle/registration-relay";
import { REPO_ROOT, applyCoreMigrations, connect, emitResult, fail, readStdinJson, supabaseStubs } from "./core-db";

const GOLDEN = path.join(REPO_ROOT, "contracts/conformance/account.registered.v1.golden.json");
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

type Sql = postgres.Sql | postgres.TransactionSql;

/** The relay's SqlRunner over postgres.js (the production Core driver). */
function runner(sql: Sql, root: postgres.Sql): SqlRunner {
  return {
    async query<T extends Record<string, unknown>>(text: string, params: readonly unknown[] = []): Promise<T[]> {
      const rows = await sql.unsafe(text, [...params] as postgres.ParameterOrJSON<never>[]);
      return [...rows] as unknown as T[];
    },
    async transaction<R>(fn: (tx: SqlRunner) => Promise<R>): Promise<R> {
      let out: R | undefined;
      await root.begin(async (tx) => {
        out = await fn(runner(tx, root));
      });
      return out as R;
    },
  };
}

function stringList(value: unknown, name: string): string[] {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.some((v) => typeof v !== "string" || !UUID_RE.test(v))) {
    throw new Error(`${name} must be a list of lowercase UUIDs`);
  }
  return value as string[];
}

function requiredString(value: unknown, name: string): string {
  if (typeof value !== "string" || value === "") throw new Error(`${name} is required`);
  return value;
}

async function golden(): Promise<Record<string, unknown>> {
  // the envelope the PRODUCTION builder makes for the golden's persisted row, in canonical form
  const doc = JSON.parse(fs.readFileSync(GOLDEN, "utf-8")) as {
    vectors: Array<{ outboxRow: { id: string; aggregateId: string; payload: { userId: string }; createdAt: string } }>;
  };
  const row = doc.vectors[0].outboxRow;
  const envelope = buildAccountRegisteredEnvelope({ id: row.id, aggregateId: row.aggregateId, payloadUserId: row.payload.userId, createdAt: row.createdAt });
  return { canonicalEnvelope: canonicalJson(envelope) };
}

async function step(name: string, input: Record<string, unknown>): Promise<Record<string, unknown>> {
  if (name === "golden") return golden();
  const core = connect(requiredString(input.coreUrl, "coreUrl"));
  try {
    if (name === "provision") {
      await supabaseStubs(core);
      const migrations = await applyCoreMigrations(core);
      const [trigger] = await core<{ n: number }[]>`SELECT count(*)::int AS n FROM pg_trigger WHERE tgname = 'on_auth_user_created'`;
      return { migrations, authTrigger: trigger.n };
    }
    if (name === "register") {
      const users = stringList(input.users, "users");
      if (users.length === 0) throw new Error("users must not be empty");
      for (const user of users) {
        // a Supabase sign-up: the REAL Core trigger writes the profile and the outbox row in this statement's transaction
        await core`INSERT INTO auth.users (id, email) VALUES (${user}::uuid, ${`${user}@xrt.kpss.test`})`;
      }
      const rows = await core<{ id: string; aggregate_id: string }[]>`
        SELECT id::text AS id, aggregate_id FROM public.domain_outbox
        WHERE event_type = 'account.registered' AND aggregate_id = ANY(${users}) ORDER BY created_at, id`;
      return { outbox: rows.map((r) => ({ id: r.id, userId: r.aggregate_id })) };
    }
    if (name === "relay") {
      for (const id of stringList(input.resetProcessed, "resetProcessed")) {
        // simulate the relay crashing after publishing but before marking the row (at-least-once redelivery)
        await core`UPDATE public.domain_outbox SET processed_at = NULL WHERE id = ${id}::uuid`;
      }
      const backbone = connect(requiredString(input.backboneUrl, "backboneUrl"));
      try {
        const result = await relayAccountRegisteredOnce(runner(core, core), runner(backbone, backbone));
        const [pending] = await core<{ n: number }[]>`
          SELECT count(*)::int AS n FROM public.domain_outbox WHERE event_type = 'account.registered' AND processed_at IS NULL`;
        return { ...result, unprocessedAfter: pending.n };
      } finally {
        await backbone.end({ timeout: 5 });
      }
    }
    throw new Error(`unknown step "${name}"`);
  } finally {
    await core.end({ timeout: 5 });
  }
}

async function main(): Promise<void> {
  const name = process.argv[2] ?? "";
  const input = await readStdinJson();
  emitResult(await step(name, input));
}

main().catch(fail);
