-- =====================================================================
-- Portál vlastníků NMR – vybavení apartmánů
-- Spustit v Supabase: SQL Editor → vložit celý soubor → Run.
-- Pak 002_storage.sql (fotky) a seed.sql (objekty + standardy vybavení).
--
-- Pravidla odpovídají návrhu čl. 7 Smlouvy o zajištění využití:
--   doplnění bez souhlasu do ročního limitu, nad limit návrh s tichým souhlasem,
--   výměna do limitu za položku bez výzvy, nad to výzva (čl. 6 odst. 9),
--   škody hostů se vymáhají po hostovi, drobné opravy hradí provozovatel.
-- =====================================================================

create extension if not exists pgcrypto;

-- ---------- Objekty a standardy ----------
create table public.objekty (
  id               text primary key,                 -- 'rapotin', 'vila', 'kouty'
  nazev            text not null,
  misto            text,
  model            text not null check (model in ('najem','pool')),
  model_popis      text,
  vyplata_popis    text not null default 'úplaty',   -- „strhne se z příští …“
  foto             text,                              -- cesta k fotce na webu
  theme            text,                              -- např. 'theme-cd' (brand Červený dvůr)
  rocni_limit      integer not null default 5000,     -- Kč vč. DPH / jednotka / rok – doplnění bez souhlasu
  limit_polozka    integer not null default 3000,     -- Kč vč. DPH / položka – výměna bez výzvy
  lhuta_namitka    integer not null default 14,       -- dní – tichý souhlas
  lhuta_vyzva      integer not null default 30,       -- dní – čl. 6 odst. 9
  drobne_opravy    integer not null default 2500,     -- Kč / rok hradí provozovatel (čl. 6 odst. 4)
  vytvoreno        timestamptz not null default now()
);

create table public.standard_polozky (
  id         uuid primary key default gen_random_uuid(),
  objekt_id  text not null references public.objekty(id) on delete cascade,
  mistnost   text not null,
  nazev      text not null,
  ks         integer not null default 1 check (ks > 0),
  cena       integer not null default 0 check (cena >= 0),
  vlastnik   text not null default 'vlastnik' check (vlastnik in ('vlastnik','provozovatel')),
  foto       text,                                  -- ilustrační foto položky pro celý objekt (storage)
  poradi     integer not null default 0
);
create index on public.standard_polozky (objekt_id, poradi);

-- ---------- Jednotky a lidé ----------
create table public.jednotky (
  id                 uuid primary key default gen_random_uuid(),
  objekt_id          text not null references public.objekty(id),
  oznaceni           text not null,                  -- '267/1', 'Apartmán 2', '131/9'
  vlastnik_jmeno     text,                           -- jak se zobrazuje (manželé X, firma s.r.o.)
  v_provozu_od       date,
  protokol_potvrzen  date,
  protokol_potvrdil  uuid,
  vytvoreno          timestamptz not null default now(),
  unique (objekt_id, oznaceni)
);

-- Profil ke každému účtu Supabase Auth (zakládá se sám triggerem níže)
create table public.uzivatele (
  id      uuid primary key references auth.users(id) on delete cascade,
  email   text,
  jmeno   text,
  role    text not null default 'vlastnik' check (role in ('vlastnik','provozni','spravce'))
);

-- Kdo vlastní kterou jednotku (jeden účet na jednotku stačí i u manželů – lze ale přidat víc)
create table public.vlastnici_jednotek (
  uzivatel_id  uuid not null references public.uzivatele(id) on delete cascade,
  jednotka_id  uuid not null references public.jednotky(id) on delete cascade,
  primary key (uzivatel_id, jednotka_id)
);

-- Provozní: ke kterým objektům má přístup (správce vidí vše)
create table public.provozni_objekty (
  uzivatel_id  uuid not null references public.uzivatele(id) on delete cascade,
  objekt_id    text not null references public.objekty(id) on delete cascade,
  primary key (uzivatel_id, objekt_id)
);

-- ---------- Soupis vybavení jednotky ----------
create table public.polozky (
  id           uuid primary key default gen_random_uuid(),
  jednotka_id  uuid not null references public.jednotky(id) on delete cascade,
  mistnost     text not null,
  nazev        text not null,
  ks           integer not null default 1 check (ks > 0),
  cena         integer not null default 0 check (cena >= 0),
  vlastnik     text not null default 'vlastnik' check (vlastnik in ('vlastnik','provozovatel')),
  stav         text not null default 'ok' check (stav in ('ok','vymeneno','poskozeno','chybi','nove')),
  foto         text,                                  -- vlastní foto v tomto apartmánu (storage); jinak foto ze standardu
  standard_id  uuid references public.standard_polozky(id) on delete set null,
  pridano      date not null default current_date,
  odstraneno   date,
  poradi       integer not null default 0
);
create index on public.polozky (jednotka_id, poradi);

