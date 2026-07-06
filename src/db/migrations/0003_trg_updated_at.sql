-- M-trg-updated_at (Implementation Plan S0, Bölüm 11.3)
-- trg_set_updated_at — tüm tablolarda BEFORE UPDATE: updated_at = now().

create or replace function trg_set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger trg_set_updated_at before update on "settings"
  for each row execute function trg_set_updated_at();
create trigger trg_set_updated_at before update on "subjects"
  for each row execute function trg_set_updated_at();
create trigger trg_set_updated_at before update on "topics"
  for each row execute function trg_set_updated_at();
create trigger trg_set_updated_at before update on "program_days"
  for each row execute function trg_set_updated_at();
create trigger trg_set_updated_at before update on "tasks"
  for each row execute function trg_set_updated_at();
create trigger trg_set_updated_at before update on "study_sessions"
  for each row execute function trg_set_updated_at();
create trigger trg_set_updated_at before update on "wrong_answers"
  for each row execute function trg_set_updated_at();
create trigger trg_set_updated_at before update on "sr_items"
  for each row execute function trg_set_updated_at();
create trigger trg_set_updated_at before update on "sr_reviews"
  for each row execute function trg_set_updated_at();
create trigger trg_set_updated_at before update on "exams"
  for each row execute function trg_set_updated_at();
create trigger trg_set_updated_at before update on "exam_subject_results"
  for each row execute function trg_set_updated_at();
create trigger trg_set_updated_at before update on "exam_topic_results"
  for each row execute function trg_set_updated_at();
create trigger trg_set_updated_at before update on "insights"
  for each row execute function trg_set_updated_at();
create trigger trg_set_updated_at before update on "daily_metrics"
  for each row execute function trg_set_updated_at();
