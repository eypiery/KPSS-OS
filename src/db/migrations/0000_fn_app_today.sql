-- M-fn-app_today (Implementation Plan S0, Bölüm 19)
-- Sistemin tek "bugün" tanımı. Tüm date yazımları bu fonksiyondan geçer;
-- çıplak now()::date / CURRENT_DATE hiçbir yerde kullanılmaz (RT2-03).
create or replace function app_today()
returns date
language sql
stable
as $$
  select (now() at time zone 'Europe/Istanbul')::date;
$$;
