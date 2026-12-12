-- =====================================================================================
-- 012 – Úklidy: plán z odjezdů v Previo, checklist, fotky, kontrola, prádlo, odměny
--   uklidy            jeden úklid apartmánu v jeden den (z Previo, z pobytu vlastníka, nebo ručně)
--   uklidy_fotky      fotky před / po, čas dává databáze
--   uklidy_sablony    checklist podle objektu a typu úklidu (bez záznamu platí vzor v portálu)
--   uklidy_nastaveni  kontrola vedoucí, průběžný úklid, prádlo, výsledek poslední synchronizace
--   uklidy_sazby      odměna za úklid – jen vedení
--   uklidy_odmeny     kolik si kdo úklidem vydělal – jen dotyčný a vedení
-- Jména hostů se z Previo záměrně neukládají: stačí pokoj, časy a počet hostů.
-- =====================================================================================

-- ---------- Párování apartmánu s pokojem v Previo ----------
alter table public.jednotky add column if not exists previo_pokoj bigint;          -- roomId / objId v Previo
alter table public.jednotky add column if not exists previo_uklid smallint;        -- poslední přečtený stav: 1 neuklizeno, 2 uklizeno, 3 inspekce, 4 kontrolní úklid
create unique index if not exists jednotky_previo_pokoj on public.jednotky (objekt_id, previo_pokoj) where previo_pokoj is not null;
grant select (previo_pokoj, previo_uklid) on public.jednotky to authenticated;     -- 006 povoluje čtení jen vyjmenovaných sloupců

-- ---------- Tabulky ----------
create table public.uklidy (
  id             uuid primary key default gen_random_uuid(),
  objekt_id      text not null references public.objekty(id) on delete cascade,
  jednotka_id    uuid not null references public.jednotky(id) on delete cascade,
  datum          date not null,
  typ            text not null default 'odjezd' check (typ in ('odjezd','prubezny','hloubkovy','po_rekonstrukci')),
  stav           text not null default 'ceka' check (stav in ('ceka','probiha','hotovo','vraceno','zkontrolovano','zruseno')),
  prirazeno      uuid references public.uzivatele(id) on delete set null,
  odjezd         timestamp,                       -- místní čas z Previo
  host_odjel     boolean not null default false,  -- v Previo už je odhlášený
  hoste          integer,                         -- kolik hostů odjíždí (podle toho prádlo)
  dalsi_prijezd  timestamp,
  dalsi_hoste    integer,
  checklist      jsonb not null default '[]',     -- [{"t":"Vysát","ok":true}] – opíše se ze šablony při zahájení
  pradlo         jsonb not null default '{}',     -- {"Osuška":4}
  poznamka       text,
  vraceno_duvod  text,
  zahajeno       timestamptz,
  dokonceno      timestamptz,
  zkontroloval   uuid references public.uzivatele(id) on delete set null,
  zkontrolovano  timestamptz,
  zdroj          text not null default 'rucne' check (zdroj in ('previo','pobyt','rucne')),
  previo_klic    text unique,                     -- <comId>:o | <comId>:p:<pořadí> | pobyt:<id>:o
  zrusila_sync   boolean not null default false,  -- rezervace z Previo zmizela (ručně zrušený úklid se sám neobnoví)
  previo_stav    smallint,                        -- poslední stav pokoje, který jsme do Previo zapsali
  previo_chyba   text,
  vytvoreno      timestamptz not null default now()
);
create index on public.uklidy (objekt_id, datum);
create index on public.uklidy (jednotka_id, datum);
create index on public.uklidy (prirazeno, datum);

create table public.uklidy_fotky (
  id         uuid primary key default gen_random_uuid(),
  uklid_id   uuid not null references public.uklidy(id) on delete cascade,
  cesta      text not null,
  typ        text not null default 'po' check (typ in ('pred','po')),
  kdo        uuid default auth.uid(),
  kdy        timestamptz not null default now()
);
create index on public.uklidy_fotky (uklid_id);

create table public.uklidy_sablony (
  objekt_id  text not null references public.objekty(id) on delete cascade,
  typ        text not null check (typ in ('odjezd','prubezny','hloubkovy','po_rekonstrukci')),
  polozky    jsonb not null default '[]',         -- ["Vyvětrat", …]
  primary key (objekt_id, typ)
);
create table public.uklidy_nastaveni (
  objekt_id       text primary key references public.objekty(id) on delete cascade,
  kontrola        boolean not null default false, -- hotový úklid čeká na kontrolu vedoucí (v Previo „Inspekce“)
  prubezny_dny    integer check (prubezny_dny between 1 and 30),  -- průběžný úklid každých N nocí, null = neplánovat
  pradlo          jsonb,                          -- [{"nazev":"Osuška","na_hosta":1}], null = vzor v portálu
  posledni_sync   timestamptz,
  sync_zprava     text,
  sync_chyba      boolean not null default false
);
create table public.uklidy_sazby (
  objekt_id  text not null references public.objekty(id) on delete cascade,
  typ        text not null check (typ in ('odjezd','prubezny','hloubkovy','po_rekonstrukci')),
  castka     integer not null default 0 check (castka >= 0),
  primary key (objekt_id, typ)
);
create table public.uklidy_odmeny (
  uklid_id     uuid primary key references public.uklidy(id) on delete cascade,
  uzivatel_id  uuid references public.uzivatele(id) on delete set null,
  castka       integer not null default 0
);

