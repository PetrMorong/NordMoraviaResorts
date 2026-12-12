// Úkoly – e-maily → úkoly v portálu a upozornění řešiteli.
//
// 1) Z Gmailu (Google Apps Script integrace/gmail-ukoly.gs), hlavička X-Portal-Secret = UKOLY_EMAIL_SECRET:
//    POST { zpravy: [{ vlakno, zprava, prvni, odkaz, od, komu[], kopie[], predmet, text, datum, prilohy?: [{ nazev, typ, data(base64) }] }] }
//    – první zpráva vlákna od vedení (provozní/správce) zaslaná zaměstnanci (v poli Komu, ne správci) založí úkol;
//      řešitel = první zaměstnanec v Komu, ostatní zaměstnanci v Komu/Kopii úkol také vidí
//    – další zprávy ve vlákně = komentáře (bez duplicit); „hotovo“ od řešitele = ke kontrole
//    – vynechá se, když předmět nebo text obsahuje [info] / #info / FYI, nebo jde o automatickou odpověď
//    → { zalozeno, komentaru, preskoceno }
//
// 2) Z portálu (Authorization: Bearer <token>): POST { ukol: uuid } – pošle řešiteli e-mail o novém / předaném úkolu.
import { serviceZapnuto, volajici, rest, json, SUPA_URL, PORTAL_TENANT } from '../lib/supabase.mjs';
import { emailZapnuto, poslatEmail, esc, datumCz, obal } from '../lib/email.mjs';

const ZAMESTNANCI = ['recepce', 'uklid', 'udrzba', 'restaurace', 'provozni', 'spravce'];
const VEDENI = ['provozni', 'spravce'];
const DNY = ['neděle', 'pondělí', 'úterý', 'středa', 'čtvrtek', 'pátek', 'sobota'];
const iso = d => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);

/** Text bez podpisu a citace předchozích zpráv. */
export function vycistit(text) {
  const out = [];
  for (const l of String(text || '').replace(/\r/g, '').split('\n')) {
    if (/^>/.test(l)) break;
    if (/^(On .+wrote:|On .+\d{4}.*<|Dne .+napsal\(a\):|.+odesílatel .+(napsal:|<)|\S{2}\s+\d{1,2}\.\s?\d{1,2}\.\s?\d{4}\s+v\s+\d|-----\s*Original Message|---------- Forwarded message)/i.test(l.trim())) break;
    if (/^--\s*$/.test(l) || /^\*?Petr Morong\*?\s*$/.test(l.trim())) break;
    out.push(l);
  }
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

/** Termín z textu: „do 15. 12.“, „do pátku“, „zítra“, „dnes“, „do konce týdne / měsíce“. */
export function termin(text, od = new Date()) {
  const t = String(text || '').toLowerCase();
  let m = t.match(/\bdo\s+(\d{1,2})\.\s?(\d{1,2})\.(\s?(\d{2,4}))?/);
  if (m) {
    let y = m[4] ? +m[4] : od.getFullYear(); if (y < 100) y += 2000;
    const d = new Date(y, +m[2] - 1, +m[1], 12);
    if (!m[4] && d < new Date(od.getFullYear(), od.getMonth(), od.getDate())) d.setFullYear(y + 1);
    return isNaN(d) ? null : iso(d);
  }
  const plus = n => { const d = new Date(od); d.setDate(d.getDate() + n); return iso(d); };
  if (/\b(ještě\s+)?dnes\b/.test(t) && /\b(prosím|udělat|zajistit|potřebuj)/.test(t)) return plus(0);
  if (/\bzítra\b/.test(t)) return plus(1);
  if (/do\s+konce\s+týdne/.test(t)) return plus((5 - od.getDay() + 7) % 7 || 7);
  if (/do\s+konce\s+měsíce/.test(t)) return iso(new Date(od.getFullYear(), od.getMonth() + 1, 0, 12));
  const dny = { 'pondělí': 1, 'úterý': 2, 'úterka': 2, 'středy': 3, 'středu': 3, 'čtvrtka': 4, 'čtvrtek': 4, 'pátku': 5, 'pátek': 5, 'soboty': 6, 'sobotu': 6, 'neděle': 0 };
  m = t.match(/\bdo\s+(pondělí|úterý|úterka|středy|středu|čtvrtka|čtvrtek|pátku|pátek|soboty|sobotu|neděle)\b/);
  if (m) { const k = dny[m[1]]; return plus(((k - od.getDay() + 7) % 7) || 7); }
  return null;
}

const jeInfo = (p, t) => /\[info\]|#info|\bfyi\b/i.test(p + ' ' + t.slice(0, 300));
const jeAutomat = p => /^(mimo kancelář|automatic reply|automatická odpověď|out of office|nedoručen|delivery status|undeliverable)/i.test(String(p).trim());
const cistyPredmet = p => String(p || '').replace(/^\s*((re|fw|fwd|odp|vs)\s*:\s*)+/i, '').trim() || 'Úkol z e-mailu';

async function nahrat(cesta, typ, data) {
  const r = await fetch(`${SUPA_URL()}/storage/v1/object/vybaveni/${cesta}`, {
    method: 'POST',
    headers: { apikey: process.env.SUPABASE_SERVICE_ROLE_KEY, Authorization: `Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY}`, 'Content-Type': typ || 'application/octet-stream', 'x-upsert': 'true' },
    body: Buffer.from(data, 'base64')
  });
  if (!r.ok) throw new Error(`Úložiště ${r.status}: ${await r.text()}`);
}
const bezpecnyNazev = n => String(n || 'soubor').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w.-]+/g, '_').slice(-80);

