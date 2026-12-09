/* =====================================================================
   Portál vlastníků NMR – provozní moduly
   pobyty vlastníků · dokumenty · závady/údržba · úklid/inventura · sklad · objednávky · výplaty
   Navazuje na app.js (DB, MODE, SB, OBJECTS, UNITS, INV, EVENTS, run, refresh…)
   ===================================================================== */
let POBYTY = [], DOKUMENTY = [], ZAVADY = [], INVENTURY = [], SKLAD = [], POHYBY = [], OBJEDNAVKY = [], KATEGORIE = {}, TEAM = {};
let ZAV_FILTER = 'otevrene', ZAV_OPEN = null, UKLID_UNIT = null, INV_STATE = {}, SKLAD_KAT = 'vse', VYPL_MESIC = null, ZAV_FILES = [], ZAV_AFTER = [], DOC_FILE = null;

const ROLE_LABEL = { vlastnik: 'Vlastník', recepce: 'Recepce', uklid: 'Úklid', udrzba: 'Údržba', restaurace: 'Vedoucí restaurace', provozni: 'Provozní', asistentka: 'Asistentka (doklady)', ucetni: 'Účetní (jen čtení)', spravce: 'Správce' };
const canBill = () => ['provozni', 'spravce'].includes(ME && ME.role);
const ZSTAV = { nove: ['bad', 'Nové'], prirazeno: ['warn', 'Přiřazeno'], resi_se: ['info', 'Řeší se'], hotovo: ['ok', 'Hotovo'], zruseno: ['mut', 'Zrušeno'] };
const PSTAV = { pozadavek: ['warn', 'Čeká na potvrzení'], potvrzeno: ['ok', 'Potvrzeno'], zamitnuto: ['bad', 'Nelze – viz odpověď'], zruseno: ['mut', 'Zrušeno'] };
const SKAT = { pradlo: 'Prádlo', vybaveni: 'Vybavení', spotrebni: 'Spotřební', udrzba: 'Údržba' };
const DTYP = { smlouva: 'Smlouva', dodatek: 'Dodatek', protokol: 'Předávací protokol', pojistka: 'Pojistka', revize: 'Revize', vyuctovani: 'Vyúčtování', jine: 'Jiné' };
const pill = (c, t) => `<span class="pill ${c}"><span class="dot"></span>${esc(t)}</span>`;
const inProvoz = u => u.since && u.since <= today();
const objUnits = objId => UNITS.filter(u => u.obj === objId);
const userName = id => { for (const o in TEAM) { const p = TEAM[o].find(x => x.id === id); if (p) return p.jmeno; } return ME && id === ME.id ? 'já' : '–'; };

/* ---------- záložky podle role ---------- */
function adminTabs() {
  const r = ME.role, t = [];
  if (r === 'uklid') return [['uklid', 'Úklid a inventura'], ['zavady', 'Závady']];
  if (r === 'udrzba') return [['zavady', 'Závady a úkoly'], ['sklad', 'Sklad']];
  t.push(['|p', 'Provoz'], ['zavady', 'Závady'], ['uklid', 'Úklid'], ['pobyty', 'Pobyty vlastníků'], ['sklad', 'Sklad'], ['objednavky', 'Objednávky']);
  t.push(['|v', 'Vybavení vlastníků'], ['hlaseni', 'Nahlásit / vyúčtovat'], ['standard', 'Doplnit do všech'], ['pripady', 'Případy'], ['soupisy', 'Soupisy'], ['vzor', 'Standard']);
  t.push(['|f', 'Správa'], ['vyplaty', 'Výplaty'], ['dokumenty', 'Dokumenty']);
  if (r === 'spravce') t.push(['lide', 'Jednotky a lidé']);
  return t;
}
function defaultTab() { return ME.role === 'uklid' ? 'uklid' : 'zavady'; }
function tabCount(k, openEvents) {
  const ids = adminUnits().map(u => u.id);
  const n = k === 'pripady' ? openEvents.length
    : k === 'zavady' ? zavadyFor().filter(z => ['nove', 'prirazeno', 'resi_se'].includes(z.stav)).length
    : k === 'pobyty' ? POBYTY.filter(p => p.stav === 'pozadavek' && (ids.includes(p.unit) || adminObjects().some(o => o.id === p.cilObj))).length
    : k === 'sklad' ? skladFor().filter(s => s.skladem < s.minimum).length : 0;
  return n ? `<span class="cnt">${n}</span>` : '';
}
function opsTiles(units) {
  const z = zavadyFor(), mine = z.filter(x => x.prirazeno === ME.id && !['hotovo', 'zruseno'].includes(x.stav));
  return `<div class="tiles">
    <div class="tile"><div class="k">Otevřené závady</div><div class="v tabular">${z.filter(x => ['nove', 'prirazeno', 'resi_se'].includes(x.stav)).length}</div></div>
    <div class="tile"><div class="k">Moje úkoly</div><div class="v tabular">${mine.length}</div></div>
    <div class="tile"><div class="k">Urgentní</div><div class="v tabular">${z.filter(x => x.priorita === 'urgentni' && !['hotovo', 'zruseno'].includes(x.stav)).length}</div></div>
    <div class="tile"><div class="k">Dochází ve skladu</div><div class="v tabular">${skladFor().filter(s => s.skladem < s.minimum).length}</div></div></div>`;
}
function afterAdminRender() {
  if (ADMIN_TAB === 'zavady') zavFormSync();
  if (ADMIN_TAB === 'uklid' && UKLID_UNIT) invSync();
}

/* =====================================================================
   NAČTENÍ DAT
   ===================================================================== */
async function loadModules() {
  const safe = async p => { try { return await p; } catch (e) { console.warn(e); return []; } };
  const [kat, pob, dok, zav, inv, skl, poh, obj] = await Promise.all([
    safe(fetchAll('kategorie', '*', [['objekt_id'], ['uroven'], ['nazev']])),
    safe(fetchAll('pobyty', '*', [['od', false]])),
    safe(fetchAll('dokumenty', '*', [['vytvoreno', false]])),
    safe(fetchAll('zavady', '*, zavady_fotky(cesta, typ), zavady_log(text, kdo, kdy)', [['vytvoreno', false]])),
    safe(fetchAll('inventury', '*', [['vytvoreno', false]])),
    safe(fetchAll('sklad_polozky', '*', [['objekt_id'], ['kategorie'], ['nazev']])),
    safe(fetchAll('sklad_pohyby', '*', [['kdy', false]])),
    safe(fetchAll('objednavky', '*, objednavky_radky(*)', [['vytvoreno', false]]))
  ]);
  KATEGORIE = {}; kat.forEach(k => (KATEGORIE[k.objekt_id] ||= []).push({ nazev: k.nazev, uroven: k.uroven, cena: k.cena_noc, id: k.id }));
  POBYTY = pob.map(p => ({ id: p.id, unit: p.jednotka_id, cilObj: p.cil_objekt_id, cilUnit: p.cil_jednotka_id, cilKat: p.cil_kategorie, od: p.od, do: p.do, hoste: p.hoste, poznamka: p.poznamka || '',
    stav: p.stav, h: p.noci_hlavni, m: p.noci_mimo, nad: p.noci_nad_limit, priplatek: p.priplatek, uklid: p.uklid, snizeni: p.snizeni, previo: p.previo || '', odpoved: p.odpoved || '', vyuctovano: p.vyuctovano, vytvoreno: p.vytvoreno }));
  DOKUMENTY = dok.map(x => ({ id: x.id, obj: x.objekt_id, unit: x.jednotka_id, typ: x.typ, nazev: x.nazev, cesta: x.cesta, platnost: x.platnost_do, proVlastniky: x.pro_vlastniky, vytvoreno: x.vytvoreno }));
  ZAVADY = zav.map(z => ({ id: z.id, obj: z.objekt_id, unit: z.jednotka_id, polozka: z.polozka_id, misto: z.misto || '', popis: z.popis, priorita: z.priorita, stav: z.stav, prirazeno: z.prirazeno, termin: z.termin,
    zdroj: z.zdroj, nahlasil: z.nahlasil, vytvoreno: z.vytvoreno, vyreseno: z.vyreseno, reseni: z.reseni || '', naklad: z.naklad, udalost: z.udalost_id,
    fotky: (z.zavady_fotky || []).filter(f => f.typ === 'pred').map(f => f.cesta), fotkyPo: (z.zavady_fotky || []).filter(f => f.typ === 'po').map(f => f.cesta),
    log: (z.zavady_log || []).sort((a, b) => a.kdy.localeCompare(b.kdy)) }));
  INVENTURY = inv.map(i => ({ id: i.id, unit: i.jednotka_id, datum: i.datum, provedl: i.provedl, ok: i.ok, problemy: i.problemy, poznamka: i.poznamka }));
  SKLAD = skl.map(s => ({ id: s.id, obj: s.objekt_id, nazev: s.nazev, kat: s.kategorie, jednotka: s.jednotka, cena: s.cena, minimum: s.minimum, skladem: s.skladem, dodavatel: s.dodavatel || '', poznamka: s.poznamka || '', aktivni: s.aktivni }));
  POHYBY = poh.map(p => ({ id: p.id, polozka: p.polozka_id, typ: p.typ, mnozstvi: p.mnozstvi, unit: p.jednotka_id, poznamka: p.poznamka || '', kdo: p.kdo, kdy: p.kdy }));
  OBJEDNAVKY = obj.map(o => ({ id: o.id, obj: o.objekt_id, dodavatel: o.dodavatel || '', stav: o.stav, faktura: o.cislo_faktury, castka: o.castka_faktury, poznamka: o.poznamka || '', vytvoreno: o.vytvoreno, doruceno: o.doruceno,
    radky: (o.objednavky_radky || []).map(r => ({ id: r.id, nazev: r.nazev, ks: r.ks, cena: r.cena, sklad: r.sklad_polozka_id, davka: r.davka, odkaz: r.odkaz || '' })) }));
  await loadTeam();
  // podepsané odkazy na fotky závad
  const paths = [...new Set(ZAVADY.flatMap(z => z.fotky.concat(z.fotkyPo)))].filter(p => !URLS[p]);
  for (let i = 0; i < paths.length; i += 200) {
    const { data } = await SB.storage.from('vybaveni').createSignedUrls(paths.slice(i, i + 200), 60 * 60 * 6);
    (data || []).forEach(x => { if (x.signedUrl) URLS[x.path] = x.signedUrl; });
  }
}
async function loadTeam() {
  if (MODE !== 'live' || !ME || ME.role === 'vlastnik') return;
  const t = {}; for (const o of (ME.objekty || [])) { const { data } = await SB.rpc('tym_lide', { p_objekt: o }); t[o] = (data || []).map(x => ({ id: x.id, jmeno: x.jmeno, role: x.role })); }
  TEAM = t;
}
async function signed(path) {
  if (MODE === 'demo' || /^(blob:|data:|https?:|\/|\.\.)/.test(path)) return path;
  const { data, error } = await SB.storage.from('vybaveni').createSignedUrl(path, 600); if (error) throw error; return data.signedUrl;
}
async function uploadMany(files, prefix) {
  const out = [];
  for (const f of files) {
    if (MODE === 'demo') { out.push(blobUrl(f)); continue; }
    const ext = /^image\//.test(f.type) ? 'jpg' : (f.name.split('.').pop() || 'bin').toLowerCase().replace(/[^a-z0-9]/g, '');
    const path = `${prefix}/${uid()}.${ext}`; await upload(path, f); out.push(path);
  }
  return out;
}
const unitPrefix = (obj, unit) => unit ? `j/${unit}` : `o/${obj}`;