-- ---------- Kdo co smí ----------
create or replace function public.uklizi_v(p_objekt text) returns boolean
language sql stable security definer set search_path = public as $$
  select muze_spravovat(p_objekt) or (moje_role() = 'uklid' and je_tym(p_objekt));
$$;
create or replace function public.vidi_uklid(p_uklid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from uklidy u where u.id = p_uklid and je_tym(u.objekt_id));
$$;
/* fotky přidává vedení, nebo ten, kdo úklid dělá a ještě není uzavřený */
create or replace function public.dela_uklid(p_uklid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from uklidy u where u.id = p_uklid
    and (muze_spravovat(u.objekt_id) or (uklizi_v(u.objekt_id) and u.prirazeno = auth.uid() and u.stav in ('ceka','probiha','vraceno'))));
$$;

alter table public.uklidy enable row level security;
alter table public.uklidy_fotky enable row level security;
alter table public.uklidy_sablony enable row level security;
alter table public.uklidy_nastaveni enable row level security;
alter table public.uklidy_sazby enable row level security;
alter table public.uklidy_odmeny enable row level security;

create policy uklidy_cist on public.uklidy for select to authenticated using (je_tym(objekt_id));
create policy uklidy_vlozit on public.uklidy for insert to authenticated with check (muze_spravovat(objekt_id) and objekt_id = objekt_jednotky(jednotka_id));
create policy uklidy_upravit on public.uklidy for update to authenticated using (uklizi_v(objekt_id)) with check (uklizi_v(objekt_id) and objekt_id = objekt_jednotky(jednotka_id));
create policy uklidy_smazat on public.uklidy for delete to authenticated using (muze_spravovat(objekt_id));
create policy ufotky_cist on public.uklidy_fotky for select to authenticated using (vidi_uklid(uklid_id));
create policy ufotky_vlozit on public.uklidy_fotky for insert to authenticated with check (dela_uklid(uklid_id));
create policy ufotky_smazat on public.uklidy_fotky for delete to authenticated using (dela_uklid(uklid_id));
create policy usablony_cist on public.uklidy_sablony for select to authenticated using (je_tym(objekt_id));
create policy usablony_menit on public.uklidy_sablony for all to authenticated using (muze_spravovat(objekt_id)) with check (muze_spravovat(objekt_id));
create policy unastaveni_cist on public.uklidy_nastaveni for select to authenticated using (je_tym(objekt_id));
create policy unastaveni_menit on public.uklidy_nastaveni for all to authenticated using (muze_spravovat(objekt_id)) with check (muze_spravovat(objekt_id));
create policy usazby_vedeni on public.uklidy_sazby for all to authenticated using (muze_spravovat(objekt_id)) with check (muze_spravovat(objekt_id));
create policy uodmeny_cist on public.uklidy_odmeny for select to authenticated using (
  uzivatel_id = auth.uid() or exists (select 1 from uklidy u where u.id = uklid_id and muze_spravovat(u.objekt_id)));
create policy uodmeny_upravit on public.uklidy_odmeny for update to authenticated
  using (exists (select 1 from uklidy u where u.id = uklid_id and muze_spravovat(u.objekt_id)))
  with check (exists (select 1 from uklidy u where u.id = uklid_id and muze_spravovat(u.objekt_id)));

