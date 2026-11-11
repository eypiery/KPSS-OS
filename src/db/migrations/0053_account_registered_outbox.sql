-- Migration 0053: W2-N1 — the LOCAL account.registered producer (MIGRATION_ROADMAP §M12.2 / §M12.4 Stage 4).
--
-- When Supabase Auth creates an identity, `handle_new_user()` (migrations 0022 / 0038, the single profile lifecycle
-- owner) inserts the profile (and, only where that table still exists, the social profile — see below). From now on
-- it ALSO writes ONE `account.registered` row to the Core transactional outbox
-- (`domain_outbox`, migration 0043) in the SAME statement-level transaction as the `auth.users` INSERT: the profile and
-- the fact can never diverge (both commit or neither does). The row is written ONLY when the profile row was actually
-- created (`row_count = 1`), so a re-fired trigger or an already-backfilled profile never emits a second fact.
--
-- The outbox row carries the stable facts only (`aggregate_id` = the Supabase Auth `sub`, payload `{ userId }`); its
-- `id` and `created_at` (the committing transaction time) become the event's `eventId` / `occurredAt`. The M9.2
-- envelope is assembled from this row by the Core registration relay (`src/lib/account-lifecycle/registration-relay.ts`,
-- typed by `@kpss/contracts`), which publishes it to the local event backbone idempotently.
--
-- NOT done here (honest scope): no event is synthesised for accounts that already exist (no fabricated history — the
-- Spring Account Lifecycle backfill covers them); this is the LOCAL producer only — the real Supabase Auth-hook producer
-- and any production rollout stay EXTERNAL (DEFERRED_EXTERNAL_GATES).

ALTER TYPE "public"."domain_outbox_event_type" ADD VALUE IF NOT EXISTS 'account.registered';
--> statement-breakpoint
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  inserted_profiles integer;
begin
  insert into public.profiles (user_id)
  values (new.id)
  on conflict (user_id) do nothing;
  get diagnostics inserted_profiles = row_count;

  -- Migration 0038 also provisioned `social_profiles` here, but 0051 DROPPED that table (Social moved to social-api)
  -- without updating this function, so on a database with 0051 applied every sign-up failed inside this trigger. The
  -- insert is kept ONLY where the table still exists (the statement is planned only when reached), so behaviour is
  -- unchanged on a database that still has it and sign-up works again on one that does not.
  if to_regclass('public.social_profiles') is not null then
    insert into public.social_profiles (user_id)
    values (new.id)
    on conflict (user_id) do nothing;
  end if;

  if inserted_profiles = 1 then
    insert into public.domain_outbox (event_type, aggregate_type, aggregate_id, actor_user_id, payload)
    values ('account.registered', 'account', new.id::text, new.id, jsonb_build_object('userId', new.id));
  end if;

  return new;
end;
$$;
--> statement-breakpoint
-- `create or replace` keeps the existing ACL, but the hardening of 0022 is restated so the surface is explicit here too.
revoke all on function public.handle_new_user() from public;
--> statement-breakpoint
revoke all on function public.handle_new_user() from anon, authenticated;
