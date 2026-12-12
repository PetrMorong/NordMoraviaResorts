-- =====================================================================================
-- 007 – Úkoly (náhrada Trella) a úkoly z e-mailů
--   ukoly            úkol: kdo zadal, komu, termín, stav, plán (dnes/týden/měsíc), checklist
--   ukoly_komentare  komentáře z portálu i odpovědi z e-mailu
--   ukoly_prilohy    soubory v úložišti vybaveni/u/<ukol>/…
-- Stav: novy → resi_se → (ceka) → kontrola → hotovo. Když úkol dokončí někdo jiný než zadavatel,
-- jde do „kontrola“ a zadavatel ho potvrdí (nebo vrátí). Soukromý úkol vidí jen zadavatel.
-- =====================================================================================

create table public.ukoly (
  id            uuid primary key default gen_random_uuid(),
  objekt_id     text references public.objekty(id) on delete set null,   -- null = firma / bez objektu
  projekt       text,                                  -- volná skupina: Restaurace, Kouty, Weby, Smlouvy…
  nazev         text not null,
  popis         text,
  stav          text not null default 'novy' check (stav in ('novy','resi_se','ceka','kontrola','hotovo','zruseno')),
  plan          text check (plan in ('dnes','tyden','mesic','pozdeji')),
  priorita      text not null default 'normalni' check (priorita in ('nizka','normalni','vysoka')),
  termin        date,
  zadal         uuid default auth.uid() references public.uzivatele(id) on delete set null,
  prirazeno     uuid references public.uzivatele(id) on delete set null,
  dalsi         uuid[] not null default '{}',          -- další lidé, kteří úkol vidí (kopie e-mailu)
  soukromy      boolean not null default false,
  checklist     jsonb not null default '[]',           -- [{"text":"…","ok":false}]
  zdroj         text not null default 'portal' check (zdroj in ('portal','email','trello')),
  email_vlakno  text unique,                           -- Gmail thread id
  email_odkaz   text,
  trello_karta  text unique,
  poradi        double precision not null default 0,
  vytvoreno     timestamptz not null default now(),
  zmeneno       timestamptz not null default now(),
  dokonceno     timestamptz,
  dokoncil      uuid references public.uzivatele(id) on delete set null
);
create index ukoly_prirazeno on public.ukoly (prirazeno) where stav not in ('hotovo','zruseno');
create index ukoly_zadal on public.ukoly (zadal) where stav not in ('hotovo','zruseno');

create table public.ukoly_komentare (
  id            uuid primary key default gen_random_uuid(),
  ukol_id       uuid not null references public.ukoly(id) on delete cascade,
  autor         uuid default auth.uid() references public.uzivatele(id) on delete set null,
  autor_jmeno   text,                                  -- u odpovědí z e-mailu
  text          text not null,
  zdroj         text not null default 'portal' check (zdroj in ('portal','email','system')),
  email_zprava  text unique,                           -- Gmail message id (bez duplicit)
  kdy           timestamptz not null default now()
);
create index ukoly_komentare_ukol on public.ukoly_komentare (ukol_id, kdy);

create table public.ukoly_prilohy (
  id            uuid primary key default gen_random_uuid(),
  ukol_id       uuid not null references public.ukoly(id) on delete cascade,
  cesta         text not null,                         -- u/<ukol>/<soubor>
  nazev         text,
  vytvoreno     timestamptz not null default now()
);

-- ---------- Viditelnost ----------
create or replace function public.vidi_ukol(p_ukol uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from ukoly u where u.id = p_ukol and (
    u.zadal = auth.uid()
    or (not u.soukromy and (je_spravce() or u.prirazeno = auth.uid() or auth.uid() = any(u.dalsi)
        or (u.objekt_id is not null and muze_spravovat(u.objekt_id))))));
$$;
create or replace function public.spravuje_ukol(p_zadal uuid, p_objekt text, p_soukromy boolean) returns boolean
language sql stable security definer set search_path = public as $$
  select p_zadal = auth.uid() or (not p_soukromy and (je_spravce() or (p_objekt is not null and muze_spravovat(p_objekt))));
$$;

alter table public.ukoly enable row level security;
alter table public.ukoly_komentare enable row level security;
alter table public.ukoly_prilohy enable row level security;

create policy ukoly_cist on public.ukoly for select to authenticated using (
  zadal = auth.uid() or (not soukromy and (je_spravce() or prirazeno = auth.uid() or auth.uid() = any(dalsi)
    or (objekt_id is not null and muze_spravovat(objekt_id)))));
create policy ukoly_zalozit on public.ukoly for insert to authenticated with check (
  je_zamestnanec() and zadal = auth.uid() and (objekt_id is null or je_tym(objekt_id)));
create policy ukoly_upravit on public.ukoly for update to authenticated using (
  zadal = auth.uid() or (not soukromy and (je_spravce() or prirazeno = auth.uid() or auth.uid() = any(dalsi)
    or (objekt_id is not null and muze_spravovat(objekt_id)))));
create policy ukoly_smazat on public.ukoly for delete to authenticated using (zadal = auth.uid() or je_spravce());

create policy ukk_cist on public.ukoly_komentare for select to authenticated using (vidi_ukol(ukol_id));
create policy ukk_psat on public.ukoly_komentare for insert to authenticated with check (vidi_ukol(ukol_id) and autor = auth.uid());
create policy ukp_cist on public.ukoly_prilohy for select to authenticated using (vidi_ukol(ukol_id));
create policy ukp_psat on public.ukoly_prilohy for insert to authenticated with check (vidi_ukol(ukol_id));
create policy ukp_smazat on public.ukoly_prilohy for delete to authenticated using (vidi_ukol(ukol_id));

