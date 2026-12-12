// Úklid v portálu: POST s přihlášením
//   { akce: "nacist", objekt }   načte odjezdy z Previo hned (tým objektu)
//   { akce: "pokoje", objekt }   seznam pokojů v Previo pro párování (vedení)
//   { akce: "stav",   id }       propíše recepci stav pokoje podle úklidu v databázi (kdo uklízel, nebo vedení)
import { serviceZapnuto, volajici, rest, json } from '../lib/supabase.mjs';
import { synchronizuj, pokoje, resortObjektu, cteSe, zapisStav } from '../lib/uklid-previo.mjs';

const VEDENI = ['provozni', 'spravce'];

export default async req => {
  if (req.method !== 'POST') return json({ chyba: 'Jen POST.' }, 405);
  if (!serviceZapnuto()) return json({ chyba: 'Na Netlify chybí SUPABASE_SERVICE_ROLE_KEY.' }, 503);
  const kdo = await volajici(req); if (!kdo) return json({ chyba: 'Přihlaste se prosím znovu.' }, 401);
  let b = {}; try { b = await req.json(); } catch { /* prázdné tělo */ }

  if (b.akce === 'stav') {
    if (!/^[0-9a-f-]{36}$/i.test(b.id || '')) return json({ chyba: 'Chybí úklid.' }, 400);
    const [u] = await rest(`uklidy?id=eq.${b.id}&select=id,objekt_id,jednotka_id,stav,prirazeno`);
    if (!u || !kdo.objekty.includes(u.objekt_id) || !(VEDENI.includes(kdo.role) || (kdo.role === 'uklid' && u.prirazeno === kdo.id))) return json({ chyba: 'K tomuto úklidu nemáte přístup.' }, 403);
    const [n] = await rest(`uklidy_nastaveni?objekt_id=eq.${u.objekt_id}&select=kontrola`);
    return json(await zapisStav(u, !!n?.kontrola));
  }

  if (!kdo.objekty.includes(b.objekt)) return json({ chyba: 'K tomuto resortu nemáte přístup.' }, 403);
  if (b.akce === 'nacist') {
    if (![...VEDENI, 'uklid', 'recepce'].includes(kdo.role)) return json({ chyba: 'Na tohle nemáte oprávnění.' }, 403);
    return json(await synchronizuj(b.objekt));
  }
  if (b.akce === 'pokoje') {
    if (!VEDENI.includes(kdo.role)) return json({ chyba: 'Jen pro vedení.' }, 403);
    const r = resortObjektu(b.objekt); if (!cteSe(r)) return json({ pripojeno: false, pokoje: [] });
    try { return json({ pripojeno: true, pokoje: (await pokoje(r)).map(({ id, nazev, druh }) => ({ id, nazev, druh })) }); }
    catch (e) { console.error('pokoje', e.message); return json({ chyba: 'Previo neodpovědělo. Zkontrolujte, že klíč má právo číst pokoje.' }, 502); }
  }
  return json({ chyba: 'Neznámá akce.' }, 400);
};
