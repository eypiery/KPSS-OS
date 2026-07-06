-- M-trg-task-completed (Implementation Plan S1, Bölüm 11.3)
-- tasks.status → 'tamamlandi' olunca completed_at = now() yazılır;
-- geri alınırsa (başka bir duruma dönerse) completed_at null'lanır.
create or replace function trg_task_completed_at()
returns trigger
language plpgsql
as $$
begin
  if new.status = 'tamamlandi' and old.status <> 'tamamlandi' then
    new.completed_at = now();
  elsif new.status <> 'tamamlandi' and old.status = 'tamamlandi' then
    new.completed_at = null;
  end if;
  return new;
end;
$$;

create trigger trg_task_completed_at before update on "tasks"
  for each row execute function trg_task_completed_at();
