// Plán úklidů z Previo a z pobytů vlastníků. Běží sám každých 15 minut přes den (časy jsou v UTC).
// Ruční načtení a zápis stavu pokoje řeší portal-uklid.mjs – plánované funkce se přes adresu volat nedají.
import { serviceZapnuto, rest, json } from '../lib/supabase.mjs';
import { synchronizuj } from '../lib/uklid-previo.mjs';

export const config = { schedule: '*/15 3-20 * * *' };

export default async () => {
  if (!serviceZapnuto()) return json({ chyba: 'Supabase není nastavené.' }, 503);
  const objekty = await rest('objekty?select=id');
  return json({ vysledek: await Promise.all(objekty.map(o => synchronizuj(o.id))) });
};
