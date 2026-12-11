// Dárkové poukazy Červeného dvora: katalog (CMS cerveny-dvur/data/poukazy.json), kódy, PDF ze šablon a e-maily.
//
// Evidence: objednávka poukazu je ve stejném úložišti jako rezervace (netlify/lib/objednavky.mjs, typ „poukaz“).
// Recepce dostane upozornění přes Netlify formulář „poukaz“ (e-mail recepci se nastavuje v Netlify → Forms).
// Kupující dostane PDF e-mailem přes Resend (RESEND_API_KEY); bez něj si PDF stáhne na děkovné stránce.
// Později se poukazy propíšou do portálu (branch portal-vybaveni) – data objednávky mají vše potřebné.
//
//   POUKAZY_EMAIL_FROM   odesílatel (výchozí „Resort Červený dvůr <poukazy@nordmoraviaresorts.cz>“ – doména musí být ověřená v Resend)
//   POUKAZY_REPLY_TO     kam jdou odpovědi zákazníků (výchozí info@resortcervenydvur.cz)
import fs from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { PDFDocument, rgb } from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import KATALOG from '../../cerveny-dvur/data/poukazy.json' with { type: 'json' };
import NAST from '../../cerveny-dvur/data/nastaveni.json' with { type: 'json' };
import BALICKY from '../../cerveny-dvur/data/balicky.json' with { type: 'json' };
import { webFormularu } from './resorty.mjs';
import { ulozObjednavku } from './objednavky.mjs';
import { emailZapnuto, poslatEmail, esc, datumCz } from './email.mjs';

export { KATALOG };
export const kc = n => Math.round(n).toLocaleString('cs-CZ').replace(/\s/g, ' ') + ' Kč';

/** Položka katalogu podle id (jen ty s cenou – bez ceny se neprodávají). Pobytové balíčky mají id „b:<balíček>:<noci>“. */
export function polozka(id) {
  if (String(id).startsWith('b:')) return balickyPoukazy().flatMap(b => b.noci).find(p => p.id === id) || null;
  for (const d of KATALOG.druhy) if (!d.zdroj) for (const p of d.polozky) if (p.id === id && p.cena > 0) return { sablona: d.sablona, strana: d.strana, prepis: !!d.prepis, ...p, druh: d.id, druhNazev: d.kratky || d.nazev };
  return null;
}

// ---- Poukazy na pobytové balíčky: cena z Previo (scripts/balicky-ceny.mjs při nasazení → data/balicky-ceny.json) ----
// Previo dává nejnižší cenu „od“ pro nejkratší délku balíčku (2 osoby). Cena balíčku = noci (ubytování + strava)
// + pevný příplatek za služby (masáže, wellness…), takže další noc = (cena − příplatek) / min. nocí.
// Termín si obdarovaný vybere podle volné kapacity; v dražších termínech doplatí rozdíl (stojí na poukazu i v podmínkách).
const POZNAMKA_BALICEK = 'Termín podle volné kapacity. V dražších termínech (svátky, hlavní sezóna) se doplácí rozdíl.';
const MAX_NOCI = 5;
let cenyBalicku;
function nactiCenyBalicku() {
  if (cenyBalicku !== undefined) return cenyBalicku;
  for (const r of ROOTS) { try { return (cenyBalicku = JSON.parse(readFileSync(path.join(r, 'cerveny-dvur/data/balicky-ceny.json'), 'utf8'))); } catch {} }
  return (cenyBalicku = null);
}
export const _nastavCenyBalicku = c => { cenyBalicku = c; }; // pro testy
const nahoru10 = n => Math.ceil(n / 10) * 10;
const nociSlovo = n => n === 1 ? 'noc' : n < 5 ? 'noci' : 'nocí';

