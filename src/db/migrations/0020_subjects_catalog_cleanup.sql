-- P1-B adım 8 (Phase1_Multiuser_Migration_Plan.md §6, Migration B) —
-- DESTRUCTIVE. `subjects` artık tam anlamıyla global katalog: `user_id`
-- yok, `unique(name)` (yalnızca `unique(user_id, name)` daralıyordu).
-- RLS politikası ÖNCE düşürülmeli (0019'daki aynı sıralama düzeltmesi —
-- `owner_all`, `user_id` kolonuna bağımlı).
drop policy "owner_all" on "subjects";
--> statement-breakpoint
alter table "subjects" drop constraint "subjects_user_id_name_key";
--> statement-breakpoint
alter table "subjects" drop column "user_id";
--> statement-breakpoint
alter table "subjects" add constraint "subjects_name_key" unique("name");
--> statement-breakpoint
-- RLS: topics ile aynı desen (0019) — herkese-açık-okuma, yazma yalnızca service-role.
create policy "read_all_authenticated" on "subjects"
  for select to authenticated using (true);
