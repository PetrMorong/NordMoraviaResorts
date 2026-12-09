// E-mail vlastníkům k návrhům nad roční limit a výzvám k výměně (čl. 7 odst. 2 písm. b, čl. 6 odst. 9).
// Lhůta pro námitku (tichý souhlas) začíná běžet až odesláním tohoto e-mailu – bez něj se lhůta nenastaví.
//
// POST /.netlify/functions/portal-upozorneni   (Authorization: Bearer <token provozní/správce>)
//   { udalosti: [uuid, …] }   – nebo prázdné = všechny dosud neodeslané v objektech volajícího
// → { odeslano, bez_uctu: [jednotky bez vlastníka v portálu], chyba? }
//
// Odesílá přes Resend (resend.com):  RESEND_API_KEY, PORTAL_EMAIL_FROM (výchozí finance@nordmoraviaresorts.cz)
import { serviceZapnuto, volajici, rest, json, datumISO, plusDni } from '../lib/supabase.mjs';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const kc = n => Math.round(n).toLocaleString('cs-CZ') + ' Kč';
const datum = s => new Date(s + 'T12:00').toLocaleDateString('cs-CZ');

async function poslat({ to, subject, html, text }) {
  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from: process.env.PORTAL_EMAIL_FROM || 'Nord Moravia Resorts <finance@nordmoraviaresorts.cz>',
      reply_to: process.env.PORTAL_EMAIL_REPLY_TO || 'finance@nordmoraviaresorts.cz',
      to, subject, html, text
    })
  });
  if (!r.ok) throw new Error(`Resend ${r.status}: ${await r.text()}`);
}

export default async (req) => {
  if (req.method !== 'POST') return json({ chyba: 'Použijte POST' }, 405);
  if (!serviceZapnuto()) return json({ chyba: 'Na Netlify chybí SUPABASE_SERVICE_ROLE_KEY.' }, 503);
  if (!process.env.RESEND_API_KEY) return json({ odeslano: 0, chyba: 'E-maily nejsou nastavené (chybí RESEND_API_KEY). Lhůta vlastníkům neběží.' }, 503);
  const kdo = await volajici(req);
  if (!kdo || !['provozni', 'spravce'].includes(kdo.role)) return json({ chyba: 'Jen pro provozní nebo správce.' }, 403);

  let b = {}; try { b = await req.json(); } catch { /* prázdné tělo = vše */ }
  const ids = Array.isArray(b.udalosti) ? b.udalosti.filter(x => /^[0-9a-f-]{36}$/i.test(x)) : [];

  try {
    let q = 'udalosti?stav=in.(navrh,vyzva)&upozorneno=is.null&select=id,stav,typ,nazev,ks,cena,duvod,doklad,jednotka_id,jednotky(oznaceni,objekt_id,objekty(nazev,lhuta_namitka,lhuta_vyzva,vyplata_popis))';
    if (ids.length) q += `&id=in.(${ids.join(',')})`;
    const udalosti = (await rest(q)).filter(u => kdo.objekty.includes(u.jednotky.objekt_id));
    if (!udalosti.length) return json({ odeslano: 0, bez_uctu: [] });

    const jednotky = [...new Set(udalosti.map(u => u.jednotka_id))];
    const vazby = await rest(`vlastnici_jednotek?jednotka_id=in.(${jednotky.join(',')})&select=jednotka_id,uzivatele(email,jmeno)`);

    // jeden e-mail na vlastníka (adresu) se všemi jeho položkami
    const prijemci = {};
    for (const u of udalosti) for (const v of vazby.filter(v => v.jednotka_id === u.jednotka_id && v.uzivatele?.email)) {
      (prijemci[v.uzivatele.email] ||= []).push(u);
    }
    const bez_uctu = [...new Set(udalosti.filter(u => !vazby.some(v => v.jednotka_id === u.jednotka_id)).map(u => `${u.jednotky.objekty.nazev} ${u.jednotky.oznaceni}`))];

    const portal = new URL('/portal-vlastniku/vybaveni/', req.url).toString();
    const odeslane = new Set();
    for (const [email, list] of Object.entries(prijemci)) {
      const radky = list.map(u => {
        const o = u.jednotky.objekty;
        const lhuta = plusDni(u.stav === 'navrh' ? o.lhuta_namitka : o.lhuta_vyzva);
        const co = u.stav === 'navrh'
          ? `Návrh doplnit vybavení nad roční limit. Pokud do ${datum(lhuta)} nevznesete námitku, platí, že souhlasíte (čl. 7 odst. 2 písm. b smlouvy).`
          : `Výzva k výměně vybavení (čl. 6 odst. 9 smlouvy). Pokud ji do ${datum(lhuta)} nezajistíte sami, zajistí ji provozovatel a cenu započte proti ${o.vyplata_popis}.`;
        return { u, o, lhuta, co };
      });
      const html = `<div style="font-family:Arial,sans-serif;font-size:15px;line-height:1.55;color:#231204">
        <p>Dobrý den,</p><p>v portálu vlastníků čeká na vaše vyjádření:</p>
        ${radky.map(({ u, o, co }) => `<div style="border:1px solid #E3D7C9;border-radius:6px;padding:12px 14px;margin:0 0 12px">
          <b>${esc(o.nazev)} · ${esc(u.jednotky.oznaceni)}</b><br>
          <b>${esc(u.nazev)}</b>${u.ks > 1 ? ` · ${u.ks} ks` : ''} · ${kc(u.cena * u.ks)}<br>
          ${u.duvod ? `Důvod: ${esc(u.duvod)}<br>` : ''}${u.doklad ? `Cena dle: ${esc(u.doklad)}<br>` : ''}
          <span style="color:#6E6157">${esc(co)}</span></div>`).join('')}
        <p><a href="${portal}" style="display:inline-block;background:#8E2429;color:#fff;padding:10px 18px;border-radius:999px;text-decoration:none;font-weight:bold">Otevřít portál a vyjádřit se</a></p>
        <p style="color:#6E6157;font-size:13px">Na tento e-mail můžete i odpovědět.<br>Nord Moravia Resorts · finance@nordmoraviaresorts.cz</p></div>`;
      const text = 'Dobrý den,\n\nv portálu vlastníků čeká na vaše vyjádření:\n\n' + radky.map(({ u, o, co }) =>
        `${o.nazev} ${u.jednotky.oznaceni}: ${u.nazev} – ${kc(u.cena * u.ks)}\n${u.duvod || ''}\n${co}`).join('\n\n') + `\n\nPortál: ${portal}\n\nNord Moravia Resorts`;
      await poslat({ to: [email], subject: `Vybavení apartmánu – prosíme o vyjádření (${radky.length})`, html, text });
      for (const { u, lhuta } of radky) {
        if (odeslane.has(u.id)) continue;
        odeslane.add(u.id);
        await rest(`udalosti?id=eq.${u.id}`, { method: 'PATCH', body: { upozorneno: new Date().toISOString(), lhuta } });
      }
    }
    return json({ odeslano: odeslane.size, bez_uctu, dne: datumISO() });
  } catch (e) {
    console.error(e);
    return json({ chyba: e.message }, 500);
  }
};
