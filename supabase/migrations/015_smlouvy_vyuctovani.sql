-- Smlouvy k jednotlivým bytům a vyúčtování vlastníkům.
--   smlouvy            co pro byt platí od–do: typ (garance / podil / pool), úplata, vlastní noci
--   smlouvy_akce       dočasné výjimky ke smlouvě (jiná úplata, bonus nebo sleva měsíčně, jednorázová částka)
--   vyuctovani         uzavřený měsíc bytu – pevný otisk, nejde změnit ani smazat
--   vyuctovani_opravy  oprava uzavřeného měsíce = nová částka, která se započte v nejbližším dalším
-- Částky počítá jen databáze, portál je zobrazuje.

create extension if not exists btree_gist with schema extensions;

create table public.smlouvy (
  id              uuid primary key default gen_random_uuid(),
  jednotka_id     uuid not null,
  typ             text not null check (typ in ('garance','podil','pool')),
  od              date not null,
  "do"            date,
  uplata_mesicni  integer check (uplata_mesicni >= 0),
  pravidla        jsonb not null default '{}',     -- podíl a pool: procento, odpočty, koeficient…
  noci_hlavni     integer check (noci_hlavni >= 0),
  noci_mimo       integer check (noci_mimo >= 0),
  noci_celkem     integer check (noci_celkem >= 0),
  poznamka        text,                             -- interní, vlastník ji nevidí
  vytvoril        uuid references public.uzivatele(id) on delete set null default auth.uid(),
  vytvoreno       timestamptz not null default now(),
  tenant_id       text not null references public.tenanti(id) on delete cascade,
  unique (tenant_id, id),
  foreign key (tenant_id, jednotka_id) references public.jednotky (tenant_id, id) on delete cascade,
  check ("do" is null or "do" >= od),
  check (typ <> 'garance' or uplata_mesicni is not null),
  check ((noci_hlavni is null) = (noci_mimo is null) and (noci_celkem is null or noci_hlavni is null)),   -- celkem, nebo hlavní + mimo, nebo nic (= podle resortu)
  constraint smlouvy_bez_prekryvu exclude using gist (jednotka_id with =, daterange(od, "do", '[]') with &&)
);
create table public.smlouvy_akce (
  id          uuid primary key default gen_random_uuid(),
  smlouva_id  uuid not null,
  nazev       text not null,
  druh        text not null check (druh in ('uplata','mesicne','jednorazove')),   -- jiná úplata / + nebo − každý měsíc / jednou v měsíci data „od“
  castka      integer not null,
  od          date not null,
  "do"        date,
  vytvoreno   timestamptz not null default now(),
  tenant_id   text not null references public.tenanti(id) on delete cascade,
  foreign key (tenant_id, smlouva_id) references public.smlouvy (tenant_id, id) on delete cascade,
  check ("do" is null or "do" >= od),
  check (druh <> 'uplata' or castka >= 0)
);
create table public.vyuctovani (
  id              uuid primary key default gen_random_uuid(),
  jednotka_id     uuid not null,
  mesic           date not null check (extract(day from mesic) = 1),
  vlastnik_jmeno  text,
  radky           jsonb not null,
  k_vyplate       integer not null,                 -- záporné = převede se do dalšího měsíce
  uzavreno        timestamptz not null default now(),
  uzavrel         uuid references public.uzivatele(id) on delete set null,
  zaplaceno       date,
  tenant_id       text not null references public.tenanti(id),
  unique (tenant_id, id),
  unique (jednotka_id, mesic),
  foreign key (tenant_id, jednotka_id) references public.jednotky (tenant_id, id)
);
create table public.vyuctovani_opravy (
  id             uuid primary key default gen_random_uuid(),
  jednotka_id    uuid not null,
  castka         integer not null check (castka <> 0),
  duvod          text not null check (length(trim(duvod)) > 0),
  vyuctovani_id  uuid,                              -- kde se započetla; prázdné = čeká
  vytvoril       uuid references public.uzivatele(id) on delete set null default auth.uid(),
  vytvoreno      timestamptz not null default now(),
  tenant_id      text not null references public.tenanti(id) on delete cascade,
  foreign key (tenant_id, jednotka_id) references public.jednotky (tenant_id, id),
  foreign key (tenant_id, vyuctovani_id) references public.vyuctovani (tenant_id, id)
);
create index on public.smlouvy (jednotka_id);
create index on public.smlouvy_akce (smlouva_id);
create index on public.vyuctovani_opravy (jednotka_id);

