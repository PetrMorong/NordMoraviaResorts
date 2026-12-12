// Úklidy v portálu ↔ Previo
//   čtení: GET rest/rooms (pokoje a stav úklidu), Hotel.searchReservations (kdo kdy odjíždí a přijíždí)
//   zápis: PUT rest/rooms/{roomId}/clean-statuses { roomCleanStatusId } – 1 neuklizeno, 2 uklizeno, 3 inspekce, 4 kontrolní úklid
//
// Proměnné prostředí (Netlify):
//   PREVIO_API_KEY(_VR)        stejný klíč jako pro web, potřebuje práva na rooms a Hotel.searchReservations
//   PREVIO_UKLID_ZAPIS(_VR)    "1" = hotový úklid se propíše recepci do Previo. Bez toho se z Previo jen čte.
//   PREVIO_JEN_CIST=1          přebíjí všechno, nic se nezapisuje
//
// Z rezervace se bere jen pokoj, časy, stav a počet hostů. Jména, kontakty ani doklady se neukládají a nelogují.
import { previo, previoRest, tags, val } from './previo.mjs';
import { vsechnyResorty, env } from './resorty.mjs';
import { rest } from './supabase.mjs';

const OBJEKT_RESORTU = { 'cerveny-dvur': 'rapotin', 'vila-republika': 'vila' };
const DNI_DOPREDU = 14;
const POBYTOVE_STAVY = [2, 3, 9];               // potvrzeno, ubytován, odhlášen (opce, storna a nedojezdy úklid nedělají)
const POLE = ['jednotka_id', 'datum', 'odjezd', 'host_odjel', 'hoste', 'dalsi_prijezd', 'dalsi_hoste'];