-- ---------- Hlídání změn a časy ----------
create or replace function public.uklid_zmena() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  -- uklízečka: vzít si volný úklid, vrátit ho, odškrtávat a dokončit svůj. Plán, kontrolu a cizí úklidy mění jen vedení.
  if auth.uid() is not null and not muze_spravovat(old.objekt_id) then
    if (new.id, new.objekt_id, new.jednotka_id, new.datum, new.typ, new.zdroj, new.odjezd, new.host_odjel, new.hoste, new.dalsi_prijezd, new.dalsi_hoste,
        new.vraceno_duvod, new.zahajeno, new.dokonceno, new.zkontroloval, new.zkontrolovano, new.previo_klic, new.zrusila_sync, new.previo_stav, new.previo_chyba, new.vytvoreno)
       is distinct from
       (old.id, old.objekt_id, old.jednotka_id, old.datum, old.typ, old.zdroj, old.odjezd, old.host_odjel, old.hoste, old.dalsi_prijezd, old.dalsi_hoste,
        old.vraceno_duvod, old.zahajeno, old.dokonceno, old.zkontroloval, old.zkontrolovano, old.previo_klic, old.zrusila_sync, old.previo_stav, old.previo_chyba, old.vytvoreno) then
      raise exception 'Tohle může změnit jen vedení.';
    end if;
    if old.prirazeno is not null and old.prirazeno <> auth.uid() then raise exception 'Úklid má přidělený někdo jiný.'; end if;
    if new.prirazeno is not null and new.prirazeno <> auth.uid() then raise exception 'Přidělovat může jen vedení.'; end if;
    if new.prirazeno is null and (old.prirazeno is null or old.stav <> 'ceka' or new.stav <> 'ceka') then raise exception 'Úklid si nejdřív vezměte.'; end if;
    if old.stav in ('hotovo','zkontrolovano','zruseno') then raise exception 'Úklid je už uzavřený.'; end if;
    if new.stav is distinct from old.stav and new.stav not in ('probiha','hotovo') then raise exception 'Tenhle stav nastavuje vedení.'; end if;
  end if;

  if new.stav is distinct from old.stav then
    if new.stav = 'probiha' then new.zahajeno := coalesce(new.zahajeno, now()); end if;
    if new.stav = 'hotovo' then new.zahajeno := coalesce(new.zahajeno, now()); new.dokonceno := now(); new.vraceno_duvod := null; end if;
    if new.stav = 'zkontrolovano' then new.zkontroloval := auth.uid(); new.zkontrolovano := now(); new.dokonceno := coalesce(new.dokonceno, now()); end if;
    if new.stav in ('ceka','probiha','vraceno') then new.dokonceno := null; new.zkontroloval := null; new.zkontrolovano := null; end if;
    if new.stav = 'ceka' then new.zahajeno := null; end if;
  end if;
  return new;
end $$;
create trigger uklid_zmena_upd before update on public.uklidy for each row execute function public.uklid_zmena();

/* odměna vznikne dokončením; když se úklid znovu otevře nebo zruší, zmizí (po dokončení se počítá znovu) */
create or replace function public.uklid_odmena() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.stav in ('hotovo','zkontrolovano') then
    insert into uklidy_odmeny (uklid_id, uzivatel_id, castka)
    values (new.id, new.prirazeno, coalesce((select s.castka from uklidy_sazby s where s.objekt_id = new.objekt_id and s.typ = new.typ), 0))
    on conflict (uklid_id) do update set uzivatel_id = excluded.uzivatel_id;
  else
    delete from uklidy_odmeny where uklid_id = new.id;
  end if;
  return null;
end $$;
create trigger uklid_odmena_upd after update of stav, prirazeno on public.uklidy for each row execute function public.uklid_odmena();

-- ---------- Úložiště: fotky z úklidu (j/<jednotka>/k-<úklid>/…) vidí jen tým, ne vlastník ----------
alter policy "vybaveni cist" on storage.objects using (
  bucket_id = 'vybaveni' and case
    when (storage.foldername(name))[1] in ('j','o') and (storage.foldername(name))[3] like 'd-%' then
      owner_id = auth.uid()::text or exists (select 1 from public.dokumenty x where x.cesta = objects.name)
    when (storage.foldername(name))[1] = 'j' and (storage.foldername(name))[3] like 'k-%' then public.tym_jednotky(((storage.foldername(name))[2])::uuid)
    when (storage.foldername(name))[1] = 'j' then public.vidi_jednotku(((storage.foldername(name))[2])::uuid)
    when (storage.foldername(name))[1] = 's' then true
    when (storage.foldername(name))[1] = 'o' then public.je_tym((storage.foldername(name))[2]) or public.je_vlastnik_v_objektu((storage.foldername(name))[2])
    when (storage.foldername(name))[1] = 'u' then public.vidi_ukol(((storage.foldername(name))[2])::uuid)
    when (storage.foldername(name))[1] = 'd' then public.vidi_doklad(((storage.foldername(name))[2])::uuid)
    else false end);

-- ---------- Práva (jen nové tabulky) ----------
grant select, insert, update, delete on public.uklidy, public.uklidy_sablony, public.uklidy_nastaveni, public.uklidy_sazby to authenticated;
grant select, insert, delete on public.uklidy_fotky to authenticated;
grant select on public.uklidy_odmeny to authenticated;
grant update (castka) on public.uklidy_odmeny to authenticated;
grant select, insert, update, delete on public.uklidy, public.uklidy_fotky, public.uklidy_sablony, public.uklidy_nastaveni, public.uklidy_sazby, public.uklidy_odmeny to service_role;
revoke execute on function public.uklizi_v(text), public.vidi_uklid(uuid), public.dela_uklid(uuid), public.uklid_zmena(), public.uklid_odmena() from public, anon;
revoke execute on function public.uklid_zmena(), public.uklid_odmena() from authenticated;
grant execute on function public.uklizi_v(text), public.vidi_uklid(uuid), public.dela_uklid(uuid) to authenticated, service_role;
