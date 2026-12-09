// Import výnosů a nákladů do Financí portálu.
//   Previo    – tržby ubytování podle nocí v měsíci (Hotel.searchReservations), bez DPH (PREVIO_DPH, výchozí 12 %)
//   Dotykačka – tržby restaurace z uzavřených položek účtů (bez DPH), volitelně část do wellness
//
// Všechny zdroje vrací řádky { objekt_id, stredisko, typ, kategorie, castka, poznamka } za jeden měsíc (YYYY-MM).
// Proměnné prostředí (Netlify):
//   PREVIO_API_KEY(_VR) …           – stejné jako pro web (resorty.mjs); objekt: cerveny-dvur → rapotin, vila-republika → vila
//   DOTYKACKA_REFRESH_TOKEN, DOTYKACKA_CLOUD_ID, DOTYKACKA_OBJEKT (výchozí rapotin)
//   DOTYKACKA_STREDISKA  – volitelně JSON { "<_categoryId>": "wellness" } pro položky, které nejsou restaurace
// Místa označená OVĚŘIT je potřeba při prvním spuštění zkontrolovat v režimu nanečisto (tlačítko ve Financích).
import { previo, tags, val } from './previo.mjs';
import { vsechnyResorty, env } from './resorty.mjs';

const OBJEKT_RESORTU = { 'cerveny-dvur': 'rapotin', 'vila-republika': 'vila' };
const json = (s, d) => { try { return s ? JSON.parse(s) : d; } catch { return d; } };
export const mesicRozsah = m => { const [y, mo] = m.split('-').map(Number); const od = new Date(Date.UTC(y, mo - 1, 1)), doo = new Date(Date.UTC(y, mo, 1)); return { od, doo, odS: od.toISOString().slice(0, 10), doS: doo.toISOString().slice(0, 10) }; };
const noci = (a, b) => Math.max(0, Math.round((b - a) / 864e5));

/* ---------------- Previo ---------------- */
export const previoZapnuto = () => vsechnyResorty().some(r => env(r, 'PREVIO_API_KEY') || env(r, 'PREVIO_LOGIN'));
export async function previoMesic(m) {
  const { od, doo, odS, doS } = mesicRozsah(m);
  const dph = Number(process.env.PREVIO_DPH || 12);
  const out = [];
  for (const r of vsechnyResorty()) {
    if (!(env(r, 'PREVIO_API_KEY') || env(r, 'PREVIO_LOGIN'))) continue;
    const objekt = OBJEKT_RESORTU[r.id]; if (!objekt) continue;
    // OVĚŘIT: Hotel.searchReservations s <term> vrací rezervace překrývající období; cena v <price> (s DPH, celý pobyt)
    const xml = await previo(r, 'Hotel.searchReservations', `<term><from>${odS}</from><to>${doS}</to></term>`);
    let trzba = 0, nociM = 0, pocet = 0;
    for (const rez of tags(xml, 'reservation')) {
      const cos = Number(val(rez, 'cosId') || val(rez, 'statusId') || 0);
      if ([1, 7].includes(cos)) continue;                       // opce, zrušeno
      const z = val(rez, 'from') || val(rez, 'dateFrom'), k = val(rez, 'to') || val(rez, 'dateTo');
      const cena = Number(String(val(rez, 'price') || val(rez, 'totalPrice') || 0).replace(',', '.'));
      if (!z || !k || !cena) continue;
      const a = new Date(z.slice(0, 10) + 'T00:00:00Z'), b = new Date(k.slice(0, 10) + 'T00:00:00Z');
      const celk = noci(a, b); if (!celk) continue;
      const vMesici = noci(new Date(Math.max(a, od)), new Date(Math.min(b, doo)));
      if (!vMesici) continue;
      trzba += cena * vMesici / celk; nociM += vMesici; pocet++;
    }
    if (trzba) out.push({ objekt_id: objekt, stredisko: 'ubytovani', typ: 'vynos', kategorie: 'Tržby ubytování', castka: Math.round(trzba / (1 + dph / 100)),
      poznamka: `Previo: ${pocet} rezervací, ${nociM} pokojonocí (DPH ${dph} %)` });
  }
  return out;
}