/* =====================================================================
   SEZÓNA A VLASTNÍ NOCI (čl. 5 odst. 2 smlouvy)
   ===================================================================== */
function easter(y) {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3),
    h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451),
    mo = Math.floor((h + l - 7 * m + 114) / 31), da = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(Date.UTC(y, mo - 1, da));
}
const HOLI = ['01-01', '05-01', '05-08', '07-05', '07-06', '09-28', '10-28', '11-17', '12-24', '12-25', '12-26'];
function isMain(iso) {
  const md = iso.slice(5);
  if (md >= '12-15' || md <= '03-31' || (md >= '07-01' && md <= '08-31') || HOLI.includes(md)) return true;
  const e = easter(+iso.slice(0, 4)), t = new Date(iso + 'T00:00:00Z');
  return t - e === -2 * 864e5 || t - e === 864e5;
}
function nightsOf(od, doo) { const out = []; const d = new Date(od + 'T00:00:00Z'), end = new Date(doo + 'T00:00:00Z'); while (d < end) { out.push(d.toISOString().slice(0, 10)); d.setUTCDate(d.getUTCDate() + 1); } return out; }
function narok(u) { const o = OBJECTS[u.obj] || {}; return { h: u.nociH ?? o.nociH ?? 5, m: u.nociM ?? o.nociM ?? 5, c: u.nociC ?? o.nociC ?? null }; }
function usedNights(unitId, year, ignore) {
  let h = 0, m = 0;
  POBYTY.filter(p => p.unit === unitId && ['pozadavek', 'potvrzeno'].includes(p.stav) && p.id !== ignore).forEach(p => nightsOf(p.od, p.do).forEach(n => { if (+n.slice(0, 4) === year) isMain(n) ? h++ : m++; }));
  return { h, m };
}
function calcStay(u, od, doo, cilObj, cilKat) {
  const N = narok(u), nights = nightsOf(od, doo), used = {}; let h = 0, m = 0, nad = 0;
  for (const n of nights) {
    const y = +n.slice(0, 4); used[y] ||= usedNights(u.id, y); const main = isMain(n);
    const over = N.c != null ? used[y].h + used[y].m >= N.c : (main ? used[y].h >= N.h : used[y].m >= N.m);
    if (over) nad++; main ? (h++, used[y].h++) : (m++, used[y].m++);
  }
  const own = (KATEGORIE[u.obj] || []).find(k => k.nazev === u.kategorie), tgt = cilKat ? (KATEGORIE[cilObj] || []).find(k => k.nazev === cilKat) : null;
  const priplatek = tgt ? Math.max(0, tgt.cena - (own ? own.cena : 0)) * (h + m) : 0;
  return { h, m, nad, priplatek, uklid: (OBJECTS[cilObj] || {}).uklid ?? 600, snizeni: u.uplata ? Math.round(nad * u.uplata * 12 / 365) : 0, noci: nights.length };
}
function nightsLeft(u, year) {
  const N = narok(u), used = usedNights(u.id, year);
  return N.c != null ? { celkem: true, left: Math.max(0, N.c - used.h - used.m), of: N.c, used } : { celkem: false, h: Math.max(0, N.h - used.h), m: Math.max(0, N.m - used.m), N, used };
}
function nightsTile(u) {
  const y = new Date().getFullYear(), L = nightsLeft(u, y);
  return `<div class="tile"><div class="k">Vlastní noci ${y} – zbývá</div><div class="v tabular">${L.celkem ? `${L.left}<small> z ${L.of}</small>` : `${L.h + L.m}<small> · sezóna ${L.h}/${L.N.h}, mimo ${L.m}/${L.N.m}</small>`}</div></div>`;
}

/* =====================================================================
   POBYTY – vlastník
   ===================================================================== */
function ownerPobyty(u) {
  const y = new Date().getFullYear(), myStays = POBYTY.filter(p => p.unit === u.id).sort((a, b) => b.od.localeCompare(a.od));
  const objs = Object.values(OBJECTS).filter(o => UNITS.some(x => x.obj === o.id && inProvoz(x)));
  const yearsBox = [y, y + 1].map(yr => { const L = nightsLeft(u, yr);
    return `<div class="tile"><div class="k">Rok ${yr}</div><div class="v tabular">${L.celkem ? `${L.left}<small> nocí zbývá z ${L.of}</small>` : `${L.h + L.m}<small> nocí zbývá</small>`}</div>
      ${L.celkem ? '' : `<div class="note" style="margin-top:6px">Hlavní sezóna ${L.h} z ${L.N.h} · mimo sezónu ${L.m} z ${L.N.m}</div>`}</div>`; }).join('');
  return `<div class="section"><h2>Vlastní pobyty</h2>
    <p class="sub">Pobyt ve svém apartmánu nebo v jiném pokoji či objektu sítě Nord Moravia Resorts v rámci vašich nocí. Termín potvrzuje recepce podle obsazenosti (čl. 3 odst. 2 smlouvy). Hlavní sezóna: 15. 12.–31. 3., 1. 7.–31. 8. a státní svátky.</p>
    <div class="tiles" style="grid-template-columns:repeat(2,1fr)">${yearsBox}</div>
    <div class="row2"><div class="field"><label>Příjezd</label><input id="pb-od" type="date" min="${plusDays(1)}" onchange="updatePobytPreview()"></div>
      <div class="field"><label>Odjezd</label><input id="pb-do" type="date" min="${plusDays(2)}" onchange="updatePobytPreview()"></div></div>
    <div class="row2"><div class="field"><label>Kde</label><select id="pb-obj" onchange="pobytObjChanged()">${objs.map(o => `<option value="${o.id}" ${o.id === u.obj ? 'selected' : ''}>${esc(o.name)}${o.id === u.obj ? ' (váš objekt)' : ''}</option>`).join('')}</select></div>
      <div class="field"><label>Pokoj</label><select id="pb-kat" onchange="updatePobytPreview()"></select></div></div>
    <div class="row2"><div class="field"><label>Počet osob</label><input id="pb-hoste" type="number" min="1" max="12" value="2"></div>
      <div class="field"><label>Poznámka pro recepci</label><input id="pb-pozn" placeholder="např. příjezd po 20:00, dětská postýlka"></div></div>
    <div id="pb-prev" class="outcome">Vyberte termín.</div>
    <button class="btn" id="pb-submit" onclick="submitPobyt()">Odeslat žádost o pobyt</button>
    </div>
    <div class="section"><h2>Moje pobyty</h2>${myStays.length ? `<div class="tscroll"><table class="t"><thead><tr><th>Termín</th><th>Kde</th><th>Nocí</th><th class="num">Úhrady</th><th>Stav</th></tr></thead><tbody>
    ${myStays.map(p => `<tr><td>${d(p.od)} – ${d(p.do)}</td><td>${esc(OBJECTS[p.cilObj]?.name || '')}<div class="sm">${p.cilKat ? esc(p.cilKat) : 'vlastní apartmán'}${p.cilUnit && p.cilUnit !== u.id ? ' · ' + esc(lbl(p.cilUnit)) : ''}</div></td>
      <td>${p.h + p.m}<div class="sm">sezóna ${p.h} · mimo ${p.m}${p.nad ? ` · <b>nad limit ${p.nad}</b>` : ''}</div></td>
      <td class="num tabular">${fmt(p.uklid + p.priplatek + p.snizeni)}<div class="sm">úklid ${fmt(p.uklid)}${p.priplatek ? ' · příplatek ' + fmt(p.priplatek) : ''}${p.snizeni ? ' · snížení úplaty ' + fmt(p.snizeni) : ''}</div></td>
      <td>${pill(...PSTAV[p.stav])}${p.odpoved ? `<div class="sm">${esc(p.odpoved)}</div>` : ''}${['pozadavek', 'potvrzeno'].includes(p.stav) && p.od > today() ? `<div class="acts"><button class="btn ghost small" onclick="cancelPobyt('${q(p.id)}')">Zrušit</button></div>` : ''}</td></tr>`).join('')}
    </tbody></table></div>` : '<div class="empty">Zatím žádné pobyty.</div>'}
    <p class="note" style="margin-top:10px">Úklid a praní prádla po vlastním pobytu se hradí podle čl. 6 odst. 5 smlouvy. Noci nad sjednaný rozsah snižují úplatu poměrnou částí (čl. 5 odst. 2). Vše se odečte z nejbližší výplaty.</p></div>`;
}
function pobytObjChanged() { fillPobytKat(); updatePobytPreview(); }
function fillPobytKat() {
  const s = $('pb-kat'); if (!s) return; const u = unitById(CUR_UNIT), o = $('pb-obj').value, own = (KATEGORIE[u.obj] || []).find(k => k.nazev === u.kategorie);
  const opts = (o === u.obj ? [`<option value="">Můj apartmán ${esc(u.label)}</option>`] : []).concat((KATEGORIE[o] || []).map(k => { const pr = Math.max(0, k.cena - (own ? own.cena : 0));
    return `<option value="${esc(k.nazev)}">${esc(k.nazev)}${pr ? ` (+${fmt(pr)}/noc)` : ''}</option>`; }));
  s.innerHTML = opts.join('');
}
function updatePobytPreview() {
  const el = $('pb-prev'); if (!el) return; if (!$('pb-kat').options.length) fillPobytKat();
  const u = unitById(CUR_UNIT), od = $('pb-od').value, doo = $('pb-do').value;
  if (!od || !doo || doo <= od) { el.className = 'outcome'; el.innerHTML = 'Vyberte příjezd a odjezd.'; return; }
  const c = calcStay(u, od, doo, $('pb-obj').value, $('pb-kat').value);
  const total = c.uklid + c.priplatek + c.snizeni;
  el.className = 'outcome ' + (c.nad ? 'warn' : 'ok');
  el.innerHTML = `<b>${c.noci} nocí</b> – hlavní sezóna ${c.h}, mimo sezónu ${c.m}.${c.nad ? ` <b>${c.nad} nocí je nad váš roční rozsah</b> → úplata se sníží o ${fmt(c.snizeni)} (čl. 5 odst. 2).` : ' Vejde se do vašich nocí.'}<br>
    Úklid a prádlo ${fmt(c.uklid)}${c.priplatek ? ` · příplatek za pokoj ${fmt(c.priplatek)}` : ''} → odečte se z výplaty celkem <b>${fmt(total)}</b>.`;
}
async function submitPobyt() {
  const u = unitById(CUR_UNIT), od = $('pb-od').value, doo = $('pb-do').value, obj = $('pb-obj').value, kat = $('pb-kat').value;
  if (!od || !doo || doo <= od) return toast('Vyberte platný termín.');
  if (od <= today()) return toast('Na dnešek a zítřek prosím volejte recepci.');
  const c = calcStay(u, od, doo, obj, kat), hoste = +$('pb-hoste').value || 2, pozn = $('pb-pozn').value.trim();
  if (c.noci > 31) return toast('Nejvýše 31 nocí.');
  if (c.nad && !confirm(`${c.nad} nocí je nad váš roční rozsah – úplata se sníží o ${fmt(c.snizeni)}. Pokračovat?`)) return;
  await run(async () => {
    if (MODE === 'demo') POBYTY.unshift({ id: uid(), unit: u.id, cilObj: obj, cilUnit: obj === u.obj && !kat ? u.id : null, cilKat: kat || null, od, do: doo, hoste, poznamka: pozn, stav: 'pozadavek', h: c.h, m: c.m, nad: c.nad, priplatek: c.priplatek, uklid: c.uklid, snizeni: c.snizeni, previo: '', odpoved: '' });
    else { const { error } = await SB.rpc('pobyt_pozadavek', { p_jednotka: u.id, p_od: od, p_do: doo, p_cil_objekt: obj, p_cil_kategorie: kat || null, p_hoste: hoste, p_poznamka: pozn || null }); if (error) throw error; }
    await refresh();
  }, 'Žádost odeslána – recepce ji potvrdí.');
}
async function cancelPobyt(id) {
  if (!confirm('Zrušit tento pobyt?')) return;
  await run(async () => {
    if (MODE === 'demo') POBYTY.find(p => p.id === id).stav = 'zruseno';
    else { const { error } = await SB.rpc('pobyt_zrusit', { p_pobyt: id }); if (error) throw error; }
    await refresh();
  }, 'Pobyt zrušen.');
}

