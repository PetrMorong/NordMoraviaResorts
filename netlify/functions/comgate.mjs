// Comgate → web: JEDINÁ „URL pro předání výsledku platby“ pro celý obchod (portál Comgate jinou nemá):
//   https://nordmoraviaresorts.cz/.netlify/functions/comgate
// Podle objednávky (refId) předá notifikaci správné části webu. Teď platí přes Comgate jen dárkové poukazy;
// až půjdou přes Comgate i rezervace, přidat sem větev pro jejich typ objednávky.
// Secret ověřuje až cílová obsluha; neznámá objednávka → „OK“, ať to Comgate zbytečně neopakuje.
import { nactiObjednavku } from '../lib/objednavky.mjs';
import poukaz from './poukaz-comgate.mjs';

const ok = () => new Response('code=0&message=OK', { headers: { 'Content-Type': 'application/x-www-form-urlencoded' } });

export default async (req) => {
  if (req.method !== 'POST') return new Response('Comgate push – jen POST', { status: 405 });
  const body = await req.text();
  const o = await nactiObjednavku(new URLSearchParams(body).get('refId')).catch(() => null);
  const dal = h => h(new Request(req.url, { method: 'POST', body, headers: req.headers }));
  if (o?.typ === 'poukaz') return dal(poukaz);
  return ok();
};