do $$
declare r record;
begin
  for r in select * from (values ('smlouvy','jednotky','jednotka_id'), ('smlouvy_akce','smlouvy','smlouva_id'), ('vyuctovani','jednotky','jednotka_id'), ('vyuctovani_opravy','jednotky','jednotka_id')) x(tab, rodic, sl) loop
    execute format('alter table public.%I enable row level security', r.tab);
    execute format('create index on public.%I (tenant_id)', r.tab);
    execute format('create trigger a_tenant before insert or update on public.%I for each row execute function public.doplnit_tenant(%L, %L)', r.tab, r.rodic, r.sl);
    execute format('create policy izolace_tenanta on public.%I as restrictive for all using (tenant_id = (select muj_tenant())) with check (tenant_id = (select muj_tenant()))', r.tab);
    execute format('revoke all on public.%I from anon, authenticated', r.tab);
    execute format('grant select, insert, update, delete on public.%I to service_role', r.tab);
  end loop;
end $$;

-- ---------- dosavadní údaje u bytu → smlouvy ----------
insert into public.smlouvy (jednotka_id, typ, od, uplata_mesicni, noci_hlavni, noci_mimo, noci_celkem)
  select id, 'garance', coalesce(v_provozu_od, current_date), uplata_mesicni, case when noci_celkem is null and noci_mimo is not null then noci_hlavni end, case when noci_celkem is null and noci_hlavni is not null then noci_mimo end, noci_celkem
  from public.jednotky where uplata_mesicni is not null;
do $$ begin
  if exists (select 1 from jednotky where uplata_mesicni is null and (noci_hlavni is not null or noci_mimo is not null or noci_celkem is not null)) then raise exception 'Byt s vlastním počtem nocí bez úplaty – převeďte ručně'; end if;
end $$;

create function public.uplata_k(p_jednotka uuid, p_den date) returns integer language sql stable security definer set search_path = public as $$
  select coalesce((select a.castka from smlouvy_akce a where a.smlouva_id = s.id and a.druh = 'uplata' and p_den between a.od and coalesce(a."do", 'infinity') order by a.od desc, a.vytvoreno desc limit 1), s.uplata_mesicni)
  from smlouvy s where s.jednotka_id = p_jednotka and s.typ = 'garance' and p_den between s.od and coalesce(s."do", 'infinity');
$$;

drop function public.noci_narok(uuid);
create function public.noci_narok(p_jednotka uuid, p_den date) returns table (hlavni integer, mimo integer, celkem integer)
language sql stable security definer set search_path = public as $$
  select case when s.vlastni then s.noci_hlavni else o.noci_hlavni end, case when s.vlastni then s.noci_mimo else o.noci_mimo end, case when s.vlastni then s.noci_celkem else o.noci_celkem end
  from jednotky j join objekty o on o.id = j.objekt_id
  left join lateral (select x.*, (x.noci_celkem is not null or x.noci_hlavni is not null) as vlastni from smlouvy x where x.jednotka_id = j.id and p_den between x.od and coalesce(x."do", 'infinity')) s on true
  where j.id = p_jednotka;
