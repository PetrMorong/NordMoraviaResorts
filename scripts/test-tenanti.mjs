// Server a cizí provozovatel: npm run test:tenanti  (databáze je náhražka; pravidla v ní ověřuje supabase/testy/izolace_tenantu.sql)
import assert from 'node:assert/strict';
Object.assign(process.env, { SUPABASE_URL: 'https://db.test', SUPABASE_ANON_KEY: 'a', SUPABASE_SERVICE_ROLE_KEY: 's', PORTAL_TENANT: 'nmr' });
const J = (x, s = 200) => new Response(JSON.stringify(x), { status: s });
const BYT = { nmr: '11111111-1111-1111-1111-111111111111', jiny: '22222222-2222-2222-2222-222222222222' };
let ja, clen, zapisy;
globalThis.fetch = async (url, o = {}) => {
  const u = new URL(url), t = u.pathname.split('/').pop(), p = k => (u.searchParams.get(k) || '').replace('eq.', ''), m = o.method || 'GET';
  if (u.pathname === '/auth/v1/user') return J({ id: 'ja' });
  if (u.pathname.startsWith('/auth/v1/invite')) return J({ id: 'novy' });
  if (m !== 'GET') { zapisy.push([m, t, JSON.parse(o.body || 'null')]); return J([]); }
  if (t === 'uzivatele') return J(p('id') === 'ja' ? [{ id: 'ja', email: 'ja@x.cz', tenant_id: ja.tenant }] : [{ id: 'kolega', jmeno: 'Jana' }]);
  if (t === 'clenstvi') return J(p('uzivatel_id') === 'ja' ? (ja.role ? [{ role: ja.role }] : []) : clen[p('tenant_id')] ? [{ role: clen[p('tenant_id')] }] : []);
  if (t === 'objekty') return J(p('tenant_id') === 'nmr' ? [{ id: 'rapotin' }] : p('tenant_id') ? [{ id: 'cizi' }] : [{ id: 'rapotin' }, { id: 'cizi' }]);
  if (t === 'jednotky') return J(BYT[p('tenant_id')] === p('id') ? [{ id: p('id') }] : []);
  return J([]);
};
const pozvat = (await import('../netlify/functions/portal-pozvat.mjs')).default, imp = (await import('../netlify/functions/portal-finance-import.mjs')).default;
const volej = async (f, body) => { zapisy = []; const r = await f(new Request('https://portal.test/x', { method: 'POST', headers: { authorization: 'Bearer t' }, body: JSON.stringify(body) })); return { s: r.status, ...(await r.json()) }; };
const test = async (n, f) => { ja = { tenant: 'nmr', role: 'spravce' }; clen = {}; await f(); console.log('  ✓ ' + n); };

await test('správce nepozve do cizího resortu ani bytu', async () => {
  assert.equal((await volej(pozvat, { email: 'k@x.cz', role: 'uklid', objekty: ['cizi'] })).s, 403);
  assert.equal((await volej(pozvat, { email: 'k@x.cz', role: 'vlastnik', jednotka_id: BYT.jiny })).s, 403);
  assert.equal(zapisy.length, 0);
});
await test('pozvánka zapíše členství jen u vlastního provozovatele a cizí roli nepřevezme', async () => {
  clen = { jiny: 'spravce' };
  assert.equal((await volej(pozvat, { email: 'k@x.cz', role: 'uklid', objekty: ['rapotin'], jmeno: 'Přepsané' })).s, 200);
  assert.deepEqual(zapisy.find(z => z[1] === 'clenstvi')[2], { tenant_id: 'nmr', uzivatel_id: 'kolega', role: 'uklid' });
  assert.ok(!zapisy.some(z => z[1] === 'uzivatele'), 'jméno společného účtu se nepřepisuje');
});
await test('pozvánka vlastníka nesníží roli kolegy', async () => {
  clen = { nmr: 'provozni' };
  await volej(pozvat, { email: 'k@x.cz', role: 'vlastnik', jednotka_id: BYT.nmr });
  assert.equal(zapisy.find(z => z[1] === 'clenstvi')[2].role, 'provozni');
});
await test('správce jiného provozovatele nespustí import našich tržeb', async () => {
  ja = { tenant: 'jiny', role: 'spravce' }; assert.equal((await volej(imp, { mesic: '2026-11', nanecisto: true })).s, 403);
});
await test('bez členství není přístup', async () => { ja = { tenant: 'nmr', role: null }; assert.equal((await volej(pozvat, { email: 'k@x.cz' })).s, 403); });
