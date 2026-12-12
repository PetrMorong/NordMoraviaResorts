-- Provozovatelé (tenanti): jedna databáze pro víc správcovských společností, každá vidí jen svoje data.
-- Vrstvy ochrany:
--   1. každá tabulka má tenant_id, doplňuje ho databáze z nadřazeného záznamu (klient ho neposílá),
--   2. RESTRICTIVE pravidlo „izolace_tenanta“ platí navíc ke všem ostatním pravidlům tabulky,
--   3. cizí klíče jsou složené (tenant_id, id) – záznam nejde navázat na data jiného provozovatele,
--   4. pomocné funkce (je_spravce, je_tym, muze_spravovat…) počítají jen v aktivním tenantovi.
-- Člověk může patřit k více provozovatelům (clenstvi) s různou rolí; pracuje vždy v jednom, přepíná prepnout_tenant().
-- Server (service_role) pravidla obchází: funkce musí tenant_id hlídat samy (netlify/lib/supabase.mjs → volajici).

create table public.tenanti (
  id         text primary key check (id ~ '^[a-z0-9-]{2,40}$'),
  nazev      text not null,
  aktivni    boolean not null default true,
  vytvoreno  timestamptz not null default now()
);
alter table public.tenanti enable row level security;
insert into public.tenanti (id, nazev) values ('nmr', 'Nord Moravia Resorts');

-- ---------- Členství: kdo, kde a v jaké roli ----------
create table public.clenstvi (
  tenant_id    text not null references public.tenanti(id) on delete cascade,
  uzivatel_id  uuid not null references public.uzivatele(id) on delete cascade,
  role         text not null default 'vlastnik'
               check (role in ('vlastnik','recepce','uklid','udrzba','restaurace','provozni','asistentka','ucetni','spravce')),
  vytvoreno    timestamptz not null default now(),
  primary key (tenant_id, uzivatel_id)
);
create index on public.clenstvi (uzivatel_id);
alter table public.clenstvi enable row level security;
alter table public.uzivatele add column tenant_id text references public.tenanti(id) on delete set null;
comment on column public.uzivatele.tenant_id is 'Provozovatel, ve kterém člověk právě pracuje. Platnou roli drží clenstvi, uzivatele.role je jen kopie pro zobrazení.';
insert into public.clenstvi (tenant_id, uzivatel_id, role) select 'nmr', id, role from public.uzivatele;
update public.uzivatele set tenant_id = 'nmr';

create function public.muj_tenant() returns text language sql stable security definer set search_path = public as $$
  select c.tenant_id from uzivatele u
    join clenstvi c on c.uzivatel_id = u.id and c.tenant_id = u.tenant_id
    join tenanti t on t.id = c.tenant_id and t.aktivni
  where u.id = auth.uid();
$$;
create or replace function public.moje_role() returns text language sql stable security definer set search_path = public as $$
  select role from clenstvi where uzivatel_id = auth.uid() and tenant_id = muj_tenant();
$$;
create or replace function public.je_spravce() returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(moje_role() = 'spravce', false);
$$;
create or replace function public.je_zamestnanec() returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(moje_role() <> 'vlastnik', false);
$$;

create function public.clenstvi_sync() returns trigger language plpgsql security definer set search_path = public as $$
declare n clenstvi;
begin
  if tg_op = 'DELETE' then
    select * into n from clenstvi where uzivatel_id = old.uzivatel_id order by vytvoreno limit 1;
    update uzivatele set tenant_id = n.tenant_id, role = coalesce(n.role, 'vlastnik') where id = old.uzivatel_id and tenant_id = old.tenant_id;
  else
    update uzivatele set tenant_id = new.tenant_id, role = new.role where id = new.uzivatel_id and coalesce(tenant_id, new.tenant_id) = new.tenant_id;
  end if;
  return null;
end $$;
create trigger clenstvi_sync after insert or update or delete on public.clenstvi for each row execute function public.clenstvi_sync();