export const dnesPraha = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Prague' }).format(new Date());
export const posun = (den, n) => { const x = new Date(den + 'T00:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const cas = s => (s ? s.trim().replace(' ', 'T').slice(0, 19) : null);
const stejne = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim();

export const resortObjektu = objekt => vsechnyResorty().find(r => OBJEKT_RESORTU[r.id] === objekt) || null;
export const cteSe = r => !!(r && (env(r, 'PREVIO_API_KEY') || env(r, 'PREVIO_LOGIN')));
export const zapisujeSe = r => !!(r && env(r, 'PREVIO_API_KEY') && env(r, 'PREVIO_UKLID_ZAPIS', false) === '1' && process.env.PREVIO_JEN_CIST !== '1');
/** Stav pokoje, který má po úklidu vidět recepce. */
export const stavProPrevio = (stav, kontrola) => ({ hotovo: kontrola ? 3 : 2, zkontrolovano: 2, vraceno: 1 }[stav] || null);

/* ---------- čtení z Previo ---------- */
export async function pokoje(r) {
  const p = await previoRest(r, 'rooms');
  if (!Array.isArray(p)) throw new Error('Previo nevrátilo seznam pokojů.');
  return p.map(x => ({ id: Number(x.roomId), nazev: String(x.name || ''), druh: String(x.roomKindName || ''), stav: Number(x.roomCleanStatusId) || null }));
}
export function rezervaceZXml(xml) {
  return tags(xml, 'reservation').map(z => {
    const pokoj = tags(z, 'object')[0] || '', termin = tags(z, 'term')[0] || '';
    return { id: val(z, 'comId'), stav: Number(val(z, 'statusId') || val(z, 'cosId')) || 0, pokoj: Number(val(pokoj, 'objId')) || null,
      od: cas(val(termin, 'from')), do: cas(val(termin, 'to')), hoste: tags(z, 'guest').length || null };
  }).filter(z => z.id && z.od && z.do && POBYTOVE_STAVY.includes(z.stav));
}

/* ---------- plán úklidů (čistá funkce, bez databáze) ---------- */
export function naplanuj({ objekt, pobyty, dnes, prubeznyDny }) {
  const konec = posun(dnes, DNI_DOPREDU), out = [];
  // pobyt vlastníka, který je zadaný i v Previo, se nepočítá dvakrát
  const prekryv = (a, b) => a.jednotka === b.jednotka && a.od.slice(0, 10) < b.do.slice(0, 10) && b.od.slice(0, 10) < a.do.slice(0, 10);
  const vsechny = pobyty.filter(p => p.zdroj === 'previo' || !pobyty.some(x => x.zdroj === 'previo' && prekryv(x, p)));
  for (const p of vsechny) {
    const den = p.do.slice(0, 10), prijezd = p.od.slice(0, 10);
    if (den >= posun(dnes, -1) && den <= konec && den > prijezd) {
      const dalsi = vsechny.filter(x => x !== p && x.jednotka === p.jednotka && x.od.slice(0, 10) >= den).sort((a, b) => a.od.localeCompare(b.od))[0];
      out.push({ previo_klic: p.klic + ':o', objekt_id: objekt, jednotka_id: p.jednotka, datum: den, typ: 'odjezd', zdroj: p.zdroj, odjezd: p.do, host_odjel: !!p.odhlasen, hoste: p.hoste ?? null,
        dalsi_prijezd: dalsi ? dalsi.od : null, dalsi_hoste: dalsi ? dalsi.hoste ?? null : null });
    }
    if (prubeznyDny) for (let k = 1, x = posun(prijezd, prubeznyDny); x < den && x <= konec; k++, x = posun(x, prubeznyDny))
      if (x >= dnes) out.push({ previo_klic: `${p.klic}:p:${k}`, objekt_id: objekt, jednotka_id: p.jednotka, datum: x, typ: 'prubezny', zdroj: p.zdroj, odjezd: null, host_odjel: false, hoste: p.hoste ?? null, dalsi_prijezd: null, dalsi_hoste: null });
  }
  return out;
}
/** Porovná plán s tím, co už v portálu je. Rozdělané a hotové úklidy nikdy neruší, ručně zrušené neobnovuje. */
export function rozdil({ plan, je, dnes }) {
  const podle = new Map(je.filter(u => u.previo_klic).map(u => [u.previo_klic, u])), klice = new Set(plan.map(p => p.previo_klic));
  const pridat = [], zmenit = [], konec = posun(dnes, DNI_DOPREDU);
  for (const p of plan) {
    const u = podle.get(p.previo_klic);
    if (!u) { if (p.datum >= dnes) pridat.push(p); continue; }
    if (['hotovo', 'zkontrolovano'].includes(u.stav) || (u.stav === 'zruseno' && !u.zrusila_sync)) continue;
    const zmena = Object.fromEntries(POLE.filter(k => String(u[k] ?? '') !== String(p[k] ?? '')).map(k => [k, p[k]]));
    if (u.stav === 'zruseno') Object.assign(zmena, { stav: 'ceka', zrusila_sync: false });
    if (Object.keys(zmena).length) zmenit.push({ id: u.id, zmena });
  }
  for (const u of je) if (['previo', 'pobyt'].includes(u.zdroj) && u.stav === 'ceka' && u.datum >= dnes && u.datum <= konec && !klice.has(u.previo_klic)) zmenit.push({ id: u.id, zmena: { stav: 'zruseno', zrusila_sync: true } });
  return { pridat, zmenit };
}
/** Pokoj se sám spáruje jen při přesně stejném názvu. Ostatní páruje vedení v nastavení úklidu, aby se „uklizeno“ nezapsalo jinam. */
export function sparuj(jednotky, pokojeP) {
  const obsazene = new Set(jednotky.map(j => Number(j.previo_pokoj)).filter(Boolean)), out = [];
  for (const j of jednotky.filter(j => !j.previo_pokoj)) {
    const m = pokojeP.filter(p => !obsazene.has(p.id) && stejne(p.nazev) === stejne(j.oznaceni));
    if (m.length === 1) { out.push({ id: j.id, previo_pokoj: m[0].id }); obsazene.add(m[0].id); }
  }
  return out;
}

/* ---------- synchronizace jednoho objektu ---------- */
const davky = async (xs, f, n = 10) => { for (let i = 0; i < xs.length; i += n) await Promise.all(xs.slice(i, i + n).map(f)); };
const zapisStavSync = (objekt, zprava, chyba) => rest('uklidy_nastaveni?on_conflict=objekt_id', { method: 'POST', prefer: 'resolution=merge-duplicates',
  body: { objekt_id: objekt, posledni_sync: new Date().toISOString(), sync_zprava: zprava.slice(0, 300), sync_chyba: chyba } });

export async function synchronizuj(objekt) {
  const dnes = dnesPraha(), r = resortObjektu(objekt), zPrevia = cteSe(r);
  try {
    const [jednotky, [nast], vlastnici] = await Promise.all([
      rest(`jednotky?objekt_id=eq.${objekt}&select=id,oznaceni,previo_pokoj,previo_uklid`),
      rest(`uklidy_nastaveni?objekt_id=eq.${objekt}&select=kontrola,prubezny_dny`),
      rest(`pobyty?stav=eq.potvrzeno&cil_objekt_id=eq.${objekt}&do=gte.${posun(dnes, -1)}&select=id,jednotka_id,cil_jednotka_id,od,do,hoste`)]);
    const pobyty = vlastnici.map(p => ({ klic: 'pobyt:' + p.id, zdroj: 'pobyt', jednotka: p.cil_jednotka_id || null, od: `${p.od}T${r?.checkin || '15:00'}:00`.slice(0, 19), do: `${p.do}T${r?.checkout || '10:00'}:00`.slice(0, 19), hoste: p.hoste })).filter(p => p.jednotka);
    const casti = [];
    if (zPrevia) {
      const [seznam, xml] = await Promise.all([pokoje(r),
        previo(r, 'Hotel.searchReservations', `<term><from>${posun(dnes, -1)}</from><to>${posun(dnes, DNI_DOPREDU + 7)}</to><termType>overlap</termType></term>`)]);
      const nove = sparuj(jednotky, seznam); nove.forEach(n => { jednotky.find(j => j.id === n.id).previo_pokoj = n.previo_pokoj; });
      const zmeny = jednotky.filter(j => j.previo_pokoj).map(j => {
        const stav = seznam.find(p => p.id === Number(j.previo_pokoj))?.stav ?? null, novy = nove.some(n => n.id === j.id);
        return stav !== j.previo_uklid || novy ? { id: j.id, zmena: { previo_uklid: stav, ...(novy ? { previo_pokoj: j.previo_pokoj } : {}) } } : null;
      }).filter(Boolean);
      await davky(zmeny, z => rest(`jednotky?id=eq.${z.id}`, { method: 'PATCH', body: z.zmena }));
      const rez = rezervaceZXml(xml), podlePokoje = new Map(jednotky.filter(j => j.previo_pokoj).map(j => [Number(j.previo_pokoj), j.id]));
      rez.forEach(z => { const jednotka = podlePokoje.get(z.pokoj); if (jednotka) pobyty.push({ klic: z.id, zdroj: 'previo', jednotka, od: z.od, do: z.do, hoste: z.hoste, odhlasen: z.stav === 9 }); });
      const bezPokoje = rez.filter(z => !z.pokoj).length, nesparovane = new Set(rez.filter(z => z.pokoj && !podlePokoje.has(z.pokoj)).map(z => z.pokoj)).size;
      if (bezPokoje) casti.push(`rezervace bez přiděleného pokoje: ${bezPokoje}`);
      if (nesparovane) casti.push(`nespárované pokoje s rezervací: ${nesparovane}`);
    }
    const plan = naplanuj({ objekt, pobyty, dnes, prubeznyDny: nast?.prubezny_dny });
    const sloupce = `id,previo_klic,zdroj,stav,zrusila_sync,${POLE.join(',')}`;
    const je = await rest(`uklidy?objekt_id=eq.${objekt}&zdroj=in.(previo,pobyt)&datum=gte.${posun(dnes, -1)}&select=${sloupce}`);
    const zname = new Set(je.map(u => u.previo_klic)), hledat = plan.map(p => p.previo_klic).filter(k => !zname.has(k));
    for (let i = 0; i < hledat.length; i += 80) je.push(...await rest(`uklidy?previo_klic=in.(${hledat.slice(i, i + 80).map(k => encodeURIComponent(`"${k}"`)).join(',')})&select=${sloupce}`));
    const { pridat, zmenit } = rozdil({ plan, je, dnes });
    if (pridat.length) await rest('uklidy?on_conflict=previo_klic', { method: 'POST', prefer: 'resolution=ignore-duplicates', body: pridat });
    await davky(zmenit, z => rest(`uklidy?id=eq.${z.id}`, { method: 'PATCH', body: z.zmena }));
    const dopsano = zapisujeSe(r) ? await dopisStavy(objekt, r, !!nast?.kontrola, dnes) : 0;
    if (zPrevia && !zapisujeSe(r)) casti.push('zápis do Previa je vypnutý');
    const zprava = [zPrevia ? 'Načteno z Previa' : 'Previo není připojené, plán je jen z pobytů vlastníků', ...casti].join(', ') + '.';
    await zapisStavSync(objekt, zprava, false);
    return { objekt, ok: true, pridano: pridat.length, zmeneno: zmenit.length, dopsano, zprava };
  } catch (e) {
    console.error('úklid', objekt, e.message);
    const zprava = /^Previo/.test(e.message) ? 'Previo neodpovědělo, plán je z posledního načtení.' : 'Načtení se nepovedlo.';
    await zapisStavSync(objekt, zprava, true).catch(() => {});
    return { objekt, ok: false, zprava };
  }
}

/* ---------- zápis stavu pokoje ---------- */
export async function zapisStav(uklid, kontrola) {
  const r = resortObjektu(uklid.objekt_id), stav = stavProPrevio(uklid.stav, kontrola);
  if (!stav || !zapisujeSe(r)) return { zapsano: false, duvod: 'vypnuto' };
  const [j] = await rest(`jednotky?id=eq.${uklid.jednotka_id}&select=previo_pokoj`);
  if (!j?.previo_pokoj) return { zapsano: false, duvod: 'nesparovano' };
  try {
    await previoRest(r, `rooms/${Number(j.previo_pokoj)}/clean-statuses`, { method: 'PUT', body: { roomCleanStatusId: stav } });
  } catch (e) {
    console.error('úklid → Previo', e.message);
    await rest(`uklidy?id=eq.${uklid.id}`, { method: 'PATCH', body: { previo_chyba: 'Recepce v Previo stav zatím nevidí, zkusíme to znovu.' } });
    return { zapsano: false, duvod: 'chyba' };
  }
  await rest(`uklidy?id=eq.${uklid.id}`, { method: 'PATCH', body: { previo_stav: stav, previo_chyba: null } });
  await rest(`jednotky?id=eq.${uklid.jednotka_id}`, { method: 'PATCH', body: { previo_uklid: stav } });
  return { zapsano: true, stav };
}
/** Co se nepovedlo zapsat hned. Jen poslední úklid apartmánu a jen z posledního dne, ať se nepřepíše novější stav. */
export const nedopsane = (radky, kontrola) => {
  const posledni = new Map(); for (const u of radky) if (u.stav !== 'zruseno' && (!posledni.has(u.jednotka_id) || posledni.get(u.jednotka_id).datum <= u.datum)) posledni.set(u.jednotka_id, u);
  return [...posledni.values()].filter(u => { const s = stavProPrevio(u.stav, kontrola); return s && s !== u.previo_stav; });
};
async function dopisStavy(objekt, r, kontrola, dnes) {
  const radky = await rest(`uklidy?objekt_id=eq.${objekt}&datum=gte.${posun(dnes, -1)}&datum=lte.${dnes}&select=id,objekt_id,jednotka_id,datum,stav,previo_stav&order=datum,vytvoreno`);
  let n = 0; for (const u of nedopsane(radky, kontrola).slice(0, 10)) { const v = await zapisStav(u, kontrola); if (v.zapsano) n++; if (v.duvod === 'chyba') break; }
  return n;
}