async function zEmailu(b) {
  const zpravy = (Array.isArray(b.zpravy) ? b.zpravy : []).slice(0, 200).sort((a, c) => String(a.datum).localeCompare(String(c.datum)));
  const adresy = [...new Set(zpravy.flatMap(z => [z.od, ...(z.komu || []), ...(z.kopie || [])]).filter(Boolean).map(e => String(e).toLowerCase().trim()))]
    .filter(e => /^[^\s@,()]+@[^\s@,()]+$/.test(e));
  const T = PORTAL_TENANT();      // schránka patří jednomu provozovateli
  const lide = adresy.length ? (await rest(`clenstvi?tenant_id=eq.${T}&select=role,uzivatele!inner(id,email,jmeno)&uzivatele.email=in.(${adresy.map(e => `"${e}"`).join(',')})`)).map(c => ({ ...c.uzivatele, role: c.role })) : [];
  const kdo = e => lide.find(l => l.email && l.email.toLowerCase() === String(e || '').toLowerCase().trim());
  let zalozeno = 0, komentaru = 0, preskoceno = 0;

  for (const z of zpravy) {
    if (!z.vlakno || !z.zprava || jeAutomat(z.predmet)) { preskoceno++; continue; }
    const text = vycistit(z.text);
    const autor = kdo(z.od);
    const [ukol] = await rest(`ukoly?tenant_id=eq.${T}&email_vlakno=eq.${encodeURIComponent(z.vlakno)}&select=id,prirazeno,stav`);

    if (!ukol) {
      // řešitel = zaměstnanec v Komu (správce ne – vlastní úkoly si zakládá v portálu)
      const zamKomu = (z.komu || []).map(kdo).filter(l => l && ZAMESTNANCI.includes(l.role) && l.role !== 'spravce' && l.id !== autor?.id);
      if (!z.prvni || !autor || !VEDENI.includes(autor.role) || !zamKomu.length || jeInfo(z.predmet, text)) { preskoceno++; continue; }
      const resitel = zamKomu[0];
      const dalsi = [...new Set([...zamKomu.slice(1), ...(z.kopie || []).map(kdo).filter(l => l && ZAMESTNANCI.includes(l.role))].map(l => l.id))].filter(id => id !== resitel.id && id !== autor.id);
      const [po] = await rest(`provozni_objekty?uzivatel_id=eq.${resitel.id}&tenant_id=eq.${T}&select=objekt_id&order=objekt_id`);
      const [novy] = await rest('ukoly?on_conflict=email_vlakno', { method: 'POST', prefer: 'return=representation,resolution=ignore-duplicates', body: {
        tenant_id: T, nazev: cistyPredmet(z.predmet).slice(0, 200), popis: text || null, objekt_id: po?.objekt_id || null, zadal: autor.id, prirazeno: resitel.id, dalsi,
        termin: termin(z.predmet + '\n' + text, z.datum ? new Date(z.datum) : new Date()), zdroj: 'email', email_vlakno: z.vlakno, email_odkaz: z.odkaz || null,
        vytvoreno: z.datum || new Date().toISOString() } });
      if (!novy) { preskoceno++; continue; }
      zalozeno++;
      for (const p of (z.prilohy || []).slice(0, 10)) {
        if (!p?.data) continue;
        try {
          const cesta = `u/${novy.id}/${Date.now()}-${bezpecnyNazev(p.nazev)}`;
          await nahrat(cesta, p.typ, p.data);
          await rest('ukoly_prilohy', { method: 'POST', body: { ukol_id: novy.id, cesta, nazev: p.nazev || null } });
        } catch (e) { console.warn('příloha', e.message); }
      }
      continue;
    }

    // odpověď ve vlákně = komentář (první zpráva je zadání úkolu)
    if (z.prvni || !text) { preskoceno++; continue; }
    const r = await rest('ukoly_komentare?on_conflict=email_zprava', { method: 'POST', prefer: 'return=representation,resolution=ignore-duplicates', body: {
      ukol_id: ukol.id, autor: autor?.id || null, autor_jmeno: autor?.jmeno || z.od, text: text.slice(0, 8000), zdroj: 'email', email_zprava: z.zprava, kdy: z.datum || new Date().toISOString() } });
    if (r?.length) {
      komentaru++;
      if (autor && autor.id === ukol.prirazeno && /^\s*(hotovo|splněno|vyřízeno|done)\b/i.test(text) && !['hotovo', 'kontrola', 'zruseno'].includes(ukol.stav))
        await rest(`ukoly?id=eq.${ukol.id}`, { method: 'PATCH', body: { stav: 'kontrola', dokoncil: autor.id } });
    } else preskoceno++;
  }
  return { zalozeno, komentaru, preskoceno };
}

