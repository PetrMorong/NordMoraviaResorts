// Import tržeb do Financí: Previo (ubytování) a Dotykačka (restaurace).
// Běží každý den ve 3:30 (aktuální a minulý měsíc). Ručně: POST s tokenem správce { mesic: "2026-11", nanecisto?: true }.
// Řádky jednoho zdroje za měsíc a objekt se vždy smažou a zapíší znovu – ruční řádky zůstávají.
import { serviceZapnuto, volajici, rest, json } from '../lib/supabase.mjs';
import { ZDROJE } from '../lib/finance-import.mjs';

export const config = { schedule: '30 2 * * *' };
const mesice = () => { const d = new Date(), a = d.toISOString().slice(0, 7); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() - 1); return [d.toISOString().slice(0, 7), a]; };

async function importuj(mesic, nanecisto) {
  const vysledek = [];
  for (const [klic, z] of Object.entries(ZDROJE)) {
    if (!z.zapnuto()) { vysledek.push({ zdroj: z.nazev, mesic, zapnuto: false }); continue; }
    try {
      const radky = await z.nacti(mesic);
      if (!nanecisto) {
        for (const o of [...new Set(radky.map(r => r.objekt_id))]) await rest(`finance?integrace=eq.${klic}&mesic=eq.${mesic}-01&objekt_id=eq.${o}`, { method: 'DELETE' });
        if (radky.length) await rest('finance', { method: 'POST', body: radky.map(r => ({ ...r, mesic: mesic + '-01', zdroj: 'import', integrace: klic })) });
        await rest('integrace_log', { method: 'POST', body: { integrace: klic, mesic: mesic + '-01', ok: true, radku: radky.length, zprava: radky.map(r => r.poznamka).join(' · ').slice(0, 500) } });
      }
      vysledek.push({ zdroj: z.nazev, mesic, radky });
    } catch (e) {
      console.error(klic, e.message);
      if (!nanecisto) await rest('integrace_log', { method: 'POST', body: { integrace: klic, mesic: mesic + '-01', ok: false, zprava: e.message.slice(0, 500) } }).catch(() => {});
      vysledek.push({ zdroj: z.nazev, mesic, chyba: e.message });
    }
  }
  return vysledek;
}

export default async (req) => {
  if (!serviceZapnuto()) return json({ chyba: 'Na Netlify chybí SUPABASE_SERVICE_ROLE_KEY.' }, 503);
  if (req.method === 'POST' && req.headers.get('authorization')) {
    const kdo = await volajici(req);
    if (!kdo || kdo.role !== 'spravce') return json({ chyba: 'Jen pro správce.' }, 403);
    let b = {}; try { b = await req.json(); } catch { /* */ }
    const mesic = /^\d{4}-\d{2}$/.test(b.mesic || '') ? b.mesic : mesice()[0];
    return json({ vysledek: await importuj(mesic, !!b.nanecisto) });
  }
  // plánované spuštění
  const out = []; for (const m of mesice()) out.push(...await importuj(m, false));
  return json({ vysledek: out });
};
