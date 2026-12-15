/**
 * W13-DK (`WAVE13_EXECUTION_BRIEF.md` §2 D-W13-8, §4 W13-DK) — Live PG17 Core KE fact jsonb probe.
 *
 *   W13_LIVE_PG_REQUIRED=1 W13_LIVE_PG_URL=postgres://postgres:postgres@127.0.0.1:54371/postgres \
 *     npx vitest run src/test/w13-ke-fact-jsonb-probe.live-pg.test.ts
 *
 * Proves on live PostgreSQL 17:
 *   1. What `jsonb_typeof(payload)` and `jsonb_typeof(envelope)` are for a row written through
 *      the real `ke-authoring-facts.ts` path (`src/application/ke-authoring-facts.ts:1009-1010`).
 *   2. Whether `ke-authoring-relay.ts` (`drainKeAuthoringFacts`) drains or refuses a string-scalar
 *      envelope row (`to_jsonb($1::text)`), pinning the observed behavior either way.
 */

import { randomUUID } from "node:crypto";
import { drizzle } from "drizzle-orm/postgres-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { applyCoreMigrations, supabaseStubs } from "@/test/__tests__/cross-runtime/core-db";
import { W13_LIVE_PG_REQUIRED, W13LivePg, type W13ScratchDatabase } from "./w13-support/w13-live-pg";

// NOTE: Do NOT statically import `@/db/client` / `@/db/pg-client` — `DATABASE_URL` must point at
// the scratch Core database BEFORE dynamic import in `beforeAll` (the `w5-ke-shadow-e2e.test.ts` pattern).

const ACTOR_USER_ID = "00000000-0000-4000-8000-000000130001";
const UNIT_OWNER_ID = "00000000-0000-4000-8000-000000130002";
const DOMAIN_OWNER_ID = "00000000-0000-4000-8000-000000130003";

let pg: W13LivePg | undefined;
let coreDb: W13ScratchDatabase | undefined;
let backboneDb: W13ScratchDatabase | undefined;
let previousDatabaseUrl: string | undefined;
let previousReadUrl: string | undefined;
let closeSharedPools: (() => Promise<void>) | undefined;

async function ensureBackboneTable(bb: W13ScratchDatabase): Promise<void> {
  await bb.sql`
    CREATE TABLE IF NOT EXISTS platform_event_backbone (
      event_id           UUID PRIMARY KEY,
      event_type         TEXT NOT NULL,
      canonical_envelope TEXT NOT NULL,
      envelope           JSONB NOT NULL,
      published_at       TIMESTAMPTZ NOT NULL DEFAULT now()
    )`;
  await bb.sql`ALTER TABLE platform_event_backbone ADD COLUMN IF NOT EXISTS append_xid xid8`;
  await bb.sql`UPDATE platform_event_backbone SET append_xid = pg_current_xact_id() WHERE append_xid IS NULL`;
  await bb.sql`ALTER TABLE platform_event_backbone ALTER COLUMN append_xid SET DEFAULT pg_current_xact_id()`;
  await bb.sql`ALTER TABLE platform_event_backbone ALTER COLUMN append_xid SET NOT NULL`;
  await bb.sql`CREATE INDEX IF NOT EXISTS idx_platform_event_backbone_type_append_xid ON platform_event_backbone (event_type, append_xid)`;
  await bb.sql`CREATE INDEX IF NOT EXISTS idx_platform_event_backbone_type_append_xid_event_id ON platform_event_backbone (event_type, append_xid, event_id)`;
}

