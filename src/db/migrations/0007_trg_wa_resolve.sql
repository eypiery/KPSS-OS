-- M-trg-wa-resolve (Implementation Plan S2, Bölüm 11.3, RT2-10)
-- sr_reviews'a her yeni kayıt eklendiğinde, ilgili sr_items maddesi
-- ref_type='yanlis' ise wrong_answers'ın çözülme durumunu günceller:
-- hatirladim → consecutive_correct+1 (2'ye ulaşınca cozuldu); kismen ve
-- unuttum → sayacı sıfırlar (gerçek ardışıklık — hatırladım→kısmen→hatırladım
-- yanlışlıkla çözüldü saymaz); unuttum ayrıca wa'yı acik'a döndürür.
create or replace function trg_wa_resolve()
returns trigger
language plpgsql
as $$
declare
  v_wrong_answer_id uuid;
  v_ref_type sr_ref_type;
begin
  select ref_type, wrong_answer_id into v_ref_type, v_wrong_answer_id
  from "sr_items" where id = new.sr_item_id;

  if v_ref_type = 'yanlis' then
    if new.result = 'hatirladim' then
      update "wrong_answers"
        set consecutive_correct = consecutive_correct + 1,
            status = case when consecutive_correct + 1 >= 2 then 'cozuldu' else status end
        where id = v_wrong_answer_id;
    else
      update "wrong_answers"
        set consecutive_correct = 0,
            status = case when new.result = 'unuttum' then 'acik' else status end
        where id = v_wrong_answer_id;
    end if;
  end if;

  return new;
end;
$$;

create trigger trg_wa_resolve after insert on "sr_reviews"
  for each row execute function trg_wa_resolve();
