-- M-workbook-s1 (Implementation Plan Sprint 1)
-- workbook_cards için owner_all RLS politikası ve trg_set_updated_at bağlanması —
-- 0002_rls_policies.sql / 0003_trg_updated_at.sql'deki şablonun tek tabloya uygulanmış hali.

alter table "workbook_cards" enable row level security;

create policy "owner_all" on "workbook_cards"
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

create trigger trg_set_updated_at before update on "workbook_cards"
  for each row execute function trg_set_updated_at();
