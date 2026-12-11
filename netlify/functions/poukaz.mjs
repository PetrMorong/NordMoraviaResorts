// Objednávka dárkového poukazu (Červený dvůr) a platba přes Comgate.
//
// POST /.netlify/functions/poukaz  { polozka, ks, doruceni, obdarovany, kupujici:{jmeno,prijmeni,email,telefon}, adresa?, poznamka?, souhlas }
//   → { ok, obj, t, presmerovani }  (prohlížeč jde na platební stránku Comgate)
// POST { obj, t, znovu: true }      → nový pokus o platbu
// GET  ?obj=&t=                     → stav objednávky (děkovná stránka); u nezaplacené se zeptá brány
// GET  ?obj=&t=&pdf=1               → PDF poukazu (jen zaplacené)
// GET  bez parametrů                → { karta, test } – jestli jde poukaz koupit
import { Chyba } from '../lib/resorty.mjs';
import { nactiObjednavku, ulozObjednavku, noveCislo, token } from '../lib/objednavky.mjs';
import { comgateZapnuto, comgateDemo, comgateTest, zalozPlatbu, stavPlatby } from '../lib/comgate.mjs';
import { KATALOG, polozka, doruceni, vyridPoukaz, verejnePoukaz, pdfPoukazu, balickyPoukazy } from '../lib/poukazy.mjs';

const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
const lze = () => comgateZapnuto() || comgateDemo();
const txt = (v, n = 120) => String(v ?? '').trim().slice(0, n);

async function zaplatit(o) {
  const navrat = `${o.web}/.netlify/functions/poukaz-comgate?obj=${o.obj}&t=${o.t}`;
  const { transId, redirect } = await zalozPlatbu({
    castka: o.cena, refId: o.obj, label: 'Dárkový poukaz', email: o.kupujici.email,
    jmeno: `${o.kupujici.jmeno} ${o.kupujici.prijmeni}`, navrat,
  });
  o.transId = transId; o.pokusy = (o.pokusy || 0) + 1; o.stav = 'ceka_na_platbu';
  o.platby.push({ transId, zalozeno: new Date().toISOString() });
  await ulozObjednavku(o);
  return redirect;
}

async function nova(req, d) {
  if (!lze()) throw new Chyba('Nákup poukazu online teď není dostupný. Napište nám prosím na info@resortcervenydvur.cz.');
  const p = polozka(d.polozka);
  if (!p) throw new Chyba('Vyberte prosím poukaz');
  const ks = Math.max(1, Math.min(10, parseInt(d.ks, 10) || 1));
  const dor = doruceni(d.doruceni);
  if (!dor) throw new Chyba('Vyberte prosím způsob doručení');
  const h = d.kupujici || {};
  const kupujici = { jmeno: txt(h.jmeno), prijmeni: txt(h.prijmeni), email: txt(h.email), telefon: txt(h.telefon, 40) };
  if (!kupujici.jmeno || !kupujici.prijmeni || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(kupujici.email) || !kupujici.telefon) throw new Chyba('Vyplňte prosím jméno, příjmení, e-mail a telefon');
  let adresa;
  if (dor.id === 'posta') {
    const a = d.adresa || {};
    adresa = { jmeno: txt(a.jmeno) || `${kupujici.jmeno} ${kupujici.prijmeni}`, ulice: txt(a.ulice), mesto: txt(a.mesto), psc: txt(a.psc, 10) };
    if (!adresa.ulice || !adresa.mesto || !/^\d{3}\s?\d{2}$/.test(adresa.psc)) throw new Chyba('Vyplňte prosím adresu pro doručení (ulice, město, PSČ)');
  }
  if (!d.souhlas) throw new Chyba('Je potřeba souhlas s obchodními podmínkami');
  const o = {
    typ: 'poukaz', resort: 'cerveny-dvur', obj: await noveCislo(), t: token(), stav: 'nova', web: new URL(req.url).origin, vytvoreno: new Date().toISOString(),
    polozka: { id: p.id, nazev: p.nazev, druh: p.druh, druhNazev: p.druhNazev, obsah: p.obsah, poznamka: p.poznamka, platnost_max: p.platnost_max, cena: p.cena, sablona: p.sablona, strana: p.strana, prepis: p.prepis },
    ks, doruceni: { id: dor.id, nazev: dor.nazev, cena: dor.cena || 0 }, adresa,
    obdarovany: txt(d.obdarovany, 60), poznamka: txt(d.poznamka, 500), kupujici,
    cena: p.cena * ks + (dor.cena || 0), platby: [], chyby: [], test: comgateTest() || comgateDemo(),
  };
  await ulozObjednavku(o);
  return json({ ok: true, obj: o.obj, t: o.t, presmerovani: await zaplatit(o) });
}

export default async (req) => {
  try {
    if (req.method === 'GET') {
      const u = new URL(req.url).searchParams;
      if (!u.get('obj')) return json({ karta: lze(), test: lze() && (comgateTest() || comgateDemo()), platnost_mesicu: KATALOG.platnost_mesicu, balicky: balickyPoukazy() });
      const o = await nactiObjednavku(u.get('obj'));
      if (!o || o.typ !== 'poukaz' || o.t !== u.get('t')) return json({ chyba: 'Objednávka nenalezena' }, 404);
      if (o.stav === 'ceka_na_platbu' && o.transId) {
        try { const s = await stavPlatby(o.transId); await vyridPoukaz(o, s.status, s); } catch (e) { console.error(e); }
      }
      if (u.get('pdf')) {
        if (o.stav !== 'zaplaceno') return json({ chyba: 'Poukaz ještě není zaplacený' }, 409);
        return new Response(await pdfPoukazu(o), { headers: { 'Content-Type': 'application/pdf', 'Content-Disposition': `inline; filename="darkovy-poukaz-${o.obj}.pdf"`, 'Cache-Control': 'no-store' } });
      }
      return json(verejnePoukaz(o));
    }
    if (req.method === 'POST') {
      const d = await req.json().catch(() => ({}));
      if (d.znovu) {
        const o = await nactiObjednavku(d.obj);
        if (!o || o.typ !== 'poukaz' || o.t !== d.t) return json({ ok: false, chyba: 'Objednávka nenalezena' }, 404);
        if (o.stav === 'zaplaceno') return json({ ok: true, ...verejnePoukaz(o) });
        if (!lze()) throw new Chyba('Platba kartou teď není dostupná');
        return json({ ok: true, obj: o.obj, t: o.t, presmerovani: await zaplatit(o) });
      }
      return await nova(req, d);
    }
    return json({ chyba: 'Metoda není podporovaná' }, 405);
  } catch (e) {
    if (e instanceof Chyba) return json({ ok: false, chyba: e.message }, 400);
    console.error(e);
    // v testovacím režimu brány vrátíme i stručnou příčinu (pro ladění, bez přístupových údajů)
    const detail = comgateTest() ? String(e.message).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').slice(0, 300) : undefined;
    return json({ ok: false, chyba: 'Objednávku se teď nepodařilo dokončit. Zkuste to prosím znovu, nebo nám zavolejte.', detail }, 502);
  }
};
