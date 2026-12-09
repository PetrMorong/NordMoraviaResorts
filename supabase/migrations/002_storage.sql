-- Fotky vybavení – soukromý bucket 'vybaveni'.
-- Cesty:  j/<jednotka_id>/...   fotky apartmánu a hlášení (vidí vlastník jednotky a provozní objektu)
--         s/<objekt_id>/...     ilustrační fotky standardu (vidí každý přihlášený, nahrává provozní objektu)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('vybaveni', 'vybaveni', false, 15728640, array['image/jpeg','image/png','image/webp','image/heic','image/heif'])
on conflict (id) do nothing;

create policy "vybaveni cist" on storage.objects for select to authenticated using (
  bucket_id = 'vybaveni' and (
    ((storage.foldername(name))[1] = 'j' and public.vidi_jednotku(((storage.foldername(name))[2])::uuid))
    or (storage.foldername(name))[1] = 's'
  ));

create policy "vybaveni nahrat" on storage.objects for insert to authenticated with check (
  bucket_id = 'vybaveni' and (
    ((storage.foldername(name))[1] = 'j' and public.spravuje_jednotku(((storage.foldername(name))[2])::uuid))
    or ((storage.foldername(name))[1] = 's' and public.muze_spravovat((storage.foldername(name))[2]))
  ));

create policy "vybaveni smazat" on storage.objects for delete to authenticated using (
  bucket_id = 'vybaveni' and public.je_spravce());