/* ---------- POBYTY – recepce / provozní ---------- */
function pobytyAdmin(units) {
  const objIds = adminObjects().map(o => o.id).filter(o => CUR_OBJ === 'all' || o === CUR_OBJ), ids = units.map(u => u.id);
  const list = POBYTY.filter(p => objIds.includes(p.cilObj) || ids.includes(p.unit));
  const req = list.filter(p => p.stav === 'pozadavek').sort((a, b) => a.od.localeCompare(b.od));
  const next = list.filter(p => p.stav === 'potvrzeno' && p.do >= today()).sort((a, b) => a.od.localeCompare(b.od));
  const row = (p, act) => { const u = unitById(p.unit) || {}, cands = UNITS.filter(x => x.obj === p.cilObj && inProvoz(x) && (!p.cilKat || x.kategorie === p.cilKat));
    return `<div class="card"><div class="card-h"><b>${d(p.od)} – ${d(p.do)}</b> · ${p.h + p.m} nocí · ${p.hoste} os.${p.nad ? ` · ${pill('warn', 'nad limit ' + p.nad)}` : ''}</div>
      <div class="sm">Vlastník: ${esc(OBJECTS[u.obj]?.name || '')} ${esc(u.label || '')} · ${esc(u.owner || '')}${u.budouci ? ' (budoucí: ' + esc(u.budouci) + ')' : ''}</div>
      <div class="sm">Chce: <b>${esc(OBJECTS[p.cilObj]?.name || '')}</b> – ${p.cilKat ? esc(p.cilKat) : 'vlastní apartmán'}${p.poznamka ? ' · „' + esc(p.poznamka) + '“' : ''}</div>
      <div class="sm">Úhrady: úklid ${fmt(p.uklid)}${p.priplatek ? ' · příplatek ' + fmt(p.priplatek) : ''}${p.snizeni ? ' · snížení úplaty ' + fmt(p.snizeni) : ''}</div>
      ${act ? `<div class="row2" style="margin-top:10px"><div class="field"><label>Pokoj</label><select id="pa-u-${esc(p.id)}">${cands.map(x => `<option value="${esc(x.id)}" ${x.id === (p.cilUnit || p.unit) ? 'selected' : ''}>${esc(x.label)}${x.kategorie ? ' · ' + esc(x.kategorie) : ''}</option>`).join('')}</select></div>
        <div class="field"><label>Č. rezervace v Previo</label><input id="pa-r-${esc(p.id)}" placeholder="po založení v Previo"></div></div>
        <div class="acts"><button class="btn ok small" onclick="pobytVyridit('${q(p.id)}','potvrzeno')">Potvrdit</button><button class="btn danger small" onclick="pobytVyridit('${q(p.id)}','zamitnuto')">Nelze – navrhnout jiný termín</button></div>`
      : `<div class="sm">Pokoj ${p.cilUnit ? esc(lbl(p.cilUnit)) : '–'}${p.previo ? ' · Previo ' + esc(p.previo) : ''}</div>`}</div>`; };
  return `<div class="section"><h2>Žádosti vlastníků o pobyt</h2><p class="sub">Před potvrzením zkontrolujte obsazenost v Previo a pobyt tam založte (blokace „vlastník“). Vlastník vidí stav hned v portálu.</p>
    ${req.length ? req.map(p => row(p, true)).join('') : '<div class="empty">Žádné nové žádosti.</div>'}</div>
    <div class="section"><h2>Potvrzené pobyty vlastníků</h2>${next.length ? next.map(p => row(p, false)).join('') : '<div class="empty">Žádné nadcházející.</div>'}</div>`;
}
async function pobytVyridit(id, stav) {
  const p = POBYTY.find(x => x.id === id); let odpoved = '';
  if (stav === 'zamitnuto') { odpoved = prompt('Důvod / návrh jiného termínu (vlastník uvidí):', 'Termín je obsazený, nabízíme …'); if (odpoved === null) return; }
  const cil = stav === 'potvrzeno' ? ($('pa-u-' + id)?.value || p.unit) : p.cilUnit, previo = stav === 'potvrzeno' ? ($('pa-r-' + id)?.value.trim() || '') : '';
  await run(async () => {
    if (MODE === 'demo') Object.assign(p, { stav, cilUnit: cil, previo, odpoved });
    else { const { error } = await SB.from('pobyty').update({ stav, cil_jednotka_id: cil || null, previo: previo || null, odpoved: odpoved || null, vyrizeno: new Date().toISOString() }).eq('id', id); if (error) throw error; }
    await refresh();
  }, stav === 'potvrzeno' ? 'Pobyt potvrzen.' : 'Vlastník uvidí odpověď v portálu.');
}

/* =====================================================================
   DOKUMENTY
   ===================================================================== */
function docRow(x, canDel) {
  const exp = x.platnost && x.platnost < plusDays(30), gone = x.platnost && x.platnost < today();
  return `<tr><td><b>${esc(x.nazev)}</b><div class="sm">${DTYP[x.typ] || x.typ}${x.unit ? '' : ' · celý dům'}</div></td>
    <td>${x.platnost ? (gone ? pill('bad', 'Platnost skončila ' + d(x.platnost)) : exp ? pill('warn', 'Končí ' + d(x.platnost)) : d(x.platnost)) : '–'}</td>
    <td>${d(String(x.vytvoreno || '').slice(0, 10))}</td>
    <td><div class="acts" style="margin:0"><button class="btn ghost small" onclick="openDoc('${q(x.id)}')">Otevřít</button>${canDel ? `<button class="btn danger small" onclick="delDoc('${q(x.id)}')">Smazat</button>` : ''}</div></td></tr>`;
}
const docTable = (list, del) => list.length ? `<div class="tscroll"><table class="t"><thead><tr><th>Dokument</th><th>Platnost</th><th>Nahráno</th><th></th></tr></thead><tbody>${list.map(x => docRow(x, del)).join('')}</tbody></table></div>` : '<div class="empty">Zatím žádné dokumenty.</div>';
function ownerDokumenty(u) {
  const mine = DOKUMENTY.filter(x => x.unit === u.id && x.proVlastniky), house = DOKUMENTY.filter(x => !x.unit && x.obj === u.obj && x.proVlastniky);
  const poj = mine.filter(x => x.typ === 'pojistka').sort((a, b) => String(b.platnost).localeCompare(String(a.platnost)))[0];
  return `<div class="section"><h2>Dokumenty k apartmánu</h2><p class="sub">Smlouva, dodatky, předávací protokol a vyúčtování na jednom místě.</p>
    ${!poj ? `<div class="banner warn"><span><b>Chybí pojistka apartmánu.</b> Podle čl. 6 odst. 8 smlouvy prosíme o pojistnou smlouvu (číslo a kontakt na pojišťovnu) – nahrajte ji níže.</span></div>` : poj.platnost && poj.platnost < plusDays(30) ? `<div class="banner warn"><span>Pojistka končí ${d(poj.platnost)} – nahrajte prosím novou.</span></div>` : ''}
    ${docTable(mine, false)}
    <h2 style="margin-top:20px">Nahrát pojistku</h2>
    <div class="row2"><div class="field"><label>Soubor (PDF nebo fotka)</label><input type="file" accept="application/pdf,image/*" onchange="DOC_FILE=this.files[0]"></div>
      <div class="field"><label>Platná do</label><input type="date" id="od-plat"></div></div>
    <div class="field"><label>Pojišťovna a číslo smlouvy</label><input id="od-nazev" placeholder="např. Kooperativa 1234567890"></div>
    <button class="btn" onclick="ownerUploadDoc()">Nahrát pojistku</button></div>
    <div class="section"><h2>Dokumenty domu</h2><p class="sub">Revize, domovní řád, vyúčtování služeb.</p>${docTable(house, false)}</div>`;
}
async function ownerUploadDoc() {
  const u = unitById(CUR_UNIT); if (!DOC_FILE) return toast('Vyberte soubor.');
  await saveDoc({ obj: u.obj, unit: u.id, typ: 'pojistka', nazev: 'Pojistka – ' + ($('od-nazev').value.trim() || 'apartmán'), platnost: $('od-plat').value || null, proVlastniky: true }, DOC_FILE, 'Pojistka nahrána. Děkujeme.');
}
async function saveDoc(x, file, msg) {
  await run(async () => {
    const id = uid(), [path] = await uploadMany([file], `${unitPrefix(x.obj, x.unit)}/d-${id}`);
    const row = Object.assign({ id, cesta: path, vytvoreno: new Date().toISOString() }, x);
    if (MODE === 'demo') DOKUMENTY.unshift(row);
    else { const { error } = await SB.from('dokumenty').insert({ id, objekt_id: x.obj, jednotka_id: x.unit || null, typ: x.typ, nazev: x.nazev, cesta: path, platnost_do: x.platnost || null, pro_vlastniky: x.proVlastniky }); if (error) throw error; }
    DOC_FILE = null; await refresh();
  }, msg);
}
async function openDoc(id) { const x = DOKUMENTY.find(y => y.id === id); try { window.open(await signed(x.cesta), '_blank', 'noopener'); } catch (e) { toast('Nelze otevřít: ' + e.message); } }
async function delDoc(id) {
  if (!confirm('Smazat dokument?')) return;
  await run(async () => { if (MODE === 'demo') DOKUMENTY = DOKUMENTY.filter(x => x.id !== id); else { const { error } = await SB.from('dokumenty').delete().eq('id', id); if (error) throw error; } await refresh(); }, 'Smazáno.');
}
function dokumentyAdmin(units) {
  const objIds = adminObjects().map(o => o.id).filter(o => CUR_OBJ === 'all' || o === CUR_OBJ), list = DOKUMENTY.filter(x => objIds.includes(x.obj));
  const soon = list.filter(x => x.platnost && x.platnost < plusDays(30));
  const noIns = units.filter(u => inProvoz(u) && !DOKUMENTY.some(x => x.unit === u.id && x.typ === 'pojistka'));
  return `<div class="section"><h2>Nahrát dokument</h2>
    <div class="row2"><div class="field"><label>Objekt</label><select id="dk-obj" onchange="dkUnits()">${adminObjects().filter(o => objIds.includes(o.id)).map(o => `<option value="${o.id}">${esc(o.name)}</option>`).join('')}</select></div>
      <div class="field"><label>Jednotka</label><select id="dk-unit"></select></div></div>
    <div class="row2"><div class="field"><label>Typ</label><select id="dk-typ">${Object.entries(DTYP).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></div>
      <div class="field"><label>Platnost do (pojistka, revize)</label><input type="date" id="dk-plat"></div></div>
    <div class="row2"><div class="field"><label>Název</label><input id="dk-nazev" placeholder="např. Smlouva o zajištění využití"></div>
      <div class="field"><label>Soubor</label><input type="file" accept="application/pdf,image/*" onchange="DOC_FILE=this.files[0]"></div></div>
    <div class="field"><label class="checks"><label><input type="checkbox" id="dk-pv" checked> Vidí vlastník</label></label></div>
    <button class="btn" onclick="adminUploadDoc()">Nahrát</button></div>
    ${soon.length || noIns.length ? `<div class="section highlight"><h2>Hlídání platnosti</h2>${soon.length ? docTable(soon, false) : ''}${noIns.length ? `<p class="sub" style="margin-top:10px">Bez pojistky v portálu: ${noIns.map(u => esc(u.label)).join(', ')}</p>` : ''}</div>` : ''}
    <div class="section"><h2>Všechny dokumenty</h2>${docTable(list.map(x => Object.assign({}, x, { nazev: (x.unit ? lbl(x.unit) + ' · ' : '') + x.nazev })), true)}</div>`;
}
function dkUnits() { const s = $('dk-unit'), o = $('dk-obj').value; if (!s) return; s.innerHTML = '<option value="">Celý dům / objekt</option>' + objUnits(o).map(u => `<option value="${esc(u.id)}">${esc(u.label)}${u.owner ? ' · ' + esc(u.owner) : ''}</option>`).join(''); }
async function adminUploadDoc() {
  if (!DOC_FILE) return toast('Vyberte soubor.'); const typ = $('dk-typ').value;
  await saveDoc({ obj: $('dk-obj').value, unit: $('dk-unit').value || null, typ, nazev: $('dk-nazev').value.trim() || DTYP[typ], platnost: $('dk-plat').value || null, proVlastniky: $('dk-pv').checked }, DOC_FILE, 'Dokument nahrán.');
}

