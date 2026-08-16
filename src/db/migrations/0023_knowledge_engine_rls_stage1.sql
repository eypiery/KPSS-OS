-- Knowledge Engine RLS Hardening — Aşama 1 (Security Advisor audit, bkz.
-- docs/architecture/Knowledge_Engine_Technical_Architecture.md §12.3).
--
-- KAPSAM: yalnızca `ENABLE ROW LEVEL SECURITY`. Hiçbir POLICY eklenmez,
-- hiçbir GRANT/REVOKE değişmez, hiçbir kolon/index/FK/function dokunulmaz.
--
-- GEREKÇE: Bu 30 tablo `public` şemasında, Supabase'in proje-seviyesi
-- default-privilege kuralı yüzünden `anon`/`authenticated` rollerine tam
-- CRUD grant'ı taşıyor (P1-Ea'daki handle_new_user() ile aynı mekanizma,
-- ama burada hiç REVOKE edilmemiş) — RLS DISABLED olduğundan bu grant'lar
-- fiilen aktif: PostgREST üzerinden anon public key ile bu tablolara
-- SELECT/INSERT/UPDATE/DELETE mümkün. Hiçbir uygulama kod yolu bu
-- tablolara `withRlsDb` (authenticated context) ile erişmiyor — hepsi
-- yalnızca `@/db/client` (service-role, RLS bypass) üzerinden okunuyor/
-- yazılıyor (`src/services/knowledge-engine/**`, `src/repositories/
-- knowledge-engine/**`). Bu yüzden RLS enable etmek — policy eklemeden
-- bile — hiçbir mevcut kod yolunu KIRMAZ: service_role RLS'i zaten bypass
-- eder; policy'siz RLS yalnızca anon/authenticated'ı varsayılan olarak
-- reddeder (topics/subjects/profiles'taki aynı desen, migration 0019/
-- 0020/0022).
--
-- Asıl role-bazlı erişim modeli (Architecture §12.3: read=authenticated
-- authoring roles, write=RACI-satisfying role, audit/version=append-only)
-- B-1 (role-to-identity binding) IMPLEMENTATION BLOCKED olduğu için henüz
-- policy olarak yazılamıyor — bu, Aşama 2'nin (ayrı migration) işi.
alter table "public"."concept" enable row level security;
--> statement-breakpoint
alter table "public"."concept_alias" enable row level security;
--> statement-breakpoint
alter table "public"."concept_lifecycle_event" enable row level security;
--> statement-breakpoint
alter table "public"."concept_redirect" enable row level security;
--> statement-breakpoint
alter table "public"."glossary_entry" enable row level security;
--> statement-breakpoint
alter table "public"."fact_node" enable row level security;
--> statement-breakpoint
alter table "public"."fact_node_version" enable row level security;
--> statement-breakpoint
alter table "public"."block" enable row level security;
--> statement-breakpoint
alter table "public"."block_concept" enable row level security;
--> statement-breakpoint
alter table "public"."block_fact_ref" enable row level security;
--> statement-breakpoint
alter table "public"."block_learning_objective" enable row level security;
--> statement-breakpoint
alter table "public"."block_version" enable row level security;
--> statement-breakpoint
alter table "public"."learning_objective" enable row level security;
--> statement-breakpoint
alter table "public"."edge" enable row level security;
--> statement-breakpoint
alter table "public"."page" enable row level security;
--> statement-breakpoint
alter table "public"."page_block" enable row level security;
--> statement-breakpoint
alter table "public"."page_learning_objective" enable row level security;
--> statement-breakpoint
alter table "public"."quiz_assessment" enable row level security;
--> statement-breakpoint
alter table "public"."derived_source" enable row level security;
--> statement-breakpoint
alter table "public"."content_health_metric" enable row level security;
--> statement-breakpoint
alter table "public"."duplicate_check" enable row level security;
--> statement-breakpoint
alter table "public"."stale_dependency_queue" enable row level security;
--> statement-breakpoint
alter table "public"."validation_result" enable row level security;
--> statement-breakpoint
alter table "public"."validation_rule" enable row level security;
--> statement-breakpoint
alter table "public"."review_record" enable row level security;
--> statement-breakpoint
alter table "public"."adr" enable row level security;
--> statement-breakpoint
alter table "public"."audit_log" enable row level security;
--> statement-breakpoint
alter table "public"."exception_record" enable row level security;
--> statement-breakpoint
alter table "public"."override_record" enable row level security;
--> statement-breakpoint
alter table "public"."rfc" enable row level security;
