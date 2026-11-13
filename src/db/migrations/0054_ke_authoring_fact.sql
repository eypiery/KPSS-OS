-- Migration 0054: W5-D1 — the Core Knowledge Engine AUTHORING FACT outbox and its global gapless stream
-- (WAVE5_EXECUTION_BRIEF §4 "W5-D1"; WAVE5_KE_QB_PLAN §2.3; contract
-- contracts/schema/events/knowledge-engine-legacy-mutation-recorded.v1.json).
--
-- Core stays the Knowledge Engine authority (§M15.1 SHADOW). Every committed KE write op writes exactly ONE
-- `knowledge_engine.legacy.mutation_recorded` v1 fact into `ke_authoring_fact` IN THE SAME TRANSACTION as the op
-- (`src/application/ke-authoring-facts.ts`, run through `runKeOp`). The facts form ONE GLOBAL ordered stream
-- (`aggregate_type` `knowledge_engine_authoring`, `aggregate_id` `global`): the producer allocates the sequence with
-- `UPDATE ke_authoring_stream SET last_sequence = last_sequence + 1 ... RETURNING` as the LAST statements of the op
-- (that row lock is held to commit, so commit order = sequence order) — a rolled-back op consumes nothing, so the
-- committed sequences are gapless. A PostgreSQL SEQUENCE object is deliberately NOT used (nextval is not
-- transactional and leaves gaps).
--
-- Shape: the `domain_outbox` columns (migration 0043) plus `sequence`, `event_id` and the full `envelope`. A dedicated
-- table avoids altering the `domain_outbox_event_type` pg enum and keeps KE authoring volume out of the social outbox.
-- The relay (W5-E, `src/application/ke-authoring-relay.ts`) publishes `envelope` to `platform_event_backbone`.
--
-- SIZE: the contract limit is "UTF-8 bytes of JSON.stringify(envelope) <= 262144", checked by the producer BEFORE the
-- insert (fail closed with ENVELOPE_OVERSIZE, the op rolls back). The producer stores that exact measure in
-- `envelope_bytes`, which carries the 262144 CHECK. A jsonb value has no single text length (`envelope::text` adds a
-- space after every ':' and ',', so a 262144 CHECK on it would be stricter than the contract), so the backstop on the
-- stored jsonb is a LOOSER bound of twice the limit. It is NOT guaranteed never to be stricter than the contract: jsonb
-- text output expands numbers that JSON.stringify writes in exponent form (1e300 is 6 bytes as `1e+300` but 301 digits
-- as jsonb text), so a contract-valid fact carrying many such numbers in an open slot (e.g. a `block.body`) can trip
-- this CHECK. That fails CLOSED (the op rolls back, no sequence is consumed) and is accepted at authoring volume; the
-- W5-E relay must not assume `envelope::text` length equals `envelope_bytes`.
-- ACCEPTED DEVIATION from the brief's "envelope jsonb with the 262144 CHECK": the exact CHECK sits on the
-- producer-supplied `envelope_bytes`; the database cannot verify that it matches the stored `envelope`, so the W5-E
-- relay should recompute the UTF-8 length of JSON.stringify(envelope) and fail closed on a mismatch.
--
-- Both tables are internal infrastructure: RLS enabled with NO policy (default deny, the 0023 / 0043 pattern) and
-- every table privilege revoked from public / anon / authenticated. The service-role connection (`@/db/client`)
-- bypasses RLS and is the only writer.
CREATE TABLE "ke_authoring_stream" (
	"stream" text PRIMARY KEY NOT NULL,
	"last_sequence" bigint DEFAULT 0 NOT NULL,
	CONSTRAINT "ke_authoring_stream_stream_check" CHECK ("ke_authoring_stream"."stream" = 'global'),
	CONSTRAINT "ke_authoring_stream_last_sequence_check" CHECK ("ke_authoring_stream"."last_sequence" >= 0)
);
--> statement-breakpoint
INSERT INTO "ke_authoring_stream" ("stream", "last_sequence") VALUES ('global', 0);
--> statement-breakpoint
CREATE TABLE "ke_authoring_fact" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"event_type" text NOT NULL,
	"aggregate_type" text NOT NULL,
	"aggregate_id" text NOT NULL,
	"actor_user_id" uuid,
	"payload" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"processed_at" timestamp with time zone,
	"attempt_count" integer DEFAULT 0 NOT NULL,
	"last_error" text,
	"sequence" bigint NOT NULL,
	"event_id" uuid NOT NULL,
	"envelope" jsonb NOT NULL,
	"envelope_bytes" integer NOT NULL,
	CONSTRAINT "ke_authoring_fact_sequence_key" UNIQUE("sequence"),
	CONSTRAINT "ke_authoring_fact_event_id_key" UNIQUE("event_id"),
	CONSTRAINT "ke_authoring_fact_event_type_check" CHECK ("ke_authoring_fact"."event_type" = 'knowledge_engine.legacy.mutation_recorded'),
	CONSTRAINT "ke_authoring_fact_aggregate_type_check" CHECK ("ke_authoring_fact"."aggregate_type" = 'knowledge_engine_authoring'),
	CONSTRAINT "ke_authoring_fact_aggregate_id_check" CHECK ("ke_authoring_fact"."aggregate_id" = 'global'),
	CONSTRAINT "ke_authoring_fact_sequence_check" CHECK ("ke_authoring_fact"."sequence" >= 1),
	CONSTRAINT "ke_authoring_fact_attempt_count_check" CHECK ("ke_authoring_fact"."attempt_count" >= 0),
	CONSTRAINT "ke_authoring_fact_last_error_length_check" CHECK (char_length("ke_authoring_fact"."last_error") <= 500),
	CONSTRAINT "ke_authoring_fact_envelope_bytes_check" CHECK ("ke_authoring_fact"."envelope_bytes" >= 2 AND "ke_authoring_fact"."envelope_bytes" <= 262144),
	CONSTRAINT "ke_authoring_fact_envelope_size_check" CHECK (octet_length("ke_authoring_fact"."envelope"::text) <= 524288)
);
--> statement-breakpoint
CREATE INDEX "ke_authoring_fact_unprocessed_idx" ON "ke_authoring_fact" USING btree ("sequence") WHERE "ke_authoring_fact"."processed_at" is null;
--> statement-breakpoint
ALTER TABLE "public"."ke_authoring_stream" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "public"."ke_authoring_fact" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
REVOKE ALL ON TABLE "public"."ke_authoring_stream" FROM public;
--> statement-breakpoint
REVOKE ALL ON TABLE "public"."ke_authoring_stream" FROM anon, authenticated;
--> statement-breakpoint
REVOKE ALL ON TABLE "public"."ke_authoring_fact" FROM public;
--> statement-breakpoint
REVOKE ALL ON TABLE "public"."ke_authoring_fact" FROM anon, authenticated;
