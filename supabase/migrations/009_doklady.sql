-- =====================================================================================
-- 009 – Doklady a náklady (náhrada „Platební tabulky“), příprava na ABRA Flexi
--   firmy       číselník firem (povinné u dokladu)
--   strediska   PEVNÝ číselník středisek s aliasy pro import a vazbou na středisko ve Financích
--   doklady     přijaté doklady: částky, DPH, splatnost, platba (QR), stav, vazba na apartmán
-- Stav: ke_kontrole → zkontrolovano (asistentka) → schvaleno (správce) → zaplaceno → odeslano (do Flexi)
-- Role: zaměstnanci nahrávají (svoje vidí), provozní vidí doklady svých objektů, asistentka kontroluje
--       a zapisuje platby, správce schvaluje, účetní jen čte. Středisko „mzdy“ je důvěrné.
-- =====================================================================================

-- nové role: asistentka (kontrola dokladů, platby), ucetni (jen čtení dokladů)
alter table public.uzivatele drop constraint if exists uzivatele_role_check;
alter table public.uzivatele add constraint uzivatele_role_check
  check (role in ('vlastnik','recepce','uklid','udrzba','restaurace','provozni','asistentka','ucetni','spravce'));

create or replace function public.vidi_doklady_vse() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(moje_role() in ('spravce','asistentka','ucetni'), false);
$$;

-- ---------- Číselníky ----------
create table public.firmy (
  id          text primary key,
  nazev       text not null,
  ico         text,
  dic         text,
  platce_dph  boolean not null default true,
  flexi_firma text,                       -- identifikátor firmy v ABRA Flexi (…/c/<firma>/)
  aktivni     boolean not null default true
);
insert into public.firmy (id, nazev, ico, dic, platce_dph) values
  ('mori-reality',   'Mori Reality s.r.o.',            '14426021', 'CZ14426021', true),
  ('mori-holding',   'Mori Holding s.r.o.',            '24092002', null,         false),
  ('mori-investing', 'Mori Investing s.r.o.',          null,       null,         true),
  ('rv267',          'Rapotín Výzkumníků 267 s.r.o.',  '24407682', null,         true),
  ('petr-osvc',      'Petr Morong (OSVČ)',             '04327543', null,         true)
on conflict (id) do nothing;

create table public.strediska (
  kod         text primary key,
  nazev       text not null,
  poradi      integer not null default 0,
  financni    text not null default 'spolecne' check (financni in ('ubytovani','restaurace','wellness','akce','spolecne')),
  bez_dph     boolean not null default false,   -- mzdy, nájmy: náklad = celá částka
  duverne     boolean not null default false,   -- vidí jen správce, asistentka, účetní (a kdo doklad vložil)
  aliasy      text[] not null default '{}',     -- texty z platební tabulky (malými písmeny)
  aktivni     boolean not null default true
);
insert into public.strediska (kod, nazev, poradi, financni, bez_dph, duverne, aliasy) values
  ('kuchyne',          'Kuchyň',                 10, 'restaurace', false, false, '{kuchyň,kuchyne,kuchyň provoz,suroviny,potraviny}'),
  ('bar',              'Bar',                    20, 'restaurace', false, false, '{bar,zboží,zbozi,zboží bar,piva,nápoje}'),
  ('kavarna',          'Kavárna (do 11/2026)',   25, 'restaurace', false, false, '{kavárna,kavarna}'),
  ('provoz',           'Provoz',                 30, 'spolecne',   false, false, '{provoz,provozo,hotel,poplatky,doména,energie}'),
  ('ubytovani',        'Ubytování',              40, 'ubytovani',  false, false, '{ubytování,ubytovani}'),
  ('uklid',            'Úklid a prádlo',         50, 'ubytovani',  false, false, '{úklid,uklid,úklidové prostředky,prádlo,prádelna}'),
  ('udrzba',           'Údržba',                 60, 'spolecne',   false, false, '{údržba,udrzba,údržba provoz,deratizace,oprava}'),
  ('reklama',          'Reklama a marketing',    70, 'spolecne',   false, false, '{reklama,marketing}'),
  ('akce',             'Akce',                   80, 'akce',       false, false, '{akce}'),
  ('svatba',           'Svatby',                 85, 'akce',       false, false, '{svatba,svatby}'),
  ('wellness',         'Wellness a masáže',      90, 'wellness',   false, false, '{wellness,masáže,masaze}'),
  ('vybaveni_hotelu',  'Vybavení hotelu',       100, 'ubytovani',  false, false, '{vybavení hotelu,vybavení hotel,vybaveni hotelu,vybaveni hotel,vybavení,vybavení koutek,vybavení masérna,vybaveni masérna,vybavení wellness}'),
  ('vybaveni_kuchyne', 'Vybavení kuchyně a baru',110, 'restaurace', false, false, '{vybavení kuchyň,vybavení kuchyně,vybaveni kuchyne,vybavení kavárny,vybavení baru}'),
  ('najem',            'Nájmy',                 120, 'spolecne',   true,  false, '{nájem,nájmy,najem}'),
  ('sluzby',           'Služby (účetní, školení, poradci)', 130, 'spolecne', false, false, '{účetní,ucetni,školení,poradce}'),
  ('mzdy',             'Mzdy a odměny',         140, 'spolecne',   true,  true,  '{mzdy,mzda,dpp,odměny}')