/* ---------------- Dotykačka ---------------- */
export const dotykackaZapnuto = () => !!(process.env.DOTYKACKA_REFRESH_TOKEN && process.env.DOTYKACKA_CLOUD_ID);
const DOTY = 'https://api.dotykacka.cz/v2/';
/** posun pražského času v daný den, např. „+01:00“ / „+02:00“ */
const praha = d => { const t = new Date(d + 'T12:00:00Z').toLocaleString('en-US', { timeZone: 'Europe/Prague', timeZoneName: 'shortOffset' }); const m = t.match(/GMT([+-]\d+)/); const h = m ? Number(m[1]) : 1; return (h < 0 ? '-' : '+') + String(Math.abs(h)).padStart(2, '0') + ':00'; };
async function dotyToken() {
  const r = await fetch(DOTY + 'signin/token', { method: 'POST', headers: { Authorization: 'User ' + process.env.DOTYKACKA_REFRESH_TOKEN, 'Content-Type': 'application/json' },
    body: JSON.stringify({ _cloudId: Number(process.env.DOTYKACKA_CLOUD_ID) }), signal: AbortSignal.timeout(10000) });
  if (!r.ok) throw new Error(`Dotykačka přihlášení ${r.status}: ${(await r.text()).slice(0, 200)}`);
  return (await r.json()).accessToken;
}
export async function dotykackaMesic(m) {
  const { odS, doS } = mesicRozsah(m);
  const token = await dotyToken(), cloud = process.env.DOTYKACKA_CLOUD_ID;
  const mapa = json(process.env.DOTYKACKA_STREDISKA, {}), objekt = process.env.DOTYKACKA_OBJEKT || 'rapotin';
  const soucty = {}; let polozek = 0;
  // časy v Praze: od 1. dne 00:00 do 1. dne dalšího měsíce 00:00 (horní mez exkluzivně)
  const filtr = encodeURIComponent(`completed|gteq|${odS}T00:00:00.000${praha(odS)};completed|lt|${doS}T00:00:00.000${praha(doS)};canceledDate|eq|null`);
  for (let page = 1; page <= 200; page++) {
    const r = await fetch(`${DOTY}clouds/${cloud}/order-items?filter=${filtr}&limit=100&page=${page}`, { headers: { Authorization: 'Bearer ' + token }, signal: AbortSignal.timeout(10000) });
    if (r.status === 404) break;
    if (!r.ok) throw new Error(`Dotykačka ${r.status}: ${(await r.text()).slice(0, 200)}`);
    const j = await r.json(), data = j.data || [];
    for (const it of data) {
      const s = mapa[String(it._categoryId)] || 'restaurace';
      soucty[s] = (soucty[s] || 0) + Number(it.totalPriceWithoutVat || 0); polozek++;
    }
    if (!j.nextPage || data.length < 100) break;
  }
  return Object.entries(soucty).filter(([, v]) => v).map(([s, v]) => ({ objekt_id: objekt, stredisko: s, typ: 'vynos',
    kategorie: s === 'restaurace' ? 'Tržby restaurace' : s === 'wellness' ? 'Tržby wellness' : 'Ostatní výnosy', castka: Math.round(v), poznamka: `Dotykačka: ${polozek} položek` }));
}

/* Digitoo: náklady půjdou do Financí z tabulky dokladů (portál → Doklady); API Digitoo se napojí, až dodají dokumentaci. */

export const ZDROJE = {
  previo: { nazev: 'Previo', zapnuto: previoZapnuto, nacti: previoMesic },
  dotykacka: { nazev: 'Dotykačka', zapnuto: dotykackaZapnuto, nacti: dotykackaMesic }
};
