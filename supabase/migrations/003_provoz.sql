-- =====================================================================
-- Portál vlastníků NMR – provozní moduly
--   pobyty vlastníků (vlastní noci, jiný pokoj / objekt za příplatek)
--   dokumenty (smlouva, protokol, pojistka, revize)
--   závady a údržba (náhrada WhatsApp skupiny), inventura při úklidu
--   sklad vybavení a prádla, hromadné objednávky s rozpočtem faktury
--   podklad k výplatám (úplata – srážky)
-- Spustit po 001 a 002.
-- =====================================================================

-- ---------- Role týmu ----------
alter table public.uzivatele drop constraint if exists uzivatele_role_check;
alter table public.uzivatele add constraint uzivatele_role_check
  check (role in ('vlastnik','uklid','udrzba','provozni','spravce'));
comment on column public.uzivatele.role is 'vlastnik | uklid (inventura, závady) | udrzba (závady, sklad) | provozni (vše v přiřazených objektech) | spravce (vše)';

create or replace function public.je_tym(p_objekt text) returns boolean
language sql stable security definer set search_path = public as $$
  select je_spravce() or exists (
    select 1 from provozni_objekty po join uzivatele u on u.id = po.uzivatel_id
    where po.uzivatel_id = auth.uid() and po.objekt_id = p_objekt and u.role in ('uklid','udrzba','provozni','spravce'));
$$;

