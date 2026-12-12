set portal.tenant = 'nmr';   -- provozovatel, kterému data patří (migrace 014)
-- Rapotín č.p. 267 – jednotky dle změny prohlášení vlastníka (2026), bez osobních údajů vlastníků.
-- Jména vlastníků a garantované úplaty se doplňují zvlášť (soukromý soubor, NE do gitu) nebo v portálu (Jednotky a lidé).
-- Kategorie, dispozice a podlaží jsou převzaté z prodejního webu mori-reality.cz/cervenydvur – ZKONTROLOVAT
-- (u některých jednotek se plochy na webu a v prohlášení liší). Vynechány: 267/15 wellness, 267/41 sklep.
-- V provozu od = datum souhlasu s užíváním; 267/8 (vlastní bydlení) není v pronájmu.

update public.objekty set noci_hlavni = 5, noci_mimo = 5, noci_celkem = null, uklid_cena = 600 where id = 'rapotin';
update public.objekty set noci_celkem = 14, uklid_cena = 600 where id in ('vila','kouty');

insert into public.kategorie (objekt_id, nazev, uroven, cena_noc) values
 ('rapotin','Modern Studio',1,1900), ('rapotin','Komfort',1,1900), ('rapotin','Suite',2,2400), ('rapotin','Modern Suite',2,2600),
 ('rapotin','Modern Residence',3,2800), ('rapotin','Premium Suite',3,3200), ('rapotin','Rodinný Superior',4,3600),
 ('vila','Apartmán',2,2400), ('vila','Podkrovní apartmán',2,2400),
 ('kouty','Malý pokoj',1,1900), ('kouty','Apartmán 1+kk',2,2400), ('kouty','Apartmán s terasou',2,2800), ('kouty','Apartmán 2+kk',3,3200), ('kouty','Mezonet / loft',4,3600)
on conflict (objekt_id, nazev) do nothing;

