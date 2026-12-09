-- =====================================================================
-- Portál NMR – řízení provozu
--   příručka (postupy, procesy, manuály) s potvrzením „přečteno“
--   opakované checklisty (denní / týdenní / měsíční) a jejich plnění
--   reporty provozu (hotel, restaurace, wellness, akce) – zadává provozní a vedoucí restaurace
--   finance (výnosy / náklady po střediscích) – přehled zisku pro správce
--   odkazy (rozcestník Google Disku)
-- Spustit po 001–004.
-- =====================================================================

-- ---------- Role vedoucí restaurace ----------
alter table public.uzivatele drop constraint if exists uzivatele_role_check;
alter table public.uzivatele add constraint uzivatele_role_check
  check (role in ('vlastnik','uklid','udrzba','restaurace','provozni','spravce'));

create or replace function public.je_tym(p_objekt text) returns boolean
language sql stable security definer set search_path = public as $$
  select je_spravce() or exists (
    select 1 from provozni_objekty po join uzivatele u on u.id = po.uzivatel_id
    where po.uzivatel_id = auth.uid() and po.objekt_id = p_objekt and u.role in ('uklid','udrzba','restaurace','provozni','spravce'));
$$;

create or replace function public.je_zamestnanec() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from uzivatele where id = auth.uid() and role <> 'vlastnik');
$$;

create or replace function public.moje_role() returns text
language sql stable security definer set search_path = public as $$
  select role from uzivatele where id = auth.uid();
$$;

-- ---------- Příručka ----------
create table public.postupy (
  id            uuid primary key default gen_random_uuid(),
  objekt_id     text references public.objekty(id) on delete cascade,   -- null = platí pro všechny objekty
  kategorie     text not null default 'provoz',   -- recepce, uklid, restaurace, wellness, udrzba, finance, vlastnici, bezpecnost, lide, provoz
  nazev         text not null,
  obsah         text not null default '',         -- Markdown
  role          text[] not null default '{}',     -- komu je určen (prázdné = všem zaměstnancům)
  odpovida      text,                             -- kdo postup vlastní a aktualizuje
  verze         integer not null default 1,
  stav          text not null default 'platny' check (stav in ('navrh','platny','archiv')),
  revize_do     date,                             -- kdy postup znovu projít
  zdroj         text,                             -- odkaz na původní dokument (Disk)
  vzor          boolean not null default false,   -- obecný vzor z praxe – upravit na míru
  aktualizoval  uuid default auth.uid(),
  aktualizovano timestamptz not null default now()
);
create table public.postupy_precteno (
  postup_id    uuid not null references public.postupy(id) on delete cascade,
  uzivatel_id  uuid not null references public.uzivatele(id) on delete cascade,
  verze        integer not null,
  kdy          timestamptz not null default now(),
  primary key (postup_id, uzivatel_id, verze)
);
alter table public.postupy enable row level security;
alter table public.postupy_precteno enable row level security;
create policy postupy_cist on public.postupy for select to authenticated
  using (case when objekt_id is null then je_zamestnanec() else je_tym(objekt_id) end);
create policy postupy_menit on public.postupy for all to authenticated
  using (case when objekt_id is null then je_spravce() or moje_role() = 'provozni' else muze_spravovat(objekt_id) end)
  with check (case when objekt_id is null then je_spravce() or moje_role() = 'provozni' else muze_spravovat(objekt_id) end);
create policy precteno_cist on public.postupy_precteno for select to authenticated
  using (uzivatel_id = auth.uid() or je_spravce() or moje_role() = 'provozni');
create policy precteno_vlozit on public.postupy_precteno for insert to authenticated with check (uzivatel_id = auth.uid());

-- změna obsahu = nová verze (všichni musí znovu potvrdit přečtení)
create or replace function public.postup_verze() returns trigger
language plpgsql as $$
begin
  if new.obsah is distinct from old.obsah then new.verze := old.verze + 1; end if;
  new.aktualizovano := now(); new.aktualizoval := auth.uid();
  return new;
end $$;
create trigger postup_verze_upd before update on public.postupy for each row execute function public.postup_verze();

