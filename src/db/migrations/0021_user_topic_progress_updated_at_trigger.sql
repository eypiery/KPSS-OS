-- P1-B düzeltmesi — 0016, `user_topic_progress`'i oluştururken repo'nun
-- "her owner-columns tablosu kendi `trg_set_updated_at`ını bağlar" kuralını
-- (0003_trg_updated_at.sql, 0015_workbook_cards_rls.sql örneği) atlamıştı.
-- Additive, veri değişikliği yok — yalnızca eksik trigger eklenir.
create trigger trg_set_updated_at before update on "user_topic_progress"
  for each row execute function trg_set_updated_at();
