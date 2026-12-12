-- Test oddělení provozovatelů. Spustit v Supabase → SQL Editor po každé migraci.
-- Založí vymyšleného druhého klienta, zkusí se dostat k cizím datům a VŽDY skončí chybou „TEST OK/CHYBY“, takže se všechno vrátí zpět.
do $$
declare a uuid := gen_random_uuid(); b uuid := gen_random_uuid(); v uuid := gen_random_uuid(); jb uuid; vb uuid; ja uuid; db uuid; ub uuid; oa text;
  ch text := ''; r record; n int; x text; kontrol int := 0;
begin
  -- každá tabulka musí mít tenant_id, RLS a izolační pravidlo
  for r in select c.relname, c.relrowsecurity,
      exists (select 1 from pg_attribute t where t.attrelid = c.oid and t.attname = 'tenant_id' and t.attnotnull) as sl,
      exists (select 1 from pg_policies p where p.schemaname = 'public' and p.tablename = c.relname and p.policyname = 'izolace_tenanta' and p.permissive = 'RESTRICTIVE') as pol
    from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' and c.relname not in ('tenanti','clenstvi','uzivatele') loop
    if not (r.relrowsecurity and r.sl and r.pol) then ch := ch || ' [tabulka bez izolace: ' || r.relname || ']'; end if;
  end loop;
  -- cizí klíče mezi tabulkami provozovatelů musí být složené
  for r in select c.conname from pg_constraint c where c.contype = 'f' and c.connamespace = 'public'::regnamespace and cardinality(c.conkey) = 1
    and c.confrelid in (select attrelid from pg_attribute where attname = 'tenant_id') and c.confrelid <> 'public.uzivatele'::regclass loop
    ch := ch || ' [jednoduchý klíč: ' || r.conname || ']';
  end loop;

  select id into oa from objekty where tenant_id = 'nmr' order by id desc limit 1;      -- stávající provozovatel = A
  select id into ja from jednotky where tenant_id = 'nmr' limit 1;
  insert into tenanti (id, nazev) values ('t-klient', 'Vymyšlený klient');
  insert into objekty (id, nazev, model, tenant_id) values ('t-resort', 'Cizí resort', 'najem', 't-klient');
  insert into strediska (kod, nazev, financni, tenant_id) select kod, nazev, financni, 't-klient' from strediska where tenant_id = 'nmr' and kod = 'kuchyne';  -- stejný kód u dvou klientů
  insert into firmy (id, nazev, tenant_id) values ('t-firma', 'Cizí firma', 't-klient');
  insert into jednotky (objekt_id, oznaceni) values ('t-resort', '1') returning id into jb;
  insert into smlouvy (jednotka_id, typ, od, uplata_mesicni) values (jb, 'garance', '2020-01-01', 12345);
  insert into vyuctovani (jednotka_id, mesic, radky, k_vyplate) values (jb, '2020-01-01', '[]', 1) returning id into vb;
  insert into vyuctovani_opravy (jednotka_id, castka, duvod) values (jb, 1, 'x');
  insert into polozky (jednotka_id, mistnost, nazev) values (jb, 'Pokoj', 'Cizí stůl');
  insert into standard_polozky (objekt_id, mistnost, nazev) values ('t-resort', 'Pokoj', 'Cizí standard');
  insert into doklady (firma_id, objekt_id, stredisko, dodavatel, celkem, datum) values ('t-firma', 't-resort', 'kuchyne', 'Cizí dodavatel', 100, current_date) returning id into db;
  insert into ukoly (nazev, tenant_id) values ('Cizí úkol bez resortu', 't-klient') returning id into ub;
  insert into finance (objekt_id, stredisko, mesic, typ, kategorie, castka) values ('t-resort', 'restaurace', date_trunc('month', current_date), 'vynos', 'Cizí tržby', 100);
  -- A = správce nmr, B = správce klienta, V = vlastník u klienta a zároveň recepce v nmr
  insert into auth.users (id, email, aud, role, email_confirmed_at) values (a, 'a@test.invalid', 'authenticated', 'authenticated', now()),
    (b, 'b@test.invalid', 'authenticated', 'authenticated', now()), (v, 'v@test.invalid', 'authenticated', 'authenticated', now());
  insert into clenstvi (tenant_id, uzivatel_id, role) values ('nmr', a, 'spravce'), ('t-klient', b, 'spravce'), ('t-klient', v, 'vlastnik'), ('nmr', v, 'recepce');
  insert into vlastnici_jednotek (uzivatel_id, jednotka_id) values (v, jb);
  insert into provozni_objekty (uzivatel_id, objekt_id) values (v, oa);

  perform set_config('role', 'authenticated', true);

  -- 1) ani jeden správce nevidí v žádné tabulce cizí řádek
  for r in select u.kdo, u.t, c.relname from (values (a, 'nmr'), (b, 't-klient')) u(kdo, t), pg_class c
    where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' and c.relname not in ('tenanti','uzivatele') loop
    perform set_config('request.jwt.claims', json_build_object('sub', r.kdo, 'role', 'authenticated')::text, true);
    execute format('select count(*) from public.%I where tenant_id <> %L', r.relname, r.t) into n; kontrol := kontrol + 1;
    if n > 0 then ch := ch || format(' [%s vidí %s cizích řádků v %s]', r.t, n, r.relname); end if;
  end loop;

  -- 2) A (správce nmr) útočí na klienta
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  if (select count(*) from jednotky) = 0 or (select count(*) from doklady) = 0 then ch := ch || ' [A nevidí vlastní data]'; end if;
  if (select count(*) from tenanti) <> 1 then ch := ch || ' [A vidí cizí provozovatele]'; end if;
  if exists (select 1 from uzivatele where id = b) then ch := ch || ' [A vidí cizího uživatele]'; end if;
  if exists (select 1 from jednotky_citlive() where id = jb) then ch := ch || ' [úplata cizího bytu]'; end if;
  if je_tym('t-resort') or muze_spravovat('t-resort') or vidi_jednotku(jb) or vidi_doklad(db) or vidi_ukol(ub) or objekt_jednotky(jb) is not null
     or cesta_v_tenantu('d/' || db || '/x.pdf') or cesta_v_tenantu('j/' || jb || '/x.jpg') or cesta_v_tenantu('s/t-resort/x.jpg') then ch := ch || ' [pomocná funkce pouští cizí data]'; end if;
  foreach x in array array[
    format('insert into zavady (objekt_id, popis) values (''t-resort'', ''x'')'),
    format('insert into finance (objekt_id, stredisko, mesic, typ, kategorie, castka) values (''t-resort'', ''restaurace'', ''2026-01-01'', ''vynos'', ''x'', 1)'),
    format('insert into uklidy (objekt_id, jednotka_id, datum, typ) values (%L, %L, current_date, ''odjezd'')', oa, jb),
    format('insert into systemy (nazev, tenant_id) values (''x'', ''t-klient'')'),
    format('insert into objekty (id, nazev, model, tenant_id) values (''t-x'', ''x'', ''najem'', ''t-klient'')'),
    format('insert into clenstvi values (''t-klient'', %L, ''spravce'')', a),
    format('update uzivatele set tenant_id = ''t-klient'' where id = %L', a),
    format('update jednotky set objekt_id = ''t-resort'' where id = %L', ja),
    format('select prepnout_tenant(''t-klient'')'),
    format('select uzivatel_nastavit(%L, ''vlastnik'')', b),
    format('select uzivatel_odebrat(%L, true)', b),
    format('select kopirovat_sablony(''t-resort'', %L)', oa),
    format('select zalozit_jednotku(''t-resort'', ''9'', ''x'', current_date)'),
    format('select uzavrit_mesic(''t-resort'', current_date)'),
    format('insert into smlouvy (jednotka_id, typ, od, uplata_mesicni) values (%L, ''garance'', ''2019-01-01'', 1)', jb),
    format('insert into vyuctovani_opravy (jednotka_id, castka, duvod) values (%L, 1, ''x'')', jb),
    format('select spocitat_pobyt(%L, current_date, current_date + 2, ''t-resort'', null)', jb)
  ] loop
    kontrol := kontrol + 1;
    begin execute x; ch := ch || ' [prošlo: ' || left(x, 60) || ']'; exception when others then
      -- útok má zastavit ochrana, ne překlep v testu
      if sqlstate in ('42703','42P01','42883','42601','23514','23502') then ch := ch || ' [test selhal jinak: ' || sqlerrm || ']'; end if; end;
  end loop;
  execute format('update jednotky set vlastnik_jmeno = ''x'' where id = %L', jb); get diagnostics n = row_count; if n > 0 then ch := ch || ' [A změnil cizí byt]'; end if;
  if vyuctovani_vyplaceno(array[vb], current_date) > 0 or exists (select 1 from vyuctovani_prehled('2020-01-01') where jednotka_id = jb) or exists (select 1 from uplaty_mesicne('2020-01-01', '2020-01-01') where objekt_id = 't-resort') then ch := ch || ' [cizí vyúčtování]'; end if;
  execute format('delete from doklady where id = %L', db); get diagnostics n = row_count; if n > 0 then ch := ch || ' [A smazal cizí doklad]'; end if;

  -- 3) běžná práce A funguje a tenant se doplní sám
  insert into ukoly (nazev, zadal) values ('Můj úkol', a) returning tenant_id into x; if x <> 'nmr' then ch := ch || ' [špatný tenant u úkolu]'; end if;
  insert into pravidelne_polozky (objekt_id, druh, nazev, stredisko, castka, od) values (oa, 'naklad', 'x', 'kuchyne', 1, '2026-01-01');
  if not exists (select 1 from tenant_lide() where id = v and role = 'recepce') or exists (select 1 from tenant_lide() where id = b) then ch := ch || ' [seznam lidí]'; end if;

  -- 4) V patří k oběma: nejdřív vlastník u klienta, po přepnutí recepce v nmr
  perform set_config('request.jwt.claims', json_build_object('sub', v, 'role', 'authenticated')::text, true);
  if moje_role() <> 'vlastnik' or not je_vlastnik(jb) or je_tym(oa) then ch := ch || ' [V jako vlastník]'; end if;
  perform prepnout_tenant('nmr');
  if moje_role() <> 'recepce' or je_vlastnik(jb) or not je_tym(oa) or exists (select 1 from finance) then ch := ch || ' [V po přepnutí]'; end if;

  -- 5) odebrání: A odebere V jen ve své firmě, u klienta byt zůstane
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  perform uzivatel_odebrat(v, true);
  perform set_config('request.jwt.claims', json_build_object('sub', v, 'role', 'authenticated')::text, true);
  if muj_tenant() is distinct from 't-klient' or not je_vlastnik(jb) or je_tym(oa) then ch := ch || ' [V po odebrání]'; end if;

  raise exception '%', case when ch = '' then 'TEST OK, ' || kontrol || ' kontrol, všechno vráceno zpět' else 'CHYBY:' || ch end;
end $$;