create function public.prepnout_tenant(p_tenant text) returns void language plpgsql security definer set search_path = public as $$
declare r text;
begin
  select c.role into r from clenstvi c join tenanti t on t.id = c.tenant_id and t.aktivni where c.uzivatel_id = auth.uid() and c.tenant_id = p_tenant;
  if r is null then raise exception 'K tomuto provozovateli nemáte přístup.'; end if;
  update uzivatele set tenant_id = p_tenant, role = r where id = auth.uid();
end $$;

-- ---------- tenant_id doplňuje databáze ----------
-- argumenty: nadřazená tabulka, sloupec s odkazem; bez nich (nebo s prázdným odkazem) platí aktivní tenant
create function public.doplnit_tenant() returns trigger language plpgsql security definer set search_path = public as $$
declare v text; t text;
begin
  if tg_nargs = 2 then v := to_jsonb(new) ->> tg_argv[1]; end if;
  if v is not null then
    execute format('select tenant_id from public.%I where id = %L', tg_argv[0], v) into t;
    if t is null then raise exception 'Neplatná vazba: % %', tg_argv[1], v using errcode = '23503'; end if;
  else
    t := coalesce(new.tenant_id, muj_tenant(), nullif(current_setting('portal.tenant', true), ''));   -- poslední je pro seedy: set portal.tenant = 'nmr'
  end if;
  if tg_op = 'UPDATE' and t is distinct from old.tenant_id then raise exception 'Záznam nejde přesunout k jinému provozovateli.'; end if;
  new.tenant_id := t;
  return new;
end $$;

do $$
declare r record;
begin
  for r in select * from (values
    ('objekty',null,null),('firmy',null,null),('strediska',null,null),('systemy',null,null),('integrace_log',null,null),('pripravene_role',null,null),
    ('checklisty','objekty','objekt_id'),('doklady','objekty','objekt_id'),('dokumenty','objekty','objekt_id'),('finance','objekty','objekt_id'),
    ('jednotky','objekty','objekt_id'),('kategorie','objekty','objekt_id'),('objednavky','objekty','objekt_id'),('odberna_mista','objekty','objekt_id'),
    ('odkazy','objekty','objekt_id'),('postupy','objekty','objekt_id'),('pravidelne_polozky','objekty','objekt_id'),('provozni_objekty','objekty','objekt_id'),
    ('reporty','objekty','objekt_id'),('sklad_polozky','objekty','objekt_id'),('standard_polozky','objekty','objekt_id'),('uklidy','objekty','objekt_id'),
    ('uklidy_nastaveni','objekty','objekt_id'),('uklidy_sablony','objekty','objekt_id'),('uklidy_sazby','objekty','objekt_id'),('ukoly','objekty','objekt_id'),
    ('zacvik','objekty','objekt_id'),('zacvik_sablony','objekty','objekt_id'),('zavady','objekty','objekt_id'),
    ('inventury','jednotky','jednotka_id'),('polozky','jednotky','jednotka_id'),('udalosti','jednotky','jednotka_id'),('pobyty','jednotky','jednotka_id'),('vlastnici_jednotek','jednotky','jednotka_id'),
    ('checklisty_plneni','checklisty','checklist_id'),('doklady_historie','doklady','doklad_id'),('doklady_prilohy','doklady','doklad_id'),
    ('objednavky_radky','objednavky','objednavka_id'),('odecty','odberna_mista','misto_id'),('postupy_precteno','postupy','postup_id'),('sklad_pohyby','sklad_polozky','polozka_id'),
    ('udalost_fotky','udalosti','udalost_id'),('udalosti_historie','udalosti','udalost_id'),('uklidy_fotky','uklidy','uklid_id'),('uklidy_odmeny','uklidy','uklid_id'),
    ('ukoly_komentare','ukoly','ukol_id'),('ukoly_prilohy','ukoly','ukol_id'),('zavady_fotky','zavady','zavada_id'),('zavady_log','zavady','zavada_id')
  ) x(tab, rodic, sloupec) loop
    -- dosavadní data patří prvnímu provozovateli; výchozí hodnota se hned zase ruší
    execute format('alter table public.%I add column tenant_id text not null default %L references public.tenanti(id) on delete cascade', r.tab, 'nmr');
    execute format('alter table public.%I alter column tenant_id drop default', r.tab);
    execute format('create index on public.%I (tenant_id)', r.tab);
    execute format('create trigger a_tenant before insert or update on public.%I for each row execute function public.doplnit_tenant(%s)',
      r.tab, case when r.rodic is null then '' else format('%L, %L', r.rodic, r.sloupec) end);
    execute format('create policy izolace_tenanta on public.%I as restrictive for all using (tenant_id = (select muj_tenant())) with check (tenant_id = (select muj_tenant()))', r.tab);
  end loop;
