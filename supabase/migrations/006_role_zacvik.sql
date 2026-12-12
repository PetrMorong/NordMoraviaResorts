-- =====================================================================
-- Portál NMR – role, kompetence, zácvik (onboarding), systémy
--   + recepční vidí jen to, co je pro recepci (ne věci provozní)
-- Spustit po 001–005.
-- =====================================================================

-- ---------- Role recepce ----------
alter table public.uzivatele drop constraint if exists uzivatele_role_check;
alter table public.uzivatele add constraint uzivatele_role_check
  check (role in ('vlastnik','recepce','uklid','udrzba','restaurace','provozni','spravce'));

create or replace function public.je_tym(p_objekt text) returns boolean
language sql stable security definer set search_path = public as $$
  select je_spravce() or exists (
    select 1 from provozni_objekty po join uzivatele u on u.id = po.uzivatel_id
    where po.uzivatel_id = auth.uid() and po.objekt_id = p_objekt and u.role in ('recepce','uklid','udrzba','restaurace','provozni','spravce'));
$$;

-- vedení = provozní nebo správce (vidí vše v objektu)
create or replace function public.je_vedeni() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(moje_role() in ('provozni','spravce'), false);
$$;

-- dokument / checklist určený rolím: prázdné pole = všem zaměstnancům
create or replace function public.pro_moji_roli(p_role text[]) returns boolean
language sql stable security definer set search_path = public as $$
  select je_vedeni() or coalesce(cardinality(p_role), 0) = 0 or moje_role() = any(p_role);
$$;

-- příručka: každý vidí jen postupy své role (vedení vše)
drop policy if exists postupy_cist on public.postupy;
create policy postupy_cist on public.postupy for select to authenticated using (
  (case when objekt_id is null then je_zamestnanec() else je_tym(objekt_id) end) and pro_moji_roli(role) and (stav <> 'navrh' or je_vedeni()));

-- checklisty: jen své role (vedení vše)
drop policy if exists checklisty_cist on public.checklisty;
create policy checklisty_cist on public.checklisty for select to authenticated using (je_tym(objekt_id) and (je_vedeni() or role = moje_role()));
drop policy if exists plneni_cist on public.checklisty_plneni;
create policy plneni_cist on public.checklisty_plneni for select to authenticated
  using (exists (select 1 from checklisty c where c.id = checklist_id and je_tym(c.objekt_id) and (je_vedeni() or c.role = moje_role())));
drop policy if exists plneni_zapis on public.checklisty_plneni;
create policy plneni_zapis on public.checklisty_plneni for insert to authenticated
  with check (exists (select 1 from checklisty c where c.id = checklist_id and je_tym(c.objekt_id) and (je_vedeni() or c.role = moje_role())));
drop policy if exists plneni_uprava on public.checklisty_plneni;
create policy plneni_uprava on public.checklisty_plneni for update to authenticated
  using (exists (select 1 from checklisty c where c.id = checklist_id and je_tym(c.objekt_id) and (je_vedeni() or c.role = moje_role())))
  with check (exists (select 1 from checklisty c where c.id = checklist_id and je_tym(c.objekt_id) and (je_vedeni() or c.role = moje_role())));

-- pobyty vlastníků: recepce je potvrzuje (po kontrole v Previu)
drop policy if exists pobyty_vyridit on public.pobyty;
create policy pobyty_vyridit on public.pobyty for update to authenticated
  using (muze_spravovat(cil_objekt_id) or spravuje_jednotku(jednotka_id) or (moje_role() = 'recepce' and je_tym(cil_objekt_id)))
  with check (muze_spravovat(cil_objekt_id) or spravuje_jednotku(jednotka_id) or (moje_role() = 'recepce' and je_tym(cil_objekt_id)));

-- dokumenty domu: jen vedení a vlastníci (recepce, úklid, údržba ne)
drop policy if exists dokumenty_cist on public.dokumenty;
create policy dokumenty_cist on public.dokumenty for select to authenticated using (
  muze_spravovat(objekt_id)
  or (jednotka_id is not null and je_vlastnik(jednotka_id) and pro_vlastniky)
  or (jednotka_id is null and pro_vlastniky and je_vlastnik_v_objektu(objekt_id)));

-- citlivé údaje jednotek (úplata, kupující, poznámky k prodeji) jen pro vedení a vlastníka – čtou se přes jednotky_citlive()
create or replace function public.jednotky_citlive()
returns table (id uuid, uplata_mesicni integer, budouci_vlastnik text, poznamka_prodej text, dokonceni_dle_smlouvy date)
language sql stable security definer set search_path = public as $$
  select j.id, j.uplata_mesicni, case when je_vlastnik(j.id) and not muze_spravovat(j.objekt_id) then null else j.budouci_vlastnik end,
         case when muze_spravovat(j.objekt_id) then j.poznamka_prodej end, j.dokonceni_dle_smlouvy
  from jednotky j where muze_spravovat(j.objekt_id) or je_vlastnik(j.id);
$$;
grant execute on function public.jednotky_citlive() to authenticated;

