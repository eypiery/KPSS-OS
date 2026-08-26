CREATE TYPE "public"."social_report_reason" AS ENUM('spam', 'harassment', 'hate_or_abuse', 'sexual_content', 'violence', 'misinformation', 'impersonation', 'other');--> statement-breakpoint
CREATE TYPE "public"."social_report_status" AS ENUM('pending', 'reviewing', 'resolved', 'dismissed');--> statement-breakpoint
CREATE TYPE "public"."social_report_target_type" AS ENUM('post', 'comment', 'profile');--> statement-breakpoint
ALTER TYPE "public"."domain_outbox_event_type" ADD VALUE 'social.report.created';--> statement-breakpoint
CREATE TABLE "social_reports" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"reporter_user_id" uuid NOT NULL,
	"target_type" "social_report_target_type" NOT NULL,
	"target_id" uuid NOT NULL,
	"reason" "social_report_reason" NOT NULL,
	"details" text,
	"status" "social_report_status" DEFAULT 'pending' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"reviewed_at" timestamp with time zone,
	"reviewed_by" uuid,
	CONSTRAINT "social_reports_details_length_check" CHECK ("social_reports"."details" is null or char_length("social_reports"."details") <= 500)
);
--> statement-breakpoint
ALTER TABLE "social_reports" ADD CONSTRAINT "social_reports_reporter_user_id_users_id_fk" FOREIGN KEY ("reporter_user_id") REFERENCES "auth"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "social_reports" ADD CONSTRAINT "social_reports_reviewed_by_users_id_fk" FOREIGN KEY ("reviewed_by") REFERENCES "auth"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "social_reports_active_dup_idx" ON "social_reports" USING btree ("reporter_user_id","target_type","target_id") WHERE "social_reports"."status" = 'pending' or "social_reports"."status" = 'reviewing';--> statement-breakpoint
CREATE INDEX "social_reports_pending_queue_idx" ON "social_reports" USING btree ("created_at","id") WHERE "social_reports"."status" = 'pending';
--> statement-breakpoint

alter table "public"."social_reports" enable row level security;
--> statement-breakpoint