end $$;

-- ---------- Klíče: co bylo jedinečné v celé databázi, je jedinečné u provozovatele ----------
alter table public.doklady drop constraint doklady_stredisko_fkey;
alter table public.pravidelne_polozky drop constraint pravidelne_polozky_stredisko_fkey;
alter table public.strediska drop constraint strediska_pkey, add primary key (tenant_id, kod);
alter table public.doklady add constraint doklady_stredisko_fkey foreign key (tenant_id, stredisko) references public.strediska (tenant_id, kod);
alter table public.pravidelne_polozky add constraint pravidelne_polozky_stredisko_fkey foreign key (tenant_id, stredisko) references public.strediska (tenant_id, kod);
alter table public.pripravene_role drop constraint pripravene_role_pkey, add primary key (tenant_id, email);
alter table public.doklady drop constraint doklady_import_klic_key, add constraint doklady_import_klic_key unique (tenant_id, import_klic);

-- složené cizí klíče místo jednoduchých (stejná jména i chování při mazání)
do $$
declare r record;
begin
  for r in
    select distinct c.confrelid::regclass as rodic, c.confrelid from pg_constraint c join pg_attribute a on a.attrelid = c.confrelid and a.attnum = c.confkey[1] and a.attname = 'id'
    where c.contype = 'f' and c.connamespace = 'public'::regnamespace and cardinality(c.conkey) = 1
      and c.confrelid not in ('public.tenanti'::regclass, 'public.uzivatele'::regclass) and c.confrelid::regclass::text !~ '\.'
  loop
    execute format('alter table %s add unique (tenant_id, id)', r.rodic);
  end loop;
  for r in
    select c.conname, c.conrelid::regclass as tab, c.confrelid::regclass as rodic, a.attname as sl, c.confdeltype as del
    from pg_constraint c join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
    where c.contype = 'f' and c.connamespace = 'public'::regnamespace and cardinality(c.conkey) = 1
      and c.confrelid not in ('public.tenanti'::regclass, 'public.uzivatele'::regclass) and c.confrelid::regclass::text !~ '\.'
  loop
    execute format('alter table %s drop constraint %I', r.tab, r.conname);
    execute format('alter table %s add constraint %I foreign key (tenant_id, %I) references %s (tenant_id, id) %s', r.tab, r.conname, r.sl, r.rodic,
      case r.del when 'c' then 'on delete cascade' when 'n' then format('on delete set null (%I)', r.sl) else '' end);
  end loop;
end $$;
-- přidělení k resortu a bytu platí jen s členstvím; zrušené členství je uklidí samo
alter table public.provozni_objekty add constraint provozni_objekty_clenstvi foreign key (tenant_id, uzivatel_id) references public.clenstvi (tenant_id, uzivatel_id) on delete cascade;
alter table public.vlastnici_jednotek add constraint vlastnici_jednotek_clenstvi foreign key (tenant_id, uzivatel_id) references public.clenstvi (tenant_id, uzivatel_id) on delete cascade;

