// Testy úklidů a napojení na Previo (bez sítě: Previo i databáze jsou napodobené).
// Spuštění: npm run test:uklid
import assert from 'node:assert/strict';

Object.assign(process.env, { SUPABASE_URL: 'http://db.local', SUPABASE_ANON_KEY: 'a', SUPABASE_SERVICE_ROLE_KEY: 's', PREVIO_API_KEY: 'test', PREVIO_URL: 'http://previo.local/' });
for (const k of ['PREVIO_JEN_CIST', 'PREVIO_UKLID_ZAPIS', 'PREVIO_UKLID_ZAPIS_VR', 'PREVIO_API_KEY_VR', 'PREVIO_HOTEL_ID', 'PREVIO_HOTEL_ID_VR']) delete process.env[k];

const volani = []; let db = {}, previoPokoje = [], previoXml = '<reservations></reservations>', previoPada = false, prihlaseny = null;
globalThis.fetch = async (url, o = {}) => {
  const u = new URL(url), m = o.method || 'GET', body = o.body && o.body[0] !== '<' ? JSON.parse(o.body) : o.body; volani.push({ m, cesta: u.pathname, hledat: u.search, body });
  const J = (x, s = 200) => new Response(JSON.stringify(x), { status: s });
  if (u.host === 'previo.local') {
    if (previoPada) return new Response('chyba', { status: 500 });
    if (u.pathname.endsWith('/clean-statuses')) return J({});
    return u.pathname === '/rest/rooms' ? J(previoPokoje) : new Response(previoXml);
  }
  if (u.pathname === '/auth/v1/user') return prihlaseny ? J({ id: prihlaseny.id }) : J({}, 401);
  const t = u.pathname.split('/').pop();
  if (m !== 'GET') return J(null);
  if (t === 'uzivatele') return J([{ ...prihlaseny, tenant_id: 'nmr' }]);
  if (t === 'clenstvi') return J([{ role: prihlaseny.role }]);
  if (t === 'provozni_objekty') return J([{ objekt_id: 'rapotin' }]);
  return J(u.search.includes('previo_klic=in') ? [] : db[t] || []);
};
const { naplanuj, rozdil, sparuj, rezervaceZXml, nedopsane, stavProPrevio, synchronizuj, zapisStav, dnesPraha, posun } = await import('../netlify/lib/uklid-previo.mjs');
const { default: api } = await import('../netlify/functions/portal-uklid.mjs');

let ok = 0;
const test = async (nazev, fn) => { volani.length = 0; try { await fn(); ok++; console.log('  ✓ ' + nazev); } catch (e) { console.error('  ✗ ' + nazev + '\n    ' + e.message); process.exitCode = 1; } };
const D = dnesPraha(), pobyt = (klic, jednotka, od, doo, x = {}) => ({ klic, zdroj: 'previo', jednotka, od: posun(D, od) + 'T14:00:00', do: posun(D, doo) + 'T10:00:00', hoste: 2, ...x });
const rez = (id, stav, pokoj, od, doo, hoste = 2) => `<reservation><comId>${id}</comId><resId>9${id}</resId><term><from>${posun(D, od)} 14:00:00</from><to>${posun(D, doo)} 10:00:00</to></term><status><statusId>${stav}</statusId></status>${'<guest><firstName>Tajný</firstName><lastName>Host</lastName><guestCategory><guaId>1</guaId></guestCategory></guest>'.repeat(hoste)}${pokoj ? `<object><objId>${pokoj}</objId><name>P</name></object>` : ''}<objectKind><obkId>5</obkId></objectKind></reservation>`;