-- ---------- Pravidla změn ----------
-- Řešitel (kdo úkol jen dostal) smí měnit stav, plán, checklist a pořadí – zadání ne.
-- „Hotovo“ od někoho jiného než zadavatele = „kontrola“; zadavatel (nebo správce) potvrdí.
create or replace function public.ukoly_pravidla() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_uid uuid := auth.uid(); v_spravuje boolean;
begin
  if v_uid is null then  -- service role (e-mail, import)
    new.zmeneno := now();
    if new.stav = 'hotovo' and old.stav is distinct from 'hotovo' then new.dokonceno := now(); end if;
    return new;
  end if;
  v_spravuje := spravuje_ukol(old.zadal, old.objekt_id, old.soukromy);
  if not v_spravuje and (new.nazev, new.popis, new.termin, new.prirazeno, new.zadal, new.objekt_id, new.soukromy, new.dalsi, new.priorita, new.projekt)
      is distinct from (old.nazev, old.popis, old.termin, old.prirazeno, old.zadal, old.objekt_id, old.soukromy, old.dalsi, old.priorita, old.projekt) then
    raise exception 'Zadání úkolu může měnit jen ten, kdo ho zadal, nebo vedení.';
  end if;
  if new.stav = 'hotovo' and old.stav is distinct from 'hotovo' then
    if old.zadal is not null and v_uid <> old.zadal and old.prirazeno is distinct from old.zadal and not je_spravce() then
      new.stav := 'kontrola';
    else
      new.dokonceno := now(); new.dokoncil := v_uid;
    end if;
  end if;
  if new.stav = 'kontrola' and old.stav is distinct from 'kontrola' then new.dokoncil := v_uid; end if;
  if new.stav not in ('hotovo') then new.dokonceno := null; end if;
  new.zmeneno := now();
  return new;
end $$;
create trigger ukoly_pravidla before update on public.ukoly for each row execute function public.ukoly_pravidla();

-- záznam do historie (komentář „system“) při změně stavu nebo řešitele
create or replace function public.ukoly_historie() returns trigger
language plpgsql security definer set search_path = public as $$
declare t text; n text := '';
begin
  select coalesce(jmeno, email) into n from uzivatele where id = auth.uid();
  if new.stav is distinct from old.stav then
    t := 'Stav: ' || case new.stav when 'novy' then 'nový' when 'resi_se' then 'řeší se' when 'ceka' then 'čeká se'
      when 'kontrola' then 'ke kontrole' when 'hotovo' then 'hotovo' else 'zrušeno' end;
  elsif new.prirazeno is distinct from old.prirazeno then
    t := 'Předáno: ' || coalesce((select coalesce(jmeno, email) from uzivatele where id = new.prirazeno), 'nikdo');
  elsif new.termin is distinct from old.termin then
    t := 'Termín: ' || coalesce(to_char(new.termin, 'DD. MM. YYYY'), 'bez termínu');
  end if;
  if t is not null then
    insert into ukoly_komentare (ukol_id, autor, autor_jmeno, text, zdroj) values (new.id, auth.uid(), n, t, 'system');
  end if;
  return new;
end $$;
create trigger ukoly_historie after update on public.ukoly for each row execute function public.ukoly_historie();

-- ---------- Úložiště: přílohy úkolů ----------
update storage.buckets set allowed_mime_types = array['image/jpeg','image/png','image/webp','image/heic','image/heif','application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/msword','application/vnd.ms-excel','text/plain','text/csv'] where id = 'vybaveni';
drop policy if exists "vybaveni cist" on storage.objects;
drop policy if exists "vybaveni nahrat" on storage.objects;
create policy "vybaveni cist" on storage.objects for select to authenticated using (
  bucket_id = 'vybaveni' and (
    ((storage.foldername(name))[1] = 'j' and public.vidi_jednotku(((storage.foldername(name))[2])::uuid))
    or (storage.foldername(name))[1] = 's'
    or ((storage.foldername(name))[1] = 'o' and (public.je_tym((storage.foldername(name))[2]) or public.je_vlastnik_v_objektu((storage.foldername(name))[2])))
    or ((storage.foldername(name))[1] = 'u' and public.vidi_ukol(((storage.foldername(name))[2])::uuid))
  ));
create policy "vybaveni nahrat" on storage.objects for insert to authenticated with check (
  bucket_id = 'vybaveni' and (
    ((storage.foldername(name))[1] = 'j' and public.vidi_jednotku(((storage.foldername(name))[2])::uuid))
    or ((storage.foldername(name))[1] = 's' and public.muze_spravovat((storage.foldername(name))[2]))
    or ((storage.foldername(name))[1] = 'o' and public.je_tym((storage.foldername(name))[2]))
    or ((storage.foldername(name))[1] = 'u' and public.vidi_ukol(((storage.foldername(name))[2])::uuid))
  ));

-- ---------- Práva (jen nové tabulky – „on all tables“ by vrátilo čtení citlivých sloupců jednotek) ----------
grant select, insert, update, delete on public.ukoly, public.ukoly_komentare, public.ukoly_prilohy to authenticated;
revoke execute on function public.vidi_ukol(uuid) from public, anon;
revoke execute on function public.spravuje_ukol(uuid, text, boolean) from public, anon;
grant execute on function public.vidi_ukol(uuid) to authenticated;
grant execute on function public.spravuje_ukol(uuid, text, boolean) to authenticated;
