// Import tržeb do Financí: Previo (ubytování) a Dotykačka (restaurace). Každý den ve 3:30, aktuální a minulý měsíc.
import { serviceZapnuto, json } from '../lib/supabase.mjs';
import { importuj, mesice } from '../lib/finance-ulozit.mjs';

export const config = { schedule: '30 2 * * *' };

export default async () => {
  if (!serviceZapnuto()) return json({ chyba: 'Na Netlify chybí SUPABASE_SERVICE_ROLE_KEY.' }, 503);
  const out = []; for (const m of mesice()) out.push(...await importuj(m, false));
  return json({ vysledek: out });
};
