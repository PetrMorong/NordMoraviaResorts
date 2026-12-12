// Import tržeb do Financí ručně: POST s tokenem správce { mesic: "2026-11", nanecisto?: true }.
// Každou noc ho spouští portal-finance-sync.mjs – plánovaná funkce se přes adresu volat nedá, proto jsou dvě.
import { serviceZapnuto, volajici, json, PORTAL_TENANT } from '../lib/supabase.mjs';
import { importuj, mesice } from '../lib/finance-ulozit.mjs';

export default async (req) => {
  if (!serviceZapnuto()) return json({ chyba: 'Na Netlify chybí SUPABASE_SERVICE_ROLE_KEY.' }, 503);
  const kdo = req.method === 'POST' ? await volajici(req) : null;
  if (!kdo || kdo.role !== 'spravce') return json({ chyba: 'Jen pro správce.' }, 403);
  if (kdo.tenant_id !== PORTAL_TENANT()) return json({ chyba: 'Import tržeb pro vás zatím není napojený.' }, 403);
  let b = {}; try { b = await req.json(); } catch { /* */ }
  const mesic = /^\d{4}-\d{2}$/.test(b.mesic || '') ? b.mesic : mesice()[0];
  return json({ vysledek: await importuj(mesic, !!b.nanecisto) });
};
