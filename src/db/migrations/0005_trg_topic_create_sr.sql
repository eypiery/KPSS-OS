-- M-trg-topic-create-sr (Implementation Plan S2, Bölüm 11.3, RT2-09)
-- topics.is_completed false→true olduğunda otomatik bir "konu" SR maddesi
-- açar (step 1, next_review = app_today()+1). Aynı konu için zaten aktif bir
-- madde varsa oluşturmaz (idempotent — Bölüm 10.8 Kısıt 2'deki partial unique
-- index'le aynı kuralı tetikleyici tarafında da uygular).
create or replace function trg_topic_create_sr()
returns trigger
language plpgsql
as $$
begin
  if new.is_completed = true and old.is_completed = false then
    insert into "sr_items" (user_id, ref_type, topic_id, current_step, next_review_date, status)
    select new.user_id, 'konu', new.id, 1, app_today() + 1, 'aktif'
    where not exists (
      select 1 from "sr_items"
      where user_id = new.user_id
        and topic_id = new.id
        and ref_type = 'konu'
        and status = 'aktif'
    );
  end if;
  return new;
end;
$$;

create trigger trg_topic_create_sr after update on "topics"
  for each row execute function trg_topic_create_sr();
