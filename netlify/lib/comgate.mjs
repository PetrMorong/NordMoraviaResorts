// Platební brána Comgate (REST API v2.0, https://apidoc.comgate.cz/api/rest/).
//
// Proměnné prostředí (Netlify → Site configuration → Environment variables):
//   COMGATE_MERCHANT_ID   Merchant ID z klientského portálu (Propojení obchodu)
//   COMGATE_SECRET        Secret z téhož místa – jen na Netlify / v .env, nikdy do gitu
//   COMGATE_ENV           test (výchozí) | prod – v testu se zakládají testovací platby (test: true)
//   COMGATE_DEMO=1        lokálně bez přístupů: brána se jen předstírá a platba je hned zaplacená
//
// V portálu Comgate nastavit „URL pro předání výsledku platby“ (push) na
//   https://nordmoraviaresorts.cz/.netlify/functions/poukaz-comgate
// Návratové URL posíláme u každé platby zvlášť, v portálu mohou zůstat výchozí.
const API = 'https://payments.comgate.cz/v2.0';
const env = k => (process.env[k] || '').trim();

export const comgateDemo = () => !comgateZapnuto() && env('COMGATE_DEMO') === '1';
export const comgateZapnuto = () => !!(env('COMGATE_MERCHANT_ID') && env('COMGATE_SECRET'));
export const comgateTest = () => env('COMGATE_ENV') !== 'prod';
export const NAZEV_BRANY = 'Comgate';
export const overSecret = s => comgateZapnuto() && s === env('COMGATE_SECRET');

const auth = () => 'Basic ' + Buffer.from(`${env('COMGATE_MERCHANT_ID')}:${env('COMGATE_SECRET')}`).toString('base64');

async function call(method, path, body) {
  const res = await fetch(API + path, {
    method,
    headers: { Authorization: auth(), Accept: 'application/json', ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(15000),
  });
  const t = await res.text();
  let d; try { d = JSON.parse(t); } catch { d = { message: t }; }
  if (!res.ok || (d.code !== undefined && +d.code !== 0)) throw new Error(`Comgate ${method} ${path}: ${res.status} ${d.code ?? ''} ${d.message || t}`.trim());
  return d;
}

/**
 * Založí platbu. castka v Kč. Vrací { transId, redirect } – na redirect pošleme prohlížeč zákazníka.
 * navrat = URL, kam se zákazník vrátí (zaplaceno, zrušeno i nevyřízeno).
 */
export async function zalozPlatbu({ castka, refId, label, email, jmeno, navrat }) {
  if (comgateDemo()) return { transId: 'DEMO-' + refId, redirect: navrat };
  const d = await call('POST', '/payment.json', {
    price: Math.round(castka * 100), curr: 'CZK', label: String(label).slice(0, 16), refId: String(refId),
    method: 'ALL', email, fullName: String(jmeno).slice(0, 100), country: 'CZ', lang: 'cs',
    category: 'OTHER', test: comgateTest(), expirationTime: '1h',
    url_paid: navrat, url_cancelled: navrat, url_pending: navrat,
  });
  return { transId: d.transId, redirect: d.redirect };
}

/** Stav platby přímo z brány: PENDING | PAID | CANCELLED | AUTHORIZED. */
export async function stavPlatby(transId) {
  if (comgateDemo() || /^DEMO-/.test(transId)) return { status: 'PAID', test: true };
  const d = await call('GET', `/payment/transId/${encodeURIComponent(transId)}.json`);
  return { status: d.status, test: String(d.test) === 'true', castka: d.price / 100, metoda: d.method };
}

/** Vrácení peněz (castka v Kč, může být částečná). */
export const vratPlatbu = (transId, castka) => call('POST', '/refund.json', { transId, amount: Math.round(castka * 100), test: comgateTest() });
