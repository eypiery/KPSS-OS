CREATE TABLE "public"."profiles" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "public"."profiles" ADD CONSTRAINT "profiles_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
-- P1-Ea — diğer owner/entity tabloları gibi trg_set_updated_at'e bağlanır
-- (fonksiyonun kendisi migration 0003'te public şemasında tanımlı — pg_proc
-- ile doğrulandı; burada yalnızca trigger eklenir — 0021'in user_topic_
-- progress için yaptığı aynı desen). Şema-nitelikli çağrı: public.trg_set_updated_at().
create trigger trg_set_updated_at before update on "public"."profiles"
  for each row execute function public.trg_set_updated_at();
--> statement-breakpoint
alter table "public"."profiles" enable row level security;
--> statement-breakpoint
-- RLS: kullanıcı yalnızca kendi profilini SELECT edebilir. Bu sürümde
-- profiles yalnızca user_id/created_at/updated_at taşıyor — kullanıcının
-- değiştirebileceği hiçbir alan yok, bu yüzden UPDATE policy'si BİLEREK
-- yok (gereksiz yetki yüzeyi). INSERT/DELETE için de authenticated rolüne
-- BİLEREK policy tanımlanmaz — RLS etkinken politikasız işlem varsayılan
-- olarak reddedilir (topics/subjects'teki aynı desen, migration 0019/0020).
-- Profil satırı yalnızca handle_new_user() trigger'ı (SECURITY DEFINER,
-- RLS'in dışında) tarafından yaratılır; application kodu asla doğrudan
-- INSERT/UPDATE/DELETE etmez — bu, tek lifecycle-owner ilkesini DB
-- seviyesinde de zorlar. Gelecekte username/avatar/bio gibi kullanıcı
-- tarafından düzenlenebilir alanlar eklendiğinde ayrı bir UPDATE policy
-- o alanlara özgü olarak tasarlanacaktır (bkz. Architecture v2.0 §7).
create policy "select_own" on "public"."profiles"
  for select to authenticated using (user_id = auth.uid());
--> statement-breakpoint
-- handle_new_user() — auth.users INSERT → profiles INSERT (tek lifecycle
-- owner). SECURITY DEFINER zorunlu: bu fonksiyon auth.users üzerindeki
-- trigger'dan, oturum/RLS bağlamı olmadan (signup anında henüz
-- authenticated context yok) çalışır ve public.profiles'a INSERT etmesi
-- gerekir. `set search_path = ''` + fonksiyon gövdesindeki tek nesnenin
-- (public.profiles) şema-nitelikli yazılması search_path hijack riskini
-- kapatır (bir saldırganın arama yoluna sahte bir "profiles" tablosu/
-- fonksiyonu enjekte edip bu yükseltilmiş bağlamda çalıştırmasını
-- engeller). `on conflict do nothing` ile idempotent — trigger birden
-- fazla tetiklenirse veya satır backfill'den zaten geliyorsa hata vermez.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (user_id)
  values (new.id)
  on conflict (user_id) do nothing;
  return new;
end;
$$;
--> statement-breakpoint
-- Public RPC/execution yüzeyi hardening: bu proje Supabase şemasında
-- `public` şemasındaki yeni fonksiyonlara varsayılan olarak (ALTER DEFAULT
-- PRIVILEGES ile proje kurulumunda) PUBLIC + anon + authenticated + service_role
-- rollerine EXECUTE veriyor (pg_proc.proacl / pg_default_acl ile canlı DB'de
-- doğrulandı — trg_set_updated_at() üzerinde aynı deseni taşıyor). Bu fonksiyon
-- yalnızca auth.users trigger'ından çağrılmalıdır; anon/authenticated'ın onu
-- doğrudan RPC ile çağırabilmesinin hiçbir meşru kullanım senaryosu yok.
-- Trigger fonksiyonları RETURNS TRIGGER tipinde olduğundan Postgres zaten
-- normal SELECT/RPC çağrısını reddeder ("trigger functions can only be
-- called as triggers") — bu REVOKE ikinci bir savunma katmanıdır (gereksiz
-- RPC yüzeyini PostgREST şema önbelleğinden de kaldırır). Trigger'ın
-- ateşlenmesi bu REVOKE'tan ETKİLENMEZ: Postgres trigger çalıştırma
-- mekanizması, INSERT'i yapan rolün trigger fonksiyonu üzerinde EXECUTE
-- yetkisine sahip olmasını GEREKTİRMEZ (trigger, DML'i yapan rolün kendi
-- SQL çağrısı gibi değil, executor tarafından tabloya bağlı olarak
-- içeriden çalıştırılır) — bu, transactional dry-run'da ayrıca ampirik
-- olarak da doğrulanmıştır. service_role'den BİLEREK revoke edilmez —
-- zaten RLS bypass eden, tam güvenilir service-role bağlamı (cron/seed
-- deseniyle aynı, Bölüm 8 ilke 3).
revoke all on function public.handle_new_user() from public;
revoke all on function public.handle_new_user() from anon, authenticated;
--> statement-breakpoint
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();
--> statement-breakpoint
-- Existing-user backfill — trigger kurulmadan ÖNCE var olan auth.users
-- satırları için profiles satırı henüz oluşmamıştır. LEFT JOIN ile eksik
-- olanlar tespit edilip eklenir (0017'nin backfill desenine benzer).
insert into "public"."profiles" (user_id)
select au.id
from auth.users au
left join "public"."profiles" p on p.user_id = au.id
where p.user_id is null;
--> statement-breakpoint
-- Doğrulama (0017'nin backfill-verification desenine benzer) — uyuşmazlıkta
-- migration'ın kendi transaction'ı geri alınır. Duplicate kontrolü yapısal
-- olarak zaten PK (user_id) tarafından garanti edilir; burada açık kontrol
-- olarak tutulur (istenen assertion sözleşmesiyle simetri + gelecekte PK
-- kaldırılırsa erken uyarı).
do $$
declare
  missing_count int;
  duplicate_count int;
begin
  select count(*) into missing_count
  from auth.users au
  left join "public"."profiles" p on p.user_id = au.id
  where p.user_id is null;
  if missing_count > 0 then
    raise exception 'Backfill doğrulama hatası: % auth.users satırının profiles karşılığı yok', missing_count;
  end if;

  select count(*) into duplicate_count
  from (select user_id, count(*) c from "public"."profiles" group by user_id having count(*) > 1) d;
  if duplicate_count > 0 then
    raise exception 'Backfill doğrulama hatası: % user_id birden fazla profiles satırına sahip', duplicate_count;
  end if;

  raise notice 'profiles backfill doğrulandı: eksik=0, duplicate=0.';
end $$;