/** Balíčky, které jde koupit jako poukaz: aktivní, s cenou z Previo a s platností aspoň 60 dní. */
export function balickyPoukazy(dnes = new Date()) {
  const C = nactiCenyBalicku()?.ceny || {};
  const druh = KATALOG.druhy.find(d => d.zdroj === 'balicky');
  if (!druh) return [];
  const iso = d => d.toLocaleDateString('sv-SE', { timeZone: 'Europe/Prague' });
  const za60 = iso(new Date(dnes.getTime() + 60 * 864e5)), max = platnostDo(dnes);
  return (BALICKY.balicky || []).filter(b => b.aktivni && C[b.id]?.cena > 0 && (!b.platnost_do || String(b.platnost_do).slice(0, 10) >= za60) && !/^\d{4}-\d{2}-\d{2}\//.test(b.termin || ''))
    .map(b => {
      const c = C[b.id], min = b.noci_min || c.noci || 2, prip = b.priplatek || 0, zaNoc = Math.max(0, (c.cena - prip) / min);
      const platnostMax = [max, b.platnost_do ? String(b.platnost_do).slice(0, 10) : max].sort()[0];
      const noci = [];
      for (let n = min; n <= Math.min(b.noci_max || min, MAX_NOCI); n++) noci.push({
        id: `b:${b.id}:${n}`, balicek: b.id, n, nazev: `${n} ${nociSlovo(n)} pro dva`, cena: nahoru10(prip + zaNoc * n),
        obsah: (b.obsahuje || []).slice(0, 4).join(', '), poznamka: POZNAMKA_BALICEK, platnost_max: platnostMax,
        sablona: druh.sablona, strana: druh.strana, prepis: true, druh: druh.id, druhNazev: b.nazev,
      });
      return { id: b.id, nazev: b.nazev, podnadpis: b.podnadpis || '', foto: b.foto || '', obsahuje: b.obsahuje || [], platnost_max: platnostMax, noci };
    });
}
export const doruceni = id => KATALOG.doruceni.find(d => d.id === id) || null;

// Kód poukazu: CD-XXXX-XXXX bez zaměnitelných znaků (0/O, 1/I/L)
const ABC = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const novyKod = () => 'CD-' + [4, 4].map(n => Array.from({ length: n }, () => ABC[crypto.randomInt(ABC.length)]).join('')).join('-');

/** Platnost: N měsíců od zaplacení (ISO datum). */
export function platnostDo(od = new Date(), mesicu = KATALOG.platnost_mesicu || 12) {
  const d = new Date(od); d.setMonth(d.getMonth() + mesicu);
  return d.toLocaleDateString('sv-SE', { timeZone: 'Europe/Prague' });
}

// Soubory šablon: na Netlify přibalené přes included_files (netlify.toml), lokálně z repozitáře
const ROOTS = [process.cwd(), path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')];
async function soubor(rel) {
  for (const r of ROOTS) { try { return await fs.readFile(path.join(r, rel)); } catch {} }
  throw new Error('Chybí soubor ' + rel);
}

// Kam se v šabloně vpisuje (body PDF, stránka 842 × 340, počátek vlevo dole) – podle čar „Jméno“, „Platnost do“, „Číslo poukazu“
const POLE = { jmeno: { x: 30, y: 127 }, platnost: { x: 30, y: 56 }, kod: { x: 306, y: 56 } };
const BARVA = rgb(0x23 / 255, 0x12 / 255, 0x04 / 255);
const POZADI = rgb(1, 0.976471, 0.968627); // pozadí šablon (z PDF)
// Univerzální strana (wellness.pdf, „Dárkový poukaz – Standard“): zakryje „– Standard“ a „(privátní wellness)“,
// původní nadpis „Dárkový poukaz“ zůstane. Na jeho místo přijde název varianty a co obsahuje.
const ZAKRYT = [{ x: 312, y: 226, width: 230, height: 52 }, { x: 26, y: 196, width: 300, height: 32 }];
const zalomit = (t, font, size, max) => String(t).split(/\s+/).reduce((r, w) => {
  const z = r.length ? r[r.length - 1] + ' ' + w : w;
  if (r.length && font.widthOfTextAtSize(z, size) <= max) r[r.length - 1] = z; else r.push(w);
  return r;
}, []);

/** Název na poukaz a do e-mailů: „Romantický pobyt – 2 noci pro dva“, bez zdvojení u jediné položky. */
export const nazevPoukazu = p => p.druhNazev + (p.nazev && p.nazev !== p.druhNazev ? ' – ' + p.nazev : '');

/** PDF se všemi poukazy objednávky: titulní strana + jedna strana na každý poukaz. */
export async function pdfPoukazu(o) {
  const p = polozka(o.polozka.id) || o.polozka;
  const sablona = await PDFDocument.load(await soubor(`cerveny-dvur/poukazy/sablony/${p.sablona}`));
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  doc.setTitle(`Dárkový poukaz – Resort Červený dvůr`);
  doc.setAuthor('Resort Červený dvůr');
  // název varianty v nadpisovém písmu webu (DM Serif Display), vepsané údaje v Poppins jako text webu
  const nadpis = await doc.embedFont(await soubor('cerveny-dvur/assets/fonts/dm-serif-display-regular.ttf'), { subset: true });
  const text = await doc.embedFont(await soubor('cerveny-dvur/assets/fonts/poppins-regular.ttf'), { subset: true });
  const tucne = await doc.embedFont(await soubor('cerveny-dvur/assets/fonts/poppins-medium.ttf'), { subset: true });
  const [titulni] = await doc.copyPages(sablona, [0]);
  doc.addPage(titulni);
  for (const k of o.kody) {
    const [s] = await doc.copyPages(sablona, [p.strana - 1]);
    const page = doc.addPage(s);
    const napis = (t, { x, y }, size = 15, font = text) => t && page.drawText(String(t), { x, y, size, font, color: BARVA });
    if (p.prepis) {
      for (const r of ZAKRYT) page.drawRectangle({ ...r, color: POZADI });
      napis(nazevPoukazu(p), { x: 30, y: 205 }, 23, nadpis);
      // u balíčku jen celé položky obsahu, které se vejdou na jeden řádek (pod nimi poznámka o doplatku)
      const radky = p.poznamka
        ? [String(p.obsah || '').split(', ').reduce((r, x) => { const z = r ? r + ', ' + x : x; return text.widthOfTextAtSize(z, 11.5) <= 500 ? z : r; }, '')]
        : zalomit(p.obsah || '', text, 11.5, 500).slice(0, 2);
      if (p.poznamka) radky.push(...zalomit(p.poznamka, text, 9.5, 500).slice(0, 1));
      radky.forEach((radek, i) => napis(radek, { x: 30, y: 182 - i * 15 }, i && p.poznamka ? 9.5 : 11.5));
    }
    napis(o.obdarovany, POLE.jmeno, 17, tucne);
    napis(datumCz(o.platnost), POLE.platnost, 14);
    napis(k, POLE.kod, 14, tucne);
  }
  return Buffer.from(await doc.save());
}

const popisDoruceni = o => {
  const d = doruceni(o.doruceni.id) || o.doruceni;
  if (d.id === 'posta') return `${d.nazev} – ${o.adresa.jmeno}, ${o.adresa.ulice}, ${o.adresa.psc} ${o.adresa.mesto}`;
  return d.nazev;
};

/** Předmět e-mailu pro recepci (Netlify bere pole „subject“): hned je vidět, co udělat. */
export function predmetRecepci(o, udalost = '') {
  if (o.stav !== 'zaplaceno') return (o.test ? 'TEST – ' : '') + `Poukaz ${o.obj} – ${udalost || o.stav}`;
  // každý poukaz: faktura + zápis do systému, kde se uplatní; podle doručení ještě příprava
  const kam = { wellness: 'do Reservia', restaurace: 'do tabulky', 'wellness-restaurace': 'do Reservia a tabulky' }[o.polozka?.druh] || 'do Previa';
  const navic = { recepce: ' + PŘIPRAVIT k vyzvednutí', posta: ' + ZABALIT a poslat poštou' }[o.doruceni?.id] || '';
  return (o.test ? 'TEST – ' : '') + `Poukaz ${(o.kody || []).join(', ')} – faktura, zapsat ${kam}${navic}`;
}


/** Upozornění recepci (Netlify formulář „poukaz“). */
export async function upozorniRecepci(o, udalost) {
  const k = o.kupujici;
  const fields = {
    'form-name': 'poukaz', subject: predmetRecepci(o, udalost), objednavka: o.obj, udalost, stav: o.stav,
    poukaz: `${nazevPoukazu(o.polozka)} × ${o.ks}`, kody: (o.kody || []).join(', '), platnost: datumCz(o.platnost),
    obdarovany: o.obdarovany || '', doruceni: popisDoruceni(o), castka: kc(o.cena),
    kupujici: `${k.jmeno} ${k.prijmeni}`, email: k.email, telefon: k.telefon, poznamka: o.poznamka || '',
    chyby: (o.chyby || []).slice(-3).join(' | '), test: o.test ? 'TESTOVACÍ PLATBA' : '',
    // odkaz na PDF k vytištění (recepce: vyzvednutí / pošta); tajný token – jen do interního e-mailu
    pdf: o.stav === 'zaplaceno' ? `${o.web}/.netlify/functions/poukaz?obj=${o.obj}&t=${o.t}&pdf=1` : '',
  };
  try {
    const res = await fetch(webFormularu(o.web) + '/', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(fields).toString(), signal: AbortSignal.timeout(5000) });
    if (!res.ok) throw new Error('HTTP ' + res.status);
  } catch (e) { console.error('Upozornění recepci (poukaz) se nepovedlo', o.obj, e.message); }
}

async function emailKupujicimu(o, pdf) {
  const k = o.kupujici, d = o.doruceni.id;
  const dalsi = d === 'posta' ? `<p>Poukaz dárkově zabalíme a do 2 pracovních dnů pošleme doporučeně na adresu: ${esc(popisDoruceni(o).split(' – ')[1])}.</p>`
    : d === 'recepce' ? `<p>Vytištěný poukaz pro vás připravíme na recepci (${esc(NAST.kontakt.adresa)}) od následujícího dne.</p>` : '';
  const html = `<div style="font-family:Arial,sans-serif;font-size:15px;line-height:1.55;color:#231204;max-width:620px">
    <p>Dobrý den, ${esc(k.jmeno)},</p>
    <p>děkujeme za nákup. V příloze posíláme ${o.ks > 1 ? 'dárkové poukazy' : 'dárkový poukaz'} k vytištění.</p>
    <table style="border-collapse:collapse;margin:14px 0">
      <tr><td style="padding:4px 16px 4px 0;color:#6E6157">Poukaz</td><td><b>${esc(nazevPoukazu(o.polozka))}</b>${o.ks > 1 ? ` × ${o.ks}` : ''}</td></tr>
      <tr><td style="padding:4px 16px 4px 0;color:#6E6157">${o.kody.length > 1 ? 'Čísla poukazů' : 'Číslo poukazu'}</td><td><b>${o.kody.map(esc).join('<br>')}</b></td></tr>
      <tr><td style="padding:4px 16px 4px 0;color:#6E6157">Platnost do</td><td>${datumCz(o.platnost)}</td></tr>
      <tr><td style="padding:4px 16px 4px 0;color:#6E6157">Zaplaceno</td><td>${kc(o.cena)}</td></tr>
    </table>
    ${dalsi}
    <p>Poukaz se uplatní při rezervaci (číslo poukazu do poznámky) nebo na recepci. Rezervace: <a href="https://resortcervenydvur.cz/rezervace.html">resortcervenydvur.cz</a>, tel. ${esc(NAST.kontakt.telefon)}.</p>
    <p>Těšíme se na vás<br>Resort Červený dvůr</p>
    <p style="color:#6E6157;font-size:12px">${esc(NAST.kontakt.provozovatel)} · objednávka ${esc(o.obj)}</p></div>`;
  await poslatEmail({
    from: process.env.POUKAZY_EMAIL_FROM || 'Resort Červený dvůr <poukazy@nordmoraviaresorts.cz>',
    replyTo: process.env.POUKAZY_REPLY_TO || NAST.kontakt.email,
    to: k.email, subject: `Dárkový poukaz – Resort Červený dvůr (${o.kody.join(', ')})`, html,
    attachments: [{ filename: `darkovy-poukaz-${o.obj}.pdf`, content: pdf }],
  });
}

/** Výsledek platby z brány → objednávka poukazu (idempotentní: push i návrat zákazníka mohou přijít oba). */
export async function vyridPoukaz(o, status, { test } = {}) {
  if (o.stav === 'zaplaceno') return o;
  if (status === 'PAID') {
    o.stav = 'zaplaceno'; o.zaplaceno = new Date().toISOString();
    if (test !== undefined) o.test = test;
    o.kody = Array.from({ length: o.ks }, novyKod);
    o.platnost = [platnostDo(), o.polozka.platnost_max].filter(Boolean).sort()[0]; // sezónní balíček: nejdéle do konce jeho prodeje
    await ulozObjednavku(o); // nejdřív uložit – druhé souběžné volání už nic nezdvojí
    try {
      const pdf = await pdfPoukazu(o);
      if (emailZapnuto()) { await emailKupujicimu(o, pdf); o.emailOdeslan = new Date().toISOString(); }
      else o.chyby.push('E-mail kupujícímu neodešel (RESEND_API_KEY není nastaven) – PDF je ke stažení na děkovné stránce');
    } catch (e) { console.error(e); o.chyby.push('E-mail s poukazem: ' + e.message); }
    await ulozObjednavku(o);
    await upozorniRecepci(o, o.doruceni.id === 'email' ? 'Prodaný poukaz (e-mail)' : `Prodaný poukaz – PŘIPRAVIT: ${popisDoruceni(o)}`);
    return o;
  }
  const novy = status === 'CANCELLED' ? 'zruseno' : 'ceka_na_platbu';
  if (o.stav !== novy) { o.stav = novy; await ulozObjednavku(o); }
  return o;
}

/** Co smí vidět prohlížeč (s tajným tokenem z odkazu). */
export const verejnePoukaz = o => ({
  obj: o.obj, stav: o.stav, polozka: o.polozka.nazev, druh: o.polozka.druhNazev, ks: o.ks, cena: o.cena,
  doruceni: o.doruceni.id, doruceniNazev: o.doruceni.nazev, email: o.kupujici.email, jmeno: o.kupujici.jmeno,
  kody: o.stav === 'zaplaceno' ? o.kody : [], platnost: o.platnost, emailOdeslan: !!o.emailOdeslan, test: !!o.test,
});