-- ---------- Pomocné funkce jen v aktivním tenantovi ----------
create function public.muj_objekt(p_objekt text) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from objekty where id = p_objekt and tenant_id = muj_tenant());
$$;
create or replace function public.je_tym(p_objekt text) returns boolean language sql stable security definer set search_path = public as $$
  select muj_objekt(p_objekt) and (je_spravce() or (moje_role() in ('recepce','uklid','udrzba','restaurace','provozni')
    and exists (select 1 from provozni_objekty where uzivatel_id = auth.uid() and objekt_id = p_objekt)));
$$;
create or replace function public.muze_spravovat(p_objekt text) returns boolean language sql stable security definer set search_path = public as $$
  select muj_objekt(p_objekt) and (je_spravce() or (moje_role() = 'provozni'
    and exists (select 1 from provozni_objekty where uzivatel_id = auth.uid() and objekt_id = p_objekt)));
$$;
create or replace function public.je_vlastnik(p_jednotka uuid) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from vlastnici_jednotek where uzivatel_id = auth.uid() and jednotka_id = p_jednotka and tenant_id = muj_tenant());
$$;
create or replace function public.je_vlastnik_v_objektu(p_objekt text) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from vlastnici_jednotek vj join jednotky j on j.id = vj.jednotka_id
                 where vj.uzivatel_id = auth.uid() and j.objekt_id = p_objekt and j.tenant_id = muj_tenant());
$$;
create or replace function public.objekt_jednotky(p_jednotka uuid) returns text language sql stable security definer set search_path = public as $$
  select objekt_id from jednotky where id = p_jednotka and (auth.uid() is null or tenant_id = muj_tenant());
$$;
create or replace function public.vidi_doklad(p_doklad uuid) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from doklady d join strediska s on s.tenant_id = d.tenant_id and s.kod = d.stredisko
    where d.id = p_doklad and d.tenant_id = muj_tenant()
      and (vidi_doklady_vse() or d.vlozil = auth.uid() or (not s.duverne and muze_spravovat(d.objekt_id))));
$$;
create or replace function public.vidi_ukol(p_ukol uuid) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from ukoly u where u.id = p_ukol and u.tenant_id = muj_tenant() and (
    u.zadal = auth.uid()
    or (not u.soukromy and (je_spravce() or u.prirazeno = auth.uid() or auth.uid() = any(u.dalsi)
        or (u.objekt_id is not null and muze_spravovat(u.objekt_id))))));
$$;
create or replace function public.tym_lide(p_objekt text) returns table (id uuid, jmeno text, email text, role text) language sql stable security definer set search_path = public as $$
  select u.id, coalesce(nullif(u.jmeno,''), u.email), u.email, c.role from clenstvi c join uzivatele u on u.id = c.uzivatel_id
  where je_tym(p_objekt) and c.tenant_id = muj_tenant()
    and (c.role = 'spravce' or (c.role <> 'vlastnik' and exists (select 1 from provozni_objekty po where po.uzivatel_id = u.id and po.objekt_id = p_objekt)))
  order by 2;
$$;
create function public.tenant_lide() returns table (id uuid, jmeno text, email text, role text) language sql stable security definer set search_path = public as $$
  select u.id, u.jmeno, u.email, c.role from clenstvi c join uzivatele u on u.id = c.uzivatel_id
  where je_spravce() and c.tenant_id = muj_tenant() order by u.email;
$$;

