// Pobytové balíčky v Previo (jen čtení) – co vrací Hotel.getStayPackages.
// Použití: node scripts/previo-balicky.mjs [cerveny-dvur|vila-republika]
// Klíč se bere z .env (PREVIO_API_KEY, u Vily PREVIO_API_KEY_VR). Nic se nezapisuje do Previo ani do webu.
// Surová odpověď se uloží do previo-balicky.xml (je v .gitignore, necommitovat).
import fs from 'node:fs';
for (const l of (fs.existsSync('.env') ? fs.readFileSync('.env', 'utf8') : '').split(/\r?\n/)) {
  const m = l.match(/^([A-Z0-9_]+)=[ \t]*(.*)$/); if (m && !process.env[m[1]]) process.env[m[1]] = m[2];
}
process.env.PREVIO_LIVE = process.env.PREVIO_LIVE_VR = '1';
const { resort } = await import('../netlify/lib/resorty.mjs');
const { previo, tags, val } = await import('../netlify/lib/previo.mjs');

const r = resort(process.argv[2] || 'cerveny-dvur');
const zkus = async (popis, fn) => { try { return await fn(); } catch (e) { console.log(`  ! ${popis}: ${e.message.slice(0, 300)}`); return ''; } };

console.log(`\n${r.nazev} – pobytové balíčky v Previo\n`);
let xml = await zkus('Hotel.getStayPackages (cs)', () => previo(r, 'Hotel.getStayPackages', '<lanId>1</lanId>'));
if (!xml) xml = await zkus('Hotel.getStayPackages', () => previo(r, 'Hotel.getStayPackages', ''));
if (!xml) { console.log('\nPrevio nevrátilo nic – pošlete mi prosím výpis výše.'); process.exit(1); }

fs.writeFileSync('previo-balicky.xml', xml);
// přehled: každý prvek se styId = jeden balíček
const jmena = [...new Set([...xml.matchAll(/<(\w+)[\s>]/g)].map(m => m[1]))];
const kandidati = jmena.map(n => [n, tags(xml, n).filter(b => (b.match(/<styId>/g) || []).length === 1)]).sort((a, b) => b[1].length - a[1].length);
const [prvek, bloky] = kandidati[0] || ['?', []];
console.log(`Prvek balíčku: <${prvek}>`);
console.log(`Nalezeno balíčků: ${bloky.length}`);
for (const b of bloky) console.log(`  ${val(b, 'styId').padEnd(8)} ${val(b, 'name') || val(b, 'title') || '(bez názvu)'}`);
const cms = (r.B || []).map(b => `${b.nazev} = ${b.previo_stay_id || '—'}`);
console.log('\nBalíčky v CMS (Previo ID):\n  ' + cms.join('\n  '));
console.log(`\nSurová odpověď (${xml.length} znaků) je v souboru previo-balicky.xml – pošlete mi ji prosím.`);
console.log('\nUkázka začátku odpovědi:\n' + xml.replace(/></g, '>\n<').split('\n').slice(0, 60).join('\n'));
