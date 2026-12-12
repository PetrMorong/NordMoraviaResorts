-- =====================================================================
-- 013 – správa uživatelů, pravidelné náklady a splátky, odběrná místa (energie, voda), měsíc nákladu u dokladů
-- =====================================================================

-- ---------- Předem připravené role: kdo se s tímto e-mailem přihlásí, dostane roli a resorty sám ----------
create table public.pripravene_role (
  email      text primary key check (email = lower(trim(email)) and email like '%_@_%'),
  jmeno      text,
  role       text not null check (role in ('recepce','uklid','udrzba','restaurace','provozni','asistentka','ucetni','spravce')),
  objekty    text[] not null default '{}',
  vytvoreno  timestamptz not null default now()
);
comment on table public.pripravene_role is 'Role čekající na první přihlášení. Použije se až po ověření e-mailu a pak se řádek smaže.';
alter table public.pripravene_role enable row level security;
create policy pr_spravce on public.pripravene_role for all to authenticated using (je_spravce()) with check (je_spravce());

create or replace function public.uplatnit_roli() returns trigger
language plpgsql security definer set search_path = public as $$
declare p pripravene_role;
begin
  if new.email_confirmed_at is null then return new; end if;   -- neověřený e-mail nesmí dostat žádnou roli
  select * into p from pripravene_role where email = lower(new.email);
  if found then
    insert into uzivatele (id, email) values (new.id, new.email) on conflict (id) do nothing;
    update uzivatele set role = p.role, jmeno = coalesce(nullif(p.jmeno, ''), jmeno) where id = new.id;
    insert into provozni_objekty (uzivatel_id, objekt_id) select new.id, o.id from objekty o where o.id = any(p.objekty) on conflict do nothing;
    delete from pripravene_role where email = p.email;
  end if;
  return new;
end $$;
-- jméno začíná „z“, aby běžel až po po_registraci (pořadí je abecední)
create trigger z_uplatnit_roli after insert or update of email_confirmed_at on auth.users for each row execute function public.uplatnit_roli();

-- ---------- Změna a odebrání přístupu (jen správce, sám sobě nikdy) ----------
create or replace function public.uzivatel_nastavit(p_id uuid, p_role text, p_objekty text[], p_jmeno text default null) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not je_spravce() then raise exception 'Uživatele spravuje jen správce.'; end if;
  if p_id = auth.uid() and p_role <> 'spravce' then raise exception 'Vlastní roli správce si nemůžete odebrat. Požádejte jiného správce.'; end if;
  if p_role in ('recepce','uklid','udrzba','restaurace','provozni') and coalesce(array_length(p_objekty, 1), 0) = 0 then raise exception 'Vyberte aspoň jeden resort.'; end if;
  update uzivatele set role = p_role, jmeno = coalesce(nullif(trim(p_jmeno), ''), jmeno) where id = p_id;
  if not found then raise exception 'Uživatel nenalezen.'; end if;
  delete from provozni_objekty where uzivatel_id = p_id and not (objekt_id = any(coalesce(p_objekty, '{}')));
  insert into provozni_objekty (uzivatel_id, objekt_id) select p_id, o.id from objekty o where o.id = any(coalesce(p_objekty, '{}')) on conflict do nothing;
end $$;

create or replace function public.uzivatel_odebrat(p_id uuid, p_i_byty boolean default false) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not je_spravce() then raise exception 'Uživatele spravuje jen správce.'; end if;
  if p_id = auth.uid() then raise exception 'Sami sobě přístup odebrat nemůžete.'; end if;
  update uzivatele set role = 'vlastnik' where id = p_id;   -- účet zůstává kvůli historii (kdo co udělal), ale bez resortu a bytu nic nevidí
  if not found then raise exception 'Uživatel nenalezen.'; end if;
  delete from provozni_objekty where uzivatel_id = p_id;
  if p_i_byty then delete from vlastnici_jednotek where uzivatel_id = p_id; end if;
end $$;

-- ---------- Doklady: měsíc, do kterého náklad patří (faktura z 1. 12. za listopad) ----------
alter table public.doklady add column mesic_nakladu date check (extract(day from mesic_nakladu) = 1);
comment on column public.doklady.mesic_nakladu is 'První den měsíce, do kterého náklad patří ve výsledovce. Prázdné = podle DUZP, jinak podle data.';

alter table public.strediska add column dph_odhad numeric not null default 21 check (dph_odhad between 0 and 30);
comment on column public.strediska.dph_odhad is 'Sazba DPH pro odhad základu u dokladů bez rozepsané DPH (0 = celá částka je náklad).';
update public.strediska set dph_odhad = 12 where kod = 'kuchyne';
update public.strediska set dph_odhad = 0 where bez_dph;
insert into public.strediska (kod, nazev, poradi, financni, bez_dph, dph_odhad, aliasy) values
  ('energie',  'Energie a voda',             32, 'spolecne',  false, 21, '{energie,tedom,voda,elektřina,plyn,teplo}'),
  ('software', 'Software a systémy',         34, 'spolecne',  false, 21, '{software,systémy,previo,reservio,dotykačka}'),
  ('provize',  'Provize portálů',            45, 'ubytovani', true,  0,  '{provize,booking}')