$$;
do $$
declare r record; f text;
begin
  for r in select * from (values
    ('select * into narok from noci_narok(p_jednotka);', 'select * into narok from noci_narok(p_jednotka, p_od);'),
    ('select j.objekt_id, j.uplata_mesicni into obj, uplata from jednotky j where j.id = p_jednotka;', 'uplata := uplata_k(p_jednotka, p_od);')
  ) x(co, cim) loop
    select pg_get_functiondef(p.oid) into strict f from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'spocitat_pobyt';
    if position(r.co in f) = 0 then raise exception 'spocitat_pobyt: nenalezeno „%“', r.co; end if;
    execute replace(f, r.co, r.cim);
  end loop;
end $$;

-- úplata a budoucí vlastník jen vedení a vlastníkovi; nárok na noci i recepci
drop function public.jednotky_citlive();
alter table public.jednotky drop column uplata_mesicni, drop column noci_hlavni, drop column noci_mimo, drop column noci_celkem;
create function public.jednotky_citlive()
returns table (id uuid, uplata_mesicni integer, smlouva_typ text, noci_hlavni integer, noci_mimo integer, noci_celkem integer, budouci_vlastnik text, poznamka_prodej text, dokonceni_dle_smlouvy date)
language sql stable security definer set search_path = public as $$
  select j.id, case when v.smi then uplata_k(j.id, current_date) end,
         case when v.smi then (select s.typ from smlouvy s where s.jednotka_id = j.id and current_date between s.od and coalesce(s."do", 'infinity')) end,
         n.hlavni, n.mimo, n.celkem, case when v.spravuje then j.budouci_vlastnik end, case when v.spravuje then j.poznamka_prodej end, case when v.smi then j.dokonceni_dle_smlouvy end
  from jednotky j
  cross join lateral (select muze_spravovat(j.objekt_id) as spravuje, muze_spravovat(j.objekt_id) or je_vlastnik(j.id) as smi) v
  cross join lateral noci_narok(j.id, current_date) n
  where j.tenant_id = muj_tenant() and vidi_jednotku(j.id);
$$;

-- ---------- výpočet ----------
-- Úplata za měsíc: po dnech platnosti smlouvy, takže začátek, konec i změna uprostřed měsíce vyjdou poměrně. Součet řádků sedí na korunu.
create function public.uplata_radky(p_jednotka uuid, p_mesic date) returns table (druh text, popis text, castka integer)
language sql stable security definer set search_path = public as $$
  with m as (select date_trunc('month', p_mesic)::date as od, (date_trunc('month', p_mesic) + interval '1 month - 1 day')::date as konec),
  dny as (
    select g::date as den, extract(day from m.konec)::int as dim, s.id as sid, s.uplata_mesicni, a.id as aid, a.nazev, a.castka as jina
    from m, generate_series(m.od, m.konec, interval '1 day') g
    join smlouvy s on s.jednotka_id = p_jednotka and s.typ = 'garance' and g::date between s.od and coalesce(s."do", 'infinity')
    left join lateral (select * from smlouvy_akce x where x.smlouva_id = s.id and x.druh = 'uplata' and g::date between x.od and coalesce(x."do", 'infinity') order by x.od desc, x.vytvoreno desc limit 1) a on true),
  skup as (select sid, aid, nazev, min(den) as prvni, count(*) as dnu, dim, sum(coalesce(jina, uplata_mesicni))::numeric / dim as v from dny group by sid, aid, nazev, dim),
  souc as (select *, sum(v) over (order by prvni) as po, sum(v) over (order by prvni) - v as pred from skup)
  select 'uplata', 'Garantovaná úplata' || coalesce(' – ' || nazev, '') || case when dnu < dim then format(' (%s z %s dnů)', dnu, dim) else '' end, (round(po) - round(pred))::int from souc
  union all
  select 'akce', a.nazev, round(sum(a.castka)::numeric / max(d.dim))::int from dny d join smlouvy_akce a on a.smlouva_id = d.sid and a.druh = 'mesicne' and d.den between a.od and coalesce(a."do", 'infinity') group by a.id, a.nazev
  union all
  select 'akce', a.nazev, a.castka from m, smlouvy s join smlouvy_akce a on a.smlouva_id = s.id and a.druh = 'jednorazove' where s.jednotka_id = p_jednotka and s.typ = 'garance' and a.od between m.od and m.konec;