-- ---------- Události: doplnění, výměny, opravy, škody hostů ----------
create table public.udalosti (
  id           uuid primary key default gen_random_uuid(),
  jednotka_id  uuid not null references public.jednotky(id) on delete cascade,
  datum        date not null default current_date,
  typ          text not null check (typ in ('doplneni','vymena','oprava','skoda_host')),
  polozka_id   uuid references public.polozky(id) on delete set null,
  nazev        text not null,
  mistnost     text not null default 'Celý byt',
  ks           integer not null default 1 check (ks > 0),
  cena         integer not null default 0 check (cena >= 0),  -- za kus, Kč vč. DPH, bez přirážky
  duvod        text,
  poznamka     text,
  doklad       text,
  stav         text not null check (stav in ('k_zapocteni','zapocteno','navrh','souhlas','namitka',
                                             'vymahani','uhrazeno_hostem','vyzva','provozovatel')),
  lhuta        date,                                  -- do kdy se vlastník může vyjádřit
  mesic        text,                                  -- v jaké výplatě strženo, např. '12/2026'
  nad_limit    boolean not null default false,        -- návrh nad roční limit (nečerpá roční limit)
  davka        text,                                  -- hromadná změna standardu
  upozorneno   timestamptz,                           -- kdy odešel e-mail vlastníkovi (lhůta běží až od něj)
  vytvoril     uuid default auth.uid(),
  vytvoreno    timestamptz not null default now(),
  zmeneno      timestamptz
);
create index on public.udalosti (jednotka_id, datum desc);
create index on public.udalosti (stav);

create table public.udalost_fotky (
  id          uuid primary key default gen_random_uuid(),
  udalost_id  uuid not null references public.udalosti(id) on delete cascade,
  cesta       text not null,                          -- cesta ve storage (bucket 'vybaveni')
  vytvoreno   timestamptz not null default now()
);

-- Historie změn stavu – kdo a kdy co změnil (pro případné spory s vlastníky)
create table public.udalosti_historie (
  id          bigint generated always as identity primary key,
  udalost_id  uuid not null references public.udalosti(id) on delete cascade,
  stav_z      text,
  stav_na     text not null,
  kdo         uuid default auth.uid(),
  kdy         timestamptz not null default now()
);

-- =====================================================================
-- Pomocné funkce pro oprávnění
-- =====================================================================
create or replace function public.je_spravce() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from uzivatele where id = auth.uid() and role = 'spravce');
$$;

create or replace function public.muze_spravovat(p_objekt text) returns boolean
language sql stable security definer set search_path = public as $$
  select je_spravce() or exists (
    select 1 from provozni_objekty po join uzivatele u on u.id = po.uzivatel_id
    where po.uzivatel_id = auth.uid() and po.objekt_id = p_objekt and u.role in ('provozni','spravce'));
$$;

create or replace function public.je_vlastnik(p_jednotka uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from vlastnici_jednotek where uzivatel_id = auth.uid() and jednotka_id = p_jednotka);
$$;

create or replace function public.objekt_jednotky(p_jednotka uuid) returns text
language sql stable security definer set search_path = public as $$
  select objekt_id from jednotky where id = p_jednotka;
$$;