-- SELECT — Postgres'in kendi kısıtı: `INSERT ... RETURNING` (`insert_own_
-- report` altındaki `on conflict ... do nothing returning`, `application/
-- social/reports.ts`) yazan rolde o kolonlar için SELECT ayrıcalığı da
-- GEREKTİRİR (ampirik olarak keşfedildi: "permission denied for table" —
-- `pg_class`/`RETURNING`in bağımsız bir SELECT-yetkisi kontrolü olduğu
-- bilinen bir Postgres deseni). §6 "prefer no general authenticated SELECT
-- access" ruhu YİNE DE korunur: politika SADECE KENDİ satırına izin verir
-- (`reporter_user_id = auth.uid()` — "read another reporter's reports"
-- imkansız kalır, test 15), VE tablo-seviyeli grant aşağıda yalnızca
-- `createSocialReportCore`nin fiilen dokunduğu 5 kolonla (id/reporter_user_id/
-- target_type/target_id/status — yinelenen-aktif-rapor kontrolünün WHERE
-- yan tümcesi + RETURNING) SINIRLANIR (`0032_settings_authenticated_column_
-- scoped_update`in AYNI "least-privilege column grant" deseni). `reason`/
-- `details`/`created_at`/`reviewed_at`/`reviewed_by` BİLEREK grant DIŞI
-- bırakılır — bunlar authenticated'in HİÇBİR kod yolunda okunmaz, VE
-- `reportSocialContent` (actions/social/reports.ts) istemciye ZATEN
-- yalnızca `{id}` döner (§6 "read moderation notes/status changes" ASLA
-- istemciye ulaşmaz — DB-seviyesi erişim bir uygulama-katmanı sızıntısına
-- DÖNÜŞMEZ). İç moderasyon kuyruğu/detay okumaları
-- (`getPendingSocialReportsCore`/`getSocialReportByIdCore`, application/
-- social/reports.ts) SERVICE-ROLE `db.transaction()` ile bu politikayı
-- tamamen BAYPAS EDER, tüm kolonları görür.
create policy "select_own_report" on "public"."social_reports"
  for select to authenticated using (reporter_user_id = auth.uid());
--> statement-breakpoint

-- INSERT — reporter kendi adına, YALNIZCA hedef GÖRÜNÜRSE (§5 "invisible
-- target should behave like generic unavailable/not-found"). Üç hedef türü
-- için üç ayrı `exists` dalı — her biri KENDİ hedef tablosunun
-- (`social_posts`/`social_post_comments`/`social_profiles`) KENDİ `select`/
-- görünürlük politikasına tabidir (transitive RLS — `insert_own_bookmark`in
-- AYNI ilkesi, S7B migration 0045). `social_profiles` için
-- `select_all_authenticated` (migration 0038) zaten `true` olduğundan bu dal
-- yalnızca "satır var mı" kontrolüdür — profil raporlaması bu fazda ek bir
-- blok/gizlilik filtresi GEREKTİRMEZ (spec §5 "safe social profile
-- visibility" = mevcut profil görünürlük modeliyle AYNI).
create policy "insert_own_report" on "public"."social_reports"
  for insert to authenticated with check (
    reporter_user_id = auth.uid()
    and (
      (target_type = 'post' and exists (select 1 from "public"."social_posts" sp where sp.id = target_id))
      or (target_type = 'comment' and exists (select 1 from "public"."social_post_comments" sc where sc.id = target_id))
      or (target_type = 'profile' and exists (select 1 from "public"."social_profiles" pr where pr.user_id = target_id))
    )
  );
--> statement-breakpoint

-- UPDATE/DELETE — authenticated için HİÇ politika YOK: durum geçişleri
-- yalnızca güvenilir/iç bir yoldan (service-role) yapılır; normal
-- kullanıcılar ne kendi raporlarını ne başkalarınınkini
-- silebilir/güncelleyebilir (§6/§10).

-- Grant sertleştirmesi — RLS zaten authenticated'i UPDATE/DELETE için
-- politikasız bıraktığından reddediyor (default-deny), ama
-- `domain_outbox`/`social_post_bookmarks`in AYNI "meşru yol yoksa tablo-
-- seviyeli izni de kaldır" ikinci savunma katmanı burada da uygulanır.
-- SELECT için: geniş tablo-seviyeli grant KALDIRILIR, yerine yukarıdaki
-- yorumda gerekçelendirilen 5 kolonluk DAR grant verilir (`0032`nin AYNI
-- "revoke table-level, grant column-scoped" sırası).
-- `anon` bu tabloda HİÇ meşru işlem taşımadığından (§6 "Anon: NO ACCESS")
-- `domain_outbox`un AYNI tam-kilit deseniyle TÜMÜYLE kaldırılır.
revoke select, update, delete on table "public"."social_reports" from "authenticated";
--> statement-breakpoint
grant select (id, reporter_user_id, target_type, target_id, status) on table "public"."social_reports" to "authenticated";
--> statement-breakpoint
revoke all on table "public"."social_reports" from "anon";
--> statement-breakpoint

-- §12 — outbox: `social.report.created`, KAYNAK INSERT İLE AYNI transaction
-- (trigger, `domain_outbox`un (migration 0043) AYNI deseni). Yalnızca
-- GERÇEKTEN insert edilen satırlar için tetiklenir — `createSocialReportCore`
-- içindeki `on conflict do nothing` (yinelenen aktif rapor bastırması, §7)
-- bir satır ÜRETMEDİĞİNDE bu trigger hiç ÇALIŞMAZ, yani bastırılan bir
-- yinelenen istek asla sahte bir olay YAYINLAMAZ (test 27/28 "source + outbox
-- same transaction" / "rollback leaves neither"). Payload BİLEREK minimal
-- (§12 "no details text, no email, no auth metadata") — yalnızca kararlı
-- kimlikler.
create or replace function public.trg_social_reports_outbox_insert() returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.domain_outbox (event_type, aggregate_type, aggregate_id, actor_user_id, payload)
  values (
    'social.report.created',
    'social_report',
    new.id::text,
    new.reporter_user_id,
    jsonb_build_object(
      'reportId', new.id,
      'targetType', new.target_type,
      'targetId', new.target_id,
      'reporterUserId', new.reporter_user_id
    )
  );
  return new;
end;
$$;
--> statement-breakpoint
revoke all on function public.trg_social_reports_outbox_insert() from public;
--> statement-breakpoint
revoke all on function public.trg_social_reports_outbox_insert() from anon, authenticated;
--> statement-breakpoint
create trigger trg_social_reports_outbox_insert
  after insert on "public"."social_reports"
  for each row execute function public.trg_social_reports_outbox_insert();