$$;

-- Všechny řádky neuzavřeného měsíce: úplata, srážky, opravy a převedený nedoplatek.
create function public.vyuctovani_radky(p_jednotka uuid, p_mesic date) returns jsonb
language sql stable security definer set search_path = public as $$
  with k as (select (date_trunc('month', p_mesic) + interval '1 month - 1 day')::date as konec),
  r as (
    select 1 as por, null::date as den, jsonb_build_object('druh', u.druh, 'popis', u.popis, 'castka', u.castka) as j from uplata_radky(p_jednotka, p_mesic) u
    union all
    select 2, e.datum, jsonb_build_object('druh', 'vybaveni', 'id', e.id, 'popis', e.nazev || case when e.ks > 1 then format(' (%s ks)', e.ks) else '' end, 'castka', -e.cena * e.ks, 'doklad', e.doklad)
      from udalosti e, k where e.jednotka_id = p_jednotka and e.stav in ('k_zapocteni','souhlas') and e.datum <= k.konec
    union all
    select 3, p.od, jsonb_build_object('druh', 'pobyt', 'id', p.id, 'popis', format('Vlastní pobyt %s–%s: úklid%s', to_char(p.od, 'FMDD. FMMM.'), to_char(p."do", 'FMDD. FMMM. YYYY'), case when p.priplatek > 0 then ' a příplatek za kategorii' else '' end), 'castka', -(p.uklid + p.priplatek))
      from pobyty p, k where p.jednotka_id = p_jednotka and p.stav = 'potvrzeno' and p.vyuctovano is null and p."do" <= k.konec
    union all
    select 4, p.od, jsonb_build_object('druh', 'snizeni', 'id', p.id, 'popis', format('Noci nad limit: %s', p.noci_nad_limit), 'castka', -p.snizeni)
      from pobyty p, k where p.jednotka_id = p_jednotka and p.stav = 'potvrzeno' and p.vyuctovano is null and p."do" <= k.konec and p.snizeni > 0
    union all
    select 5, o.vytvoreno::date, jsonb_build_object('druh', 'oprava', 'id', o.id, 'popis', 'Oprava: ' || o.duvod, 'castka', o.castka) from vyuctovani_opravy o where o.jednotka_id = p_jednotka and o.vyuctovani_id is null
    union all
    select 6, null, jsonb_build_object('druh', 'prevod', 'popis', 'Nedoplatek z ' || to_char(v.mesic, 'FMMM/YYYY'), 'castka', v.k_vyplate)
      from (select * from vyuctovani where jednotka_id = p_jednotka and mesic < date_trunc('month', p_mesic) order by mesic desc limit 1) v where v.k_vyplate < 0
  )
  select coalesce(jsonb_agg(j order by por, den), '[]') from r;
$$;

