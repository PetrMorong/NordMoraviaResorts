-- =====================================================================================
-- 011 – Fotky apartmánů + zpřísnění práv
--   jednotky.fotky   první fotka je hlavní; cesta v úložišti (j/<jednotka>/f-…) nebo veřejná adresa (Cloudinary)
--   dokumenty        soubor v úložišti otevře jen ten, kdo smí vidět i jeho záznam v tabulce dokumenty
--   funkce           nepřihlášený návštěvník nespustí žádnou funkci
-- =====================================================================================
alter table public.jednotky add column if not exists fotky text[] not null default '{}';
grant select (fotky) on public.jednotky to authenticated;   -- 006 povoluje čtení jen vyjmenovaných sloupců

-- ---------- Úložiště: smlouvy a pojistky (…/d-<id>/…) ----------
-- Dosud je mohl otevřít celý tým objektu včetně úklidu, protože ležely ve složce jednotky jako běžné fotky.
alter policy "vybaveni cist" on storage.objects using (
  bucket_id = 'vybaveni' and case
    when (storage.foldername(name))[1] in ('j','o') and (storage.foldername(name))[3] like 'd-%' then
      owner_id = auth.uid()::text or exists (select 1 from public.dokumenty x where x.cesta = objects.name)
    when (storage.foldername(name))[1] = 'j' then public.vidi_jednotku(((storage.foldername(name))[2])::uuid)
    when (storage.foldername(name))[1] = 's' then true
    when (storage.foldername(name))[1] = 'o' then public.je_tym((storage.foldername(name))[2]) or public.je_vlastnik_v_objektu((storage.foldername(name))[2])
    when (storage.foldername(name))[1] = 'u' then public.vidi_ukol(((storage.foldername(name))[2])::uuid)
    when (storage.foldername(name))[1] = 'd' then public.vidi_doklad(((storage.foldername(name))[2])::uuid)
    else false end);

-- ---------- Funkce: zavřít pro nepřihlášené ----------
do $$
declare f record; mel boolean;
begin
  for f in select p.oid, p.oid::regprocedure as podpis, p.proname, p.prorettype from pg_proc p
           where p.pronamespace = 'public'::regnamespace and p.proowner = (select oid from pg_roles where rolname = current_user)
             and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e') loop
    mel := has_function_privilege('authenticated', f.oid, 'execute');
    execute format('revoke execute on function %s from public, anon', f.podpis);
    if f.prorettype in ('trigger'::regtype, 'event_trigger'::regtype) then
      execute format('revoke execute on function %s from authenticated', f.podpis);
    elsif mel then
      execute format('grant execute on function %s to authenticated', f.podpis);
    end if;
    if f.proname in ('velikonocni_nedele', 'je_hlavni_sezona', 'postup_verze') then
      execute format('alter function %s set search_path = public', f.podpis);
    end if;
  end loop;
end $$;