on conflict (kod) do nothing;

alter table public.firmy enable row level security;
alter table public.strediska enable row level security;
create policy firmy_cist on public.firmy for select to authenticated using (je_zamestnanec());
create policy firmy_menit on public.firmy for all to authenticated using (je_spravce()) with check (je_spravce());
create policy strediska_cist on public.strediska for select to authenticated using (je_zamestnanec());
create policy strediska_menit on public.strediska for all to authenticated using (je_spravce()) with check (je_spravce());

-- ---------- Doklady ----------
create table public.doklady (
  id                uuid primary key default gen_random_uuid(),
  firma_id          text not null references public.firmy(id),
  objekt_id         text not null references public.objekty(id),
  stredisko         text not null references public.strediska(kod),
  jednotka_id       uuid references public.jednotky(id) on delete set null,   -- vybavení apartmánu → účtovat vlastníkovi
  apartman          text,                                                     -- označení, jak bylo v tabulce (např. „ap 39“)
  datum             date not null,                     -- datum vystavení / nákupu
  duzp              date,                              -- datum zdanitelného plnění
  datum_splatnosti  date,
  dodavatel         text not null,
  dodavatel_ico     text,
  cislo_dokladu     text,
  zaklad            numeric(12,2),
  dph               numeric(12,2),
  celkem            numeric(12,2) not null,            -- záporné = dobropis
  sazba_dph         numeric(4,1),                      -- 21 / 12 / 0; u více sazeb null a rozpis v poznámce
  mena              text not null default 'CZK',
  platil            text not null default 'firma' check (platil in ('firma','karta','hotove','personal')),
  platil_jmeno      text,                              -- kdo z personálu zaplatil (náhrada výdajů)
  nahrada_vyplacena date,
  cislo_uctu        text,
  kod_banky         text,
  vs                text,
  ss                text,
  stav              text not null default 'ke_kontrole' check (stav in ('ke_kontrole','zkontrolovano','schvaleno','zaplaceno','odeslano','zamitnuto')),
  zaplaceno_dne     date,
  naskenovano       boolean not null default false,
  pdf_odkaz         text,                              -- Google Disk (Objekt / Rok / Měsíc)
  poznamka          text,
  upozorneni        text,                              -- automatická kontrola (duplicita, chybí údaje…)
  zdroj             text not null default 'portal' check (zdroj in ('portal','import','email','digitoo')),
  zdroj_list        text,                              -- u importu: list platební tabulky
  import_klic       text unique,                       -- u importu: „list#řádek“ (opakovaný import nic nezdvojí)
  flexi_id          text,
  flexi_odeslano    timestamptz,
  vlozil            uuid default auth.uid() references public.uzivatele(id) on delete set null,
  zkontroloval      uuid references public.uzivatele(id) on delete set null,
  schvalil          uuid references public.uzivatele(id) on delete set null,
  vytvoreno         timestamptz not null default now(),
  zmeneno           timestamptz not null default now()
);
create index doklady_datum on public.doklady (datum);
create index doklady_stav on public.doklady (stav) where stav not in ('zaplaceno','odeslano','zamitnuto');
create index doklady_vs on public.doklady (vs) where vs is not null;

