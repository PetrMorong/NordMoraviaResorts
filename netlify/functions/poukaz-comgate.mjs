// Comgate → web: výsledek platby za dárkový poukaz.
//
// GET  ?obj=&t=  návrat zákazníka z platební brány (url_paid / url_cancelled / url_pending) → stav ověříme u brány
//                a pošleme ho na děkovnou stránku /cerveny-dvur/poukazy.html?obj=…&t=…
// POST           push notifikace na pozadí („URL pro předání výsledku platby“ v portálu Comgate):
//                formulář s transId, refId, status, secret… Parametrům nevěříme – ověříme secret a stav si vyžádáme z API.
//                Odpověď „code=0&message=OK“ = přijato (jinak to Comgate zkouší znovu).
import { nactiObjednavku } from '../lib/objednavky.mjs';
import { overSecret, stavPlatby } from '../lib/comgate.mjs';
import { vyridPoukaz } from '../lib/poukazy.mjs';
import { naWebu } from '../lib/resorty.mjs';

const STRANKA = '/cerveny-dvur/poukazy.html';
let adresa = ''; // URL požadavku – na resortcervenydvur.cz je stránka /poukazy.html
const presmeruj = q => new Response(null, { status: 303, headers: { Location: naWebu(adresa, STRANKA) + q, 'Cache-Control': 'no-store' } });
const ok = () => new Response('code=0&message=OK', { headers: { 'Content-Type': 'application/x-www-form-urlencoded' } });

export default async (req) => {
  adresa = req.url;
  if (req.method === 'POST') {
    const p = Object.fromEntries(new URLSearchParams(await req.text()));
    if (!overSecret(p.secret)) { console.warn('Comgate push: neplatný secret', p.transId); return new Response('code=1&message=Unauthorized', { status: 401 }); }
    const o = await nactiObjednavku(p.refId);
    if (!o || o.typ !== 'poukaz') return ok(); // cizí nebo neznámá platba – nic dalšího nezkoušet
    if (o.transId && p.transId !== o.transId) return ok(); // starší pokus o platbu
    try {
      const s = await stavPlatby(p.transId);
      await vyridPoukaz(o, s.status, s);
      return ok();
    } catch (e) {
      console.error('Comgate push: stav se nepodařilo ověřit', o.obj, e.message);
      return new Response('code=1&message=Error', { status: 500 }); // Comgate notifikaci zopakuje
    }
  }
  const u = new URL(req.url).searchParams;
  const o = await nactiObjednavku(u.get('obj'));
  if (!o || o.typ !== 'poukaz' || o.t !== u.get('t')) return presmeruj('?platba=neznama');
  if (o.transId && o.stav !== 'zaplaceno') {
    try { const s = await stavPlatby(o.transId); await vyridPoukaz(o, s.status, s); }
    catch (e) { console.error('Návrat z Comgate: stav se nepodařilo ověřit', o.obj, e.message); } // stránka se zeptá znovu
  }
  return presmeruj(`?obj=${o.obj}&t=${o.t}`);
};
