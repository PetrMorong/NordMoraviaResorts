-- Práva pro server (service_role = tajný klíč, který mají jen Netlify funkce).
-- Projekt Supabase se zakládá s vypnutou volbou „Grant API access to new tables automatically“, takže tabulky
-- nedostanou práva samy. Přihlášeným lidem je dávají migrace 001–009; serveru je dává tento soubor.
-- Bez něj by pozvánky, e-maily, úkoly z pošty a import tržeb končily chybou „permission denied“.
-- Roli anon (nepřihlášený návštěvník) se záměrně nedává nic. Spustit lze opakovaně.
grant usage on schema public to service_role;
grant select, insert, update, delete on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to service_role;
grant execute on all functions in schema public to service_role;

-- totéž pro tabulky z pozdějších migrací
alter default privileges in schema public grant select, insert, update, delete on tables to service_role;
alter default privileges in schema public grant usage, select on sequences to service_role;
alter default privileges in schema public grant execute on functions to service_role;
