/**
 * W2-N1 — the LOCAL `account.registered` producer, end to end on the Node side:
 *
 *   auth.users INSERT → handle_new_user() (migration 0053) → profile + social profile + ONE Core domain_outbox row
 *   (same transaction) → Core registration relay → platform_event_backbone → read with the Spring consumer's own poll query.
 *
 * Core is an embedded PGlite with EVERY Core migration applied (the real schema and trigger). The backbone is a second
 * PGlite with the `platform_event_backbone` DDL the Spring foundation provisions (`PostgresEventBackbone.ensureSchema`).
 * The envelope is validated against the compiled neutral `AccountRegisteredEvent` JSON Schema and against the golden vector
 * shared with the Spring suite.
 *
 * Honest scope: the JAVA consumer (RegistrationShadowConsumer / RegistrationEventValidator) is NOT executed here — this test
 * reproduces its backbone read query and the schema it validates against. Running the Spring consumer on these rows is a
 * Spring-side test (Wave 2 S-area); the real Supabase Auth-hook producer stays EXTERNAL.
 */

import fs from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import Ajv2020 from "ajv/dist/2020.js";
import addFormats from "ajv-formats";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { loadRegistry } from "../../contracts/codegen/registry.mjs";
import {
  BackbonePublishConflictError,
  buildAccountRegisteredEnvelope,
  canonicalJson,
  publishToPlatformBackbone,
  registrationCorrelationId,
  relayAccountRegisteredOnce,
  type SqlRunner,
} from "../lib/account-lifecycle/registration-relay";

const ROOT = path.resolve(__dirname, "../..");
const MIGRATIONS = path.join(ROOT, "src/db/migrations");
const GOLDEN = path.join(ROOT, "contracts/conformance/account.registered.v1.golden.json");
const EVENT_ID = "https://contracts.kpss-os.dev/schema/events/account-registered.v1.json";

function runner(db: PGlite | { query: PGlite["query"] }, root?: PGlite): SqlRunner {
  return {
    async query<T extends Record<string, unknown>>(text: string, params: readonly unknown[] = []): Promise<T[]> {
      return (await db.query<T>(text, [...params])).rows;
    },
    async transaction<R>(fn: (tx: SqlRunner) => Promise<R>): Promise<R> {
      const owner = root ?? (db as PGlite);
      return owner.transaction(async (tx) => fn(runner(tx, owner)));
    },
  };
}

async function supabaseStubs(db: PGlite): Promise<void> {
  await db.exec(`
    DO $$ BEGIN CREATE ROLE authenticated; EXCEPTION WHEN OTHERS THEN NULL; END $$;
    DO $$ BEGIN CREATE ROLE anon; EXCEPTION WHEN OTHERS THEN NULL; END $$;
    DO $$ BEGIN CREATE ROLE service_role; EXCEPTION WHEN OTHERS THEN NULL; END $$;
    CREATE SCHEMA IF NOT EXISTS auth;
    CREATE TABLE IF NOT EXISTS auth.users (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), email text, created_at timestamptz DEFAULT now());
    CREATE OR REPLACE FUNCTION auth.uid() RETURNS uuid AS $$ SELECT '00000000-0000-0000-0000-000000000000'::uuid; $$ LANGUAGE sql STABLE;
    CREATE SCHEMA IF NOT EXISTS storage;
    CREATE TABLE IF NOT EXISTS storage.buckets (id text PRIMARY KEY, name text NOT NULL, public boolean DEFAULT false,
      file_size_limit bigint, allowed_mime_types text[], created_at timestamptz DEFAULT now(), updated_at timestamptz DEFAULT now());
    CREATE OR REPLACE FUNCTION storage.foldername(name text) RETURNS text[] AS $$ SELECT string_to_array(name, '/'); $$ LANGUAGE sql IMMUTABLE;
    CREATE TABLE IF NOT EXISTS storage.objects (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), bucket_id text REFERENCES storage.buckets(id),
      name text NOT NULL, owner uuid, created_at timestamptz DEFAULT now(), updated_at timestamptz DEFAULT now(),
      last_accessed_at timestamptz DEFAULT now(), metadata jsonb);
  `);
}