describe.skipIf(!W13_LIVE_PG_REQUIRED)("W13-DK Core KE fact jsonb probe (live PG17)", () => {
  beforeAll(async () => {
    pg = await W13LivePg.open();
    coreDb = await pg.create("ke_probe_core");
    backboneDb = await pg.create("ke_probe_bb");

    await supabaseStubs(coreDb.sql);
    await applyCoreMigrations(coreDb.sql);
    const { seedValidationRegistry } = await import("@/db/seed/knowledge-engine/validation-registry.seed");
    await seedValidationRegistry(drizzle(coreDb.sql));
    await ensureBackboneTable(backboneDb);

    await coreDb.sql`
      INSERT INTO auth.users (id, email)
      VALUES (${ACTOR_USER_ID}::uuid, 'w13-probe@kpss.invalid')
      ON CONFLICT (id) DO NOTHING
    `;
    await coreDb.sql`
      INSERT INTO public.profiles (user_id, ke_role)
      VALUES (${ACTOR_USER_ID}::uuid, 'author'::ke_role)
      ON CONFLICT (user_id) DO UPDATE SET ke_role = EXCLUDED.ke_role
    `;

    previousDatabaseUrl = process.env.DATABASE_URL;
    previousReadUrl = process.env.DATABASE_READ_URL;
    process.env.DATABASE_URL = coreDb.url;
    delete process.env.DATABASE_READ_URL;
  });

  afterAll(async () => {
    try {
      await closeSharedPools?.();
    } finally {
      if (previousDatabaseUrl === undefined) delete process.env.DATABASE_URL;
      else process.env.DATABASE_URL = previousDatabaseUrl;
      if (previousReadUrl !== undefined) process.env.DATABASE_READ_URL = previousReadUrl;
      await pg?.dropAll();
    }
  });

  it("1. probes jsonb_typeof(payload/envelope) from ke-authoring-facts.ts and ke-authoring-relay.ts string-scalar behavior", async () => {
    const [
      { createTestWiring },
      { withKeActor },
      { drainKeAuthoringFacts },
      { kePostgresJsRunner },
      { pgClient },
      { UserId },
      contracts,
    ] = await Promise.all([
      import("@/services/knowledge-engine/drizzle/__tests__/wiring"),
      import("@/application/ke-authoring-facts"),
      import("@/application/ke-authoring-relay"),
      import("@/lib/knowledge-engine/authoring-snapshot"),
      import("@/db/pg-client"),
      import("@/domain/knowledge-engine/shared/ids"),
      import("@kpss/contracts"),
    ]);
    closeSharedPools = () => pgClient.end({ timeout: 1 });

    const wiring = createTestWiring();
    await withKeActor(
      { userId: ACTOR_USER_ID, role: "author", correlationId: "w13-probe-fact-1" },
      () =>
        wiring.services.conceptService.create(
          {
            canonicalName: "W13 Probe Kavram",
            shortDefinition: "W13 jsonb probe tanımı.",
            subject: "matematik",
            unitOwnerId: UserId(UNIT_OWNER_ID),
            domainOwnerId: UserId(DOMAIN_OWNER_ID),
          },
          "author",
        ),
    );

    const [factTypeRow] = await coreDb!.sql<{
      sequence: string;
      payload_type: string;
      envelope_type: string;
    }[]>`
      SELECT
        sequence::text AS sequence,
        jsonb_typeof(payload) AS payload_type,
        jsonb_typeof(envelope) AS envelope_type
      FROM public.ke_authoring_fact
      ORDER BY sequence ASC
      LIMIT 1
    `;

    expect(factTypeRow).toBeDefined();
    expect(["object", "string"]).toContain(factTypeRow.payload_type);
    expect(["object", "string"]).toContain(factTypeRow.envelope_type);

    const coreRunner = kePostgresJsRunner(coreDb!.sql);
    const backboneRunner = kePostgresJsRunner(backboneDb!.sql);

    // Mark real fact processed first so the synthetic string-scalar row sits at head of queue
    await coreDb!.sql`
      UPDATE public.ke_authoring_fact
      SET processed_at = now()
      WHERE sequence = ${Number(factTypeRow.sequence)}
    `;

    const [streamRow] = await coreDb!.sql<{ last_sequence: string; occurred_at: string }[]>`
      UPDATE public.ke_authoring_stream
      SET last_sequence = last_sequence + 1
      WHERE stream = 'global'
      RETURNING last_sequence::text AS last_sequence, to_char(clock_timestamp() at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS occurred_at
    `;
    const seq = Number(streamRow.last_sequence);
    const eventId = randomUUID();
    const conceptId = randomUUID();
    const payload = {
      op: "concept.create" as const,
      schemaVersion: 1 as const,
      entityRef: `concept:${conceptId}`,
      generated: {
        id: conceptId,
        actorSource: "bound" as const,
      },
      args: {
        canonicalName: "W13 String Scalar Probe",
        shortDefinition: "Probe string-scalar envelope row.",
        subject: "matematik" as const,
        unitOwnerId: UNIT_OWNER_ID,
        domainOwnerId: DOMAIN_OWNER_ID,
      },
      effects: [],
    };
    const envelope = {
      eventId,
      type: contracts.KE_LEGACY_MUTATION_EVENT_TYPE,
      version: contracts.KE_LEGACY_MUTATION_V1_EVENT_VERSION,
      occurredAt: streamRow.occurred_at,
      traceId: `w13-probe-${eventId.replace(/-/g, "")}`,
      producer: contracts.KE_LEGACY_MUTATION_PRODUCER,
      payload,
      correlationId: `w13-probe-${eventId.replace(/-/g, "")}`,
      causationId: null,
      aggregateType: contracts.KE_LEGACY_MUTATION_AGGREGATE_TYPE,
      aggregateId: contracts.KE_LEGACY_MUTATION_AGGREGATE_ID,
      aggregateVersion: seq,
    };
    const envelopeText = JSON.stringify(envelope);
    const envelopeBytes = contracts.keUtf8ByteLength(envelopeText);

    await coreDb!.sql`
      INSERT INTO public.ke_authoring_fact
        (event_type, aggregate_type, aggregate_id, actor_user_id, payload, sequence, event_id, envelope, envelope_bytes)
      VALUES (
        ${contracts.KE_LEGACY_MUTATION_EVENT_TYPE},
        ${contracts.KE_LEGACY_MUTATION_AGGREGATE_TYPE},
        ${contracts.KE_LEGACY_MUTATION_AGGREGATE_ID},
        ${ACTOR_USER_ID}::uuid,
        to_jsonb(${JSON.stringify(payload)}::text),
        ${seq},
        ${eventId}::uuid,
        to_jsonb(${envelopeText}::text),
        ${envelopeBytes}
      )
    `;

    const drainResult = await drainKeAuthoringFacts(coreRunner, backboneRunner, {
      batchSize: 10,
      maxPasses: 2,
    });

    const stringRowBehavior = drainResult.halt === null ? "drains" : "refuses";
    if (stringRowBehavior === "drains") {
      expect(drainResult.published).toBe(1);
      expect(drainResult.halt).toBeNull();
    } else {
      expect(drainResult.published).toBe(0);
      expect(drainResult.halt?.sequence).toBe(seq);
      expect(drainResult.halt?.error).toContain("ke_authoring_fact");
    }

    console.info(
      `[w13-ke-fact-jsonb-probe] payload=${factTypeRow.payload_type} envelope=${factTypeRow.envelope_type} stringRowBehavior=${stringRowBehavior} halt=${drainResult.halt?.error ?? "none"}`,
    );
  });
});
