// Testy prodeje dárkových poukazů (bez sítě: Comgate v ukázkovém režimu, objednávky do dočasné složky).
// Spuštění: npm run test:poukazy
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.OBJEDNAVKY_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'poukazy-'));
process.env.COMGATE_DEMO = '1';
delete process.env.COMGATE_SECRET; delete process.env.COMGATE_MERCHANT_ID; delete process.env.RESEND_API_KEY;

// upozornění recepci jde přes fetch na web – tady ho jen zaznamenáme
const odeslano = [];
const puvodniFetch = globalThis.fetch;
globalThis.fetch = async (url, o = {}) => {
  if (String(url).startsWith('http://test.local')) { odeslano.push(Object.fromEntries(new URLSearchParams(o.body))); return new Response('ok'); }
  return puvodniFetch(url, o);
};

const { default: poukaz } = await import('../netlify/functions/poukaz.mjs');
const { default: comgate } = await import('../netlify/functions/poukaz-comgate.mjs');
const { polozka, novyKod, platnostDo, vyridPoukaz, pdfPoukazu, KATALOG, balickyPoukazy, _nastavCenyBalicku } = await import('../netlify/lib/poukazy.mjs');
// ceny balíčků jako z Previo (build): polopenze 2 noci 4 921 Kč, relax 2 noci 10 042 Kč (příplatek 5 390 Kč)
_nastavCenyBalicku({ ceny: { polopenze: { cena: 4921, noci: 2 }, 'relax-polopenze': { cena: 10042, noci: 2 } } });
const { nactiObjednavku } = await import('../netlify/lib/objednavky.mjs');

let ok = 0;
const test = async (nazev, fn) => { try { await fn(); ok++; console.log('  ✓ ' + nazev); } catch (e) { console.error('  ✗ ' + nazev + '\n    ' + e.message); process.exitCode = 1; } };
const post = body => poukaz(new Request('http://test.local/.netlify/functions/poukaz', { method: 'POST', body: JSON.stringify(body) }));
const zaklad = { polozka: 'wr-dva', ks: 2, doruceni: 'email', obdarovany: 'Jana Nováková', souhlas: true,
  kupujici: { jmeno: 'Petr', prijmeni: 'Testovací', email: 'petr@example.com', telefon: '777000000' } };

console.log('Katalog a kódy');
await test('položka bez ceny se neprodává', () => { assert.equal(polozka('w120'), null); assert.ok(polozka('w90')); });
await test('univerzální varianta dědí šablonu a přepis z druhu', () => { const p = polozka('wr-dva'); assert.equal(p.sablona, 'wellness.pdf'); assert.equal(p.strana, 4); assert.equal(p.prepis, true); });
await test('kód má tvar CD-XXXX-XXXX bez zaměnitelných znaků', () => { for (let i = 0; i < 200; i++) assert.match(novyKod(), /^CD-[A-HJKMNP-Z2-9]{4}-[A-HJKMNP-Z2-9]{4}$/); });
await test('platnost je za 12 měsíců', () => assert.equal(platnostDo(new Date('2026-12-11T12:00:00Z')), '2027-12-11'));

console.log('Pobytové balíčky');
await test('cena podle počtu nocí: příplatek + noci (zaokrouhleno na desítky nahoru)', () => {
  assert.equal(polozka('b:polopenze:2').cena, 4930);
  assert.equal(polozka('b:polopenze:3').cena, 7390);                 // 4921 / 2 × 3
  assert.equal(polozka('b:relax-polopenze:3').cena, 12370);         // 5390 + (10042 − 5390) / 2 × 3
});
await test('balíček bez ceny z Previo se nenabízí, mimo rozsah nocí taky ne', () => {
  assert.equal(polozka('b:zimni:2'), null);
  assert.equal(polozka('b:polopenze:9'), null);
  assert.deepEqual(balickyPoukazy().map(b => b.id), ['polopenze', 'relax-polopenze']);
});
await test('poukaz na balíček nese poznámku o doplatku a platnost nejdéle do konce balíčku', () => {
  const p = polozka('b:polopenze:2');
  assert.match(p.poznamka, /doplácí rozdíl/); assert.ok(p.platnost_max <= platnostDo());
});

console.log('Objednávka');
await test('chybějící údaje → chyba pro zákazníka', async () => {
  const r = await (await post({ ...zaklad, kupujici: { jmeno: 'Petr' } })).json();
  assert.equal(r.ok, false); assert.match(r.chyba, /Vyplňte/);
});
await test('pošta vyžaduje adresu', async () => {
  const r = await (await post({ ...zaklad, doruceni: 'posta' })).json();
  assert.equal(r.ok, false); assert.match(r.chyba, /adresu/);
});
await test('bez souhlasu s podmínkami nelze', async () => {
  const r = await (await post({ ...zaklad, souhlas: false })).json();
  assert.equal(r.ok, false);
});
await test('cenu počítá server z katalogu (2 × varianta + poštovné)', async () => {
  const r = await (await post({ ...zaklad, doruceni: 'posta', adresa: { ulice: 'Hlavní 1', mesto: 'Šumperk', psc: '78701' } })).json();
  assert.equal(r.ok, true);
  const o = await nactiObjednavku(r.obj);
  const posta = KATALOG.doruceni.find(d => d.id === 'posta').cena;
  assert.equal(o.cena, 2 * polozka('wr-dva').cena + posta);
});