async function applyMigrations(db: PGlite, filter: (file: string) => boolean): Promise<void> {
  for (const file of fs.readdirSync(MIGRATIONS).filter((f) => f.endsWith(".sql") && filter(f)).sort()) {
    for (const statement of fs.readFileSync(path.join(MIGRATIONS, file), "utf-8").split("--> statement-breakpoint")) {
      if (statement.trim()) await db.exec(statement.trim());
    }
  }
}

/** `PostgresEventBackbone.ensureSchema()` (Spring platform-foundation), reproduced for the local backbone database. */
async function provisionBackbone(db: PGlite): Promise<void> {
  await db.exec(`
    CREATE TABLE IF NOT EXISTS platform_event_backbone (
      event_id           UUID PRIMARY KEY,
      event_type         TEXT NOT NULL,
      canonical_envelope TEXT NOT NULL,
      envelope           JSONB NOT NULL,
      published_at       TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    ALTER TABLE platform_event_backbone ADD COLUMN IF NOT EXISTS append_xid xid8;
    ALTER TABLE platform_event_backbone ALTER COLUMN append_xid SET DEFAULT pg_current_xact_id();
    ALTER TABLE platform_event_backbone ALTER COLUMN append_xid SET NOT NULL;
  `);
}

/** `RegistrationBackboneReader.poll` (Spring platform-account), verbatim SQL with JDBC `?` → `$n`. */
const SPRING_POLL = `
  SELECT event_id, event_type, envelope::text AS envelope_json, published_at,
         append_xid::text::bigint AS append_xid
  FROM platform_event_backbone
  WHERE event_type = $1
    AND (append_xid, event_id) > ($2::xid8, $3::uuid)
    AND append_xid < pg_snapshot_xmin(pg_current_snapshot())
  ORDER BY append_xid, event_id
  LIMIT $4`;

let core: PGlite;
let backbone: PGlite;
let validateEvent: ((v: unknown) => boolean) & { errors?: unknown };
const PRE_EXISTING = "00000000-0000-4000-8000-0000000a0900";
let preProducerSignUpError: string | null = null;

beforeAll(async () => {
  core = new PGlite();
  await supabaseStubs(core);
  await applyMigrations(core, (f) => f < "0053");
  // before 0053 a sign-up on a fully migrated database FAILS: the 0038 trigger still writes the table 0051 dropped
  preProducerSignUpError = await core
    .query("INSERT INTO auth.users (id, email) VALUES ($1, 'pre@kpss.test')", [PRE_EXISTING])
    .then(() => null, (err: unknown) => (err instanceof Error ? err.message : String(err)));
  // an account that exists BEFORE the producer is installed (made possible with the dropped table restored for one
  // insert): it must never get a synthesised event
  await core.exec("CREATE TABLE public.social_profiles (user_id uuid PRIMARY KEY)");
  await core.query("INSERT INTO auth.users (id, email) VALUES ($1, 'pre@kpss.test')", [PRE_EXISTING]);
  await core.exec("DROP TABLE public.social_profiles");
  await applyMigrations(core, (f) => f >= "0053");
  backbone = new PGlite();
  await provisionBackbone(backbone);

  const reg = await loadRegistry();
  const ajv = new Ajv2020({ strict: false, allErrors: true });
  addFormats(ajv);
  for (const mod of reg.modules) ajv.addSchema(mod.doc);
  validateEvent = ajv.getSchema(`${EVENT_ID}#/$defs/AccountRegisteredEvent`) as typeof validateEvent;
}, 180_000);

afterAll(async () => {
  await core?.close();
  await backbone?.close();
});

const outboxRows = async () =>
  (
    await core.query<{ id: string; event_type: string; aggregate_type: string; aggregate_id: string; actor_user_id: string; payload: { userId: string }; processed_at: string | null; attempt_count: number; last_error: string | null }>(
      "SELECT id::text AS id, event_type::text AS event_type, aggregate_type, aggregate_id, actor_user_id::text AS actor_user_id, payload, processed_at, attempt_count, last_error FROM public.domain_outbox WHERE event_type = 'account.registered' ORDER BY created_at, id",
    )
  ).rows;