await test('odjezd udělá úklid a ví o příjezdu tentýž den', () => {
  const p = naplanuj({ objekt: 'rapotin', dnes: D, pobyty: [pobyt('1', 'A', -2, 1), pobyt('2', 'A', 1, 3, { hoste: 4 }), pobyt('3', 'B', 1, 4)] });
  assert.equal(p.length, 3); assert.equal(p[0].datum, posun(D, 1)); assert.equal(p[0].dalsi_prijezd, posun(D, 1) + 'T14:00:00'); assert.equal(p[0].dalsi_hoste, 4); assert.equal(p[1].dalsi_prijezd, null);
});
await test('průběžný úklid každé 3 noci, ne v den odjezdu', () => {
  const p = naplanuj({ objekt: 'rapotin', dnes: D, prubeznyDny: 3, pobyty: [pobyt('1', 'A', 0, 6)] });
  assert.deepEqual(p.map(x => [x.typ, x.datum]), [['odjezd', posun(D, 6)], ['prubezny', posun(D, 3)]]);
});
await test('pobyt vlastníka zadaný i v Previo se nepočítá dvakrát', () => {
  const p = naplanuj({ objekt: 'rapotin', dnes: D, pobyty: [pobyt('1', 'A', 0, 3), pobyt('pobyt:x', 'A', 0, 3, { zdroj: 'pobyt' }), pobyt('pobyt:y', 'B', 0, 3, { zdroj: 'pobyt' })] });
  assert.deepEqual(p.map(x => x.previo_klic), ['1:o', 'pobyt:y:o']);
});
await test('změny rezervace: posun, zrušení, obnovení; hotové a ručně zrušené zůstávají', () => {
  const plan = naplanuj({ objekt: 'rapotin', dnes: D, pobyty: ['a', 'b', 'c', 'd'].map(k => pobyt(k, 'A' + k, 0, 2)) });
  const je = (k, x) => ({ ...plan.find(p => p.previo_klic === k + ':o'), id: k, stav: 'ceka', zrusila_sync: false, ...x });
  const r = rozdil({ plan, dnes: D, je: [je('a', { datum: posun(D, 1), odjezd: posun(D, 1) + 'T10:00:00' }), je('b', { stav: 'hotovo', hoste: 9 }), je('c', { stav: 'zruseno' }), je('d', { stav: 'zruseno', zrusila_sync: true }),
    { id: 'pryc', previo_klic: 'zz:o', zdroj: 'previo', stav: 'ceka', datum: D }, { id: 'bezi', previo_klic: 'yy:o', zdroj: 'previo', stav: 'probiha', datum: D }] });
  assert.equal(r.pridat.length, 0);
  assert.deepEqual(r.zmenit, [{ id: 'a', zmena: { datum: posun(D, 2), odjezd: posun(D, 2) + 'T10:00:00' } }, { id: 'd', zmena: { stav: 'ceka', zrusila_sync: false } }, { id: 'pryc', zmena: { stav: 'zruseno', zrusila_sync: true } }]);
});
await test('z rezervací se berou jen skutečné pobyty a žádná jména', () => {
  const r = rezervaceZXml([rez(1, 2, 11, 0, 2, 3), rez(2, 7, 11, 0, 2), rez(3, 1, 11, 0, 2), rez(4, 9, null, -1, 0)].join(''));
  assert.deepEqual(r.map(x => [x.id, x.pokoj, x.hoste]), [['1', 11, 3], ['4', null, 2]]); assert.ok(!JSON.stringify(r).includes('Tajný'));
});
await test('páruje jen přesný a jednoznačný název', () => {
  const P = (id, nazev) => ({ id, nazev });
  assert.deepEqual(sparuj([{ id: 'a', oznaceni: 'Apartmán 1' }, { id: 'b', oznaceni: '267/2' }, { id: 'c', oznaceni: 'X' }, { id: 'd', oznaceni: 'Y', previo_pokoj: 5 }], [P(1, 'APARTMAN 1'), P(2, 'Byt 2'), P(3, 'x'), P(4, 'X'), P(5, 'Y')]), [{ id: 'a', previo_pokoj: 1 }]);
});
await test('stav pro recepci: hotovo, kontrola, vráceno', () => assert.deepEqual([stavProPrevio('hotovo', false), stavProPrevio('hotovo', true), stavProPrevio('zkontrolovano', true), stavProPrevio('vraceno', true), stavProPrevio('probiha', true)], [2, 3, 2, 1, null]));
await test('opakovaný zápis nepřepíše novější odjezd', () => assert.deepEqual(nedopsane([{ id: 1, jednotka_id: 'A', datum: '2026-01-01', stav: 'hotovo' }, { id: 2, jednotka_id: 'A', datum: '2026-01-02', stav: 'ceka' }, { id: 3, jednotka_id: 'B', datum: '2026-01-02', stav: 'hotovo' }, { id: 4, jednotka_id: 'C', datum: '2026-01-02', stav: 'hotovo', previo_stav: 2 }], false).map(x => x.id), [3]));