-- ---------- Zácvik (onboarding) ----------
create table public.zacvik_sablony (
  id         uuid primary key default gen_random_uuid(),
  role       text not null,
  objekt_id  text references public.objekty(id) on delete cascade,   -- null = všechny objekty
  nazev      text not null,
  polozky    jsonb not null default '[]',  -- [{"den":1,"typ":"postup|ukol|pristup|stin","text":"…","postup":"Název postupu"}]
  unique (role, objekt_id)
);
create table public.zacvik (
  id           uuid primary key default gen_random_uuid(),
  uzivatel_id  uuid not null references public.uzivatele(id) on delete cascade,
  objekt_id    text not null references public.objekty(id) on delete cascade,
  role         text not null,
  sablona_id   uuid references public.zacvik_sablony(id) on delete set null,
  mentor       uuid references public.uzivatele(id) on delete set null,
  zacatek      date not null default current_date,
  stav         jsonb not null default '{}',   -- {"0":{"hotovo":true,"kdy":"…","kdo":"…"}, …}
  dokonceno    timestamptz,
  potvrdil     uuid references public.uzivatele(id),
  unique (uzivatel_id, objekt_id)
);
alter table public.zacvik_sablony enable row level security;
alter table public.zacvik enable row level security;
create policy zs_cist on public.zacvik_sablony for select to authenticated using (je_zamestnanec() and (je_vedeni() or role = moje_role()));
create policy zs_menit on public.zacvik_sablony for all to authenticated using (je_vedeni()) with check (je_vedeni());
create policy z_cist on public.zacvik for select to authenticated using (uzivatel_id = auth.uid() or mentor = auth.uid() or muze_spravovat(objekt_id));
create policy z_zalozit on public.zacvik for insert to authenticated with check (muze_spravovat(objekt_id));
create policy z_uprava on public.zacvik for update to authenticated
  using (uzivatel_id = auth.uid() or mentor = auth.uid() or muze_spravovat(objekt_id))
  with check (uzivatel_id = auth.uid() or mentor = auth.uid() or muze_spravovat(objekt_id));
-- nováček nesmí sám sobě potvrdit dokončení
create or replace function public.zacvik_kontrola() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.dokonceno is distinct from old.dokonceno and new.uzivatel_id = auth.uid() and not muze_spravovat(new.objekt_id) then
    raise exception 'Dokončení zácviku potvrzuje provozní nebo mentor';
  end if;
  if new.dokonceno is not null and old.dokonceno is null then new.potvrdil := auth.uid(); end if;
  return new;
end $$;
create trigger zacvik_kontrola_upd before update on public.zacvik for each row execute function public.zacvik_kontrola();

-- ---------- Systémy a přístupy (bez hesel – ta patří do správce hesel) ----------
create table public.systemy (
  id         uuid primary key default gen_random_uuid(),
  nazev      text not null,
  kategorie  text not null default 'provoz',   -- rezervace, pokladna, platby, zamky, technika, komunikace, ucetnictvi, web, energie
  ucel       text,
  url        text,
  objekty    text[] not null default '{}',     -- prázdné = všechny
  pristupy   jsonb not null default '{}',      -- {"recepce":"zapis","uklid":"cteni",…}  (admin | zapis | cteni)
  spravce    text,                             -- kdo účty zakládá a ruší
  navod      text,                             -- krátký návod / odkaz na postup
  poradi     integer not null default 0
);
alter table public.systemy enable row level security;
create policy systemy_cist on public.systemy for select to authenticated using (je_vedeni() or (je_zamestnanec() and pristupy ? moje_role()));
create policy systemy_menit on public.systemy for all to authenticated using (je_spravce()) with check (je_spravce());

-- ---------- Nový objekt: zkopírovat šablony (standard vybavení, checklisty, kategorie) ----------
create or replace function public.kopirovat_sablony(p_z text, p_do text) returns integer
language plpgsql security definer set search_path = public as $$
declare n int := 0; m int;
begin
  if not je_spravce() then raise exception 'Jen pro správce'; end if;
  insert into checklisty (objekt_id, nazev, popis, role, frekvence, den, cas, polozky, postup_id, aktivni, vzor)
    select p_do, nazev, popis, role, frekvence, den, cas, polozky, postup_id, aktivni, vzor from checklisty c
    where c.objekt_id = p_z and not exists (select 1 from checklisty x where x.objekt_id = p_do and x.nazev = c.nazev);
  get diagnostics m = row_count; n := n + m;
  return n;
end $$;
revoke execute on function public.kopirovat_sablony(text, text) from public, anon;
grant execute on function public.kopirovat_sablony(text, text) to authenticated;

grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage on all sequences in schema public to authenticated;
-- jednotky: čtení jen necitlivých sloupců (POZOR: případná další migrace s „grant … on all tables“ musí tento blok zopakovat)
revoke select on public.jednotky from authenticated;
grant select (id, objekt_id, oznaceni, vlastnik_jmeno, v_provozu_od, protokol_potvrzen, protokol_potvrdil, vytvoreno, kategorie, dispozice,
  plocha, podlazi, stav_jednotky, noci_hlavni, noci_mimo, noci_celkem, provozovatel_vlastni, kuchyn_v_cene, klimatizace) on public.jednotky to authenticated;