do $$
declare jid uuid;
begin

  jid := public.zalozit_jednotku('rapotin', '267/1', null, '2026-05-01'::date);
  update public.jednotky set plocha = 41.47, stav_jednotky = 'dokoncena', kategorie = 'Komfort', dispozice = '1kk', podlazi = '1NP A' where id = jid;
  jid := public.zalozit_jednotku('rapotin', '267/2', null, '2026-09-01'::date);
  update public.jednotky set plocha = 29.41, stav_jednotky = 'dokoncena', kategorie = 'Komfort', dispozice = '1kk', podlazi = '1NP A' where id = jid;
  jid := public.zalozit_jednotku('rapotin', '267/3', null, '2026-09-01'::date);
  update public.jednotky set plocha = 38.32, stav_jednotky = 'dokoncena', kategorie = 'Komfort', dispozice = '1kk', podlazi = '1NP A' where id = jid;
  jid := public.zalozit_jednotku('rapotin', '267/4', null, '2026-05-01'::date);
  update public.jednotky set plocha = 58.04, stav_jednotky = 'dokoncena', kategorie = 'Suite', dispozice = '2kk', podlazi = '1NP A' where id = jid;
  jid := public.zalozit_jednotku('rapotin', '267/5', null, null::date);
  update public.jednotky set plocha = 40.38, stav_jednotky = 'rozestavena', kategorie = 'Suite', dispozice = '2kk', podlazi = '2NP A' where id = jid;
  jid := public.zalozit_jednotku('rapotin', '267/6', null, null::date);
  update public.jednotky set plocha = 32.55, stav_jednotky = 'rozestavena', kategorie = 'Komfort', dispozice = '1kk', podlazi = '2NP A' where id = jid;
  jid := public.zalozit_jednotku('rapotin', '267/7', null, null::date);
  update public.jednotky set plocha = 28.23, stav_jednotky = 'rozestavena', kategorie = 'Suite', dispozice = '1kk', podlazi = '2NP A' where id = jid;
  jid := public.zalozit_jednotku('rapotin', '267/8', null, null::date);
  update public.jednotky set plocha = 118.64, stav_jednotky = 'dokoncena', kategorie = 'Rodinný Superior', dispozice = '4kk', podlazi = '2NP A' where id = jid;
  jid := public.zalozit_jednotku('rapotin', '267/9', null, null::date);
  update public.jednotky set plocha = 32.33, stav_jednotky = 'rozestavena', kategorie = 'Komfort', dispozice = '1kk', podlazi = '3NP A' where id = jid;
  jid := public.zalozit_jednotku('rapotin', '267/10', null, null::date);
  update public.jednotky set plocha = 38.62, stav_jednotky = 'rozestavena', kategorie = 'Suite', dispozice = '2kk', podlazi = '3NP A' where id = jid;
  jid := public.zalozit_jednotku('rapotin', '267/11', null, null::date);
  update public.jednotky set plocha = 50.63, stav_jednotky = 'rozestavena', kategorie = 'Suite', dispozice = '2kk', podlazi = '3NP A' where id = jid;
  jid := public.zalozit_jednotku('rapotin', '267/12', null, null::date);
  update public.jednotky set plocha = 26.87, stav_jednotky = 'rozestavena', kategorie = 'Komfort', dispozice = '1kk', podlazi = '3NP A' where id = jid;
  jid := public.zalozit_jednotku('rapotin', '267/13', null, null::date);
  update public.jednotky set plocha = 52.27, stav_jednotky = 'rozestavena', kategorie = 'Suite', dispozice = '2kk', podlazi = '3NP A' where id = jid;
  jid := public.zalozit_jednotku('rapotin', '267/14', null, null::date);
  update public.jednotky set plocha = 35.08, stav_jednotky = 'rozestavena', kategorie = 'Komfort', dispozice = '1kk', podlazi = '3NP B' where id = jid;
  jid := public.zalozit_jednotku('rapotin', '267/16', null, '2026-05-01'::date);
  update public.jednotky set plocha = 85.63, stav_jednotky = 'dokoncena', kategorie = 'Rodinný Superior', dispozice = '3kk', podlazi = '1NP B' where id = jid;
  jid := public.zalozit_jednotku('rapotin', '267/17', null, '2026-09-01'::date);
  update public.jednotky set plocha = 39.51, stav_jednotky = 'dokoncena', kategorie = 'Suite', dispozice = '2kk', podlazi = '2NP B' where id = jid;
  jid := public.zalozit_jednotku('rapotin', '267/18', null, '2026-09-01'::date);
  update public.jednotky set plocha = 27.27, stav_jednotky = 'dokoncena', kategorie = 'Komfort', dispozice = '1kk', podlazi = '2NP B' where id = jid;
  jid := public.zalozit_jednotku('rapotin', '267/19', null, '2026-09-01'::date);
  update public.jednotky set plocha = 36.94, stav_jednotky = 'dokoncena', kategorie = 'Komfort', dispozice = '1kk', podlazi = '2NP B' where id = jid;
  jid := public.zalozit_jednotku('rapotin', '267/20', null, '2026-09-01'::date);
  update public.jednotky set plocha = 33.64, stav_jednotky = 'dokoncena', kategorie = 'Komfort', dispozice = '1kk', podlazi = '2NP B' where id = jid;
  jid := public.zalozit_jednotku('rapotin', '267/21', null, null::date);
  update public.jednotky set plocha = 68.27, stav_jednotky = 'rozestavena', kategorie = 'Premium Suite', dispozice = '3kk', podlazi = '3NP B' where id = jid;
  jid := public.zalozit_jednotku('rapotin', '267/22', null, null::date);
  update public.jednotky set plocha = 53.60, stav_jednotky = 'rozestavena', kategorie = 'Suite', dispozice = '2kk', podlazi = '3NP B' where id = jid;
  jid := public.zalozit_jednotku('rapotin', '267/23', null, null::date);
  update public.jednotky set plocha = 46.22, stav_jednotky = 'rozestavena', kategorie = 'Suite', dispozice = '2kk', podlazi = '3NP B' where id = jid;
  jid := public.zalozit_jednotku('rapotin', '267/24', null, null::date);
  update public.jednotky set plocha = 32.32, stav_jednotky = 'rozestavena', kategorie = 'Suite', dispozice = '2kk', podlazi = '3NP B' where id = jid;
  jid := public.zalozit_jednotku('rapotin', '267/25', null, '2023-08-01'::date);
  update public.jednotky set plocha = 116.44, stav_jednotky = 'dokoncena', kategorie = 'Rodinný Superior', dispozice = '4kk', podlazi = '1NP' where id = jid;
  jid := public.zalozit_jednotku('rapotin', '267/26', null, null::date);
  update public.jednotky set plocha = 32.62, stav_jednotky = 'rozestavena', kategorie = 'Modern Studio', dispozice = '1kk', podlazi = '2NP C' where id = jid;
  jid := public.zalozit_jednotku('rapotin', '267/27', null, null::date);
  update public.jednotky set plocha = 39.26, stav_jednotky = 'rozestavena', kategorie = 'Modern Studio', dispozice = '1kk', podlazi = '2NP C' where id = jid;
  jid := public.zalozit_jednotku('rapotin', '267/28', null, null::date);
  update public.jednotky set plocha = 33.48, stav_jednotky = 'rozestavena', kategorie = 'Modern Studio', dispozice = '1kk', podlazi = '2NP C' where id = jid;
  jid := public.zalozit_jednotku('rapotin', '267/29', null, null::date);
  update public.jednotky set plocha = 23.87, stav_jednotky = 'rozestavena', kategorie = 'Modern Studio', dispozice = '1kk', podlazi = '2NP C' where id = jid;
  jid := public.zalozit_jednotku('rapotin', '267/30', null, null::date);
  update public.jednotky set plocha = 59.24, stav_jednotky = 'rozestavena', kategorie = 'Modern Suite', dispozice = '2kk', podlazi = '2NP C' where id = jid;
  jid := public.zalozit_jednotku('rapotin', '267/31', null, null::date);
  update public.jednotky set plocha = 42.08, stav_jednotky = 'rozestavena', kategorie = 'Modern Suite', dispozice = '2kk', podlazi = '2NP C' where id = jid;
  jid := public.zalozit_jednotku('rapotin', '267/32', null, null::date);
  update public.jednotky set plocha = 45.94, stav_jednotky = 'rozestavena', kategorie = 'Modern Suite', dispozice = '2kk', podlazi = '2NP C' where id = jid;
  jid := public.zalozit_jednotku('rapotin', '267/33', null, null::date);
  update public.jednotky set plocha = 46.56, stav_jednotky = 'rozestavena', kategorie = 'Modern Suite', dispozice = '2kk', podlazi = '2NP C' where id = jid;
  jid := public.zalozit_jednotku('rapotin', '267/34', null, null::date);
  update public.jednotky set plocha = 47.35, stav_jednotky = 'rozestavena', kategorie = 'Modern Residence', dispozice = '2kk', podlazi = '2NP C' where id = jid;
  jid := public.zalozit_jednotku('rapotin', '267/35', null, null::date);
  update public.jednotky set plocha = 59.28, stav_jednotky = 'rozestavena', kategorie = 'Suite', dispozice = '3kk', podlazi = '2NP C' where id = jid;
  jid := public.zalozit_jednotku('rapotin', '267/36', null, null::date);
  update public.jednotky set plocha = 66.05, stav_jednotky = 'rozestavena', kategorie = 'Suite', dispozice = '2kk', podlazi = '2NP C' where id = jid;
  jid := public.zalozit_jednotku('rapotin', '267/37', null, null::date);
  update public.jednotky set plocha = 50.98, stav_jednotky = 'rozestavena', kategorie = 'Komfort', dispozice = '2kk', podlazi = '2NP C' where id = jid;
  jid := public.zalozit_jednotku('rapotin', '267/38', null, '2024-04-01'::date);
  update public.jednotky set plocha = 144.10, stav_jednotky = 'dokoncena', kategorie = 'Rodinný Superior', dispozice = '3kk', podlazi = '1NP' where id = jid;
  jid := public.zalozit_jednotku('rapotin', '267/39', null, '2023-08-01'::date);
  update public.jednotky set plocha = 85.42, stav_jednotky = 'dokoncena', kategorie = 'Rodinný Superior', dispozice = '3kk', podlazi = '1NP' where id = jid;
  jid := public.zalozit_jednotku('rapotin', '267/40', null, '2026-05-01'::date);
  update public.jednotky set plocha = 50.54, stav_jednotky = 'dokoncena', kategorie = 'Suite', dispozice = '2kk', podlazi = '1NP' where id = jid;
end $$;