let seq = 0;
const newUserId = () => `00000000-0000-4000-8000-0000000a${(++seq).toString(16).padStart(4, "0")}`;
const register = async (id: string) => core.query("INSERT INTO auth.users (id, email) VALUES ($1, $2)", [id, `${id}@kpss.test`]);

describe("W2-N1 producer — migration 0053 (same-transaction outbox write)", () => {
  beforeEach(async () => {
    await core.exec("DELETE FROM public.domain_outbox WHERE event_type = 'account.registered'");
    await backbone.exec("DELETE FROM platform_event_backbone");
  });

  it("a registration writes the profile and exactly ONE account.registered outbox row", async () => {
    const user = newUserId();
    await register(user);
    expect((await core.query("SELECT 1 FROM public.profiles WHERE user_id = $1", [user])).rows).toHaveLength(1);
    // 0051 dropped social_profiles; before 0053 the trigger still inserted into it and every sign-up failed here
    expect((await core.query<{ t: string | null }>("SELECT to_regclass('public.social_profiles')::text AS t")).rows[0].t).toBeNull();
    const rows = await outboxRows();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ event_type: "account.registered", aggregate_type: "account", aggregate_id: user, actor_user_id: user, payload: { userId: user }, processed_at: null });
    expect(Object.keys(rows[0].payload)).toEqual(["userId"]); // stable ids only: no email, no row data
  });

  it("is atomic with the registration: a rolled-back sign-up leaves neither a profile nor a fact", async () => {
    const user = newUserId();
    await core.exec("BEGIN");
    await register(user);
    expect(await outboxRows()).toHaveLength(1); // visible inside the transaction…
    await core.exec("ROLLBACK");
    expect(await outboxRows()).toHaveLength(0); // …gone with it
    expect((await core.query("SELECT 1 FROM public.profiles WHERE user_id = $1", [user])).rows).toHaveLength(0);
  });

  it("a failing statement in the same transaction rolls the fact back too", async () => {
    const user = newUserId();
    await expect(
      core.transaction(async (tx) => {
        await tx.query("INSERT INTO auth.users (id, email) VALUES ($1, 'x@kpss.test')", [user]);
        await tx.query("INSERT INTO auth.users (id, email) VALUES ($1, 'dup@kpss.test')", [user]); // PK violation
      }),
    ).rejects.toThrow();
    expect(await outboxRows()).toHaveLength(0);
  });

  it("still provisions the social profile on a database where social_profiles exists (0038 behaviour kept)", async () => {
    await core.exec("CREATE TABLE public.social_profiles (user_id uuid PRIMARY KEY)");
    try {
      const user = newUserId();
      await register(user);
      expect((await core.query("SELECT 1 FROM public.social_profiles WHERE user_id = $1", [user])).rows).toHaveLength(1);
      expect(await outboxRows()).toHaveLength(1);
    } finally {
      await core.exec("DROP TABLE public.social_profiles");
    }
  });

  it("fixes the pre-existing sign-up failure (0051 dropped social_profiles, the 0038 trigger still wrote it)", () => {
    expect(preProducerSignUpError).toMatch(/social_profiles/);
  });

  it("emits nothing for an account that existed before the producer (no fabricated history)", async () => {
    expect((await core.query("SELECT 1 FROM public.profiles WHERE user_id = $1", [PRE_EXISTING])).rows).toHaveLength(1);
    const all = (await core.query<{ n: number }>("SELECT count(*)::int AS n FROM public.domain_outbox WHERE aggregate_id = $1", [PRE_EXISTING])).rows;
    expect(all[0].n).toBe(0);
  });

  it("keeps the 0022 hardening: SECURITY DEFINER, empty search_path, no anon / authenticated EXECUTE", async () => {
    const fn = (
      await core.query<{ prosecdef: boolean; proconfig: string[] | null; anon: boolean; auth: boolean }>(
        `SELECT p.prosecdef, p.proconfig,
                has_function_privilege('anon', p.oid, 'EXECUTE') AS anon,
                has_function_privilege('authenticated', p.oid, 'EXECUTE') AS auth
         FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
         WHERE n.nspname = 'public' AND p.proname = 'handle_new_user'`,
      )
    ).rows;
    expect(fn).toHaveLength(1);
    expect(fn[0].prosecdef).toBe(true);
    expect(fn[0].proconfig).toContain('search_path=""');
    expect(fn[0].anon).toBe(false);
    expect(fn[0].auth).toBe(false);
  });
});