-- Přehled měsíce pro vedení: uzavřené byty z otisku, ostatní spočítané teď. k_vyplate je prázdné, dokud ji neumíme spočítat (podíl, pool, bez smlouvy).
create function public.vyuctovani_prehled(p_mesic date)
returns table (jednotka_id uuid, vyuctovani_id uuid, typ text, vlastnik text, radky jsonb, k_vyplate integer, uzavreno timestamptz, zaplaceno date)
language sql stable security definer set search_path = public as $$
  with m as (select date_trunc('month', p_mesic)::date as od, (date_trunc('month', p_mesic) + interval '1 month - 1 day')::date as konec)
  select j.id, v.id, coalesce(case when v.id is not null then 'garance' end, s.typ), coalesce(v.vlastnik_jmeno, j.vlastnik_jmeno), x.radky,
         case when v.id is not null then v.k_vyplate when s.typ = 'garance' then (select sum((r ->> 'castka')::int)::int from jsonb_array_elements(x.radky) r) end, v.uzavreno, v.zaplaceno
  from m, jednotky j
  left join vyuctovani v on v.jednotka_id = j.id and v.mesic = (select od from m)
  left join lateral (select y.typ from smlouvy y, m where y.jednotka_id = j.id and y.od <= m.konec and coalesce(y."do", 'infinity') >= m.od order by (y.typ = 'garance') desc, y.od desc limit 1) s on true
  cross join lateral (select coalesce(v.radky, vyuctovani_radky(j.id, (select od from m))) as radky) x
  where j.tenant_id = muj_tenant() and muze_spravovat(j.objekt_id) and (v.id is not null or s.typ is not null or j.v_provozu_od <= m.konec or x.radky <> '[]')
  order by j.objekt_id, j.oznaceni;
$$;

-- ---------- uzavření ----------
drop function public.uzavrit_mesic(text, text, date);
create function public.uzavrit_mesic(p_objekt text, p_mesic date) returns jsonb
language plpgsql security definer set search_path = public as $$
declare m date := date_trunc('month', p_mesic)::date; popis text := to_char(p_mesic, 'FMMM/YYYY'); j record; posl date; rad jsonb; vid uuid; n int := 0; pres jsonb := '[]';
begin
  if not muze_spravovat(p_objekt) then raise exception 'Jen pro provozní nebo správce'; end if;
  if m > date_trunc('month', current_date) then raise exception 'Budoucí měsíc uzavřít nejde.'; end if;
  perform pg_advisory_xact_lock(hashtext('uzaverka:' || p_objekt));
  perform set_config('portal.uzaverka', '1', true);
  for j in select * from jednotky where objekt_id = p_objekt order by oznaceni loop
    select max(mesic) into posl from vyuctovani where jednotka_id = j.id;
    if exists (select 1 from vyuctovani where jednotka_id = j.id and mesic = m) then continue; end if;
    if not exists (select 1 from smlouvy s where s.jednotka_id = j.id and s.typ = 'garance' and s.od <= (m + interval '1 month - 1 day')::date and coalesce(s."do", 'infinity') >= m) then
      if j.v_provozu_od < m + interval '1 month' or vyuctovani_radky(j.id, m) <> '[]' then pres := pres || jsonb_build_object('byt', j.oznaceni, 'proc',
        case when exists (select 1 from smlouvy s where s.jednotka_id = j.id and s.od < m + interval '1 month' and coalesce(s."do", 'infinity') >= m) then 'podíl a pool zatím nepočítáme' else 'chybí smlouva' end); end if;
      continue;
    end if;
    if posl > m then pres := pres || jsonb_build_object('byt', j.oznaceni, 'proc', 'už je uzavřený pozdější měsíc'); continue; end if;
    if posl < m - interval '1 month' and exists (select 1 from smlouvy s where s.jednotka_id = j.id and s.typ = 'garance' and s.od < m and coalesce(s."do", 'infinity') >= posl + interval '1 month') then
      pres := pres || jsonb_build_object('byt', j.oznaceni, 'proc', 'nejdřív uzavřete ' || to_char(posl + interval '1 month', 'FMMM/YYYY')); continue;
    end if;
    perform 1 from udalosti where jednotka_id = j.id for update;
    perform 1 from pobyty where jednotka_id = j.id for update;
    perform 1 from vyuctovani_opravy where jednotka_id = j.id and vyuctovani_id is null for update;
    rad := vyuctovani_radky(j.id, m);
    insert into vyuctovani (jednotka_id, mesic, vlastnik_jmeno, radky, k_vyplate, uzavrel)
      values (j.id, m, j.vlastnik_jmeno, rad, (select coalesce(sum((r ->> 'castka')::int), 0) from jsonb_array_elements(rad) r), auth.uid()) returning id into vid;
    update udalosti set stav = 'zapocteno', mesic = popis where id in (select (r ->> 'id')::uuid from jsonb_array_elements(rad) r where r ->> 'druh' = 'vybaveni');
    update pobyty set vyuctovano = popis where id in (select (r ->> 'id')::uuid from jsonb_array_elements(rad) r where r ->> 'druh' = 'pobyt');
    update vyuctovani_opravy set vyuctovani_id = vid where id in (select (r ->> 'id')::uuid from jsonb_array_elements(rad) r where r ->> 'druh' = 'oprava');
    n := n + 1;
  end loop;
  perform set_config('portal.uzaverka', '', true);
  return jsonb_build_object('uzavreno', n, 'preskoceno', pres);