-- drobné doplnění větších funkcí; když se původní text nenajde, migrace skončí chybou a nic se nezmění
do $$
declare r record; f text;
begin
  for r in select * from (values
    ('doklady_pravidla', 'from doklady d where d.vs = new.vs', 'from doklady d where d.tenant_id = new.tenant_id and d.vs = new.vs'),
    ('objednavka_dorucena', 'not smi_objednavku(o.objekt_id)', 'o.tenant_id is distinct from muj_tenant() or not smi_objednavku(o.objekt_id)'),
    ('objednavka_dorucena', 'where davka = r.davka', 'where tenant_id = o.tenant_id and davka = r.davka'),
    ('kopirovat_sablony', 'if not je_spravce()', 'if not je_spravce() or not muj_objekt(p_z) or not muj_objekt(p_do)'),
    ('zalozit_jednotku', 'if not je_spravce() and auth.uid() is not null', 'if auth.uid() is not null and not (je_spravce() and muj_objekt(p_objekt))'),
    ('zpracovat_lhuty', 'not exists (select 1 from uzivatele where id = auth.uid() and role in (''provozni'',''spravce''))', 'not je_vedeni()'),
    ('zpracovat_lhuty', 'where stav in (''navrh'',''vyzva'')', 'where (auth.uid() is null or muze_spravovat(objekt_jednotky(jednotka_id))) and stav in (''navrh'',''vyzva'')'),
    ('pobyt_pozadavek', 'if p_od < current_date', 'if p_cil_objekt is not null and not muj_objekt(p_cil_objekt) then raise exception ''Neznámý resort''; end if;' || chr(10) || '  if p_od < current_date')
  ) x(fce, co, cim) loop
    select pg_get_functiondef(p.oid) into strict f from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = r.fce;
    if position(r.co in f) = 0 then raise exception 'Funkce %: nenalezeno „%“', r.fce, r.co; end if;
    execute replace(f, r.co, r.cim);
  end loop;
end $$;
-- pomocné výpočty volají jen jiné funkce; přímo by prozradily podmínky cizích bytů
revoke execute on function public.spocitat_pobyt(uuid, date, date, text, text, uuid), public.noci_narok(uuid) from authenticated;

-- ---------- Uživatelé ----------
create or replace function public.uplatnit_roli() returns trigger language plpgsql security definer set search_path = public as $$
declare p pripravene_role;
begin
  if new.email_confirmed_at is null then return new; end if;
  for p in select * from pripravene_role where email = lower(new.email) loop
    insert into uzivatele (id, email) values (new.id, new.email) on conflict (id) do nothing;
    insert into clenstvi (tenant_id, uzivatel_id, role) values (p.tenant_id, new.id, p.role) on conflict (tenant_id, uzivatel_id) do update set role = excluded.role;
    update uzivatele set jmeno = coalesce(nullif(p.jmeno, ''), jmeno) where id = new.id;
    insert into provozni_objekty (uzivatel_id, objekt_id) select new.id, o.id from objekty o where o.id = any(p.objekty) and o.tenant_id = p.tenant_id on conflict do nothing;
    delete from pripravene_role where tenant_id = p.tenant_id and email = p.email;
  end loop;
  return new;
end $$;

create or replace function public.uzivatel_nastavit(p_id uuid, p_role text, p_objekty text[] default '{}', p_jmeno text default null) returns void
language plpgsql security definer set search_path = public as $$
declare t text := muj_tenant();
begin
  if not je_spravce() then raise exception 'Uživatele spravuje jen správce.'; end if;
  if p_id = auth.uid() and p_role <> 'spravce' then raise exception 'Vlastní roli správce si nemůžete odebrat. Požádejte jiného správce.'; end if;
  if p_role in ('recepce','uklid','udrzba','restaurace','provozni') and coalesce(array_length(p_objekty, 1), 0) = 0 then raise exception 'Vyberte aspoň jeden resort.'; end if;
  update clenstvi set role = p_role where tenant_id = t and uzivatel_id = p_id;
  if not found then raise exception 'Uživatel nenalezen.'; end if;
  -- jméno je společné všem provozovatelům: měnit ho jde, jen když člověk nepatří ještě jinam
  update uzivatele u set jmeno = coalesce(nullif(trim(p_jmeno), ''), jmeno) where id = p_id
    and not exists (select 1 from clenstvi c where c.uzivatel_id = u.id and c.tenant_id <> t);
  delete from provozni_objekty where tenant_id = t and uzivatel_id = p_id and not (objekt_id = any(coalesce(p_objekty, '{}')));
  insert into provozni_objekty (uzivatel_id, objekt_id) select p_id, o.id from objekty o where o.id = any(coalesce(p_objekty, '{}')) and o.tenant_id = t on conflict do nothing;
