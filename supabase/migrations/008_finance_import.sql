-- =====================================================================================
-- 008 – Automatický import do Financí (Previo, Dotykačka, Digitoo)
-- Řádky z importu mají integrace = 'previo' | 'dotykacka' | 'digitoo'. Import za daný měsíc a objekt
-- svoje řádky smaže a zapíše znovu (opakované spuštění nic nezdvojí, ruční řádky zůstanou).
-- =====================================================================================
alter table public.finance add column if not exists integrace text;
create index if not exists finance_integrace on public.finance (integrace, mesic);

create table if not exists public.integrace_log (
  id          uuid primary key default gen_random_uuid(),
  integrace   text not null,
  mesic       date,
  ok          boolean not null,
  zprava      text,
  radku       integer,
  kdy         timestamptz not null default now()
);
alter table public.integrace_log enable row level security;
create policy integrace_log_cist on public.integrace_log for select to authenticated using (je_spravce());
grant select on public.integrace_log to authenticated;