end $$;

create function public.vyuctovani_vyplaceno(p_ids uuid[], p_datum date) returns integer
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  update vyuctovani set zaplaceno = p_datum where id = any(p_ids) and muze_spravovat(objekt_jednotky(jednotka_id)) and k_vyplate > 0;
  get diagnostics n = row_count; return n;
end $$;

-- úplaty do zisku a ztráty (jen správce)
create function public.uplaty_mesicne(p_od date, p_do date) returns table (objekt_id text, mesic date, castka integer)
language sql stable security definer set search_path = public as $$
  select j.objekt_id, g::date, sum(case when v.id is not null then (select coalesce(sum((r ->> 'castka')::int), 0) from jsonb_array_elements(v.radky) r where r ->> 'druh' in ('uplata','akce'))
                                        else (select coalesce(sum(u.castka), 0) from uplata_radky(j.id, g::date) u) end)::int
  from jednotky j cross join generate_series(date_trunc('month', p_od), least(p_do, p_od + 1100), interval '1 month') g
  left join vyuctovani v on v.jednotka_id = j.id and v.mesic = g::date
  where je_spravce() and j.tenant_id = muj_tenant() and exists (select 1 from smlouvy s where s.jednotka_id = j.id and s.typ = 'garance')
  group by 1, 2;
$$;

-- ---------- uzavřené už nejde měnit ----------
create function public.hlidat_uzaverku() returns trigger language plpgsql set search_path = public as $$
declare uzav boolean := coalesce(current_setting('portal.uzaverka', true), '') = '1';
begin
  if tg_table_name = 'vyuctovani' then
    if tg_op = 'UPDATE' and to_jsonb(new) - 'zaplaceno' - 'uzavrel' = to_jsonb(old) - 'zaplaceno' - 'uzavrel' then return new; end if;
    raise exception 'Uzavřené vyúčtování nejde změnit. Zapište opravu, započte se v dalším měsíci.';
  elsif tg_table_name = 'vyuctovani_opravy' then
    if old.vyuctovani_id is not null and (tg_op = 'DELETE' or to_jsonb(new) - 'vytvoril' <> to_jsonb(old) - 'vytvoril') then raise exception 'Oprava už je započtená.'; end if;
  elsif tg_table_name = 'udalosti' then
    if tg_op = 'INSERT' then
      if new.stav = 'zapocteno' then raise exception 'Jako stržené se položky označí uzavřením měsíce.'; end if;
    elsif old.stav = 'zapocteno' and (tg_op = 'DELETE' or (new.stav, new.cena, new.ks, new.mesic, new.jednotka_id, new.nazev) is distinct from (old.stav, old.cena, old.ks, old.mesic, old.jednotka_id, old.nazev)) then
      raise exception 'Položka je už ve vyúčtování. Zapište opravu, započte se v dalším měsíci.';
    elsif tg_op = 'UPDATE' and new.stav = 'zapocteno' and old.stav <> 'zapocteno' and not uzav then raise exception 'Jako stržené se položky označí uzavřením měsíce.'; end if;
  elsif tg_table_name = 'pobyty' then
    if old.vyuctovano is not null and (tg_op = 'DELETE' or (new.vyuctovano, new.stav, new.od, new."do", new.uklid, new.priplatek, new.snizeni, new.jednotka_id) is distinct from (old.vyuctovano, old.stav, old.od, old."do", old.uklid, old.priplatek, old.snizeni, old.jednotka_id)) then
      raise exception 'Pobyt je už ve vyúčtování. Zapište opravu, započte se v dalším měsíci.';
    elsif tg_op = 'UPDATE' and new.vyuctovano is not null and old.vyuctovano is null and not uzav then raise exception 'Pobyt se vyúčtuje uzavřením měsíce.'; end if;
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;
create trigger b_uzaverka before update or delete on public.vyuctovani for each row execute function public.hlidat_uzaverku();
create trigger b_uzaverka before update or delete on public.vyuctovani_opravy for each row execute function public.hlidat_uzaverku();
create trigger b_uzaverka before insert or update or delete on public.udalosti for each row execute function public.hlidat_uzaverku();
create trigger b_uzaverka before update or delete on public.pobyty for each row execute function public.hlidat_uzaverku();