-- ---------- Opakované checklisty ----------
create table public.checklisty (
  id          uuid primary key default gen_random_uuid(),
  objekt_id   text not null references public.objekty(id) on delete cascade,
  nazev       text not null,
  popis       text,
  role        text not null default 'provozni',   -- kdo ho plní
  frekvence   text not null check (frekvence in ('denne','tydne','mesicne','ctvrtletne','rocne')),
  den         integer,                            -- týdně: 1 = pondělí … 7 = neděle; měsíčně: den v měsíci; ročně: den v roce (ddd)
  cas         text,                               -- orientačně „do 9:00“
  polozky     jsonb not null default '[]',        -- ["Zkontrolovat …", {"text":"Teplota vody","hodnota":true}]
  postup_id   uuid references public.postupy(id) on delete set null,
  aktivni     boolean not null default true,
  vzor        boolean not null default false
);
create table public.checklisty_plneni (
  id            uuid primary key default gen_random_uuid(),
  checklist_id  uuid not null references public.checklisty(id) on delete cascade,
  datum         date not null,                    -- za který den / období
  provedl       uuid default auth.uid(),
  kdy           timestamptz not null default now(),
  stav          jsonb not null default '[]',      -- [{"ok":true,"hodnota":"36,5"}, …] ve stejném pořadí jako polozky
  poznamka      text,
  unique (checklist_id, datum)
);
alter table public.checklisty enable row level security;
alter table public.checklisty_plneni enable row level security;
create policy checklisty_cist on public.checklisty for select to authenticated using (je_tym(objekt_id));
create policy checklisty_menit on public.checklisty for all to authenticated using (muze_spravovat(objekt_id)) with check (muze_spravovat(objekt_id));
create policy plneni_cist on public.checklisty_plneni for select to authenticated
  using (exists (select 1 from checklisty c where c.id = checklist_id and je_tym(c.objekt_id)));
create policy plneni_zapis on public.checklisty_plneni for insert to authenticated
  with check (exists (select 1 from checklisty c where c.id = checklist_id and je_tym(c.objekt_id)));
create policy plneni_uprava on public.checklisty_plneni for update to authenticated
  using (exists (select 1 from checklisty c where c.id = checklist_id and je_tym(c.objekt_id)))
  with check (exists (select 1 from checklisty c where c.id = checklist_id and je_tym(c.objekt_id)));

-- ---------- Reporty provozu ----------
create table public.reporty (
  id          uuid primary key default gen_random_uuid(),
  objekt_id   text not null references public.objekty(id) on delete cascade,
  stredisko   text not null check (stredisko in ('ubytovani','restaurace','wellness','akce')),
  od          date not null,
  "do"        date not null,
  zadal       uuid default auth.uid(),
  hodnoty     jsonb not null default '{}',   -- čísla dle střediska (tržby bez DPH, náklady, počty…)
  hodnoceni   integer check (hodnoceni between 1 and 5),   -- jak se období vydařilo (1–5)
  povedlo     text,                          -- co se povedlo
  nepovedlo   text,                          -- co se nepovedlo / problémy
  potrebuji   text,                          -- co potřebuji od vedení
  vytvoreno   timestamptz not null default now(),
  unique (objekt_id, stredisko, od, "do")
);
alter table public.reporty enable row level security;
create policy reporty_cist on public.reporty for select to authenticated using (
  je_tym(objekt_id) and (moje_role() in ('provozni','spravce') or zadal = auth.uid() or (moje_role() = 'restaurace' and stredisko = 'restaurace')));
create policy reporty_zapis on public.reporty for insert to authenticated with check (
  je_tym(objekt_id) and (moje_role() in ('provozni','spravce') or (moje_role() = 'restaurace' and stredisko = 'restaurace')));
create policy reporty_uprava on public.reporty for update to authenticated
  using (je_tym(objekt_id) and (moje_role() in ('provozni','spravce') or zadal = auth.uid()))
  with check (je_tym(objekt_id) and (moje_role() in ('provozni','spravce') or zadal = auth.uid()));

-- ---------- Finance (jen správce) ----------
create table public.finance (
  id          uuid primary key default gen_random_uuid(),
  objekt_id   text not null references public.objekty(id) on delete cascade,
  stredisko   text not null check (stredisko in ('ubytovani','restaurace','wellness','akce','spolecne')),
  mesic       date not null,                 -- první den měsíce
  typ         text not null check (typ in ('vynos','naklad')),
  kategorie   text not null,                 -- tržby, suroviny, mzdy, energie, úplaty vlastníkům, provize portálů, marketing, údržba, ostatní…
  castka      integer not null,              -- Kč bez DPH
  poznamka    text,
  zdroj       text not null default 'rucne' check (zdroj in ('rucne','import','ucetnictvi')),
  vytvoreno   timestamptz not null default now()
);
create index on public.finance (objekt_id, mesic);
alter table public.finance enable row level security;
create policy finance_spravce on public.finance for all to authenticated using (je_spravce()) with check (je_spravce());

-- ---------- Odkazy (rozcestník Disku) ----------
create table public.odkazy (
  id         uuid primary key default gen_random_uuid(),
  objekt_id  text references public.objekty(id) on delete cascade,
  kategorie  text not null default 'ostatni',
  nazev      text not null,
  url        text not null check (url ~ '^https://'),
  role       text[] not null default '{}',    -- komu se ukazuje (prázdné = provozní a správce)
  poradi     integer not null default 0
);
alter table public.odkazy enable row level security;
create policy odkazy_cist on public.odkazy for select to authenticated using (
  je_spravce() or (je_zamestnanec() and (moje_role() = 'provozni' or moje_role() = any(role))));
create policy odkazy_menit on public.odkazy for all to authenticated using (je_spravce()) with check (je_spravce());

grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage on all sequences in schema public to authenticated;
