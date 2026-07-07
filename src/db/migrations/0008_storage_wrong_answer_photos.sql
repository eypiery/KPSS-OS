-- M-storage-foto (Implementation Plan S4, Bölüm 12 madde 4 / RT2-14)
-- "Foto özelliği devreye girdiğinde `wrong-answer-photos` bucket'ı private;
-- erişim yalnızca kısa ömürlü signed URL ile. Boyut ≤ 5 MB, MIME image/*,
-- istemcide sıkıştırma (hedef ≤ 300 KB)."
--
-- Dosya yolu konvansiyonu: "{user_id}/{wrong_answer_id}.jpg" — RLS politikası
-- bu konvansiyona göre yalnızca kendi klasörüne erişime izin verir (tek
-- kullanıcı ilkesiyle tutarlı, Bölüm 12/owner_all politikalarının Storage
-- karşılığı). Cron/service-role (GitHub Actions foto senkronu) bu
-- politikaların dışındadır — service_role zaten storage RLS'i bypass eder.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('wrong-answer-photos', 'wrong-answer-photos', false, 5242880, array['image/*'])
on conflict (id) do nothing;

create policy "owner_all_wrong_answer_photos"
  on storage.objects
  for all
  using (bucket_id = 'wrong-answer-photos' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'wrong-answer-photos' and (storage.foldername(name))[1] = auth.uid()::text);