/* =====================================================================
   ZÁVADY A ÚDRŽBA (místo WhatsApp skupiny)
   ===================================================================== */
const zavadyFor = () => { const objIds = adminObjects().map(o => o.id).filter(o => CUR_OBJ === 'all' || o === CUR_OBJ); return ZAVADY.filter(z => objIds.includes(z.obj)); };
const zMisto = z => z.unit ? `${lbl(z.unit)}${z.misto ? ' · ' + z.misto : ''}` : (z.misto || 'Společné prostory');
function zavadyView(units) {
  const all = zavadyFor(), f = ZAV_FILTER;
  const list = all.filter(z => f === 'moje' ? z.prirazeno === ME.id && !['hotovo', 'zruseno'].includes(z.stav) : f === 'otevrene' ? ['nove', 'prirazeno', 'resi_se'].includes(z.stav) : f === 'hotovo' ? z.stav === 'hotovo' : true)
    .sort((a, b) => (b.priorita === 'urgentni') - (a.priorita === 'urgentni') || String(a.termin || '9').localeCompare(String(b.termin || '9')) || String(b.vytvoreno).localeCompare(String(a.vytvoreno)));
  const objs = adminObjects().filter(o => CUR_OBJ === 'all' || o.id === CUR_OBJ);
  return `<details class="section quick" ${all.length ? '' : 'open'}><summary><h2 style="display:inline">+ Nahlásit závadu</h2> <span class="note">vyfoťte a odešlete – bez WhatsAppu</span></summary>
    <div style="margin-top:14px">
    <div class="field"><label>Fotky</label><input type="file" accept="image/*" multiple onchange="ZAV_FILES=ZAV_FILES.concat([...this.files]).slice(0,6);$('zf-prev').innerHTML=ZAV_FILES.map(f=>'<img src='+blobUrl(f)+'>').join('')"><div class="photo-prev" id="zf-prev"></div></div>
    <div class="field"><label>Co je potřeba</label><textarea id="zf-popis" placeholder="např. Kape baterie ve sprše, nesvítí světlo na chodbě…"></textarea></div>
    <div class="row2"><div class="field"><label>Objekt</label><select id="zf-obj" onchange="zavFormSync()">${objs.map(o => `<option value="${o.id}">${esc(o.name)}</option>`).join('')}</select></div>
      <div class="field"><label>Apartmán</label><select id="zf-unit" onchange="zavFormItems()"></select></div></div>
    <div class="row2"><div class="field"><label>Místo / položka</label><input id="zf-misto" list="zf-items" placeholder="např. Koupelna, Wellness, Chodba 2.NP"><datalist id="zf-items"></datalist></div>
      <div class="field"><label>Priorita</label><select id="zf-prio"><option value="normalni">Běžná</option><option value="urgentni">Urgentní – hned</option></select></div></div>
    <div class="row2"><div class="field"><label>Kdo to udělá</label><select id="zf-who"></select></div>
      <div class="field"><label>Do kdy</label><input id="zf-termin" type="date"></div></div>
    <button class="btn" id="zf-submit" onclick="submitZavada()">Odeslat</button></div></details>
    <div class="section"><div class="filters">${[['otevrene', 'Otevřené'], ['moje', 'Moje'], ['hotovo', 'Hotové'], ['vse', 'Vše']].map(([k, t]) => `<button class="chip ${f === k ? 'on' : ''}" onclick="ZAV_FILTER='${k}';renderAdmin()">${t}</button>`).join('')}</div>
    ${list.length ? list.map(zavCard).join('') : '<div class="empty">Nic tu není.</div>'}</div>`;
}
function zavCard(z) {
  const open = ZAV_OPEN === z.id, late = z.termin && z.termin < today() && !['hotovo', 'zruseno'].includes(z.stav), team = TEAM[z.obj] || [];
  const th = z.fotky[0] ? `<img class="zthumb" src="${esc(photoUrl(z.fotky[0]) || '')}" alt="">` : `<div class="zthumb ph">${ICONS['Celý byt']}</div>`;
  let h = `<div class="card zcard ${z.priorita === 'urgentni' ? 'urg' : ''}" ><div class="zrow" onclick="ZAV_OPEN=ZAV_OPEN==='${q(z.id)}'?null:'${q(z.id)}';renderAdmin()">${th}
    <div style="flex:1;min-width:0"><div class="ztitle">${esc(z.popis)}</div>
    <div class="sm">${esc(OBJECTS[z.obj]?.name || '')} · ${esc(zMisto(z))}</div>
    <div class="ztags">${pill(...ZSTAV[z.stav])}${z.priorita === 'urgentni' ? pill('bad', 'Urgentní') : ''}${z.prirazeno ? pill('mut', userName(z.prirazeno)) : ''}${z.termin ? pill(late ? 'bad' : 'mut', 'do ' + d(z.termin)) : ''}${z.zdroj !== 'tym' ? pill('info', z.zdroj === 'vlastnik' ? 'od vlastníka' : 'z úklidu') : ''}${z.udalost ? pill('ok', 'vyúčtováno') : ''}</div></div></div>`;
  if (open) {
    h += `<div class="zdetail">
      ${z.fotky.length ? `<div class="photo-prev">${z.fotky.map(p => `<img src="${esc(photoUrl(p) || '')}" onclick="lightbox(this.src)">`).join('')}</div>` : ''}
      ${z.fotkyPo.length ? `<div class="note" style="margin-top:8px">Po opravě:</div><div class="photo-prev">${z.fotkyPo.map(p => `<img src="${esc(photoUrl(p) || '')}" onclick="lightbox(this.src)">`).join('')}</div>` : ''}
      ${z.reseni ? `<p class="sm" style="margin-top:8px"><b>Řešení:</b> ${esc(z.reseni)}${z.naklad ? ' · náklad ' + fmt(z.naklad) : ''}</p>` : ''}
      <div class="zlog">${z.log.map(l => `<div><span class="note">${d(l.kdy.slice(0, 10))} ${l.kdy.slice(11, 16)} · ${esc(userName(l.kdo))}</span> ${esc(l.text)}</div>`).join('')}</div>
      <div class="row2" style="margin-top:10px"><div class="field"><label>Komentář</label><input id="zc-${esc(z.id)}" placeholder="např. díl objednán, přijdu ve čtvrtek"></div>
        <div class="field"><label>&nbsp;</label><button class="btn ghost small" onclick="zavComment('${q(z.id)}')">Přidat komentář</button></div></div>
      ${!['hotovo', 'zruseno'].includes(z.stav) ? `<div class="row2"><div class="field"><label>Přiřadit</label><select onchange="zavPatch('${q(z.id)}',{prirazeno:this.value||null,stav:this.value?'prirazeno':'nove'})"><option value="">–</option>${team.map(p => `<option value="${esc(p.id)}" ${p.id === z.prirazeno ? 'selected' : ''}>${esc(p.jmeno)} (${ROLE_LABEL[p.role] || p.role})</option>`).join('')}</select></div>
        <div class="field"><label>Do kdy</label><input type="date" value="${esc(z.termin || '')}" onchange="zavPatch('${q(z.id)}',{termin:this.value||null})"></div></div>
      <div class="acts">${z.prirazeno !== ME.id || z.stav !== 'resi_se' ? `<button class="btn small" onclick="zavPatch('${q(z.id)}',{prirazeno:ME.id,stav:'resi_se'})">Beru si to</button>` : ''}
        <button class="btn ok small" onclick="ZAV_DONE='${q(z.id)}';renderAdmin()">Hotovo…</button>
        <button class="btn ghost small" onclick="zavPatch('${q(z.id)}',{stav:'zruseno'})">Zrušit</button></div>` : `<div class="acts"><button class="btn ghost small" onclick="zavPatch('${q(z.id)}',{stav:'nove'})">Znovu otevřít</button></div>`}
      ${ZAV_DONE === z.id ? `<div class="outcome ok" style="margin-top:10px"><div class="field"><label>Co se udělalo</label><input id="zd-res" placeholder="např. vyměněno těsnění"></div>
        <div class="row2"><div class="field"><label>Náklad (Kč, nepovinné)</label><input id="zd-nak" type="number" min="0"></div><div class="field"><label>Fotka po opravě</label><input type="file" accept="image/*" multiple onchange="ZAV_AFTER=[...this.files]"></div></div>
        <button class="btn small" onclick="zavDone('${q(z.id)}')">Uložit jako hotové</button></div>` : ''}
      ${canBill() && z.unit && !z.udalost ? `<div class="acts"><button class="btn ghost small" onclick="zavBill('${q(z.id)}')">Vyúčtovat vlastníkovi (čl. 7)…</button></div>` : ''}
    </div>`;
  }
  return h + '</div>';
}
let ZAV_DONE = null;
function zavFormSync() {
  const o = $('zf-obj'); if (!o) return; const obj = o.value;
  $('zf-unit').innerHTML = '<option value="">Společné prostory</option>' + objUnits(obj).filter(inProvoz).map(u => `<option value="${esc(u.id)}">${esc(u.label)}</option>`).join('');
  $('zf-who').innerHTML = '<option value="">Nepřiřazeno</option>' + (TEAM[obj] || []).filter(p => p.role !== 'uklid').map(p => `<option value="${esc(p.id)}">${esc(p.jmeno)} (${ROLE_LABEL[p.role] || p.role})</option>`).join('');
  zavFormItems();
}
function zavFormItems() { const u = $('zf-unit').value; $('zf-items').innerHTML = (u ? (INV[u] || []).map(i => i.room + ' – ' + i.name) : ['Wellness', 'Recepce', 'Chodba', 'Schodiště', 'Venkovní prostory', 'Technická místnost', 'Parkoviště']).map(x => `<option value="${esc(x)}">`).join(''); }
async function createZavada(z, files) {
  const id = uid(), photos = await uploadMany(files, `${unitPrefix(z.obj, z.unit)}/z-${id}`);
  const row = Object.assign({ id, stav: z.prirazeno ? 'prirazeno' : 'nove', priorita: 'normalni', zdroj: 'tym', vytvoreno: new Date().toISOString(), nahlasil: ME.id, fotky: photos, fotkyPo: [], log: [{ text: 'Nahlášeno', kdo: ME.id, kdy: new Date().toISOString() }] }, z);
  if (MODE === 'demo') { ZAVADY.unshift(row); return row; }
  const { error } = await SB.from('zavady').insert({ id, objekt_id: z.obj, jednotka_id: z.unit || null, polozka_id: z.polozka || null, misto: z.misto || null, popis: z.popis, priorita: row.priorita, stav: row.stav,
    prirazeno: z.prirazeno || null, termin: z.termin || null, zdroj: row.zdroj, reseni: z.reseni || null }); if (error) throw error;
  for (const p of photos) { const r = await SB.from('zavady_fotky').insert({ zavada_id: id, cesta: p, typ: 'pred' }); if (r.error) throw r.error; }
  return row;
}
async function submitZavada() {
  const popis = $('zf-popis').value.trim(); if (!popis) return toast('Napište, co je potřeba.');
  const misto = $('zf-misto').value.trim(), unit = $('zf-unit').value || null, item = unit ? (INV[unit] || []).find(i => misto === i.room + ' – ' + i.name) : null;
  $('zf-submit').classList.add('busy');
  try {
    await run(async () => { await createZavada({ obj: $('zf-obj').value, unit, polozka: item ? item.key : null, misto, popis, priorita: $('zf-prio').value, prirazeno: $('zf-who').value || null, termin: $('zf-termin').value || null }, ZAV_FILES); ZAV_FILES = []; await refresh(); }, 'Odesláno.');
  } finally { const b = $('zf-submit'); if (b) b.classList.remove('busy'); }
}
async function zavPatch(id, patch) {
  const z = ZAVADY.find(x => x.id === id);
  await run(async () => {
    if (MODE === 'demo') { if (patch.stav && patch.stav !== z.stav) z.log.push({ text: ZSTAV[patch.stav][1], kdo: ME.id, kdy: new Date().toISOString() }); Object.assign(z, patch); }
    else { const row = {}; for (const k in patch) row[k] = patch[k]; const { error } = await SB.from('zavady').update(row).eq('id', id); if (error) throw error; }
    await refresh();
  });
}
async function zavComment(id) {
  const t = $('zc-' + id).value.trim(); if (!t) return; const z = ZAVADY.find(x => x.id === id);
  await run(async () => { if (MODE === 'demo') z.log.push({ text: t, kdo: ME.id, kdy: new Date().toISOString() }); else { const { error } = await SB.from('zavady_log').insert({ zavada_id: id, text: t }); if (error) throw error; } await refresh(); });
}
async function zavDone(id) {
  const z = ZAVADY.find(x => x.id === id), res = $('zd-res').value.trim(), nak = +$('zd-nak').value || null;
  await run(async () => {
    const ph = await uploadMany(ZAV_AFTER, `${unitPrefix(z.obj, z.unit)}/z-${id}`);
    if (MODE === 'demo') { z.fotkyPo.push(...ph); Object.assign(z, { stav: 'hotovo', reseni: res, naklad: nak, vyreseno: new Date().toISOString() }); z.log.push({ text: 'Hotovo', kdo: ME.id, kdy: new Date().toISOString() }); }
    else {
      for (const p of ph) { const r = await SB.from('zavady_fotky').insert({ zavada_id: id, cesta: p, typ: 'po' }); if (r.error) throw r.error; }
      const { error } = await SB.from('zavady').update({ stav: 'hotovo', reseni: res || null, naklad: nak, prirazeno: z.prirazeno || ME.id }).eq('id', id); if (error) throw error;
    }
    ZAV_DONE = null; ZAV_AFTER = []; await refresh();
  }, 'Hotovo, díky!');
}
function zavBill(id) {
  const z = ZAVADY.find(x => x.id === id); ZAV_BILL = z; ADMIN_TAB = 'hlaseni'; renderAdmin();
  $('f-unit').value = z.unit; fillItems(); if (z.polozka && [...$('f-item').options].some(o => o.value === z.polozka)) { $('f-item').value = z.polozka; itemChanged(); }
  $('f-popis').value = z.popis + (z.reseni ? ' – ' + z.reseni : ''); if (z.naklad) $('f-cena').value = z.naklad; $('f-cause').value = 'opotrebeni'; updateOutcome();
  toast('Doplňte co se stalo a cenu – po uložení se závada propojí s vyúčtováním.', 4000);
}
let ZAV_BILL = null;
/* propojení závady s vyúčtováním po uložení hlášení */
const _submitHlaseni = submitHlaseni;
submitHlaseni = async function () {
  const before = new Set(EVENTS.map(e => e.id)); await _submitHlaseni();
  if (ZAV_BILL) { const ne = EVENTS.find(e => !before.has(e.id) && e.unit === ZAV_BILL.unit); if (ne) { await zavPatch(ZAV_BILL.id, { udalost_id: ne.id }); ZAV_BILL.udalost = ne.id; } ZAV_BILL = null; }
};