end $$;

create or replace function public.uzivatel_odebrat(p_id uuid, p_i_byty boolean default false) returns void
language plpgsql security definer set search_path = public as $$
declare t text := muj_tenant();
begin
  if not je_spravce() then raise exception 'Uživatele spravuje jen správce.'; end if;
  if p_id = auth.uid() then raise exception 'Sami sobě přístup odebrat nemůžete.'; end if;
  if not exists (select 1 from clenstvi where tenant_id = t and uzivatel_id = p_id) then raise exception 'Uživatel nenalezen.'; end if;
  if p_i_byty or not exists (select 1 from vlastnici_jednotek where tenant_id = t and uzivatel_id = p_id) then
    delete from clenstvi where tenant_id = t and uzivatel_id = p_id;      -- byty a resorty uklidí cizí klíč
  else
    delete from provozni_objekty where tenant_id = t and uzivatel_id = p_id;
    update clenstvi set role = 'vlastnik' where tenant_id = t and uzivatel_id = p_id;
  end if;
end $$;

-- účty, role a aktivního provozovatele mění jen funkce výše (jinak by si správce mohl nastavit cizího tenanta)
drop policy uzivatele_spravce on public.uzivatele;
drop policy uzivatele_cist on public.uzivatele;
create policy uzivatele_cist on public.uzivatele for select to authenticated using (id = auth.uid()
  or (je_spravce() and exists (select 1 from clenstvi c where c.uzivatel_id = uzivatele.id and c.tenant_id = muj_tenant())));
revoke insert, update, delete on public.uzivatele from authenticated;
create policy clenstvi_cist on public.clenstvi for select to authenticated using (uzivatel_id = auth.uid() or (je_spravce() and tenant_id = muj_tenant()));
create policy tenanti_cist on public.tenanti for select to authenticated using (exists (select 1 from clenstvi c where c.tenant_id = tenanti.id and c.uzivatel_id = auth.uid()));

-- ---------- Úložiště: první složka říká, komu soubor patří ----------
create function public.cesta_v_tenantu(p_cesta text) returns boolean language plpgsql stable security definer set search_path = public as $$
declare a text := split_part(p_cesta, '/', 1); b text := split_part(p_cesta, '/', 2);
begin
  if a in ('s','o') then return muj_objekt(b); end if;
  if b !~ '^[0-9a-f-]{36}$' then return false; end if;
  return coalesce(muj_tenant() = case a when 'j' then (select tenant_id from jednotky where id = b::uuid)
    when 'u' then (select tenant_id from ukoly where id = b::uuid) when 'd' then (select tenant_id from doklady where id = b::uuid) end, false);
end $$;
create policy "vybaveni izolace tenanta" on storage.objects as restrictive for all
  using (bucket_id <> 'vybaveni' or public.cesta_v_tenantu(name)) with check (bucket_id <> 'vybaveni' or public.cesta_v_tenantu(name));

-- ---------- Práva ----------
grant select on public.tenanti, public.clenstvi to authenticated;
grant select, insert, update, delete on public.tenanti, public.clenstvi to service_role;
revoke all on public.tenanti, public.clenstvi from anon;
revoke insert, update, delete, truncate on public.tenanti, public.clenstvi from authenticated;
grant select (tenant_id) on public.jednotky to authenticated;      -- 006 povoluje čtení jen vyjmenovaných sloupců
revoke execute on function public.clenstvi_sync(), public.doplnit_tenant() from public, anon, authenticated;
revoke execute on function public.muj_tenant(), public.muj_objekt(text), public.prepnout_tenant(text), public.tenant_lide(), public.cesta_v_tenantu(text) from public, anon;
grant execute on function public.muj_tenant(), public.muj_objekt(text), public.prepnout_tenant(text), public.tenant_lide(), public.cesta_v_tenantu(text) to authenticated, service_role;