create or replace function public.vidi_jednotku(p_jednotka uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select je_vlastnik(p_jednotka) or muze_spravovat(objekt_jednotky(p_jednotka));
$$;

create or replace function public.spravuje_jednotku(p_jednotka uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select muze_spravovat(objekt_jednotky(p_jednotka));
$$;

-- =====================================================================
-- Triggery
-- =====================================================================
-- nový účet v Auth → profil (role vlastník; provozní/správce nastaví správce)
create or replace function public.novy_uzivatel() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into uzivatele (id, email) values (new.id, new.email) on conflict (id) do nothing;
  return new;
end $$;
create trigger po_registraci after insert on auth.users
  for each row execute function public.novy_uzivatel();

create or replace function public.udalost_zmena() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    insert into udalosti_historie (udalost_id, stav_z, stav_na) values (new.id, null, new.stav);
  elsif new.stav is distinct from old.stav then
    new.zmeneno := now();
    insert into udalosti_historie (udalost_id, stav_z, stav_na) values (new.id, old.stav, new.stav);
  end if;
  return new;
end $$;
create trigger udalost_historie_ins after insert on public.udalosti
  for each row execute function public.udalost_zmena();
create trigger udalost_historie_upd before update on public.udalosti
  for each row execute function public.udalost_zmena();

-- =====================================================================
-- Row Level Security
-- =====================================================================
alter table public.objekty            enable row level security;
alter table public.standard_polozky   enable row level security;
alter table public.jednotky           enable row level security;
alter table public.uzivatele          enable row level security;
alter table public.vlastnici_jednotek enable row level security;
alter table public.provozni_objekty   enable row level security;
alter table public.polozky            enable row level security;
alter table public.udalosti           enable row level security;
alter table public.udalost_fotky      enable row level security;
alter table public.udalosti_historie  enable row level security;

-- objekty + standardy: číst může každý přihlášený, měnit správce
create policy objekty_cist on public.objekty for select to authenticated using (true);
create policy objekty_spravce on public.objekty for all to authenticated using (je_spravce()) with check (je_spravce());
create policy standard_cist on public.standard_polozky for select to authenticated using (true);
create policy standard_menit on public.standard_polozky for all to authenticated
  using (muze_spravovat(objekt_id)) with check (muze_spravovat(objekt_id));

-- jednotky: vlastník své, provozní svých objektů; zakládá/maže správce
create policy jednotky_cist on public.jednotky for select to authenticated using (vidi_jednotku(id));
create policy jednotky_upravit on public.jednotky for update to authenticated
  using (muze_spravovat(objekt_id)) with check (muze_spravovat(objekt_id));
create policy jednotky_zalozit on public.jednotky for insert to authenticated with check (je_spravce());
create policy jednotky_smazat on public.jednotky for delete to authenticated using (je_spravce());

-- profily a přiřazení: každý vidí sebe, správce vše
create policy uzivatele_cist on public.uzivatele for select to authenticated using (id = auth.uid() or je_spravce());
create policy uzivatele_spravce on public.uzivatele for all to authenticated using (je_spravce()) with check (je_spravce());
create policy vj_cist on public.vlastnici_jednotek for select to authenticated using (uzivatel_id = auth.uid() or je_spravce());
create policy vj_spravce on public.vlastnici_jednotek for all to authenticated using (je_spravce()) with check (je_spravce());
create policy po_cist on public.provozni_objekty for select to authenticated using (uzivatel_id = auth.uid() or je_spravce());
create policy po_spravce on public.provozni_objekty for all to authenticated using (je_spravce()) with check (je_spravce());

-- soupis: číst vlastník i provozní, měnit jen provozní (vlastník jen přes funkce níže)
create policy polozky_cist on public.polozky for select to authenticated using (vidi_jednotku(jednotka_id));
create policy polozky_zapis on public.polozky for insert to authenticated with check (spravuje_jednotku(jednotka_id));
create policy polozky_uprava on public.polozky for update to authenticated
  using (spravuje_jednotku(jednotka_id)) with check (spravuje_jednotku(jednotka_id));
create policy polozky_smazat on public.polozky for delete to authenticated using (je_spravce());

-- události: totéž; mazat jen správce
create policy udalosti_cist on public.udalosti for select to authenticated using (vidi_jednotku(jednotka_id));
create policy udalosti_zapis on public.udalosti for insert to authenticated with check (spravuje_jednotku(jednotka_id));
create policy udalosti_uprava on public.udalosti for update to authenticated
  using (spravuje_jednotku(jednotka_id)) with check (spravuje_jednotku(jednotka_id));
create policy udalosti_smazat on public.udalosti for delete to authenticated using (je_spravce());

create policy fotky_cist on public.udalost_fotky for select to authenticated
  using (exists (select 1 from udalosti u where u.id = udalost_id and vidi_jednotku(u.jednotka_id)));
create policy fotky_zapis on public.udalost_fotky for insert to authenticated
  with check (exists (select 1 from udalosti u where u.id = udalost_id and spravuje_jednotku(u.jednotka_id)));

create policy historie_cist on public.udalosti_historie for select to authenticated
  using (exists (select 1 from udalosti u where u.id = udalost_id and vidi_jednotku(u.jednotka_id)));

-- =====================================================================
-- Akce vlastníka (vlastník nemá právo zapisovat do tabulek přímo)
-- =====================================================================
create or replace function public.vlastnik_rozhodnuti(p_udalost uuid, p_souhlas boolean) returns text
language plpgsql security definer set search_path = public as $$
declare
  u udalosti%rowtype;
  novy text;
  pid uuid;
begin
  select * into u from udalosti where id = p_udalost for update;
  if not found then raise exception 'Událost neexistuje'; end if;
  if not je_vlastnik(u.jednotka_id) then raise exception 'K této jednotce nemáte přístup'; end if;
  if u.stav not in ('navrh','vyzva') then raise exception 'K této položce se už nelze vyjádřit (stav %)', u.stav; end if;

  if not p_souhlas then
    novy := 'namitka';
  elsif u.stav = 'navrh' then
    novy := 'souhlas';
  else
    novy := 'k_zapocteni';
  end if;

  if p_souhlas and u.typ = 'doplneni' and u.polozka_id is null then
    insert into polozky (jednotka_id, mistnost, nazev, ks, cena, stav, pridano)
      values (u.jednotka_id, u.mistnost, u.nazev, u.ks, u.cena, 'nove', current_date) returning id into pid;
    update udalosti set stav = novy, polozka_id = pid where id = p_udalost;
  else
    update udalosti set stav = novy where id = p_udalost;
  end if;
  return novy;
end $$;

create or replace function public.potvrdit_protokol(p_jednotka uuid) returns date
language plpgsql security definer set search_path = public as $$
begin
  if not je_vlastnik(p_jednotka) then raise exception 'K této jednotce nemáte přístup'; end if;
  update jednotky set protokol_potvrzen = current_date, protokol_potvrdil = auth.uid()
    where id = p_jednotka and protokol_potvrzen is null;
  return (select protokol_potvrzen from jednotky where id = p_jednotka);
end $$;

-- Uplynulé lhůty: návrh → tichý souhlas, výzva → výměnu zajistí provozovatel.
-- Jen u událostí, kde prokazatelně odešel e-mail vlastníkovi (upozorneno) – bez upozornění tichý souhlas neplatí.
-- Lze spouštět denně přes pg_cron (viz README), nebo ručně tlačítkem v portálu.
create or replace function public.zpracovat_lhuty() returns integer
language plpgsql security definer set search_path = public as $$
declare
  r record; n integer := 0; pid uuid;
begin
  -- pg_cron běží bez přihlášeného uživatele; z portálu smí jen provozní/správce
  if auth.uid() is not null and not exists (select 1 from uzivatele where id = auth.uid() and role in ('provozni','spravce')) then
    raise exception 'Jen pro provozní nebo správce';
  end if;
  for r in select * from udalosti
             where stav in ('navrh','vyzva') and upozorneno is not null and lhuta is not null and lhuta < current_date
             for update loop
    if r.stav = 'navrh' then
      if r.typ = 'doplneni' and r.polozka_id is null then
        insert into polozky (jednotka_id, mistnost, nazev, ks, cena, stav)
          values (r.jednotka_id, r.mistnost, r.nazev, r.ks, r.cena, 'nove') returning id into pid;
        update udalosti set stav = 'souhlas', polozka_id = pid, poznamka = coalesce(poznamka || ' ', '') || 'Tichý souhlas – lhůta uplynula.' where id = r.id;
      else
        update udalosti set stav = 'souhlas', poznamka = coalesce(poznamka || ' ', '') || 'Tichý souhlas – lhůta uplynula.' where id = r.id;
      end if;
    else
      update udalosti set stav = 'k_zapocteni', poznamka = coalesce(poznamka || ' ', '') || 'Lhůta výzvy uplynula – výměnu zajistil provozovatel.' where id = r.id;
    end if;
    n := n + 1;
  end loop;
  return n;
end $$;

-- Správce: nová jednotka se soupisem podle standardu objektu
create or replace function public.zalozit_jednotku(p_objekt text, p_oznaceni text, p_vlastnik text, p_od date)
returns uuid language plpgsql security definer set search_path = public as $$
declare jid uuid;
begin
  if not je_spravce() and auth.uid() is not null then raise exception 'Jen pro správce'; end if;
  insert into jednotky (objekt_id, oznaceni, vlastnik_jmeno, v_provozu_od)
    values (p_objekt, p_oznaceni, p_vlastnik, p_od) returning id into jid;
  insert into polozky (jednotka_id, mistnost, nazev, ks, cena, vlastnik, pridano, poradi, standard_id)
    select jid, mistnost, nazev, ks, cena, vlastnik, coalesce(p_od, current_date), poradi, id
    from standard_polozky where objekt_id = p_objekt order by poradi;
  return jid;
end $$;

revoke execute on function public.zpracovat_lhuty() from public, anon;
revoke execute on function public.zalozit_jednotku(text, text, text, date) from public, anon;
revoke execute on function public.vlastnik_rozhodnuti(uuid, boolean) from public, anon;
revoke execute on function public.potvrdit_protokol(uuid) from public, anon;
grant execute on function public.zpracovat_lhuty() to authenticated;
grant execute on function public.zalozit_jednotku(text, text, text, date) to authenticated;
grant execute on function public.vlastnik_rozhodnuti(uuid, boolean) to authenticated;
grant execute on function public.potvrdit_protokol(uuid) to authenticated;

grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage on all sequences in schema public to authenticated;