create table public.doklady_prilohy (
  id          uuid primary key default gen_random_uuid(),
  doklad_id   uuid not null references public.doklady(id) on delete cascade,
  cesta       text not null,                           -- vybaveni/d/<doklad>/… (do archivace na Disk)
  nazev       text,
  vytvoreno   timestamptz not null default now()
);

create table public.doklady_historie (
  id          bigint generated always as identity primary key,
  doklad_id   uuid not null references public.doklady(id) on delete cascade,
  kdo         uuid,
  kdo_jmeno   text,
  co          text not null,
  kdy         timestamptz not null default now()
);

-- ---------- Viditelnost ----------
create or replace function public.vidi_doklad(p_doklad uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from doklady d join strediska s on s.kod = d.stredisko where d.id = p_doklad and (
    vidi_doklady_vse() or d.vlozil = auth.uid() or (not s.duverne and muze_spravovat(d.objekt_id))));
$$;

alter table public.doklady enable row level security;
alter table public.doklady_prilohy enable row level security;
alter table public.doklady_historie enable row level security;

create policy doklady_cist on public.doklady for select to authenticated using (
  vidi_doklady_vse() or vlozil = auth.uid()
  or (muze_spravovat(objekt_id) and not exists (select 1 from strediska s where s.kod = stredisko and s.duverne)));
create policy doklady_vlozit on public.doklady for insert to authenticated with check (
  moje_role() <> 'ucetni' and vlozil = auth.uid() and (je_spravce() or moje_role() = 'asistentka' or je_tym(objekt_id)));
create policy doklady_upravit on public.doklady for update to authenticated using (
  moje_role() in ('spravce','asistentka') or (vlozil = auth.uid() and stav = 'ke_kontrole')
  or (muze_spravovat(objekt_id) and stav in ('ke_kontrole','zkontrolovano')));
create policy doklady_smazat on public.doklady for delete to authenticated using (
  je_spravce() or (vlozil = auth.uid() and stav = 'ke_kontrole'));

create policy dp_cist on public.doklady_prilohy for select to authenticated using (vidi_doklad(doklad_id));
create policy dp_psat on public.doklady_prilohy for insert to authenticated with check (vidi_doklad(doklad_id) and moje_role() <> 'ucetni');
create policy dp_smazat on public.doklady_prilohy for delete to authenticated using (vidi_doklad(doklad_id) and moje_role() <> 'ucetni');
create policy dh_cist on public.doklady_historie for select to authenticated using (vidi_doklad(doklad_id));

-- ---------- Pravidla stavů ----------
create or replace function public.doklady_pravidla() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_uid uuid := auth.uid(); r text := moje_role(); n text;
begin
  if tg_op = 'INSERT' then
    if v_uid is not null and r not in ('spravce') then
      new.stav := 'ke_kontrole'; new.schvalil := null; new.zkontroloval := null; new.flexi_id := null; new.flexi_odeslano := null;
    end if;
    -- kontrola duplicit: stejný VS + částka + dodavatel
    if new.vs is not null and exists (select 1 from doklady d where d.vs = new.vs and d.celkem = new.celkem and lower(trim(d.dodavatel)) = lower(trim(new.dodavatel))) then
      new.upozorneni := concat_ws(' · ', new.upozorneni, 'Možná duplicita: stejný VS, částka i dodavatel už v dokladech je.');
    end if;
    return new;
  end if;
  if v_uid is null then new.zmeneno := now(); return new; end if;   -- service role (import, Flexi)
  if old.stav = 'odeslano' and r <> 'spravce' then raise exception 'Doklad je odeslaný do Flexi – měnit ho může jen správce.'; end if;
  if new.stav is distinct from old.stav then
    if new.stav = 'zkontrolovano' and r not in ('spravce','asistentka') then raise exception 'Kontrolu dokladu potvrzuje asistentka nebo správce.'; end if;
    if new.stav in ('schvaleno','zamitnuto') and r <> 'spravce' then raise exception 'Doklad schvaluje (nebo zamítá) jen správce.'; end if;
    if new.stav = 'zaplaceno' and r not in ('spravce','asistentka') then raise exception 'Platbu zapisuje asistentka nebo správce.'; end if;
    if new.stav = 'odeslano' and r not in ('spravce','asistentka') then raise exception 'Do Flexi odesílá asistentka nebo správce.'; end if;
    if new.stav = 'zkontrolovano' then new.zkontroloval := v_uid; end if;
    if new.stav = 'schvaleno' then new.schvalil := v_uid; end if;
    if new.stav = 'zaplaceno' and new.zaplaceno_dne is null then new.zaplaceno_dne := current_date; end if;
  end if;
  -- po schválení mění částky a platební údaje jen správce
  if old.stav in ('schvaleno','zaplaceno') and r <> 'spravce'
     and (new.celkem, new.zaklad, new.dph, new.cislo_uctu, new.kod_banky, new.vs, new.dodavatel, new.firma_id)
       is distinct from (old.celkem, old.zaklad, old.dph, old.cislo_uctu, old.kod_banky, old.vs, old.dodavatel, old.firma_id) then
    raise exception 'Schválený doklad: částku a platební údaje mění jen správce.';
  end if;
  new.zmeneno := now();
  return new;