/* ---------- vlastník hlásí závadu ---------- */
function ownerZavady(u) {
  const list = ZAVADY.filter(z => z.unit === u.id).sort((a, b) => String(b.vytvoreno).localeCompare(String(a.vytvoreno)));
  return `<div class="section"><h2>Nahlásit závadu</h2><p class="sub">Všimli jste si při pobytu něčeho, co nefunguje nebo chybí? Pošlete nám to i s fotkou – údržba to dostane rovnou.</p>
    <div class="field"><label>Co se děje</label><textarea id="oz-popis" placeholder="např. Kape kohoutek v kuchyni, chybí jedna židle…"></textarea></div>
    <div class="row2"><div class="field"><label>Kde / která věc (nepovinné)</label><input id="oz-misto" list="oz-items" placeholder="např. Koupelna"><datalist id="oz-items">${(INV[u.id] || []).map(i => `<option value="${esc(i.room + ' – ' + i.name)}">`).join('')}</datalist></div>
      <div class="field"><label>Fotky</label><input type="file" accept="image/*" multiple onchange="ZAV_FILES=[...this.files].slice(0,6)"></div></div>
    <button class="btn" id="oz-submit" onclick="ownerSubmitZavada()">Odeslat</button></div>
    <div class="section"><h2>Moje hlášení</h2>${list.length ? `<div class="tscroll"><table class="t"><thead><tr><th>Datum</th><th>Závada</th><th>Stav</th></tr></thead><tbody>
    ${list.map(z => `<tr><td>${d(String(z.vytvoreno).slice(0, 10))}</td><td>${z.fotky.slice(0, 2).map(p => `<img class="thumb" src="${esc(photoUrl(p) || '')}" onclick="lightbox(this.src)">`).join('')}<b>${esc(z.popis)}</b><div class="sm">${esc(z.misto || '')}</div>${z.reseni ? `<div class="sm">Řešení: ${esc(z.reseni)}</div>` : ''}${z.fotkyPo.map(p => `<img class="thumb" src="${esc(photoUrl(p) || '')}" onclick="lightbox(this.src)">`).join('')}</td><td>${pill(...ZSTAV[z.stav])}</td></tr>`).join('')}
    </tbody></table></div>` : '<div class="empty">Zatím nic.</div>'}</div>`;
}
async function ownerSubmitZavada() {
  const u = unitById(CUR_UNIT), popis = $('oz-popis').value.trim(); if (!popis) return toast('Popište prosím závadu.');
  const misto = $('oz-misto').value.trim(), item = (INV[u.id] || []).find(i => misto === i.room + ' – ' + i.name);
  $('oz-submit').classList.add('busy');
  try { await run(async () => { await createZavada({ obj: u.obj, unit: u.id, polozka: item ? item.key : null, misto, popis, zdroj: 'vlastnik' }, ZAV_FILES); ZAV_FILES = []; await refresh(); }, 'Děkujeme, předali jsme to údržbě.'); }
  finally { const b = $('oz-submit'); if (b) b.classList.remove('busy'); }
}

/* =====================================================================
   ÚKLID A INVENTURA
   ===================================================================== */