await test('celá synchronizace: spáruje, založí úklid, nic nezapíše do Previa', async () => {
  db = { jednotky: [{ id: 'j1', oznaceni: 'Byt 1', previo_pokoj: null, previo_uklid: null }] }; previoPokoje = [{ roomId: 11, name: 'Byt 1', roomCleanStatusId: 1 }]; previoXml = rez(1, 3, 11, -2, 0) + rez(2, 2, 12, 0, 3) + rez(3, 2, null, 0, 3);
  const v = await synchronizuj('rapotin'); assert.equal(v.ok, true); assert.equal(v.pridano, 1); assert.match(v.zprava, /bez přiděleného pokoje: 1.*nespárované pokoje s rezervací: 1.*zápis do Previa je vypnutý/);
  assert.deepEqual(volani.find(x => x.m === 'PATCH' && x.cesta.endsWith('jednotky')).body, { previo_uklid: 1, previo_pokoj: 11 });
  const vlozeno = volani.find(x => x.m === 'POST' && x.cesta.endsWith('/uklidy')).body; assert.equal(vlozeno[0].jednotka_id, 'j1'); assert.ok(!JSON.stringify(volani.filter(x => x.cesta.startsWith('/rest/v1'))).includes('Tajný'));
  assert.ok(!volani.some(x => x.m === 'PUT'));
});
await test('když Previo spadne, nic se nezruší a hlášení je srozumitelné', async () => {
  previoPada = true; db.uklidy = [{ id: 'u', previo_klic: '1:o', zdroj: 'previo', stav: 'ceka', datum: D }];
  const v = await synchronizuj('rapotin'); previoPada = false; assert.equal(v.ok, false); assert.ok(!volani.some(x => x.cesta.endsWith('/uklidy'))); assert.match(v.zprava, /Previo neodpovědělo/);
});
const U = { id: '11111111-1111-4111-8111-111111111111', objekt_id: 'rapotin', jednotka_id: 'j1', stav: 'hotovo', prirazeno: 'jana', datum: D };
await test('zápis je vypnutý, dokud ho někdo nezapne; PREVIO_JEN_CIST ho přebije', async () => {
  db = { jednotky: [{ previo_pokoj: 11 }] }; assert.equal((await zapisStav(U, false)).duvod, 'vypnuto');
  process.env.PREVIO_UKLID_ZAPIS = '1'; process.env.PREVIO_JEN_CIST = '1'; assert.equal((await zapisStav(U, false)).zapsano, false); delete process.env.PREVIO_JEN_CIST; assert.ok(!volani.some(x => x.m === 'PUT'));
});
await test('zapnutý zápis pošle správný pokoj a stav', async () => {
  assert.deepEqual(await zapisStav(U, true), { zapsano: true, stav: 3 }); const p = volani.find(x => x.m === 'PUT'); assert.equal(p.cesta, '/rest/rooms/11/clean-statuses'); assert.deepEqual(p.body, { roomCleanStatusId: 3 });
});
await test('nepovedený zápis se poznamená k dalšímu pokusu', async () => { previoPada = true; assert.equal((await zapisStav(U, false)).duvod, 'chyba'); previoPada = false; assert.ok(volani.some(x => x.m === 'PATCH' && x.body.previo_chyba)); });
await test('práva: cizí úklid ani cizí resort nejde, pokoje vidí jen vedení', async () => {
  const post = b => api(new Request('http://x/', { method: 'POST', headers: { authorization: 'Bearer t' }, body: JSON.stringify(b) })).then(r => r.status);
  db = { uklidy: [U], jednotky: [{ previo_pokoj: 11 }] };
  assert.equal(await post({ akce: 'stav', id: U.id }), 401);
  prihlaseny = { id: 'eva', role: 'uklid' }; assert.equal(await post({ akce: 'stav', id: U.id }), 403); assert.equal(await post({ akce: 'nacist', objekt: 'vila' }), 403); assert.equal(await post({ akce: 'pokoje', objekt: 'rapotin' }), 403);
  prihlaseny = { id: 'jana', role: 'uklid' }; assert.equal(await post({ akce: 'stav', id: U.id }), 200);
  prihlaseny = { id: 'x', role: 'provozni' }; assert.equal(await post({ akce: 'pokoje', objekt: 'rapotin' }), 200); assert.equal(await post({ akce: 'stav', id: 'x;drop' }), 400);
});
console.log(`\n${ok} testů prošlo`);
