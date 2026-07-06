-- M-rls (Implementation Plan S0, Bölüm 12)
-- Her tabloda RLS açık; tek politika şablonu tüm tablolara uygulanır.
-- Cron/service-role bu politikaların dışındadır (Supabase service_role
-- rolü bypassrls'tir); cron her INSERT/UPDATE'te user_id'yi açıkça
-- env.OWNER_USER_ID ile verir (RT2-07, Bölüm 8 ilke 3).

alter table "settings" enable row level security;
alter table "subjects" enable row level security;
alter table "topics" enable row level security;
alter table "program_days" enable row level security;
alter table "tasks" enable row level security;
alter table "study_sessions" enable row level security;
alter table "wrong_answers" enable row level security;
alter table "sr_items" enable row level security;
alter table "sr_reviews" enable row level security;
alter table "exams" enable row level security;
alter table "exam_subject_results" enable row level security;
alter table "exam_topic_results" enable row level security;
alter table "insights" enable row level security;
alter table "daily_metrics" enable row level security;

create policy "owner_all" on "settings"
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "owner_all" on "subjects"
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "owner_all" on "topics"
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "owner_all" on "program_days"
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "owner_all" on "tasks"
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "owner_all" on "study_sessions"
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "owner_all" on "wrong_answers"
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "owner_all" on "sr_items"
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "owner_all" on "sr_reviews"
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "owner_all" on "exams"
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "owner_all" on "exam_subject_results"
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "owner_all" on "exam_topic_results"
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "owner_all" on "insights"
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "owner_all" on "daily_metrics"
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());