-- ---------- práva ----------
grant select, insert, update, delete on public.smlouvy, public.smlouvy_akce to authenticated;
grant select on public.vyuctovani to authenticated;
grant select, insert, delete on public.vyuctovani_opravy to authenticated;
create policy smlouvy_cist on public.smlouvy for select to authenticated using (muze_spravovat(objekt_jednotky(jednotka_id)));
create policy smlouvy_spravce on public.smlouvy for all to authenticated using (je_spravce()) with check (je_spravce());
create policy akce_cist on public.smlouvy_akce for select to authenticated using (exists (select 1 from smlouvy s where s.id = smlouva_id));
create policy akce_spravce on public.smlouvy_akce for all to authenticated using (je_spravce()) with check (je_spravce());
-- po prodeji bytu nový vlastník nevidí vyúčtování předchozího
create policy vyuctovani_cist on public.vyuctovani for select to authenticated using (muze_spravovat(objekt_jednotky(jednotka_id))
  or (je_vlastnik(jednotka_id) and exists (select 1 from jednotky j where j.id = jednotka_id and lower(trim(j.vlastnik_jmeno)) = lower(trim(vyuctovani.vlastnik_jmeno)))));
create policy opravy_cist on public.vyuctovani_opravy for select to authenticated using (muze_spravovat(objekt_jednotky(jednotka_id)));
create policy opravy_zapis on public.vyuctovani_opravy for insert to authenticated with check (muze_spravovat(objekt_jednotky(jednotka_id)) and vyuctovani_id is null);
create policy opravy_smazat on public.vyuctovani_opravy for delete to authenticated using (muze_spravovat(objekt_jednotky(jednotka_id)) and vyuctovani_id is null);

revoke execute on function public.uplata_k(uuid, date), public.noci_narok(uuid, date), public.uplata_radky(uuid, date), public.vyuctovani_radky(uuid, date), public.hlidat_uzaverku() from public, anon, authenticated;
revoke execute on function public.jednotky_citlive(), public.vyuctovani_prehled(date), public.uzavrit_mesic(text, date), public.vyuctovani_vyplaceno(uuid[], date), public.uplaty_mesicne(date, date) from public, anon;
grant execute on function public.jednotky_citlive(), public.vyuctovani_prehled(date), public.uzavrit_mesic(text, date), public.vyuctovani_vyplaceno(uuid[], date), public.uplaty_mesicne(date, date) to authenticated, service_role;

-- ceny a noci pobytu počítá databáze; tým mění jen vyřízení
revoke update on public.pobyty from authenticated;
grant update (stav, cil_jednotka_id, previo, odpoved, vyrizeno) on public.pobyty to authenticated;