create or replace function public.tym_jednotky(p_jednotka uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select je_tym(objekt_jednotky(p_jednotka));
$$;

create or replace function public.je_vlastnik_v_objektu(p_objekt text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from vlastnici_jednotek vj join jednotky j on j.id = vj.jednotka_id
                 where vj.uzivatel_id = auth.uid() and j.objekt_id = p_objekt);
$$;

-- jednotku (soupis, fotky) vidí vlastník a celý tým objektu
create or replace function public.vidi_jednotku(p_jednotka uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select je_vlastnik(p_jednotka) or tym_jednotky(p_jednotka);
$$;

-- vyúčtování vybavení (udalosti) ale jen vlastník a provozní/správce, ne úklid a údržba
drop policy if exists udalosti_cist on public.udalosti;
create policy udalosti_cist on public.udalosti for select to authenticated
  using (je_vlastnik(jednotka_id) or spravuje_jednotku(jednotka_id));
drop policy if exists fotky_cist on public.udalost_fotky;
create policy fotky_cist on public.udalost_fotky for select to authenticated
  using (exists (select 1 from udalosti u where u.id = udalost_id and (je_vlastnik(u.jednotka_id) or spravuje_jednotku(u.jednotka_id))));
drop policy if exists historie_cist on public.udalosti_historie;
create policy historie_cist on public.udalosti_historie for select to authenticated
  using (exists (select 1 from udalosti u where u.id = udalost_id and (je_vlastnik(u.jednotka_id) or spravuje_jednotku(u.jednotka_id))));

-- Kdo patří do týmu objektu (pro přiřazení úkolů) – jen pro tým
create or replace function public.tym_lide(p_objekt text)
returns table (id uuid, jmeno text, email text, role text)
language sql stable security definer set search_path = public as $$
  select u.id, coalesce(nullif(u.jmeno,''), u.email), u.email, u.role from uzivatele u
  where je_tym(p_objekt) and (u.role = 'spravce' or exists (select 1 from provozni_objekty po where po.uzivatel_id = u.id and po.objekt_id = p_objekt))
    and u.role <> 'vlastnik'
  order by 2;
$$;

-- ---------- Rozšíření objektů a jednotek ----------
alter table public.objekty
  add column if not exists noci_hlavni  integer default 5,     -- vlastní noci v hlavní sezóně / rok (Rapotín: čl. 5 odst. 2)
  add column if not exists noci_mimo    integer default 5,     -- mimo hlavní sezónu
  add column if not exists noci_celkem  integer,               -- místo rozdělení na sezóny (např. 14 nocí ročně)
  add column if not exists uklid_cena   integer not null default 600; -- úklid + prádlo po vlastním pobytu (čl. 6 odst. 5)

alter table public.jednotky
  add column if not exists kategorie        text,      -- Komfort, Suite… (pro příplatek za větší pokoj)
  add column if not exists dispozice        text,      -- 1kk, 2kk…
  add column if not exists plocha           numeric(7,2),
  add column if not exists podlazi          text,
  add column if not exists stav_jednotky    text not null default 'dokoncena' check (stav_jednotky in ('dokoncena','rozestavena','nebytovy')),
  add column if not exists uplata_mesicni   integer,   -- garantovaná úplata (Kč/měs.) – pro podklad k výplatě a snížení za noci nad limit
  add column if not exists noci_hlavni      integer,   -- přepíše nastavení objektu
  add column if not exists noci_mimo        integer,
  add column if not exists noci_celkem      integer,
  add column if not exists provozovatel_vlastni boolean not null default false; -- „moje“ apartmány (provozovatel / rodina / firmy skupiny)

create table if not exists public.kategorie (
  id         uuid primary key default gen_random_uuid(),
  objekt_id  text not null references public.objekty(id) on delete cascade,
  nazev      text not null,
  uroven     integer not null default 1,        -- pořadí velikosti
  cena_noc   integer not null default 0,        -- referenční cena noci pro vlastníky (rozdíl = příplatek)
  unique (objekt_id, nazev)
);
alter table public.kategorie enable row level security;
create policy kategorie_cist on public.kategorie for select to authenticated using (true);
create policy kategorie_menit on public.kategorie for all to authenticated using (muze_spravovat(objekt_id)) with check (muze_spravovat(objekt_id));

-- ---------- Sezóna (čl. 5 odst. 2 smlouvy) ----------
-- hlavní sezóna: 15. 12.–31. 3., 1. 7.–31. 8. a všechny státní a ostatní svátky
create or replace function public.velikonocni_nedele(p_rok integer) returns date
language plpgsql immutable as $$
declare a int; b int; c int; d int; e int; f int; g int; h int; i int; k int; l int; m int; mes int; den int;
begin
  a := p_rok % 19; b := p_rok / 100; c := p_rok % 100; d := b / 4; e := b % 4; f := (b + 8) / 25; g := (b - f + 1) / 3;
  h := (19*a + b - d - g + 15) % 30; i := c / 4; k := c % 4; l := (32 + 2*e + 2*i - h - k) % 7; m := (a + 11*h + 22*l) / 451;
  mes := (h + l - 7*m + 114) / 31; den := ((h + l - 7*m + 114) % 31) + 1;
  return make_date(p_rok, mes, den);
end $$;

create or replace function public.je_hlavni_sezona(p_den date) returns boolean
language plpgsql immutable as $$
declare md text := to_char(p_den, 'MM-DD'); vel date := velikonocni_nedele(extract(year from p_den)::int);
begin
  if md >= '12-15' or md <= '03-31' or (md >= '07-01' and md <= '08-31') then return true; end if;
  if md in ('01-01','05-01','05-08','07-05','07-06','09-28','10-28','11-17','12-24','12-25','12-26') then return true; end if;
  if p_den = vel - 2 or p_den = vel + 1 then return true; end if;  -- Velký pátek, Velikonoční pondělí
  return false;
end $$;

-- ---------- Pobyty vlastníků ----------
create table public.pobyty (
  id               uuid primary key default gen_random_uuid(),
  jednotka_id      uuid not null references public.jednotky(id) on delete cascade, -- čí noci se čerpají
  cil_objekt_id    text not null references public.objekty(id),
  cil_jednotka_id  uuid references public.jednotky(id),                           -- přidělí provozní
  cil_kategorie    text,                                                          -- přání vlastníka (jiný / větší pokoj)
  od               date not null,
  "do"             date not null check ("do" > od),
  hoste            integer not null default 2,
  poznamka         text,
  stav             text not null default 'pozadavek' check (stav in ('pozadavek','potvrzeno','zamitnuto','zruseno')),
  noci_hlavni      integer not null default 0,
  noci_mimo        integer not null default 0,
  noci_nad_limit   integer not null default 0,
  priplatek        integer not null default 0,   -- za větší pokoj / jiný objekt
  uklid            integer not null default 0,   -- úklid a prádlo (čl. 6 odst. 5)
  snizeni          integer not null default 0,   -- snížení úplaty za noci nad limit (čl. 5 odst. 2)
  previo           text,                         -- číslo rezervace v Previo
  odpoved          text,
  vytvoril         uuid default auth.uid(),
  vytvoreno        timestamptz not null default now(),
  vyrizeno         timestamptz,
  vyuctovano       text                          -- měsíc výplaty, kde se srazilo, např. '1/2027'
);
create index on public.pobyty (jednotka_id, od);
create index on public.pobyty (cil_objekt_id, od);
alter table public.pobyty enable row level security;
create policy pobyty_cist on public.pobyty for select to authenticated
  using (je_vlastnik(jednotka_id) or je_tym(cil_objekt_id) or spravuje_jednotku(jednotka_id));
create policy pobyty_vyridit on public.pobyty for update to authenticated
  using (muze_spravovat(cil_objekt_id) or spravuje_jednotku(jednotka_id))
  with check (muze_spravovat(cil_objekt_id) or spravuje_jednotku(jednotka_id));

-- Kolik nocí má jednotka v daném roce: {hlavni, mimo, celkem} (null = nerozlišuje se)
create or replace function public.noci_narok(p_jednotka uuid)
returns table (hlavni integer, mimo integer, celkem integer)
language sql stable security definer set search_path = public as $$
  select coalesce(j.noci_hlavni, o.noci_hlavni), coalesce(j.noci_mimo, o.noci_mimo), coalesce(j.noci_celkem, o.noci_celkem)
  from jednotky j join objekty o on o.id = j.objekt_id where j.id = p_jednotka;
$$;

-- Výpočet pobytu (stejná logika jako v portálu – server je rozhodující)
create or replace function public.spocitat_pobyt(p_jednotka uuid, p_od date, p_do date, p_cil_objekt text, p_cil_kategorie text, p_ignorovat uuid default null)
returns table (noci_hlavni int, noci_mimo int, noci_nad_limit int, priplatek int, uklid int, snizeni int)
language plpgsql stable security definer set search_path = public as $$
declare
  n record; d date; rok int; h int := 0; m int := 0; nad int := 0;
  pouzito_h int; pouzito_m int; narok record; vlastni_cena int; cil_cena int; uplata int; obj text;
begin
  select * into narok from noci_narok(p_jednotka);
  select j.objekt_id, j.uplata_mesicni into obj, uplata from jednotky j where j.id = p_jednotka;
  d := p_od;
  while d < p_do loop
    rok := extract(year from d);
    -- noci jiných aktivních pobytů téže jednotky ve stejném roce (rezervované dřív čerpají jako první)
    select count(*) filter (where je_hlavni_sezona(g::date)), count(*) filter (where not je_hlavni_sezona(g::date))
      into pouzito_h, pouzito_m
      from pobyty p, generate_series(p.od, p."do" - 1, interval '1 day') g
      where p.jednotka_id = p_jednotka and p.stav in ('pozadavek','potvrzeno') and extract(year from g) = rok
        and (p_ignorovat is null or p.id <> p_ignorovat);
    -- noci tohoto pobytu před dnem d ve stejném roce
    pouzito_h := pouzito_h + (select count(*) from generate_series(p_od, d - 1, interval '1 day') g where extract(year from g) = rok and je_hlavni_sezona(g::date));
    pouzito_m := pouzito_m + (select count(*) from generate_series(p_od, d - 1, interval '1 day') g where extract(year from g) = rok and not je_hlavni_sezona(g::date));
    if je_hlavni_sezona(d) then
      h := h + 1;
      if (narok.celkem is not null and pouzito_h + pouzito_m >= narok.celkem) or (narok.celkem is null and pouzito_h >= narok.hlavni) then nad := nad + 1; end if;
    else
      m := m + 1;
      if (narok.celkem is not null and pouzito_h + pouzito_m >= narok.celkem) or (narok.celkem is null and pouzito_m >= narok.mimo) then nad := nad + 1; end if;
    end if;
    d := d + 1;
  end loop;

  select coalesce(k.cena_noc, 0) into vlastni_cena from jednotky j left join kategorie k on k.objekt_id = j.objekt_id and k.nazev = j.kategorie where j.id = p_jednotka;
  select coalesce(max(k.cena_noc), 0) into cil_cena from kategorie k where k.objekt_id = p_cil_objekt and k.nazev = p_cil_kategorie;
  noci_hlavni := h; noci_mimo := m; noci_nad_limit := nad;
  priplatek := case when p_cil_kategorie is null or p_cil_kategorie = '' then 0 else greatest(0, cil_cena - coalesce(vlastni_cena,0)) * (h + m) end;
  uklid := (select o.uklid_cena from objekty o where o.id = p_cil_objekt);
  snizeni := case when uplata is null then 0 else round(nad * uplata * 12.0 / 365) end;
  return next;
end $$;

-- Vlastník: žádost o pobyt (vlastník nemá právo zapisovat do tabulky přímo)
create or replace function public.pobyt_pozadavek(p_jednotka uuid, p_od date, p_do date, p_cil_objekt text, p_cil_kategorie text, p_hoste int, p_poznamka text)
returns uuid language plpgsql security definer set search_path = public as $$
declare r record; pid uuid;
begin
  if not je_vlastnik(p_jednotka) then raise exception 'K této jednotce nemáte přístup'; end if;
  if p_od < current_date then raise exception 'Pobyt nemůže začínat v minulosti'; end if;
  if p_do <= p_od then raise exception 'Odjezd musí být po příjezdu'; end if;
  if p_do - p_od > 31 then raise exception 'Pobyt může mít nejvýše 31 nocí'; end if;
  select * into r from spocitat_pobyt(p_jednotka, p_od, p_do, coalesce(p_cil_objekt, objekt_jednotky(p_jednotka)), nullif(p_cil_kategorie,''));
  insert into pobyty (jednotka_id, cil_objekt_id, cil_jednotka_id, cil_kategorie, od, "do", hoste, poznamka, noci_hlavni, noci_mimo, noci_nad_limit, priplatek, uklid, snizeni)
  values (p_jednotka, coalesce(p_cil_objekt, objekt_jednotky(p_jednotka)),
          case when coalesce(p_cil_objekt, objekt_jednotky(p_jednotka)) = objekt_jednotky(p_jednotka) and nullif(p_cil_kategorie,'') is null then p_jednotka end,
          nullif(p_cil_kategorie,''), p_od, p_do, greatest(1, coalesce(p_hoste, 2)), p_poznamka,
          r.noci_hlavni, r.noci_mimo, r.noci_nad_limit, r.priplatek, r.uklid, r.snizeni)
  returning id into pid;
  return pid;
end $$;

create or replace function public.pobyt_zrusit(p_pobyt uuid) returns void
language plpgsql security definer set search_path = public as $$
declare p pobyty%rowtype;
begin
  select * into p from pobyty where id = p_pobyt for update;
  if not found or not je_vlastnik(p.jednotka_id) then raise exception 'Pobyt nenalezen'; end if;
  if p.stav not in ('pozadavek','potvrzeno') then raise exception 'Pobyt už nelze zrušit'; end if;
  if p.od <= current_date then raise exception 'Začínající nebo probíhající pobyt zrušte telefonicky na recepci'; end if;
  update pobyty set stav = 'zruseno', vyrizeno = now() where id = p_pobyt;
end $$;

-- ---------- Dokumenty ----------
create table public.dokumenty (
  id            uuid primary key default gen_random_uuid(),
  objekt_id     text not null references public.objekty(id) on delete cascade,
  jednotka_id   uuid references public.jednotky(id) on delete cascade,  -- null = dokument domu (revize, domovní řád…)
  typ           text not null check (typ in ('smlouva','dodatek','protokol','pojistka','revize','vyuctovani','jine')),
  nazev         text not null,
  cesta         text not null,             -- storage
  platnost_do   date,                      -- pojistka, revize – hlídání konce platnosti
  pro_vlastniky boolean not null default true,
  nahral        uuid default auth.uid(),
  vytvoreno     timestamptz not null default now()
);
create index on public.dokumenty (objekt_id, jednotka_id);
alter table public.dokumenty enable row level security;
create policy dokumenty_cist on public.dokumenty for select to authenticated using (
  muze_spravovat(objekt_id)
  or (jednotka_id is not null and je_vlastnik(jednotka_id) and pro_vlastniky)
  or (jednotka_id is null and pro_vlastniky and (je_vlastnik_v_objektu(objekt_id) or je_tym(objekt_id))));
create policy dokumenty_vlozit on public.dokumenty for insert to authenticated with check (
  muze_spravovat(objekt_id)
  or (jednotka_id is not null and je_vlastnik(jednotka_id) and typ in ('pojistka','jine') and objekt_id = objekt_jednotky(jednotka_id)));
create policy dokumenty_upravit on public.dokumenty for update to authenticated using (muze_spravovat(objekt_id)) with check (muze_spravovat(objekt_id));
create policy dokumenty_smazat on public.dokumenty for delete to authenticated using (muze_spravovat(objekt_id) or nahral = auth.uid());

-- ---------- Závady a údržba ----------
create table public.zavady (
  id           uuid primary key default gen_random_uuid(),
  objekt_id    text not null references public.objekty(id) on delete cascade,
  jednotka_id  uuid references public.jednotky(id) on delete set null,   -- null = společné prostory
  polozka_id   uuid references public.polozky(id) on delete set null,
  misto        text,                       -- „Wellness“, „Chodba 2.NP“…
  popis        text not null,
  priorita     text not null default 'normalni' check (priorita in ('normalni','urgentni')),
  stav         text not null default 'nove' check (stav in ('nove','prirazeno','resi_se','hotovo','zruseno')),
  prirazeno    uuid references public.uzivatele(id) on delete set null,
  termin       date,
  zdroj        text not null default 'tym' check (zdroj in ('tym','uklid','vlastnik')),
  nahlasil     uuid default auth.uid(),
  vytvoreno    timestamptz not null default now(),
  vyreseno     timestamptz,
  reseni       text,
  naklad       integer,
  udalost_id   uuid references public.udalosti(id) on delete set null    -- vyúčtováno vlastníkovi
);
create index on public.zavady (objekt_id, stav);
create table public.zavady_fotky (
  id         uuid primary key default gen_random_uuid(),
  zavada_id  uuid not null references public.zavady(id) on delete cascade,
  cesta      text not null,
  typ        text not null default 'pred' check (typ in ('pred','po')),
  vytvoreno  timestamptz not null default now()
);
create table public.zavady_log (
  id         bigint generated always as identity primary key,
  zavada_id  uuid not null references public.zavady(id) on delete cascade,
  text       text not null,
  kdo        uuid default auth.uid(),
  kdy        timestamptz not null default now()
);
alter table public.zavady enable row level security;
alter table public.zavady_fotky enable row level security;
alter table public.zavady_log enable row level security;

create or replace function public.vidi_zavadu(p_zavada uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from zavady z where z.id = p_zavada and (je_tym(z.objekt_id) or (z.jednotka_id is not null and je_vlastnik(z.jednotka_id))));
$$;

create policy zavady_cist on public.zavady for select to authenticated
  using (je_tym(objekt_id) or (jednotka_id is not null and je_vlastnik(jednotka_id)));
create policy zavady_vlozit on public.zavady for insert to authenticated with check (
  je_tym(objekt_id) or (zdroj = 'vlastnik' and jednotka_id is not null and je_vlastnik(jednotka_id) and objekt_id = objekt_jednotky(jednotka_id) and stav = 'nove'));
create policy zavady_upravit on public.zavady for update to authenticated using (je_tym(objekt_id)) with check (je_tym(objekt_id));
create policy zavady_smazat on public.zavady for delete to authenticated using (je_spravce());
create policy zfotky_cist on public.zavady_fotky for select to authenticated using (vidi_zavadu(zavada_id));
create policy zfotky_vlozit on public.zavady_fotky for insert to authenticated with check (vidi_zavadu(zavada_id));
create policy zlog_cist on public.zavady_log for select to authenticated using (vidi_zavadu(zavada_id));
create policy zlog_vlozit on public.zavady_log for insert to authenticated with check (vidi_zavadu(zavada_id));

-- změny stavu závady se samy zapisují do logu
create or replace function public.zavada_zmena() returns trigger
language plpgsql security definer set search_path = public as $$
declare t text;
begin
  if tg_op = 'INSERT' then
    insert into zavady_log (zavada_id, text) values (new.id, 'Nahlášeno');
    return new;
  end if;
  if new.stav is distinct from old.stav then
    t := case new.stav when 'prirazeno' then 'Přiřazeno' when 'resi_se' then 'Řeší se' when 'hotovo' then 'Hotovo' when 'zruseno' then 'Zrušeno' else 'Znovu otevřeno' end;
    insert into zavady_log (zavada_id, text) values (new.id, t);
    if new.stav = 'hotovo' then new.vyreseno := now(); end if;
  end if;
  if new.prirazeno is distinct from old.prirazeno and new.prirazeno is not null then
    insert into zavady_log (zavada_id, text) values (new.id, 'Přiřazeno: ' || coalesce((select coalesce(nullif(jmeno,''), email) from uzivatele where id = new.prirazeno), '?'));
  end if;
  return new;
end $$;
create trigger zavada_log_ins after insert on public.zavady for each row execute function public.zavada_zmena();
create trigger zavada_log_upd before update on public.zavady for each row execute function public.zavada_zmena();

-- ---------- Inventura při úklidu ----------
create table public.inventury (
  id           uuid primary key default gen_random_uuid(),
  jednotka_id  uuid not null references public.jednotky(id) on delete cascade,
  datum        date not null default current_date,
  provedl      uuid default auth.uid(),
  ok           integer not null default 0,
  problemy     integer not null default 0,
  poznamka     text,
  vytvoreno    timestamptz not null default now()
);
alter table public.inventury enable row level security;
create policy inventury_cist on public.inventury for select to authenticated using (tym_jednotky(jednotka_id));
create policy inventury_vlozit on public.inventury for insert to authenticated with check (tym_jednotky(jednotka_id));

-- ---------- Sklad vybavení a prádla ----------
create table public.sklad_polozky (
  id         uuid primary key default gen_random_uuid(),
  objekt_id  text not null references public.objekty(id) on delete cascade,
  nazev      text not null,
  kategorie  text not null default 'vybaveni' check (kategorie in ('pradlo','vybaveni','spotrebni','udrzba')),
  jednotka   text not null default 'ks',
  cena       integer not null default 0,
  minimum    integer not null default 0,
  skladem    integer not null default 0,
  dodavatel  text,
  poznamka   text,
  aktivni    boolean not null default true
);
create table public.sklad_pohyby (
  id          bigint generated always as identity primary key,
  polozka_id  uuid not null references public.sklad_polozky(id) on delete cascade,
  typ         text not null check (typ in ('prijem','vydej','vyrazeni','inventura')),
  mnozstvi    integer not null check (mnozstvi >= 0),
  jednotka_id uuid references public.jednotky(id) on delete set null,
  poznamka    text,
  kdo         uuid default auth.uid(),
  kdy         timestamptz not null default now()
);
alter table public.sklad_polozky enable row level security;
alter table public.sklad_pohyby enable row level security;
create policy sklad_cist on public.sklad_polozky for select to authenticated using (je_tym(objekt_id));
create policy sklad_menit on public.sklad_polozky for all to authenticated using (muze_spravovat(objekt_id)) with check (muze_spravovat(objekt_id));
create policy pohyby_cist on public.sklad_pohyby for select to authenticated
  using (exists (select 1 from sklad_polozky s where s.id = polozka_id and je_tym(s.objekt_id)));
create policy pohyby_vlozit on public.sklad_pohyby for insert to authenticated
  with check (exists (select 1 from sklad_polozky s where s.id = polozka_id and je_tym(s.objekt_id)));

create or replace function public.sklad_pohyb() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update sklad_polozky set skladem = case new.typ
      when 'prijem' then skladem + new.mnozstvi
      when 'inventura' then new.mnozstvi
      else greatest(0, skladem - new.mnozstvi) end
  where id = new.polozka_id;
  return new;
end $$;
create trigger sklad_pohyb_ins after insert on public.sklad_pohyby for each row execute function public.sklad_pohyb();

-- ---------- Hromadné objednávky ----------
create table public.objednavky (
  id              uuid primary key default gen_random_uuid(),
  objekt_id       text references public.objekty(id) on delete cascade,  -- null = pro více objektů (správce)
  dodavatel       text,
  stav            text not null default 'navrh' check (stav in ('navrh','objednano','doruceno','zruseno')),
  cislo_faktury   text,
  castka_faktury  integer,
  poznamka        text,
  vytvoril        uuid default auth.uid(),
  vytvoreno       timestamptz not null default now(),
  objednano       date,
  doruceno        date
);
create table public.objednavky_radky (
  id               uuid primary key default gen_random_uuid(),
  objednavka_id    uuid not null references public.objednavky(id) on delete cascade,
  nazev            text not null,
  ks               integer not null check (ks > 0),
  cena             integer not null default 0,         -- předpokládaná cena za kus
  sklad_polozka_id uuid references public.sklad_polozky(id) on delete set null,
  davka            text,                                -- doplnění do apartmánů (udalosti.davka)
  odkaz            text
);
alter table public.objednavky enable row level security;
alter table public.objednavky_radky enable row level security;
create or replace function public.smi_objednavku(p_objekt text) returns boolean
language sql stable security definer set search_path = public as $$
  select case when p_objekt is null then je_spravce() else muze_spravovat(p_objekt) end;
$$;
create policy obj_vse on public.objednavky for all to authenticated using (smi_objednavku(objekt_id)) with check (smi_objednavku(objekt_id));
create policy objr_vse on public.objednavky_radky for all to authenticated
  using (exists (select 1 from objednavky o where o.id = objednavka_id and smi_objednavku(o.objekt_id)))
  with check (exists (select 1 from objednavky o where o.id = objednavka_id and smi_objednavku(o.objekt_id)));

-- Doručeno: naskladnit a rozpočítat fakturu na apartmány (cena vlastníkovi se nikdy nezvýší nad oznámenou)
create or replace function public.objednavka_dorucena(p_objednavka uuid, p_faktura text, p_castka integer) returns integer
language plpgsql security definer set search_path = public as $$
declare o objednavky%rowtype; r record; zaklad numeric; koef numeric; nova int; n int := 0;
begin
  select * into o from objednavky where id = p_objednavka for update;
  if not found or not smi_objednavku(o.objekt_id) then raise exception 'Objednávka nenalezena'; end if;
  if o.stav = 'doruceno' then raise exception 'Objednávka už je doručená'; end if;
  select sum(ks * cena) into zaklad from objednavky_radky where objednavka_id = p_objednavka;
  koef := case when coalesce(p_castka,0) > 0 and coalesce(zaklad,0) > 0 then p_castka / zaklad else 1 end;
  for r in select * from objednavky_radky where objednavka_id = p_objednavka loop
    if r.sklad_polozka_id is not null then
      insert into sklad_pohyby (polozka_id, typ, mnozstvi, poznamka) values (r.sklad_polozka_id, 'prijem', r.ks, 'Objednávka ' || coalesce(p_faktura, ''));
      update sklad_polozky set cena = round(r.cena * koef) where id = r.sklad_polozka_id;
    end if;
    if r.davka is not null then
      nova := round(r.cena * koef);
      update udalosti set doklad = coalesce(p_faktura, doklad), cena = least(cena, nova)
        where davka = r.davka and stav in ('k_zapocteni','souhlas','navrh');
      get diagnostics n = row_count;
    end if;
  end loop;
  update objednavky set stav = 'doruceno', doruceno = current_date, cislo_faktury = p_faktura, castka_faktury = p_castka where id = p_objednavka;
  return n;
end $$;

-- ---------- Uzavření měsíce (podklad k výplatám) ----------
create or replace function public.uzavrit_mesic(p_objekt text, p_mesic text, p_do date) returns integer
language plpgsql security definer set search_path = public as $$
declare n int; m int;
begin
  if not muze_spravovat(p_objekt) then raise exception 'Jen pro provozní nebo správce'; end if;
  update udalosti u set stav = 'zapocteno', mesic = p_mesic
    where u.stav in ('k_zapocteni','souhlas') and objekt_jednotky(u.jednotka_id) = p_objekt;
  get diagnostics n = row_count;
  update pobyty p set vyuctovano = p_mesic
    where p.stav = 'potvrzeno' and p.vyuctovano is null and p."do" <= p_do and objekt_jednotky(p.jednotka_id) = p_objekt;
  get diagnostics m = row_count;
  return n + m;
end $$;

-- ---------- Fotky a dokumenty v úložišti ----------
-- j/<jednotka>/…  vidí vlastník a tým; nahrává tým i vlastník (závady, pojistka)
-- s/<objekt>/…    fotky standardu – vidí všichni přihlášení, nahrává provozní
-- o/<objekt>/…    závady společných prostor, dokumenty domu – vidí tým a vlastníci v objektu, nahrává tým
update storage.buckets set allowed_mime_types = array['image/jpeg','image/png','image/webp','image/heic','image/heif','application/pdf'],
  file_size_limit = 26214400 where id = 'vybaveni';
drop policy if exists "vybaveni cist" on storage.objects;
drop policy if exists "vybaveni nahrat" on storage.objects;
create policy "vybaveni cist" on storage.objects for select to authenticated using (
  bucket_id = 'vybaveni' and (
    ((storage.foldername(name))[1] = 'j' and public.vidi_jednotku(((storage.foldername(name))[2])::uuid))
    or (storage.foldername(name))[1] = 's'
    or ((storage.foldername(name))[1] = 'o' and (public.je_tym((storage.foldername(name))[2]) or public.je_vlastnik_v_objektu((storage.foldername(name))[2])))
  ));
create policy "vybaveni nahrat" on storage.objects for insert to authenticated with check (
  bucket_id = 'vybaveni' and (
    ((storage.foldername(name))[1] = 'j' and public.vidi_jednotku(((storage.foldername(name))[2])::uuid))
    or ((storage.foldername(name))[1] = 's' and public.muze_spravovat((storage.foldername(name))[2]))
    or ((storage.foldername(name))[1] = 'o' and public.je_tym((storage.foldername(name))[2]))
  ));

-- ---------- Práva ----------
revoke execute on function public.pobyt_pozadavek(uuid, date, date, text, text, int, text) from public, anon;
revoke execute on function public.pobyt_zrusit(uuid) from public, anon;
revoke execute on function public.spocitat_pobyt(uuid, date, date, text, text, uuid) from public, anon;
revoke execute on function public.objednavka_dorucena(uuid, text, integer) from public, anon;
revoke execute on function public.uzavrit_mesic(text, text, date) from public, anon;
revoke execute on function public.tym_lide(text) from public, anon;
grant execute on function public.pobyt_pozadavek(uuid, date, date, text, text, int, text) to authenticated;
grant execute on function public.pobyt_zrusit(uuid) to authenticated;
grant execute on function public.spocitat_pobyt(uuid, date, date, text, text, uuid) to authenticated;
grant execute on function public.objednavka_dorucena(uuid, text, integer) to authenticated;
grant execute on function public.uzavrit_mesic(text, text, date) to authenticated;
grant execute on function public.tym_lide(text) to authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage on all sequences in schema public to authenticated;