async function upozornit(req, kdo, id) {
  if (!emailZapnuto()) return { odeslano: 0, chyba: 'E-maily nejsou nastavené (RESEND_API_KEY).' };
  const [u] = await rest(`ukoly?id=eq.${id}&tenant_id=eq.${kdo.tenant_id}&select=id,nazev,popis,termin,zadal,prirazeno,soukromy,zdroj,objekty(nazev),resitel:uzivatele!ukoly_prirazeno_fkey(email,jmeno),zadavatel:uzivatele!ukoly_zadal_fkey(email,jmeno)`);
  if (!u || u.soukromy || !u.resitel?.email || u.prirazeno === kdo.id) return { odeslano: 0 };
  if (u.zadal !== kdo.id && kdo.role !== 'spravce' && !VEDENI.includes(kdo.role)) return { odeslano: 0 };
  const portal = new URL(`/backoffice?ukol=${u.id}`, req.url).toString();
  const zadal = u.zadavatel?.jmeno || u.zadavatel?.email || 'Vedení';
  await poslatEmail({
    to: [u.resitel.email], replyTo: u.zadavatel?.email,
    subject: `Nový úkol: ${u.nazev}`,
    html: obal(`<p>Dobrý den,</p><p><b>${esc(zadal)}</b> vám v portálu zadal(a) úkol${u.objekty ? ` (${esc(u.objekty.nazev)})` : ''}:</p>
      <div style="border:1px solid #E3D7C9;border-radius:6px;padding:12px 14px;margin:0 0 12px"><b>${esc(u.nazev)}</b>${u.termin ? `<br>Termín: <b>${datumCz(u.termin)}</b>` : ''}
      ${u.popis ? `<div style="white-space:pre-wrap;margin-top:8px">${esc(u.popis.slice(0, 1500))}</div>` : ''}</div>
      <p style="color:#6E6157;font-size:13px">Stav měňte v portálu (Řeším → Hotovo). Dotazy pište do komentáře u úkolu.</p>`, portal),
    text: `${zadal} vám zadal(a) úkol: ${u.nazev}${u.termin ? `\nTermín: ${datumCz(u.termin)}` : ''}\n\n${u.popis || ''}\n\n${portal}`
  });
  return { odeslano: 1 };
}

export default async (req) => {
  if (req.method !== 'POST') return json({ chyba: 'Použijte POST' }, 405);
  if (!serviceZapnuto()) return json({ chyba: 'Na Netlify chybí SUPABASE_SERVICE_ROLE_KEY.' }, 503);
  let b = {}; try { b = await req.json(); } catch { return json({ chyba: 'Neplatné tělo požadavku' }, 400); }
  try {
    const secret = req.headers.get('x-portal-secret');
    if (secret) {
      if (!process.env.UKOLY_EMAIL_SECRET || secret !== process.env.UKOLY_EMAIL_SECRET) return json({ chyba: 'Neplatný klíč' }, 403);
      return json(await zEmailu(b));
    }
    const kdo = await volajici(req);
    if (!kdo || !ZAMESTNANCI.includes(kdo.role)) return json({ chyba: 'Nepřihlášen' }, 401);
    if (!/^[0-9a-f-]{36}$/i.test(b.ukol || '')) return json({ chyba: 'Chybí úkol' }, 400);
    return json(await upozornit(req, kdo, b.ukol));
  } catch (e) {
    console.error(e);
    return json({ chyba: e.message }, 500);
  }
};