end $$;
create trigger doklady_pravidla before insert or update on public.doklady for each row execute function public.doklady_pravidla();

create or replace function public.doklady_log() returns trigger
language plpgsql security definer set search_path = public as $$
declare n text; t text;
begin
  select coalesce(jmeno, email) into n from uzivatele where id = auth.uid();
  if tg_op = 'INSERT' then t := 'Vloženo';
  elsif new.stav is distinct from old.stav then t := 'Stav: ' || new.stav;
  elsif (new.celkem, new.dodavatel, new.stredisko, new.objekt_id, new.jednotka_id) is distinct from (old.celkem, old.dodavatel, old.stredisko, old.objekt_id, old.jednotka_id) then t := 'Upraveno';
  end if;
  if t is not null then insert into doklady_historie (doklad_id, kdo, kdo_jmeno, co) values (new.id, auth.uid(), n, t); end if;
  return new;
end $$;
create trigger doklady_log after insert or update on public.doklady for each row execute function public.doklady_log();

-- ---------- Úložiště: fotky účtenek (d/<doklad>/…) ----------
drop policy if exists "vybaveni cist" on storage.objects;
drop policy if exists "vybaveni nahrat" on storage.objects;
create policy "vybaveni cist" on storage.objects for select to authenticated using (
  bucket_id = 'vybaveni' and (
    ((storage.foldername(name))[1] = 'j' and public.vidi_jednotku(((storage.foldername(name))[2])::uuid))
    or (storage.foldername(name))[1] = 's'
    or ((storage.foldername(name))[1] = 'o' and (public.je_tym((storage.foldername(name))[2]) or public.je_vlastnik_v_objektu((storage.foldername(name))[2])))
    or ((storage.foldername(name))[1] = 'u' and public.vidi_ukol(((storage.foldername(name))[2])::uuid))
    or ((storage.foldername(name))[1] = 'd' and public.vidi_doklad(((storage.foldername(name))[2])::uuid))
  ));
create policy "vybaveni nahrat" on storage.objects for insert to authenticated with check (
  bucket_id = 'vybaveni' and (
    ((storage.foldername(name))[1] = 'j' and public.vidi_jednotku(((storage.foldername(name))[2])::uuid))
    or ((storage.foldername(name))[1] = 's' and public.muze_spravovat((storage.foldername(name))[2]))
    or ((storage.foldername(name))[1] = 'o' and public.je_tym((storage.foldername(name))[2]))
    or ((storage.foldername(name))[1] = 'u' and public.vidi_ukol(((storage.foldername(name))[2])::uuid))
    or ((storage.foldername(name))[1] = 'd' and public.vidi_doklad(((storage.foldername(name))[2])::uuid) and public.moje_role() <> 'ucetni')
  ));

-- ---------- Práva (jen nové tabulky) ----------
grant select, insert, update, delete on public.firmy, public.strediska, public.doklady, public.doklady_prilohy to authenticated;
grant select on public.doklady_historie to authenticated;
revoke execute on function public.vidi_doklad(uuid) from public, anon;
revoke execute on function public.vidi_doklady_vse() from public, anon;
grant execute on function public.vidi_doklad(uuid) to authenticated;
grant execute on function public.vidi_doklady_vse() to authenticated;