on conflict (kod) do nothing;
update public.strediska set aliasy = array_remove(aliasy, 'energie') where kod = 'provoz';

-- ---------- Pravidelné náklady a splátky: zadají se jednou a platí každý měsíc ----------
create table public.pravidelne_polozky (
  id          uuid primary key default gen_random_uuid(),
  objekt_id   text not null references public.objekty(id) on delete cascade,
  druh        text not null default 'naklad' check (druh in ('naklad','splatka')),
  nazev       text not null,
  stredisko   text references public.strediska(kod),
  castka      numeric not null check (castka > 0),
  urok        numeric check (urok >= 0 and urok <= castka),
  mesicu      int not null default 1 check (mesicu in (1,3,6,12)),
  od          date not null check (extract(day from od) = 1),
  do_mesice   date check (do_mesice >= od),
  dodavatel   text,
  poznamka    text,
  vytvoreno   timestamptz not null default now(),
  check (druh = 'splatka' or stredisko is not null)
);
comment on column public.pravidelne_polozky.castka is 'Částka bez DPH za jedno období (mesicu = 3 znamená čtvrtletně; do výsledovky jde poměrná část každý měsíc).';
comment on column public.pravidelne_polozky.urok is 'Jen u splátky: kolik z ní je úrok (náklad). Zbytek je jistina – ta výsledek nesnižuje, jen peníze na účtu.';
comment on column public.pravidelne_polozky.dodavatel is 'Když za měsíc přijde doklad, kde dodavatel obsahuje tento text, pravidelná částka se nepočítá (jinak by byla dvakrát).';
alter table public.pravidelne_polozky enable row level security;
create policy pp_spravce on public.pravidelne_polozky for all to authenticated using (je_spravce()) with check (je_spravce());

-- ---------- Odběrná místa a odečty ----------
create table public.odberna_mista (
  id          uuid primary key default gen_random_uuid(),
  objekt_id   text not null references public.objekty(id) on delete cascade,
  druh        text not null check (druh in ('elektrina','plyn','teplo','voda')),
  nazev       text not null,
  cislo       text,
  ean         text,
  dodavatel   text,
  zaloha      numeric check (zaloha > 0),
  mesicu      int not null default 1 check (mesicu in (1,3,6,12)),
  od          date not null default date_trunc('month', now())::date,
  do_mesice   date,
  poznamka    text,
  vytvoreno   timestamptz not null default now()
);
comment on column public.odberna_mista.cislo is 'Výrobní číslo měřidla (elektroměru, plynoměru, vodoměru).';
comment on column public.odberna_mista.ean is 'EAN (elektřina) nebo EIC (plyn) odběrného místa z faktury.';
comment on column public.odberna_mista.zaloha is 'Záloha s DPH za období; do výsledovky jde, dokud za měsíc nepřijde doklad od dodavatele.';
create table public.odecty (
  id        uuid primary key default gen_random_uuid(),
  misto_id  uuid not null references public.odberna_mista(id) on delete cascade,
  datum     date not null default current_date,
  stav      numeric not null check (stav >= 0),
  poznamka  text,
  vlozil    uuid default auth.uid() references public.uzivatele(id) on delete set null,
  vytvoreno timestamptz not null default now(),
  unique (misto_id, datum)
);
alter table public.odberna_mista enable row level security;
alter table public.odecty enable row level security;
create policy om_cist on public.odberna_mista for select to authenticated using (muze_spravovat(objekt_id));
create policy om_spravce on public.odberna_mista for all to authenticated using (je_spravce()) with check (je_spravce());
create policy od_vse on public.odecty for all to authenticated
  using (exists (select 1 from odberna_mista m where m.id = misto_id and muze_spravovat(m.objekt_id)))
  with check (exists (select 1 from odberna_mista m where m.id = misto_id and muze_spravovat(m.objekt_id)));

-- ---------- Práva ----------
grant select, insert, update, delete on public.pripravene_role, public.pravidelne_polozky, public.odberna_mista, public.odecty to authenticated, service_role;
revoke all on public.pripravene_role, public.pravidelne_polozky, public.odberna_mista, public.odecty from anon;
revoke execute on function public.uplatnit_roli() from public, anon, authenticated;
revoke execute on function public.uzivatel_nastavit(uuid, text, text[], text), public.uzivatel_odebrat(uuid, boolean) from public, anon;
grant execute on function public.uzivatel_nastavit(uuid, text, text[], text), public.uzivatel_odebrat(uuid, boolean) to authenticated;
