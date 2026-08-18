-- Red Team Wave 1 — C-02 defense-in-depth, GERÇEK/ETKİLİ düzeltme (bkz.
-- 0031'in düzeltme notu). `authenticated` rolünün `settings` üzerindeki
-- var olan tablo-seviyeli `UPDATE` grant'ı (Supabase'in proje-seviyesi
-- ALTER DEFAULT PRIVILEGES kurulumundan miras) kolon-seviyeli revoke'ları
-- geçersiz kılıyordu. Doğru desen: tablo-seviyeli UPDATE'i kaldır, yerine
-- YALNIZCA `updateSettingsCore`'un (src/application/settings.ts) fiilen
-- yazdığı kolonlar için UPDATE ver.
--
-- Kapsam kanıtı (bu turun preflight'ı + repo-wide grep):
--   - `updateSettingsCore` `.set({examDate, targetNetTotal, targetNets,
--     dailyReviewCap, srDebtThreshold, theme})` — yalnızca bu 6 kolon.
--   - `updated_at`, BEFORE UPDATE trigger'ı `trg_set_updated_at()` (SECURITY
--     INVOKER) tarafından `NEW.updated_at = now()` ile üretilir. Postgres
--     kolon-yetki kontrolünü istemcinin UPDATE...SET listesine göre
--     rewrite aşamasında yapar; bir trigger'ın NEW.* üzerinde sonradan
--     yaptığı atama, çağıran rolün o kolonda ayrı bir UPDATE grant'ına
--     ihtiyaç duymaz (repo'daki mevcut, önceden kabul edilmiş desen —
--     `completed_at`/`trg_task_completed_at` de aynı şekilde çalışır).
--     Bu nedenle `updated_at` grant listesine EKLENMEZ.
--   - `id`/`user_id`/`created_at`/`last_refresh_date`/`last_refresh_
--     attempt_at`: hiçbir `withRlsDb` (authenticated) yolu bunları UPDATE
--     etmez — `id`/`user_id`/`created_at` zaten hiçbir yerde yazılmıyor
--     (yalnızca INSERT-time default), scheduler kolonları yalnızca
--     service-role cron'dan yazılıyor (application/cron.ts, `db.execute`).
--     Bu 5 kolon UPDATE grant listesinden BİLEREK DIŞLANIR — least-
--     privilege + Red Team T11'in kapatılması.
--   - INSERT ayrıcalığı DOKUNULMADAN kalır — `importDataJsonCore` ve
--     provisioning (`program-provisioning.ts`) `settings`e yalnızca INSERT
--     yapar (asla UPDATE), ikisi de tüm kolonları (scheduler kolonları
--     dahil, dışa/içe aktarım sadakati için) INSERT edebilmeye devam eder.
--
-- `anon` bilinçli olarak DOKUNULMADAN bırakılır: bu tabloya erişim zaten
-- yalnızca `owner_all` RLS politikasıyla (authenticated context, auth.uid()
-- ile) mümkündür — `anon` rolünün ayrıca kısıtlanması bu migration'ın
-- kapsamı dışındadır (asıl kapanış Data API'nin `public` şemasını expose
-- etmeyi bırakmasıdır, MANUAL REQUIRED, final rapora bkz.).
REVOKE UPDATE ON TABLE "public"."settings" FROM "authenticated";--> statement-breakpoint
GRANT UPDATE (
  exam_date,
  target_net_total,
  target_nets,
  daily_review_cap,
  sr_debt_threshold,
  theme
) ON TABLE "public"."settings" TO "authenticated";
