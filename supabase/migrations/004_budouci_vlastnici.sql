-- Budoucí vlastníci (podepsaná smlouva o smlouvě budoucí kupní, kupní smlouva zatím ne)
alter table public.jednotky
  add column if not exists budouci_vlastnik     text,      -- jméno kupujícího ze SoSBK
  add column if not exists dokonceni_dle_smlouvy date,     -- termín dokončení / předání podle smlouvy
  add column if not exists kuchyn_v_cene        boolean,   -- kuchyňská linka je součástí ceny (patří do soupisu vlastníka)
  add column if not exists klimatizace          text check (klimatizace in ('ano','ne','nejasne')),
  add column if not exists poznamka_prodej      text;
comment on column public.jednotky.budouci_vlastnik is 'Kupující se SoSBK; po zápisu do KN se přesune do vlastnik_jmeno a pole se vymaže';