function uklidView(units) {
  const list = units.filter(inProvoz);
  if (!UKLID_UNIT || !unitById(UKLID_UNIT)) {
    return `<div class="section"><h2>Inventura při úklidu</h2><p class="sub">Vyberte apartmán, projděte seznam a označte jen to, co chybí nebo je poškozené. Zbytek je OK. Problémy se samy pošlou údržbě a provozní.</p>
      <div class="unitlist">${list.map(u => { const last = INVENTURY.filter(i => i.unit === u.id).sort((a, b) => b.datum.localeCompare(a.datum))[0], open = ZAVADY.filter(z => z.unit === u.id && ['nove', 'prirazeno', 'resi_se'].includes(z.stav)).length;
        return `<button class="unitbtn" onclick="UKLID_UNIT='${q(u.id)}';INV_STATE={};renderAdmin();scrollTo(0,0)"><b>${esc(OBJECTS[u.obj].name)} · ${esc(u.label)}</b><span>${u.mine ? 'můj · ' : ''}${u.kategorie ? esc(u.kategorie) : ''}</span><br>
          <span>${last ? 'Poslední inventura ' + d(last.datum) : 'Zatím bez inventury'}${open ? ` · ${open} otevřených závad` : ''}</span></button>`; }).join('') || '<div class="empty">Žádné apartmány v provozu.</div>'}</div></div>`;
  }
  const u = unitById(UKLID_UNIT), inv = (INV[u.id] || []).filter(i => i.owner === 'vlastnik'), rooms = [...new Set(inv.map(i => i.room))];
  const bad = Object.values(INV_STATE).filter(s => s.st !== 'ok').length;
  return `<div class="section"><div class="bar"><button class="btn ghost small" onclick="UKLID_UNIT=null;renderAdmin()">← Apartmány</button></div>
    <h2>Inventura · ${esc(OBJECTS[u.obj].name)} ${esc(u.label)}</h2><p class="sub">Klepněte jen na věci, které chybí nebo jsou poškozené.</p>
    ${rooms.map(r => `<div class="invroom">${esc(r)}</div>` + inv.filter(i => i.room === r).map(i => { const s = INV_STATE[i.key] || { st: 'ok' }, sk = skladMatch(u.obj, i.name);
      return `<div class="invrow ${s.st}"><div class="invname">${esc(i.name)} <span class="note">${i.ks} ks</span></div>
        <div class="invbtns"><button class="${s.st === 'ok' ? 'on' : ''}" onclick="invSet('${q(i.key)}','ok')">OK</button><button class="${s.st === 'chybi' ? 'on' : ''}" onclick="invSet('${q(i.key)}','chybi')">Chybí</button><button class="${s.st === 'poskozeno' ? 'on' : ''}" onclick="invSet('${q(i.key)}','poskozeno')">Poškozeno</button></div>
        ${s.st !== 'ok' ? `<div class="invmore"><input type="number" min="1" max="${i.ks}" value="${s.ks || 1}" onchange="INV_STATE['${q(i.key)}'].ks=+this.value" title="kolik kusů"> ks
          <input placeholder="poznámka" value="${esc(s.pozn || '')}" onchange="INV_STATE['${q(i.key)}'].pozn=this.value">
          <label class="phbtn small">📷<input type="file" accept="image/*" onchange="INV_STATE['${q(i.key)}'].file=this.files[0];this.parentNode.classList.add('has')"></label>
          ${sk && sk.skladem > 0 ? `<label class="note"><input type="checkbox" style="width:auto" ${s.zeSkladu ? 'checked' : ''} onchange="INV_STATE['${q(i.key)}'].zeSkladu=this.checked"> doplněno ze skladu (${sk.skladem} ${esc(sk.jednotka)})</label>` : ''}</div>` : ''}</div>`; }).join('')).join('')}
    <div class="field" style="margin-top:14px"><label>Poznámka k úklidu</label><input id="inv-pozn" placeholder="např. vyteklá myčka, host nechal věci"></div>
    <div class="bar"><button class="btn" onclick="submitInventura()">${bad ? `Uložit – ${bad} problémů pošlu dál` : 'Vše OK – uložit'}</button></div></div>`;
}
function invSet(key, st) { INV_STATE[key] = Object.assign(INV_STATE[key] || { ks: 1 }, { st }); renderAdmin(); }
function invSync() {}
const skladMatch = (obj, name) => SKLAD.find(s => s.obj === obj && s.aktivni !== false && s.nazev.toLowerCase() === name.toLowerCase());
async function submitInventura() {
  const u = unitById(UKLID_UNIT), inv = (INV[u.id] || []).filter(i => i.owner === 'vlastnik'), probs = Object.entries(INV_STATE).filter(([, s]) => s.st !== 'ok');
  await run(async () => {
    for (const [key, s] of probs) {
      const it = inv.find(i => i.key === key); if (!it) continue;
      const sk = s.zeSkladu ? skladMatch(u.obj, it.name) : null;
      await createZavada({ obj: u.obj, unit: u.id, polozka: it.key, misto: it.room + ' – ' + it.name, popis: `${s.st === 'chybi' ? 'Chybí' : 'Poškozeno'}: ${it.name} (${s.ks || 1} ks)${s.pozn ? ' – ' + s.pozn : ''}`, zdroj: 'uklid',
        stav: sk ? 'hotovo' : 'nove', reseni: sk ? `Doplněno ze skladu (${s.ks || 1} ${sk.jednotka}).` : '' }, s.file ? [s.file] : []);
      if (sk) await skladMove(sk, 'vydej', s.ks || 1, u.id, 'Inventura – ' + it.name);
    }
    const row = { id: uid(), unit: u.id, datum: today(), provedl: ME.id, ok: inv.length - probs.length, problemy: probs.length, poznamka: $('inv-pozn').value.trim() };
    if (MODE === 'demo') INVENTURY.unshift(row);
    else { const { error } = await SB.from('inventury').insert({ jednotka_id: u.id, ok: row.ok, problemy: row.problemy, poznamka: row.poznamka || null }); if (error) throw error; }
    UKLID_UNIT = null; INV_STATE = {}; await refresh();
  }, probs.length ? `Uloženo, ${probs.length} problémů předáno dál.` : 'Uloženo, vše OK.');
}

/* =====================================================================
   SKLAD
   ===================================================================== */
