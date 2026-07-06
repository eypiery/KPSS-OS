-- M-trg-wa-create-sr (Implementation Plan S2, Bölüm 11.3)
-- wrong_answers'a her yeni kayıt eklendiğinde otomatik bir "yanlis" SR
-- maddesi açar (step 1, next_review = app_today()+1). Yanlış→tekrar zinciri
-- elle kurulmaz. `sr_items.wrong_answer_id` zaten unique olduğundan çift
-- madde DB seviyesinde de imkânsızdır.
create or replace function trg_wa_create_sr()
returns trigger
language plpgsql
as $$
begin
  insert into "sr_items" (user_id, ref_type, wrong_answer_id, current_step, next_review_date, status)
  values (new.user_id, 'yanlis', new.id, 1, app_today() + 1, 'aktif');
  return new;
end;
$$;

create trigger trg_wa_create_sr after insert on "wrong_answers"
  for each row execute function trg_wa_create_sr();