describe("W2-N1 relay — Core outbox → platform_event_backbone", () => {
  const coreRunner = () => runner(core);
  const backboneRunner = () => runner(backbone);

  beforeEach(async () => {
    await core.exec("DELETE FROM public.domain_outbox WHERE event_type = 'account.registered'");
    await backbone.exec("DELETE FROM platform_event_backbone");
  });

  it("publishes a schema-valid M9.2 envelope that the Spring consumer's poll query reads, and marks the row processed", async () => {
    const user = newUserId();
    await register(user);
    const [row] = await outboxRows();

    const result = await relayAccountRegisteredOnce(coreRunner(), backboneRunner());
    expect(result).toEqual({ claimed: 1, published: 1, alreadyPresent: 0, failed: 0 });
    expect((await outboxRows())[0].processed_at).not.toBeNull();

    const polled = (await backbone.query<{ event_id: string; event_type: string; envelope_json: string }>(SPRING_POLL, ["account.registered", "0", "00000000-0000-0000-0000-000000000000", 500])).rows;
    expect(polled).toHaveLength(1);
    expect(polled[0].event_id).toBe(row.id);
    const envelope = JSON.parse(polled[0].envelope_json) as Record<string, unknown>;
    expect(validateEvent(envelope), JSON.stringify(validateEvent.errors)).toBe(true);
    expect(envelope).toMatchObject({
      eventId: row.id,
      type: "account.registered",
      producer: "kpss-core",
      aggregateType: "account",
      aggregateId: user,
      payload: { userId: user },
      causationId: null,
      correlationId: registrationCorrelationId(row.id),
    });
    expect(String(envelope.version)).toMatch(/^1\.\d+\.\d+$/);
    // the Spring validator rejects an explicit null for these: they must be ABSENT
    for (const key of ["aggregateVersion", "traceparent", "tracestate"]) expect(key in envelope).toBe(false);
    expect(envelope.causationId).not.toBe(envelope.eventId);
    expect(envelope.causationId).not.toBe(envelope.correlationId);
  });

  it("is idempotent: a second pass claims nothing, and re-relaying the same row is ALREADY_PRESENT, never a duplicate", async () => {
    await register(newUserId());
    await relayAccountRegisteredOnce(coreRunner(), backboneRunner());
    expect(await relayAccountRegisteredOnce(coreRunner(), backboneRunner())).toEqual({ claimed: 0, published: 0, alreadyPresent: 0, failed: 0 });
    await core.exec("UPDATE public.domain_outbox SET processed_at = NULL WHERE event_type = 'account.registered'"); // a crash before the mark
    expect(await relayAccountRegisteredOnce(coreRunner(), backboneRunner())).toEqual({ claimed: 1, published: 0, alreadyPresent: 1, failed: 0 });
    expect((await backbone.query<{ n: number }>("SELECT count(*)::int AS n FROM platform_event_backbone")).rows[0].n).toBe(1);
  });

  it("fails closed on a conflicting envelope: nothing is overwritten, the row stays unprocessed with a bounded error", async () => {
    await register(newUserId());
    const [row] = await outboxRows();
    await backbone.query("INSERT INTO platform_event_backbone (event_id, event_type, canonical_envelope, envelope) VALUES ($1::uuid, 'account.registered', '{}', '{}'::jsonb)", [row.id]);
    expect(await relayAccountRegisteredOnce(coreRunner(), backboneRunner())).toEqual({ claimed: 1, published: 0, alreadyPresent: 0, failed: 1 });
    const [after] = await outboxRows();
    expect(after.processed_at).toBeNull();
    expect(after.attempt_count).toBe(1);
    expect(after.last_error).toMatch(/BackbonePublishConflictError/);
    expect((after.last_error ?? "").length).toBeLessThanOrEqual(500);
    expect((await backbone.query<{ canonical_envelope: string }>("SELECT canonical_envelope FROM platform_event_backbone")).rows[0].canonical_envelope).toBe("{}");
  });

  it("drains in bounded batches, oldest first, touching only account.registered rows", async () => {
    const users = [newUserId(), newUserId(), newUserId()];
    for (const u of users) await register(u);
    await core.query(
      "INSERT INTO public.domain_outbox (event_type, aggregate_type, aggregate_id, payload) VALUES ('social.report.created', 'social_report', 'r1', '{}'::jsonb)",
    );
    expect((await relayAccountRegisteredOnce(coreRunner(), backboneRunner(), { batchSize: 2 })).published).toBe(2);
    expect((await relayAccountRegisteredOnce(coreRunner(), backboneRunner(), { batchSize: 2 })).published).toBe(1);
    const published = (await backbone.query<{ aggregate_id: string }>("SELECT envelope->>'aggregateId' AS aggregate_id FROM platform_event_backbone")).rows.map((r) => r.aggregate_id);
    expect(published.sort()).toEqual([...users].sort());
    const social = (await core.query<{ processed_at: string | null }>("SELECT processed_at FROM public.domain_outbox WHERE event_type = 'social.report.created'")).rows;
    expect(social.every((r) => r.processed_at === null)).toBe(true);
    await core.exec("DELETE FROM public.domain_outbox WHERE event_type = 'social.report.created'");
  });

  it("refuses to publish a row that is not a valid fact (payload / aggregate mismatch)", async () => {
    await core.query(
      "INSERT INTO public.domain_outbox (event_type, aggregate_type, aggregate_id, payload) VALUES ('account.registered', 'account', $1, $2::jsonb)",
      ["00000000-0000-4000-8000-0000000a0f01", JSON.stringify({ userId: "00000000-0000-4000-8000-0000000a0f02" })],
    );
    expect((await relayAccountRegisteredOnce(coreRunner(), backboneRunner())).failed).toBe(1);
    expect((await backbone.query<{ n: number }>("SELECT count(*)::int AS n FROM platform_event_backbone")).rows[0].n).toBe(0);
  });
});