console.log('Platba a vyřízení');
let obj, t;
await test('návrat z brány → zaplaceno, 2 kódy, upozornění recepci', async () => {
  const r = await (await post(zaklad)).json();
  ({ obj, t } = r);
  const res = await comgate(new Request(`http://test.local/.netlify/functions/poukaz-comgate?obj=${obj}&t=${t}`));
  assert.equal(res.status, 303);
  assert.equal(res.headers.get('Location'), `/cerveny-dvur/poukazy.html?obj=${obj}&t=${t}`);
  const o = await nactiObjednavku(obj);
  assert.equal(o.stav, 'zaplaceno'); assert.equal(o.kody.length, 2);
  assert.ok(odeslano.some(f => f['form-name'] === 'poukaz' && f.objednavka === obj && f.kody.includes(o.kody[0]) && f.pdf.includes('pdf=1') && f.subject.includes(o.kody[0]) && /PŘIPRAVIT|nic nedělat/.test(f.subject)));
});
await test('návrat na doméně resortcervenydvur.cz vede na /poukazy.html (bez složky)', async () => {
  const res = await comgate(new Request(`https://resortcervenydvur.cz/.netlify/functions/poukaz-comgate?obj=${obj}&t=${t}`));
  assert.equal(res.headers.get('Location'), `/poukazy.html?obj=${obj}&t=${t}`);
  const { naWebu, webFormularu } = await import('../netlify/lib/resorty.mjs');
  assert.equal(naWebu('https://www.vila-republika.cz/', '/vila-republika/rezervace.html'), '/rezervace.html');
  assert.equal(webFormularu('https://resortcervenydvur.cz'), 'https://nordmoraviaresorts.cz');
});
await test('opakovaný výsledek nic nezdvojí (kódy zůstanou)', async () => {
  const o = await nactiObjednavku(obj); const kody = o.kody.join();
  await vyridPoukaz(o, 'PAID');
  assert.equal((await nactiObjednavku(obj)).kody.join(), kody);
});
await test('push bez správného secretu se odmítne', async () => {
  const res = await comgate(new Request('http://test.local/.netlify/functions/poukaz-comgate', { method: 'POST', body: new URLSearchParams({ refId: obj, transId: 'x', secret: 'spatne' }) }));
  assert.equal(res.status, 401);
});
await test('společná URL /comgate předá push poukazu (a ten ověří secret)', async () => {
  const { default: spolecna } = await import('../netlify/functions/comgate.mjs');
  const res = await spolecna(new Request('http://test.local/.netlify/functions/comgate', { method: 'POST', body: new URLSearchParams({ refId: obj, transId: 'x', secret: 'spatne' }) }));
  assert.equal(res.status, 401);
  const nezname = await spolecna(new Request('http://test.local/.netlify/functions/comgate', { method: 'POST', body: new URLSearchParams({ refId: 'neexistuje', secret: 'x' }) }));
  assert.equal(await nezname.text(), 'code=0&message=OK');
});
await test('cizí token stav neprozradí', async () => {
  const res = await poukaz(new Request(`http://test.local/.netlify/functions/poukaz?obj=${obj}&t=spatne`));
  assert.equal(res.status, 404);
});
await test('PDF: titulní strana + strana na každý poukaz', async () => {
  const res = await poukaz(new Request(`http://test.local/.netlify/functions/poukaz?obj=${obj}&t=${t}&pdf=1`));
  assert.equal(res.headers.get('Content-Type'), 'application/pdf');
  const { PDFDocument } = await import('pdf-lib');
  const d = await PDFDocument.load(Buffer.from(await res.arrayBuffer()));
  assert.equal(d.getPageCount(), 3);
});
await test('všechny prodávané položky jdou vygenerovat do PDF', async () => {
  const ids = [...KATALOG.druhy.flatMap(dr => dr.polozky.filter(x => x.cena > 0).map(x => x.id)), ...balickyPoukazy().flatMap(b => b.noci.map(n => n.id))];
  for (const id of ids) await pdfPoukazu({ polozka: polozka(id), ks: 1, kody: [novyKod()], platnost: platnostDo(), obdarovany: 'Žluťoučký Kůň' });
});

console.log(process.exitCode ? '\nNěco selhalo.' : `\nVšechno prošlo (${ok}).`);