const skladFor = () => { const objIds = adminObjects().map(o => o.id).filter(o => CUR_OBJ === 'all' || o === CUR_OBJ); return SKLAD.filter(s => objIds.includes(s.obj) && s.aktivni !== false); };
function skladView() {
  const all = skladFor(), list = all.filter(s => SKLAD_KAT === 'vse' || (SKLAD_KAT === 'malo' ? s.skladem < s.minimum : s.kat === SKLAD_KAT));
  const objs = adminObjects().filter(o => CUR_OBJ === 'all' || o.id === CUR_OBJ), val = all.reduce((a, s) => a + s.skladem * s.cena, 0);
  const hist = POHYBY.filter(p => all.some(s => s.id === p.polozka)).slice(0, 25);
  return `<div class="section"><h2>Sklad vybavení a prádla</h2><p class="sub">Společný sklad domu: prádlo, náhradní vybavení, spotřební materiál. Při výdeji do apartmánu se zapíše, kam co šlo. Hodnota skladu ${fmt(val)}.</p>
    <div class="filters">${[['vse', 'Vše'], ['malo', 'Dochází'], ...Object.entries(SKAT)].map(([k, t]) => `<button class="chip ${SKLAD_KAT === k ? 'on' : ''}" onclick="SKLAD_KAT='${k}';renderAdmin()">${t}${k === 'malo' ? ` (${all.filter(s => s.skladem < s.minimum).length})` : ''}</button>`).join('')}</div>
    ${list.length ? `<div class="tscroll"><table class="t"><thead><tr><th>Položka</th><th class="num">Skladem</th><th class="num">Min.</th><th class="num">Cena/ks</th><th>Pohyb</th></tr></thead><tbody>
    ${list.map(s => `<tr><td><b>${esc(s.nazev)}</b><div class="sm">${SKAT[s.kat]}${CUR_OBJ === 'all' ? ' · ' + esc(OBJECTS[s.obj]?.name || '') : ''}${s.dodavatel ? ' · ' + esc(s.dodavatel) : ''}</div></td>
      <td class="num tabular">${s.skladem < s.minimum ? pill('bad', s.skladem + ' ' + s.jednotka) : s.skladem + ' ' + esc(s.jednotka)}</td><td class="num">${s.minimum}</td><td class="num">${s.cena ? fmt(s.cena) : '–'}</td>
      <td style="min-width:300px"><div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center"><input type="number" min="1" value="1" id="sq-${esc(s.id)}" style="width:64px">
        <select id="su-${esc(s.id)}" style="width:110px"><option value="">bez apartmánu</option>${objUnits(s.obj).filter(inProvoz).map(u => `<option value="${esc(u.id)}">${esc(u.label)}</option>`).join('')}</select>
        <button class="btn ghost small" onclick="skladBtn('${q(s.id)}','vydej')">Vydat</button><button class="btn ghost small" onclick="skladBtn('${q(s.id)}','prijem')">Příjem</button>
        <button class="btn ghost small" onclick="skladBtn('${q(s.id)}','inventura')" title="nastavit skutečný stav">Stav</button>${canBill() ? `<button class="btn ghost small" onclick="skladBtn('${q(s.id)}','vyrazeni')">Vyřadit</button>` : ''}</div></td></tr>`).join('')}
    </tbody></table></div>` : '<div class="empty">Nic tu není.</div>'}
    ${canBill() && all.some(s => s.skladem < s.minimum) ? `<div class="acts" style="margin-top:12px"><button class="btn small" onclick="orderLowStock()">Vytvořit objednávku na to, co dochází</button></div>` : ''}</div>
    ${canBill() ? `<div class="section"><h2>Nová skladová položka</h2>
      <div class="row2"><div class="field"><label>Název</label><input id="sn2-nazev" placeholder="např. Povlečení set 140×200"></div><div class="field"><label>Kategorie</label><select id="sn2-kat">${Object.entries(SKAT).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></div></div>
      <div class="row2"><div class="field"><label>Objekt</label><select id="sn2-obj">${objs.map(o => `<option value="${o.id}">${esc(o.name)}</option>`).join('')}</select></div><div class="field"><label>Jednotka</label><input id="sn2-j" value="ks"></div></div>
      <div class="row2"><div class="field"><label>Minimum (pod tím hlídat)</label><input id="sn2-min" type="number" min="0" value="0"></div><div class="field"><label>Cena / ks</label><input id="sn2-cena" type="number" min="0" value="0"></div></div>
      <div class="row2"><div class="field"><label>Počáteční stav</label><input id="sn2-stav" type="number" min="0" value="0"></div><div class="field"><label>Dodavatel</label><input id="sn2-dod"></div></div>
      <button class="btn" onclick="skladNew()">Přidat do skladu</button></div>` : ''}
    <div class="section"><h2>Poslední pohyby</h2>${hist.length ? `<div class="tscroll"><table class="t"><thead><tr><th>Kdy</th><th>Položka</th><th>Pohyb</th><th>Kam</th><th>Kdo</th></tr></thead><tbody>
      ${hist.map(p => { const s = SKLAD.find(x => x.id === p.polozka) || {}; return `<tr><td>${d(String(p.kdy).slice(0, 10))}</td><td>${esc(s.nazev || '')}</td><td>${{ prijem: '+', vydej: '−', vyrazeni: '− vyřazeno ', inventura: '= ' }[p.typ]}${p.mnozstvi} ${esc(s.jednotka || '')}</td><td>${p.unit ? esc(lbl(p.unit)) : ''}${p.poznamka ? `<div class="sm">${esc(p.poznamka)}</div>` : ''}</td><td>${esc(userName(p.kdo))}</td></tr>`; }).join('')}
    </tbody></table></div>` : '<div class="empty">Zatím žádné pohyby.</div>'}</div>`;
}
async function skladMove(s, typ, n, unit, pozn) {
  if (MODE === 'demo') { s.skladem = typ === 'prijem' ? s.skladem + n : typ === 'inventura' ? n : Math.max(0, s.skladem - n); POHYBY.unshift({ id: uid(), polozka: s.id, typ, mnozstvi: n, unit, poznamka: pozn || '', kdo: ME.id, kdy: new Date().toISOString() }); return; }
  const { error } = await SB.from('sklad_pohyby').insert({ polozka_id: s.id, typ, mnozstvi: n, jednotka_id: unit || null, poznamka: pozn || null }); if (error) throw error;
}
async function skladBtn(id, typ) {
  const s = SKLAD.find(x => x.id === id), n = Math.max(0, +$('sq-' + id).value || 0), unit = $('su-' + id).value || null;
  if (typ === 'vydej' && n > s.skladem) return toast(`Skladem je jen ${s.skladem}.`);
  await run(async () => { await skladMove(s, typ, n, unit, ''); await refresh(); }, { prijem: 'Přijato.', vydej: 'Vydáno.', inventura: 'Stav nastaven.', vyrazeni: 'Vyřazeno.' }[typ]);
}
async function skladNew() {
  const nazev = $('sn2-nazev').value.trim(); if (!nazev) return toast('Vyplňte název.');
  const s = { id: uid(), obj: $('sn2-obj').value, nazev, kat: $('sn2-kat').value, jednotka: $('sn2-j').value.trim() || 'ks', cena: +$('sn2-cena').value || 0, minimum: +$('sn2-min').value || 0, skladem: 0, dodavatel: $('sn2-dod').value.trim(), aktivni: true }, st = +$('sn2-stav').value || 0;
  await run(async () => {
    if (MODE === 'demo') SKLAD.push(s);
    else { const { error } = await SB.from('sklad_polozky').insert({ id: s.id, objekt_id: s.obj, nazev, kategorie: s.kat, jednotka: s.jednotka, cena: s.cena, minimum: s.minimum, dodavatel: s.dodavatel || null }); if (error) throw error; }
    if (st) await skladMove(s, 'prijem', st, null, 'Počáteční stav');
    await refresh();
  }, 'Přidáno.');
}

/* =====================================================================
   OBJEDNÁVKY
   ===================================================================== */
const ostav = { navrh: ['warn', 'Návrh'], objednano: ['info', 'Objednáno'], doruceno: ['ok', 'Doručeno'], zruseno: ['mut', 'Zrušeno'] };
async function saveOrder(o) {
  if (MODE === 'demo') { OBJEDNAVKY.unshift(o); return; }
  const { error } = await SB.from('objednavky').insert({ id: o.id, objekt_id: o.obj || null, dodavatel: o.dodavatel || null, poznamka: o.poznamka || null }); if (error) throw error;
  if (o.radky.length) { const r = await SB.from('objednavky_radky').insert(o.radky.map(x => ({ objednavka_id: o.id, nazev: x.nazev, ks: x.ks, cena: x.cena, sklad_polozka_id: x.sklad || null, davka: x.davka || null, odkaz: x.odkaz || null }))); if (r.error) throw r.error; }
}
async function createBatchOrder(item, cena, ks, batch, dodavatel) {
  const objs = [...new Set(EVENTS.filter(e => e.batch === batch).map(e => unitById(e.unit)?.obj))];
  await saveOrder({ id: uid(), obj: objs.length === 1 ? objs[0] : null, dodavatel: dodavatel || '', stav: 'navrh', poznamka: 'Doplnění do apartmánů: ' + item, vytvoreno: new Date().toISOString(), radky: [{ id: uid(), nazev: item, ks, cena, davka: batch }] });
}
async function orderLowStock() {
  const low = skladFor().filter(s => s.skladem < s.minimum), byObj = {};
  low.forEach(s => (byObj[s.obj] ||= []).push(s));
  await run(async () => { for (const o in byObj) await saveOrder({ id: uid(), obj: o, dodavatel: '', stav: 'navrh', poznamka: 'Doplnění skladu', vytvoreno: new Date().toISOString(),
    radky: byObj[o].map(s => ({ id: uid(), nazev: s.nazev, ks: Math.max(1, s.minimum * 2 - s.skladem), cena: s.cena, sklad: s.id })) }); ADMIN_TAB = 'objednavky'; await refresh(); }, 'Návrh objednávky vytvořen.');
}
function objednavkyView() {
  const objIds = adminObjects().map(o => o.id).filter(o => CUR_OBJ === 'all' || o === CUR_OBJ);
  const list = OBJEDNAVKY.filter(o => !o.obj ? ME.role === 'spravce' : objIds.includes(o.obj));
  return `<div class="section"><h2>Objednávky</h2><p class="sub">Návrh vznikne sám při „Doplnit do všech“ nebo z položek, které ve skladu dochází. Po doručení zadejte fakturu – rozpočítá se na apartmány a vlastníkovi se cena nikdy nezvýší nad oznámenou.</p>
    ${list.length ? list.map(o => { const sum = o.radky.reduce((a, r) => a + r.ks * r.cena, 0);
      return `<div class="card"><div class="card-h"><b>${esc(o.poznamka || 'Objednávka')}</b> ${pill(...ostav[o.stav])}</div>
        <div class="sm">${o.obj ? esc(OBJECTS[o.obj]?.name || '') : 'Více objektů'} · ${d(String(o.vytvoreno).slice(0, 10))}${o.dodavatel ? ' · ' + esc(o.dodavatel) : ''}${o.faktura ? ` · faktura ${esc(o.faktura)} ${o.castka ? fmt(o.castka) : ''}` : ''}</div>
        <div class="tscroll" style="margin-top:8px"><table class="t" style="min-width:420px"><thead><tr><th>Položka</th><th class="num">Ks</th><th class="num">Cena/ks</th><th class="num">Celkem</th></tr></thead><tbody>
        ${o.radky.map(r => `<tr><td>${esc(r.nazev)}${r.davka ? '<div class="sm">do apartmánů</div>' : r.sklad ? '<div class="sm">na sklad</div>' : ''}</td><td class="num">${r.ks}</td><td class="num">${fmt(r.cena)}</td><td class="num">${fmt(r.ks * r.cena)}</td></tr>`).join('')}
        </tbody><tfoot><tr><td colspan="3">Předpoklad</td><td class="num">${fmt(sum)}</td></tr></tfoot></table></div>
        <div class="acts"><button class="btn ghost small" onclick="copyOrder('${q(o.id)}')">Kopírovat seznam</button>
          ${o.stav === 'navrh' ? `<button class="btn small" onclick="orderState('${q(o.id)}','objednano')">Objednáno</button>` : ''}
          ${['navrh', 'objednano'].includes(o.stav) ? `<button class="btn ok small" onclick="orderDelivered('${q(o.id)}')">Doručeno + faktura…</button><button class="btn ghost small" onclick="orderState('${q(o.id)}','zruseno')">Zrušit</button>` : ''}</div></div>`; }).join('') : '<div class="empty">Žádné objednávky.</div>'}</div>`;
}
async function copyOrder(id) { const o = OBJEDNAVKY.find(x => x.id === id); const t = o.radky.map(r => `${r.ks}× ${r.nazev}${r.odkaz ? ' – ' + r.odkaz : ''}`).join('\n'); try { await navigator.clipboard.writeText(t); toast('Seznam zkopírován.'); } catch { prompt('Seznam k objednání:', t); } }
async function orderState(id, stav) {
  await run(async () => { const o = OBJEDNAVKY.find(x => x.id === id); if (MODE === 'demo') o.stav = stav; else { const { error } = await SB.from('objednavky').update({ stav, objednano: stav === 'objednano' ? today() : undefined }).eq('id', id); if (error) throw error; } await refresh(); });
}
async function orderDelivered(id) {
  const o = OBJEDNAVKY.find(x => x.id === id), sum = o.radky.reduce((a, r) => a + r.ks * r.cena, 0);
  const fa = prompt('Číslo faktury:', ''); if (fa === null) return;
  const c = prompt('Částka faktury vč. DPH (Kč):', String(sum)); if (c === null) return; const castka = Math.round(+String(c).replace(/\s/g, '').replace(',', '.')) || sum;
  await run(async () => {
    if (MODE === 'demo') {
      const k = sum ? castka / sum : 1;
      for (const r of o.radky) { if (r.sklad) { const s = SKLAD.find(x => x.id === r.sklad); if (s) { await skladMove(s, 'prijem', r.ks, null, 'Objednávka ' + fa); s.cena = Math.round(r.cena * k); } }
        if (r.davka) EVENTS.filter(e => e.batch === r.davka && ['k_zapocteni', 'souhlas', 'navrh'].includes(e.stav)).forEach(e => { e.cena = Math.min(e.cena, Math.round(r.cena * k)); e.doklad = fa; }); }
      Object.assign(o, { stav: 'doruceno', faktura: fa, castka });
    } else { const { error } = await SB.rpc('objednavka_dorucena', { p_objednavka: id, p_faktura: fa, p_castka: castka }); if (error) throw error; }
    await refresh();
  }, 'Naskladněno a rozpočítáno na apartmány.');
}

/* =====================================================================
   VÝPLATY – podklad pro účetní
   ===================================================================== */
function monthEnd(m) { const [mm, yy] = m.split('/').map(Number); return iso(new Date(yy, mm, 0)); }
function payRows(units, mesic) {
  const end = monthEnd(mesic);
  return units.filter(inProvoz).map(u => {
    const ev = EVENTS.filter(e => e.unit === u.id && ['k_zapocteni', 'souhlas'].includes(e.stav)), evDone = EVENTS.filter(e => e.unit === u.id && e.stav === 'zapocteno' && e.mesic === mesic);
    const st = POBYTY.filter(p => p.unit === u.id && p.stav === 'potvrzeno' && ((!p.vyuctovano && p.do <= end) || p.vyuctovano === mesic));
    const vyb = [...ev, ...evDone].reduce((a, e) => a + e.cena * e.ks, 0), pob = st.reduce((a, p) => a + p.uklid + p.priplatek, 0), sniz = st.reduce((a, p) => a + p.snizeni, 0);
    const uplata = OBJECTS[u.obj].model === 'najem' ? (u.uplata || 0) : null;
    return { u, ev: [...ev, ...evDone], st, vyb, pob, sniz, uplata, vyplatit: uplata == null ? null : uplata - vyb - pob - sniz, closed: !ev.length && evDone.length + st.filter(p => p.vyuctovano === mesic).length > 0 };
  }).filter(r => r.uplata || r.vyb || r.pob || r.sniz);
}
function vyplatyView(units) {
  VYPL_MESIC ||= curMonth();
  const months = [-2, -1, 0, 1].map(k => { const x = new Date(); x.setDate(1); x.setMonth(x.getMonth() + k); return (x.getMonth() + 1) + '/' + x.getFullYear(); });
  const rows = payRows(units, VYPL_MESIC), t = k => rows.reduce((a, r) => a + (r[k] || 0), 0);
  return `<div class="section"><h2>Podklad k výplatám · ${esc(VYPL_MESIC)}</h2>
    <p class="sub">Úplata minus srážky: vybavení (čl. 7), úklid a příplatky za vlastní pobyty (čl. 6 odst. 5) a snížení za noci nad limit (čl. 5 odst. 2). Po odeslání výplat měsíc uzavřete – položky se označí jako stržené a vlastníci je uvidí ve vyúčtování.</p>
    <div class="bar"><div class="field"><select onchange="VYPL_MESIC=this.value;renderAdmin()">${months.map(m => `<option ${m === VYPL_MESIC ? 'selected' : ''}>${m}</option>`).join('')}</select></div>
      <button class="btn ghost small" onclick="exportPay()">Export pro účetní (CSV)</button>${CUR_OBJ !== 'all' ? `<button class="btn small" onclick="closeMonth()">Uzavřít ${esc(VYPL_MESIC)}</button>` : '<span class="note">Pro uzavření měsíce vyberte objekt.</span>'}</div>
    ${rows.length ? `<div class="tscroll"><table class="t"><thead><tr><th>Jednotka</th><th>Vlastník</th><th class="num">Úplata</th><th class="num">Vybavení</th><th class="num">Pobyty</th><th class="num">Snížení</th><th class="num">K výplatě</th></tr></thead><tbody>
    ${rows.map(r => `<tr><td><b>${esc(r.u.label)}</b>${CUR_OBJ === 'all' ? `<div class="sm">${esc(OBJECTS[r.u.obj].name)}</div>` : ''}${r.u.mine ? ' ' + pill('mut', 'můj') : ''}${r.closed ? ' ' + pill('ok', 'uzavřeno') : ''}</td><td>${esc(ownerLabel(r.u))}</td>
      <td class="num tabular">${r.uplata == null ? '<span class="note">pool</span>' : r.uplata ? fmt(r.uplata) : '<span class="pill warn">doplnit</span>'}</td>
      <td class="num tabular">${r.vyb ? '−' + fmt(r.vyb) : '–'}${r.ev.length ? `<div class="sm">${r.ev.map(e => esc(e.item)).join(', ')}</div>` : ''}</td>
      <td class="num tabular">${r.pob ? '−' + fmt(r.pob) : '–'}${r.st.length ? `<div class="sm">${r.st.map(p => d(p.od)).join(', ')}</div>` : ''}</td>
      <td class="num tabular">${r.sniz ? '−' + fmt(r.sniz) : '–'}</td><td class="num tabular"><b>${r.vyplatit == null ? '–' : fmt(r.vyplatit)}</b></td></tr>`).join('')}
    </tbody><tfoot><tr><td colspan="2">Celkem</td><td class="num">${fmt(t('uplata'))}</td><td class="num">${t('vyb') ? '−' + fmt(t('vyb')) : '–'}</td><td class="num">${t('pob') ? '−' + fmt(t('pob')) : '–'}</td><td class="num">${t('sniz') ? '−' + fmt(t('sniz')) : '–'}</td><td class="num">${fmt(t('vyplatit'))}</td></tr></tfoot></table></div>`
    : '<div class="empty">Pro tento měsíc nic.</div>'}
    <p class="note" style="margin-top:10px">Garantovanou úplatu jednotky nastavíte v záložce Jednotky a lidé. U poolu (Kouty) se zde vypisují jen srážky – výplata se počítá ve výpisu poolu.</p></div>`;
}
function exportPay() {
  const rows = payRows(adminUnits(), VYPL_MESIC), L = [['mesic', 'objekt', 'jednotka', 'vlastnik', 'variabilni_symbol', 'uplata', 'srazka_vybaveni', 'srazka_pobyty', 'snizeni_uplaty', 'k_vyplate', 'polozky', 'doklady'].join(';')];
  rows.forEach(r => L.push([VYPL_MESIC, OBJECTS[r.u.obj].name, r.u.label, r.u.owner, r.u.label.replace(/\D/g, ''), r.uplata ?? '', r.vyb, r.pob, r.sniz, r.vyplatit ?? '',
    r.ev.map(e => e.item).concat(r.st.map(p => `pobyt ${p.od}–${p.do}`)).join(' | '), r.ev.map(e => e.doklad).filter(Boolean).join(' | ')].map(x => '"' + String(x ?? '').replace(/"/g, '""') + '"').join(';')));
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['﻿' + L.join('\n')], { type: 'text/csv;charset=utf-8' })); a.download = `vyplaty-${VYPL_MESIC.replace('/', '-')}.csv`; a.click();
}
async function closeMonth() {
  if (!confirm(`Uzavřít ${VYPL_MESIC} pro ${OBJECTS[CUR_OBJ].name}? Položky se označí jako stržené.`)) return;
  await run(async () => {
    if (MODE === 'demo') { const end = monthEnd(VYPL_MESIC), ids = objUnits(CUR_OBJ).map(u => u.id);
      EVENTS.filter(e => ids.includes(e.unit) && ['k_zapocteni', 'souhlas'].includes(e.stav)).forEach(e => { e.stav = 'zapocteno'; e.mesic = VYPL_MESIC; });
      POBYTY.filter(p => ids.includes(p.unit) && p.stav === 'potvrzeno' && !p.vyuctovano && p.do <= end).forEach(p => p.vyuctovano = VYPL_MESIC); }
    else { const { error } = await SB.rpc('uzavrit_mesic', { p_objekt: CUR_OBJ, p_mesic: VYPL_MESIC, p_do: monthEnd(VYPL_MESIC) }); if (error) throw error; }
    await refresh();
  }, 'Měsíc uzavřen.');
}

/* =====================================================================
   DEMO DATA PRO MODULY
   ===================================================================== */
function demoModules() {
  const U = l => 'u-' + l, dd = n => plusDays(n), now = new Date().toISOString(), ago = h => new Date(Date.now() - h * 36e5).toISOString();
  KATEGORIE = {
    rapotin: [['Modern Studio', 1, 1900], ['Komfort', 1, 1900], ['Suite', 2, 2400], ['Modern Suite', 2, 2600], ['Modern Residence', 3, 2800], ['Premium Suite', 3, 3200], ['Rodinný Superior', 4, 3600]].map(([nazev, uroven, cena]) => ({ nazev, uroven, cena })),
    vila: [{ nazev: 'Apartmán', uroven: 2, cena: 2400 }],
    kouty: [['Malý pokoj', 1, 1900], ['Apartmán 1+kk', 2, 2400], ['Apartmán 2+kk', 3, 3200], ['Mezonet / loft', 4, 3600]].map(([nazev, uroven, cena]) => ({ nazev, uroven, cena }))
  };
  TEAM = { rapotin: [{ id: 'demo-spravce', jmeno: 'Petr (správce)', role: 'spravce' }, { id: 'demo-provozni', jmeno: 'Martina (provozní)', role: 'provozni' }, { id: 'demo-udrzba', jmeno: 'Pavel', role: 'udrzba' }, { id: 'demo-uklid', jmeno: 'Jana', role: 'uklid' }] };
  TEAM.vila = TEAM.rapotin; TEAM.kouty = TEAM.rapotin;
  POBYTY = [
    { id: uid(), unit: U('267/1'), cilObj: 'rapotin', cilUnit: U('267/1'), cilKat: null, od: dd(-60), do: dd(-57), hoste: 2, poznamka: '', stav: 'potvrzeno', h: 0, m: 3, nad: 0, priplatek: 0, uklid: 600, snizeni: 0, previo: 'R-48211', odpoved: '', vyuctovano: null },
    { id: uid(), unit: U('267/1'), cilObj: 'rapotin', cilUnit: null, cilKat: 'Rodinný Superior', od: dd(16), do: dd(19), hoste: 5, poznamka: 'Přijedeme s rodiči', stav: 'pozadavek', h: 3, m: 0, nad: 0, priplatek: 5100, uklid: 600, snizeni: 0, previo: '', odpoved: '' },
    { id: uid(), unit: U('267/2'), cilObj: 'vila', cilUnit: null, cilKat: 'Apartmán', od: dd(40), do: dd(42), hoste: 2, poznamka: '', stav: 'pozadavek', h: 2, m: 0, nad: 0, priplatek: 1000, uklid: 600, snizeni: 0, previo: '', odpoved: '' }
  ];
  const zf = '../../images/cd-apartman.webp';
  ZAVADY = [
    { id: uid(), obj: 'rapotin', unit: U('267/3'), polozka: null, misto: 'Koupelna', popis: 'Kape baterie ve sprše', priorita: 'normalni', stav: 'prirazeno', prirazeno: 'demo-udrzba', termin: dd(2), zdroj: 'tym', nahlasil: 'demo-uklid', vytvoreno: ago(20), fotky: [], fotkyPo: [], reseni: '', log: [{ text: 'Nahlášeno', kdo: 'demo-uklid', kdy: ago(20) }, { text: 'Přiřazeno: Pavel', kdo: 'demo-provozni', kdy: ago(18) }] },
    { id: uid(), obj: 'rapotin', unit: null, polozka: null, misto: 'Wellness', popis: 'Nefunguje osvětlení v sauně', priorita: 'urgentni', stav: 'nove', prirazeno: null, termin: dd(0), zdroj: 'tym', nahlasil: 'demo-provozni', vytvoreno: ago(3), fotky: [zf], fotkyPo: [], reseni: '', log: [{ text: 'Nahlášeno', kdo: 'demo-provozni', kdy: ago(3) }] },
    { id: uid(), obj: 'rapotin', unit: U('267/1'), polozka: null, misto: 'Kuchyňský kout – Kávovar', popis: 'Kávovar netěsní, teče voda pod ním', priorita: 'normalni', stav: 'nove', prirazeno: null, termin: null, zdroj: 'vlastnik', nahlasil: 'demo-vlastnik', vytvoreno: ago(30), fotky: [], fotkyPo: [], reseni: '', log: [{ text: 'Nahlášeno', kdo: 'demo-vlastnik', kdy: ago(30) }] },
    { id: uid(), obj: 'rapotin', unit: U('267/2'), polozka: null, misto: 'Celý byt – Stropní světlo', popis: 'Prasklá žárovka v obýváku', priorita: 'normalni', stav: 'hotovo', prirazeno: 'demo-udrzba', termin: dd(-3), zdroj: 'uklid', nahlasil: 'demo-uklid', vytvoreno: ago(100), vyreseno: ago(70), fotky: [], fotkyPo: [], reseni: 'Vyměněna žárovka ze skladu', log: [{ text: 'Nahlášeno', kdo: 'demo-uklid', kdy: ago(100) }, { text: 'Hotovo', kdo: 'demo-udrzba', kdy: ago(70) }] }
  ];
  INVENTURY = [{ id: uid(), unit: U('267/2'), datum: dd(-4), provedl: 'demo-uklid', ok: 76, problemy: 1, poznamka: '' }];
  SKLAD = [
    ['Povlečení set 140×200', 'pradlo', 'set', 890, 20, 34], ['Prostěradlo 160×200', 'pradlo', 'ks', 290, 20, 12], ['Osuška', 'pradlo', 'ks', 299, 30, 41], ['Ručník na ruce', 'pradlo', 'ks', 149, 30, 26], ['Utěrka', 'pradlo', 'ks', 59, 20, 25],
    ['Sklenice na červené víno', 'vybaveni', 'ks', 79, 8, 14], ['Hrnek na kávu', 'vybaveni', 'ks', 89, 8, 6], ['Varná konvice', 'vybaveni', 'ks', 690, 2, 1], ['Fén', 'vybaveni', 'ks', 690, 2, 3], ['Ovladač k TV', 'vybaveni', 'ks', 390, 2, 2],
    ['Žárovka E27 LED', 'udrzba', 'ks', 89, 10, 18], ['Kapsle do kávovaru', 'spotrebni', 'bal', 129, 20, 9], ['Toaletní papír', 'spotrebni', 'bal', 199, 10, 15]
  ].map(([nazev, kat, jednotka, cena, minimum, skladem]) => ({ id: uid(), obj: 'rapotin', nazev, kat, jednotka, cena, minimum, skladem, dodavatel: '', aktivni: true }))
    .concat([['Povlečení set 140×200', 'pradlo', 'set', 890, 10, 18], ['Osuška', 'pradlo', 'ks', 299, 16, 20]].map(([nazev, kat, jednotka, cena, minimum, skladem]) => ({ id: uid(), obj: 'vila', nazev, kat, jednotka, cena, minimum, skladem, dodavatel: '', aktivni: true })));
  const sk = n => SKLAD.find(s => s.nazev === n && s.obj === 'rapotin').id;
  POHYBY = [{ id: 1, polozka: sk('Žárovka E27 LED'), typ: 'vydej', mnozstvi: 1, unit: U('267/2'), poznamka: 'Oprava světla', kdo: 'demo-udrzba', kdy: ago(70) }, { id: 2, polozka: sk('Povlečení set 140×200'), typ: 'prijem', mnozstvi: 20, unit: null, poznamka: 'Objednávka FV-1101', kdo: 'demo-provozni', kdy: ago(240) }];
  OBJEDNAVKY = [{ id: uid(), obj: 'rapotin', dodavatel: 'Alza.cz', stav: 'objednano', poznamka: 'Doplnění do apartmánů: Žehlička + žehlicí prkno', vytvoreno: ago(300), radky: [{ id: uid(), nazev: 'Žehlička + žehlicí prkno', ks: 3, cena: 1290, davka: 'D1' }] }];
  DOKUMENTY = [
    { id: uid(), obj: 'rapotin', unit: U('267/1'), typ: 'smlouva', nazev: 'Smlouva o zajištění využití', cesta: '../../images/og-nmr.jpg', platnost: null, proVlastniky: true, vytvoreno: ago(900) },
    { id: uid(), obj: 'rapotin', unit: U('267/1'), typ: 'protokol', nazev: 'Předávací protokol', cesta: '../../images/og-nmr.jpg', platnost: null, proVlastniky: true, vytvoreno: ago(880) },
    { id: uid(), obj: 'rapotin', unit: null, typ: 'revize', nazev: 'Revize elektro – dům', cesta: '../../images/og-nmr.jpg', platnost: dd(20), proVlastniky: true, vytvoreno: ago(5000) },
    { id: uid(), obj: 'rapotin', unit: null, typ: 'jine', nazev: 'Domovní řád', cesta: '../../images/og-nmr.jpg', platnost: null, proVlastniky: true, vytvoreno: ago(5000) }
  ];
}
