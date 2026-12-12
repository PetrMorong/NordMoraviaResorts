// Uložení importu tržeb (Previo, Dotykačka) do Financí. Volá ho plánovaná i ruční funkce.
// Řádky jednoho zdroje za měsíc a objekt se vždy smažou a zapíší znovu – ruční řádky zůstávají.
import { rest, PORTAL_TENANT } from './supabase.mjs';
import { ZDROJE } from './finance-import.mjs';

export const mesice = () => { const d = new Date(), a = d.toISOString().slice(0, 7); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() - 1); return [d.toISOString().slice(0, 7), a]; };

export async function importuj(mesic, nanecisto) {
  const vysledek = [];
  for (const [klic, z] of Object.entries(ZDROJE)) {
    if (!z.zapnuto()) { vysledek.push({ zdroj: z.nazev, mesic, zapnuto: false }); continue; }
    try {
      const chyby = [], radky = await z.nacti(mesic, chyby);
      if (!nanecisto) {
        for (const o of [...new Set(radky.map(r => r.objekt_id))]) await rest(`finance?integrace=eq.${klic}&mesic=eq.${mesic}-01&objekt_id=eq.${o}`, { method: 'DELETE' });
        if (radky.length) await rest('finance', { method: 'POST', body: radky.map(r => ({ ...r, mesic: mesic + '-01', zdroj: 'import', integrace: klic })) });
        await rest('integrace_log', { method: 'POST', body: { tenant_id: PORTAL_TENANT(), integrace: klic, mesic: mesic + '-01', ok: true, radku: radky.length, zprava: radky.map(r => r.poznamka).concat(chyby).join(' · ').slice(0, 500) } });
      }
      vysledek.push({ zdroj: z.nazev, mesic, radky, ...(chyby.length && { upozorneni: chyby.join(' · ') }) });
    } catch (e) {
      console.error(klic, e.message);
      if (!nanecisto) await rest('integrace_log', { method: 'POST', body: { tenant_id: PORTAL_TENANT(), integrace: klic, mesic: mesic + '-01', ok: false, zprava: e.message.slice(0, 500) } }).catch(() => {});
      vysledek.push({ zdroj: z.nazev, mesic, chyba: e.message });
    }
  }
  return vysledek;
}