describe("W2-N1 — the cross-runtime golden vector", () => {
  it("the relay builds exactly the golden envelope from the golden outbox row, and it is schema-valid", () => {
    const golden = JSON.parse(fs.readFileSync(GOLDEN, "utf-8")) as {
      contract: string;
      vectors: Array<{ outboxRow: { id: string; aggregateId: string; payload: { userId: string }; createdAt: string }; envelope: Record<string, unknown> }>;
    };
    expect(golden.contract).toBe("account.registered");
    for (const v of golden.vectors) {
      const built = buildAccountRegisteredEnvelope({ id: v.outboxRow.id, aggregateId: v.outboxRow.aggregateId, payloadUserId: v.outboxRow.payload.userId, createdAt: v.outboxRow.createdAt });
      expect(built).toEqual(v.envelope);
      expect(canonicalJson(built)).toBe(canonicalJson(v.envelope));
      expect(validateEvent(built), JSON.stringify(validateEvent.errors)).toBe(true);
    }
  });

  it("the canonical form is key-order independent and the publish compares it", async () => {
    expect(canonicalJson({ b: 1, a: { d: [1, { z: 1, y: 2 }], c: null } })).toBe('{"a":{"c":null,"d":[1,{"y":2,"z":1}]},"b":1}');
    const envelope = buildAccountRegisteredEnvelope({
      id: "00000000-0000-4000-8000-0000000b0099",
      aggregateId: "00000000-0000-4000-8000-0000000a0099",
      payloadUserId: "00000000-0000-4000-8000-0000000a0099",
      createdAt: new Date("2026-11-11T10:00:00Z"),
    });
    const bb = runner(backbone);
    expect(await publishToPlatformBackbone(bb, envelope)).toBe("PUBLISHED");
    expect(await publishToPlatformBackbone(bb, envelope)).toBe("ALREADY_PRESENT");
    await expect(publishToPlatformBackbone(bb, { ...envelope, occurredAt: "2026-11-11T10:00:01.000Z" })).rejects.toBeInstanceOf(BackbonePublishConflictError);
  });
});
