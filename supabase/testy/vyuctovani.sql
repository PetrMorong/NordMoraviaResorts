-- Test výpočtu vyúčtování. Spustit v Supabase → SQL Editor po změně smluv nebo výpočtu. Vymyšlená data, VŽDY skončí chybou „TEST OK/CHYBY“ a vše vrátí zpět.
-- Čísla jsou spočítaná ručně pro 10–12/2026, proto pouštět až od prosince 2026.
do $$
declare s uuid := gen_random_uuid(); v uuid := gen_random_uuid(); r uuid := gen_random_uuid(); b uuid; s1 uuid; s2 uuid; e1 uuid; ch text := ''; n int; x text; j jsonb; p record;
begin
  insert into auth.users (id, email, aud, role, email_confirmed_at) values (s, 's@test.invalid', 'authenticated', 'authenticated', now()), (v, 'v@test.invalid', 'authenticated', 'authenticated', now()), (r, 'r@test.invalid', 'authenticated', 'authenticated', now());
  insert into clenstvi (tenant_id, uzivatel_id, role) values ('nmr', s, 'spravce'), ('nmr', v, 'vlastnik'), ('nmr', r, 'recepce');
  insert into provozni_objekty (uzivatel_id, objekt_id) values (r, 'rapotin');
  insert into jednotky (objekt_id, oznaceni, vlastnik_jmeno, v_provozu_od) values ('rapotin', 'TEST', 'Jan Vymyšlený', '2026-10-17') returning id into b;
  insert into vlastnici_jednotek (uzivatel_id, jednotka_id) values (v, b);
  insert into udalosti (jednotka_id, datum, typ, nazev, mistnost, ks, cena, stav) values (b, '2026-11-05', 'vymena', 'Konvice', 'Kuchyň', 1, 690, 'k_zapocteni') returning id into e1;
  insert into udalosti (jednotka_id, datum, typ, nazev, mistnost, ks, cena, stav) values (b, '2026-12-01', 'doplneni', 'Sklenice', 'Kuchyň', 2, 79, 'souhlas'), (b, '2026-11-06', 'doplneni', 'Jen návrh', 'Kuchyň', 1, 9999, 'navrh');
  insert into pobyty (jednotka_id, cil_objekt_id, od, "do", hoste, stav, noci_hlavni, noci_mimo, noci_nad_limit, priplatek, uklid, snizeni) values
    (b, 'rapotin', '2026-11-01', '2026-11-04', 2, 'potvrzeno', 0, 3, 2, 0, 600, 1000), (b, 'rapotin', '2026-11-08', '2026-11-09', 2, 'pozadavek', 0, 1, 0, 0, 600, 0);

  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', s, 'role', 'authenticated')::text, true);
  insert into smlouvy (jednotka_id, typ, od, "do", uplata_mesicni) values (b, 'garance', '2026-10-17', '2026-11-10', 10000) returning id into s1;
  insert into smlouvy (jednotka_id, typ, od, uplata_mesicni, noci_celkem) values (b, 'garance', '2026-11-11', 12001, 7) returning id into s2;
  insert into smlouvy_akce (smlouva_id, nazev, druh, castka, od, "do") values (s2, 'Rekonstrukce', 'uplata', 0, '2026-11-21', '2026-11-30'), (s2, 'Sleva', 'mesicne', -600, '2026-11-11', null), (s2, 'Bonus', 'jednorazove', 500, '2026-11-15', null);

  -- říjen: 15 z 31 dnů × 10 000 = 4 839
  select * into p from vyuctovani_prehled('2026-10-01') where jednotka_id = b; if p.k_vyplate is distinct from 4839 then ch := ch || ' [říjen ' || coalesce(p.k_vyplate::text, 'null') || ']'; end if;
  -- listopad: 10/30 × 10 000 + 10/30 × 12 001 + 10/30 × 0 = 7 334; sleva 20/30 × −600 = −400; +500; konvice −690; úklid −600; noci navíc −1 000 = 5 144
  select * into p from vyuctovani_prehled('2026-11-01') where jednotka_id = b; if p.k_vyplate is distinct from 5144 then ch := ch || ' [listopad ' || coalesce(p.k_vyplate::text, 'null') || ' ' || p.radky::text || ']'; end if;
  if (select castka from uplaty_mesicne('2026-11-01', '2026-11-01') where objekt_id = 'rapotin') <> 7434 then ch := ch || ' [úplaty do výsledovky]'; end if;

  perform uzavrit_mesic('rapotin', '2026-10-01');
  j := uzavrit_mesic('rapotin', '2026-12-01'); if not exists (select 1 from jsonb_array_elements(j -> 'preskoceno') q where q ->> 'byt' = 'TEST' and q ->> 'proc' = 'nejdřív uzavřete 11/2026') then ch := ch || ' [prosinec šel uzavřít před listopadem]'; end if;
  perform uzavrit_mesic('rapotin', '2026-11-01'); perform uzavrit_mesic('rapotin', '2026-11-01');   -- podruhé nesmí nic změnit
  select count(*), max(k_vyplate) into n, x from vyuctovani where jednotka_id = b and mesic = '2026-11-01'; if n <> 1 or x::int <> 5144 then ch := ch || ' [uzavření listopadu]'; end if;
  if (select stav || mesic from udalosti where id = e1) <> 'zapocteno11/2026' or (select count(*) from pobyty where jednotka_id = b and vyuctovano = '11/2026') <> 1 then ch := ch || ' [označení stržených]'; end if;

  -- pozdější změna smlouvy uzavřený měsíc nezmění
  update smlouvy set uplata_mesicni = 99999 where id = s1;
  select * into p from vyuctovani_prehled('2026-11-01') where jednotka_id = b; if p.k_vyplate <> 5144 then ch := ch || ' [uzavřený měsíc se přepočítal]'; end if;
  if vyuctovani_vyplaceno(array[p.vyuctovani_id], '2026-12-10') <> 1 then ch := ch || ' [označení výplaty]'; end if;

  -- oprava −20 000: prosinec 12 001 − 600 − 158 − 20 000 = −8 757, do ledna se převede nedoplatek
  insert into vyuctovani_opravy (jednotka_id, castka, duvod) values (b, -20000, 'zkouška');
  perform uzavrit_mesic('rapotin', '2026-12-01');
  if (select k_vyplate from vyuctovani where jednotka_id = b and mesic = '2026-12-01') is distinct from -8757 then ch := ch || ' [prosinec ' || coalesce((select k_vyplate::text from vyuctovani where jednotka_id = b and mesic = '2026-12-01'), 'null') || ']'; end if;
  select * into p from vyuctovani_prehled('2027-01-01') where jednotka_id = b; if p.k_vyplate is distinct from 12001 - 600 - 8757 then ch := ch || ' [leden ' || p.k_vyplate || ']'; end if;

  foreach x in array array[
    'update vyuctovani set k_vyplate = 1 where jednotka_id = %1$L', 'delete from vyuctovani where jednotka_id = %1$L', 'insert into vyuctovani (jednotka_id, mesic, radky, k_vyplate) values (%1$L, ''2026-09-01'', ''[]'', 1)',
    'update udalosti set cena = 1 where id = %2$L', 'delete from udalosti where id = %2$L', 'update udalosti set stav = ''zapocteno'' where jednotka_id = %1$L and stav = ''navrh''',
    'update pobyty set snizeni = 0 where jednotka_id = %1$L', 'update pobyty set stav = ''zruseno'' where jednotka_id = %1$L and vyuctovano is not null',
    'select uzavrit_mesic(''rapotin'', (current_date + interval ''2 month'')::date)', 'insert into smlouvy (jednotka_id, typ, od, uplata_mesicni) values (%1$L, ''garance'', ''2026-11-01'', 1)',
    'select vyuctovani_radky(%1$L, ''2026-11-01'')', 'select noci_narok(%1$L, ''2026-11-01'')'] loop
    begin execute format(x, b, e1); ch := ch || ' [prošlo: ' || left(x, 70) || ']';
    exception when insufficient_privilege or raise_exception or exclusion_violation then null; end;
  end loop;

  delete from vyuctovani_opravy where jednotka_id = b; get diagnostics n = row_count; if n > 0 then ch := ch || ' [smazaná započtená oprava]'; end if;

  -- vlastník vidí svá vyúčtování, ne smlouvu s interní poznámkou; recepce nevidí nic
  perform set_config('request.jwt.claims', json_build_object('sub', v, 'role', 'authenticated')::text, true);
  if (select count(*) from vyuctovani) <> 3 or exists (select 1 from smlouvy) or exists (select 1 from vyuctovani_prehled('2026-11-01')) then ch := ch || ' [pohled vlastníka]'; end if;
  if (select noci_celkem from jednotky_citlive() where id = b) is distinct from 7 then ch := ch || ' [noci podle smlouvy]'; end if;
  begin perform uzavrit_mesic('rapotin', '2026-11-01'); ch := ch || ' [vlastník uzavřel měsíc]'; exception when raise_exception then null; end;
  perform set_config('request.jwt.claims', json_build_object('sub', r, 'role', 'authenticated')::text, true);
  if exists (select 1 from vyuctovani) or exists (select 1 from smlouvy) or exists (select 1 from uplaty_mesicne('2026-11-01', '2026-11-01')) or exists (select 1 from jednotky_citlive() where uplata_mesicni is not null) then ch := ch || ' [recepce vidí úplaty]'; end if;

  -- po prodeji: nové jméno vlastníka = stará vyúčtování nevidí; 9 nocí při nároku 7 = 2 navíc × 12 001 × 12 / 365 = 789
  perform set_config('role', 'postgres', true);
  update jednotky set vlastnik_jmeno = 'Nový Majitel' where id = b;
  select * into p from spocitat_pobyt(b, '2027-05-10', '2027-05-19', 'rapotin', null); if p.noci_nad_limit <> 2 or p.snizeni <> 789 then ch := ch || format(' [noci nad limit %s, snížení %s]', p.noci_nad_limit, p.snizeni); end if;
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', v, 'role', 'authenticated')::text, true);
  if exists (select 1 from vyuctovani) then ch := ch || ' [nový vlastník vidí cizí výplaty]'; end if;

  raise exception '%', case when ch = '' then 'TEST OK, výpočty sedí, všechno vráceno zpět' else 'CHYBY:' || ch end;
end $$;
