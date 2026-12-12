/* =====================================================================
   Portál NMR – Úklid
   plán z odjezdů v Previo · přidělení · checklist · fotky před a po · prádlo · kontrola · přehled pro výplatu · nastavení
   Inventura zůstává v moduly.js, odsud se otevírá jako druhá záložka. Navazuje na app/moduly/provoz.js.
   ===================================================================== */
let UKLIDY = [], UFOTKY = [], USABLONY = {}, UNAST = {}, USAZBY = {}, UODMENY = {};
let UH_TAB = 'plan', UH_DEN = null, UH_OPEN = null, UH_NOVY = false, UH_MESIC = null, UH_OBJ = null, UH_POKOJE = null, UH_CEKA = false, UH_OSTATNI = false, UH_VRATIT = false, UH_SOUBORY = 0;

const UTYP = { odjezd: 'Po odjezdu', prubezny: 'Průběžný', hloubkovy: 'Hloubkový', po_rekonstrukci: 'Po rekonstrukci' };
const USTAV = { ceka: 'Čeká', probiha: 'Uklízí se', hotovo: 'Hotovo', vraceno: 'Vráceno', zkontrolovano: 'Zkontrolováno', zruseno: 'Zrušeno' };
const PREVIO_STAV = { 1: 'neuklizeno', 2: 'uklizeno', 3: 'čeká na kontrolu', 4: 'kontrolní úklid' };
const UVZOR = {
  odjezd: ['Vyvětrat všechny místnosti', 'Projít apartmán, nahlásit škody a zapomenuté věci', 'Svléknout použité prádlo', 'Umýt nádobí, vyprázdnit myčku', 'Kuchyň: linka, varná deska, trouba, mikrovlnka', 'Lednice: vyprázdnit a vytřít', 'Kávovar: vyčistit a doplnit kapsle', 'Koupelna: sprcha, umyvadlo, zrcadlo, odtok', 'Toaleta: vyčistit a doplnit papír', 'Povléknout postele', 'Připravit ručníky a osušky', 'Utřít prach, parapety a vypínače', 'Vysát a vytřít podlahy', 'Balkon nebo terasa', 'Vynést koše, vyměnit pytle', 'Nastavit topení, zhasnout, zavřít okna'],
  prubezny: ['Vyvětrat', 'Vynést koše, vyměnit pytle', 'Vyměnit ručníky', 'Umýt koupelnu a toaletu', 'Doplnit papír, mýdlo a kapsle', 'Otřít kuchyňskou linku', 'Vysát podlahy'],
  hloubkovy: ['Umýt okna a rámy', 'Vyprat závěsy a potahy', 'Vysát a otočit matrace', 'Odvápnit kávovar, konvici a sprchu', 'Vyčistit filtr myčky a digestoře', 'Trouba a lednice zevnitř', 'Umýt dveře, kliky a spáry', 'Vysát za nábytkem a pod postelemi', 'Zkontrolovat hlásiče a baterie', 'Vytřít skříně a zásuvky'],
  po_rekonstrukci: ['Odstranit krycí fólie a nálepky', 'Vysát hrubý prach ze všech ploch', 'Umýt okna a rámy od nečistot', 'Vytřít skříně a zásuvky', 'Umýt spotřebiče zevnitř i zvenku', 'Koupelna: zbytky spár a silikonu', 'Umýt dveře, zárubně a lišty', 'Vysát a dvakrát vytřít podlahy', 'Zkontrolovat a nahlásit vady']
};
const UPRADLO = [{ nazev: 'Povlečení set', na_hosta: 1 }, { nazev: 'Prostěradlo', na_hosta: 1 }, { nazev: 'Osuška', na_hosta: 1 }, { nazev: 'Ručník', na_hosta: 1 }, { nazev: 'Předložka', na_byt: 1 }, { nazev: 'Utěrka', na_byt: 1 }];

/* ---------- záložky a počty ---------- */
const _uhTabs = adminTabs;
adminTabs = function () {
  const t = _uhTabs();
  if (ME.role === 'recepce') t.splice(t.findIndex(x => x[0] === 'zavady') + 1, 0, ['uklid', 'Úklid']);   // recepce vidí, co je hotové, ale nic nemění
  t.forEach(x => { if (x[0] === 'uklid') x[1] = 'Úklid'; });
  return t;
};
const uSprava = () => ['provozni', 'spravce'].includes(ME.role);
const uUklizi = () => uSprava() || ME.role === 'uklid';
const uMoje = () => { const o = myObjs(); return UKLIDY.filter(u => o.includes(u.obj) && u.stav !== 'zruseno' && unitById(u.unit)); };
const uHotovy = u => ['hotovo', 'zkontrolovano'].includes(u.stav);
const uZbyva = () => uMoje().filter(u => !uHotovy(u) && u.datum <= today());
const uKeKontrole = () => uMoje().filter(u => u.stav === 'hotovo' && (UNAST[u.obj] || {}).kontrola);
const _uhCount = tabCount;
tabCount = function (k, open) {
  if (k !== 'uklid') return _uhCount(k, open);
  const n = ME.role === 'uklid' ? uZbyva().filter(u => u.prirazeno === ME.id).length : uSprava() ? uKeKontrole().length + uZbyva().filter(u => !u.prirazeno).length : 0;
  return n ? `<span class="cnt">${n}</span>` : '';
};
const _uhSetTab = setAdminTab;
setAdminTab = function (t) { UH_OPEN = null; UH_NOVY = false; UH_VRATIT = false; _uhSetTab(t); };

/* ---------- načtení ---------- */
const uMap = u => ({ id: u.id, obj: u.objekt_id, unit: u.jednotka_id, datum: u.datum, typ: u.typ, stav: u.stav, prirazeno: u.prirazeno, odjezd: u.odjezd, odjel: u.host_odjel, hoste: u.hoste, prijezd: u.dalsi_prijezd, dalsiHoste: u.dalsi_hoste,
  checklist: u.checklist || [], pradlo: u.pradlo || {}, poznamka: u.poznamka || '', vraceno: u.vraceno_duvod || '', zahajeno: u.zahajeno, dokonceno: u.dokonceno, zkontroloval: u.zkontroloval, zkontrolovano: u.zkontrolovano, zdroj: u.zdroj, previoStav: u.previo_stav, previoChyba: u.previo_chyba || '' });
const fMap = f => ({ id: f.id, uklid: f.uklid_id, cesta: f.cesta, typ: f.typ, kdo: f.kdo, kdy: f.kdy });
const uOdMesice = () => { const x = new Date(); x.setDate(1); x.setMonth(x.getMonth() - 2); return iso(x); };
async function loadUklidy() {
  if (MODE !== 'live' || !ME || !['recepce', 'uklid', 'udrzba', 'restaurace', 'provozni', 'spravce'].includes(ME.role)) return;
  const vse = async (t, sl, uprav) => { const out = []; for (let i = 0; ; i += 1000) { const { data, error } = await uprav(SB.from(t).select(sl)).range(i, i + 999); if (error) throw error; out.push(...data); if (data.length < 1000) return out; } };
  try {
    const [uk, na, sa, sz, od, pk] = await Promise.all([
      vse('uklidy', '*', x => x.gte('datum', uOdMesice()).order('datum').order('id')),
      vse('uklidy_nastaveni', '*', x => x.order('objekt_id')), vse('uklidy_sablony', '*', x => x.order('objekt_id')), vse('uklidy_sazby', '*', x => x.order('objekt_id')),
      vse('uklidy_odmeny', 'uklid_id, uzivatel_id, castka, uklidy!inner(datum)', x => x.gte('uklidy.datum', uOdMesice()).order('uklid_id')),
      vse('jednotky', 'id, previo_pokoj, previo_uklid', x => x.order('id'))]);
    UKLIDY = uk.map(uMap); UNAST = {}; USABLONY = {}; USAZBY = {}; UODMENY = {};
    na.forEach(n => UNAST[n.objekt_id] = { kontrola: n.kontrola, prubezny: n.prubezny_dny, pradlo: n.pradlo, sync: n.posledni_sync, zprava: n.sync_zprava, chyba: n.sync_chyba });
    sa.forEach(s => (USABLONY[s.objekt_id] ||= {})[s.typ] = s.polozky); sz.forEach(s => (USAZBY[s.objekt_id] ||= {})[s.typ] = s.castka);
    od.forEach(o => UODMENY[o.uklid_id] = { kdo: o.uzivatel_id, castka: o.castka });
    pk.forEach(p => { const u = unitById(p.id); if (u) { u.pokoj = p.previo_pokoj; u.pokojStav = p.previo_uklid; } });
  } catch (e) { console.warn('úklid', e); }
}
const _uhLoad = loadModules;
loadModules = async function () { await _uhLoad(); await loadUklidy(); };
/* plán se mění i bez nás (Previo, kolegyně) – po návratu do okna se načte znovu */
document.addEventListener('visibilitychange', async () => {
  if (document.hidden || MODE !== 'live' || !ME || typeof ADMIN_TAB === 'undefined' || ADMIN_TAB !== 'uklid' || UH_TAB !== 'plan' || UH_OPEN || UH_NOVY || UKLID_UNIT) return;
  await loadUklidy(); if (ADMIN_TAB === 'uklid' && !UH_OPEN && !UH_NOVY) renderAdmin();
});

/* ---------- drobnosti ---------- */
const uCas = s => s ? String(s).slice(11, 16).replace(/^0/, '') : '';
const uMistniCas = s => s ? new Date(s).toLocaleTimeString('cs-CZ', { hour: 'numeric', minute: '2-digit' }) : '';
const uDenKratce = s => { const x = new Date(s + 'T12:00'); return `${x.toLocaleDateString('cs-CZ', { weekday: 'short' })} ${x.getDate()}. ${x.getMonth() + 1}.`; };
const uDen = s => s === today() ? 'Dnes' : s === plusDays(1) ? 'Zítra' : uDenKratce(s);
const hostu = n => n == null ? '' : `${n} ${n === 1 ? 'host' : n < 5 ? 'hosté' : 'hostů'}`;
const uLidi = obj => (TEAM[obj] || []).filter(p => ['uklid', 'provozni', 'spravce'].includes(p.role)).sort((a, b) => (b.role === 'uklid') - (a.role === 'uklid'));
const uNazev = u => lbl(u.unit) + (myObjs().length > 1 ? ', ' + (OBJECTS[u.obj]?.name || '') : '');
const uPrijezdTentyzDen = u => u.prijezd && String(u.prijezd).slice(0, 10) === u.datum;
const uRazeni = (a, b) => uHotovy(a) - uHotovy(b) || a.datum.localeCompare(b.datum) || (uPrijezdTentyzDen(b) ? 1 : 0) - (uPrijezdTentyzDen(a) ? 1 : 0) || String(a.prijezd || '9').localeCompare(String(b.prijezd || '9')) || lbl(a.unit).localeCompare(lbl(b.unit), 'cs', { numeric: true });
const uPolozky = (obj, typ) => { const p = (USABLONY[obj] || {})[typ]; return p && p.length ? p : UVZOR[typ]; };
const uPradloVzor = obj => (UNAST[obj] || {}).pradlo || UPRADLO;
const uPradloPro = u => { const h = u.dalsiHoste ?? u.hoste ?? 2, o = {}; uPradloVzor(u.obj).forEach(p => { const n = (p.na_hosta || 0) * h + (p.na_byt || 0); if (n) o[p.nazev] = n; }); return o; };
const uStitek = u => u.stav === 'vraceno' ? stitek('Vráceno', true) : u.stav === 'hotovo' && (UNAST[u.obj] || {}).kontrola ? stitek('Ke kontrole') : u.stav === 'ceka' && u.datum < today() ? stitek('Nehotovo od ' + uDenKratce(u.datum), true) : stitek(USTAV[u.stav]);
const uPopis = u => [UTYP[u.typ], u.odjezd && (u.odjel ? 'host odjel' : `odjezd do ${uCas(u.odjezd)}`), uPrijezdTentyzDen(u) && `další přijíždí v ${uCas(u.prijezd)}`].filter(Boolean).join(', ');

async function uUloz(u, patch, row) {
  if (MODE === 'demo') return uDemoZmena(u, patch);
  const { data, error } = await SB.from('uklidy').update(row).eq('id', u.id).select().maybeSingle();
  if (error) throw error; if (!data) throw new Error('Úklid už nejde změnit, načtěte stránku znovu.');
  Object.assign(u, uMap(data));
  if ('stav' in row || 'prirazeno' in row) {
    const { data: o } = await SB.from('uklidy_odmeny').select('uzivatel_id, castka').eq('uklid_id', u.id).maybeSingle();
    if (o) UODMENY[u.id] = { kdo: o.uzivatel_id, castka: o.castka }; else delete UODMENY[u.id];
  }
}
/* ukázka se chová stejně jako pravidla v databázi */
function uDemoZmena(u, patch) {
  const ted = new Date().toISOString(), s = patch.stav && patch.stav !== u.stav ? patch.stav : null; Object.assign(u, patch);
  if (s === 'probiha') u.zahajeno ||= ted;
  if (s === 'hotovo') { u.zahajeno ||= ted; u.dokonceno = ted; u.vraceno = ''; }
  if (s === 'zkontrolovano') { u.zkontroloval = ME.id; u.zkontrolovano = ted; u.dokonceno ||= ted; }
  if (['ceka', 'probiha', 'vraceno'].includes(s)) u.dokonceno = u.zkontroloval = u.zkontrolovano = null;
  if (uHotovy(u)) UODMENY[u.id] = { kdo: u.prirazeno, castka: UODMENY[u.id]?.castka ?? (USAZBY[u.obj] || {})[u.typ] ?? 0 }; else if (s) delete UODMENY[u.id];
}
async function uAkce(id, patch, row, hlaska) {
  const u = UKLIDY.find(x => x.id === id);
  try { await run(() => uUloz(u, patch, row), hlaska); }
  catch (e) { await loadUklidy(); }   // někdo byl rychlejší: ukázat skutečný stav
  renderAdmin();
}
/* recepci se stav pokoje propíše přes server, uklízečka na to nečeká */
async function uDoPrevia(u) {
  if (MODE !== 'live') return;
  try { const v = await fn('portal-uklid', { akce: 'stav', id: u.id }); if (v.zapsano) { u.previoStav = v.stav; u.previoChyba = ''; const b = unitById(u.unit); if (b) b.pokojStav = v.stav; toast('Recepce to vidí v Previo.'); } else if (v.duvod === 'chyba') toast('Uloženo. Do Previa to zkusíme poslat znovu.', 4500); }
  catch (e) { console.warn('previo', e); }
}

/* =====================================================================
   OBRAZOVKY
   ===================================================================== */
const _inventuraView = uklidView;
uklidView = function (units) {
  if (UKLID_UNIT && unitById(UKLID_UNIT)) return _inventuraView(units);
  if (UH_OPEN) { const u = UKLIDY.find(x => x.id === UH_OPEN); if (u) return uDetail(u); UH_OPEN = null; }
  const taby = [['plan', 'Plán']].concat(uUklizi() ? [['inventura', 'Inventura']] : [], uSprava() ? [['vyplata', 'Výplata'], ['nastaveni', 'Nastavení']] : ME.role === 'uklid' ? [['vyplata', 'Moje úklidy']] : []);
  if (!taby.some(t => t[0] === UH_TAB)) UH_TAB = 'plan';
  return `<div class="uh-taby" role="tablist">${taby.map(([k, t]) => `<button role="tab" aria-selected="${UH_TAB === k}" class="${UH_TAB === k ? 'on' : ''}" onclick="UH_TAB='${k}';UH_NOVY=false;renderAdmin()">${t}</button>`).join('')}</div>`
    + ({ plan: uPlan, inventura: _inventuraView, vyplata: uVyplata, nastaveni: uNastaveni }[UH_TAB])(units);
};

/* ---------- plán ---------- */
function uPlan(units) {
  const dny = Array.from({ length: 8 }, (_, i) => plusDays(i)); if (!dny.includes(UH_DEN)) UH_DEN = today();
  const vse = uMoje(), naDen = x => vse.filter(u => u.datum === x || (x === today() && u.datum < x && !uHotovy(u))), xs = naDen(UH_DEN).sort(uRazeni);
  const pruh = `<div class="uh-dny">${dny.map(x => { const k = naDen(x), n = k.filter(u => !uHotovy(u)).length; return `<button class="${x === UH_DEN ? 'on' : ''}" aria-pressed="${x === UH_DEN}" onclick="UH_DEN='${x}';UH_NOVY=false;renderAdmin()"><span>${uDen(x)}</span><b>${k.length ? n || 'hotovo' : '–'}</b></button>`; }).join('')}</div>`;
  let h = uStavPrevia() + pruh + (UH_NOVY ? uNovyForm(units) : '');
  if (ME.role === 'uklid') {
    const moje = xs.filter(u => u.prirazeno === ME.id), volne = xs.filter(u => !u.prirazeno), ost = xs.filter(u => u.prirazeno && u.prirazeno !== ME.id);
    h += karta('Moje úklidy', moje.map(uRadek).join('') || '<div class="empty">Na tento den nemáte nic přidělené.</div>');
    if (volne.length) h += karta('Volné', volne.map(uRadek).join(''), 'Nikdo je zatím nemá. Otevřete a vezměte si je.');
    if (ost.length) h += karta('Ostatní', UH_OSTATNI ? ost.map(uRadek).join('') : `<button class="link-btn" onclick="UH_OSTATNI=true;renderAdmin()">Ukázat ${ost.length} přidělených kolegyním</button>`);
  } else {
    const kontrola = uSprava() ? uKeKontrole().filter(u => !xs.includes(u)) : [];
    if (kontrola.length) h += karta('Ke kontrole z minulých dnů', kontrola.map(uRadek).join(''));
    const bez = xs.filter(u => !u.prirazeno && !uHotovy(u)).length;
    h += `<div class="section karta"><div class="uh-hlava"><h2>${UH_DEN === today() ? 'Dnešní úklidy' : 'Úklidy ' + uDenKratce(UH_DEN)}</h2>${uSprava() && !UH_NOVY ? '<button class="btn ghost small" onclick="UH_NOVY=true;renderAdmin()">Přidat úklid</button>' : ''}</div>
      ${xs.length ? `<p class="sub">Hotovo ${xs.filter(uHotovy).length} z ${xs.length}${bez ? `, ${bez} bez přidělení` : ''}</p>` + xs.map(uRadek).join('') : '<div class="empty">Na tento den není nic naplánované.</div>'}</div>`;
  }
  const pr = {}; xs.filter(u => !uHotovy(u) && (ME.role !== 'uklid' || u.prirazeno === ME.id)).forEach(u => Object.entries(Object.keys(u.pradlo).length ? u.pradlo : u.typ === 'hloubkovy' || u.typ === 'po_rekonstrukci' ? {} : uPradloPro(u)).forEach(([k, n]) => { pr[k] = (pr[k] || 0) + n; }));
  if (Object.keys(pr).length && ME.role !== 'recepce') h += karta('Prádlo k přípravě', `<div class="uh-pradlo">${Object.entries(pr).map(([k, n]) => `<div><b>${n}</b><span>${esc(k)}</span></div>`).join('')}</div>`, ME.role === 'uklid' ? 'Na vaše nedodělané úklidy tohoto dne' : 'Na všechny nedodělané úklidy tohoto dne');
  return h;
}
function uStavPrevia() {
  if (MODE === 'demo') return `<div class="uh-sync"><span>V ukázce jsou odjezdy vymyšlené. Naostro se plán načítá z Previa každých 15 minut.</span></div>`;
  const xs = myObjs().map(o => [o, UNAST[o]]).filter(x => x[1]?.sync); if (!xs.length && ME.role === 'recepce') return '';
  return `<div class="uh-sync"><span>${xs.map(([o, n]) => `${myObjs().length > 1 ? esc(OBJECTS[o].name) + ': ' : ''}<span class="${n.chyba ? 'zle' : ''}">${esc(n.zprava || '')}</span> ${new Date(n.sync).toLocaleString('cs-CZ', { day: 'numeric', month: 'numeric', hour: 'numeric', minute: '2-digit' })}`).join('<br>') || 'Plán se z Previa ještě nenačetl.'}</span>
    ${uUklizi() || ME.role === 'recepce' ? '<button class="link-btn" onclick="uNacist()">Načíst teď</button>' : ''}</div>`;
}
async function uNacist() {
  await run(async () => { const v = await Promise.all(myObjs().map(o => fn('portal-uklid', { akce: 'nacist', objekt: o }))); await loadUklidy(); renderAdmin(); const zle = v.find(x => !x.ok); if (zle) throw new Error(zle.zprava); }, 'Plán je aktuální.');
}
function uRadek(u) {
  const vyber = uSprava() && !uHotovy(u) ? `<select class="uh-kdo" aria-label="Kdo uklidí ${esc(lbl(u.unit))}" onchange="uPridelit('${q(u.id)}',this.value)"><option value="">Nepřiděleno</option>${uLidi(u.obj).map(p => `<option value="${esc(p.id)}" ${p.id === u.prirazeno ? 'selected' : ''}>${esc(p.jmeno)}</option>`).join('')}</select>` : '';
  const kdo = !vyber && u.prirazeno && u.prirazeno !== ME.id ? ', ' + userName(u.prirazeno) : '';
  return `<div class="uh-radek">${radek(esc(uNazev(u)), esc(uPopis(u) + kdo), uStitek(u), `uOtevri('${q(u.id)}')`)}${vyber}</div>`;
}
const uPridelit = (id, kdo) => uAkce(id, { prirazeno: kdo || null }, { prirazeno: kdo || null }, kdo ? `Přiděleno: ${userName(kdo)}` : 'Přidělení zrušeno.');
function uOtevri(id) { ADMIN_TAB = 'uklid'; UH_TAB = 'plan'; UH_OPEN = id; UH_VRATIT = false; renderAdmin(); scrollTo(0, 0); uPodepis(id); }
async function uPodepis(id) {
  if (MODE !== 'live') return;
  const { data, error } = await SB.from('uklidy_fotky').select('*').eq('uklid_id', id).order('kdy'); if (error) return console.warn(error);
  UFOTKY = UFOTKY.filter(f => f.uklid !== id).concat(data.map(fMap));
  const p = data.map(f => f.cesta).filter(x => !URLS[x]); if (p.length) { const { data: s } = await SB.storage.from('vybaveni').createSignedUrls(p, 60 * 60 * 6); (s || []).forEach(x => { if (x.signedUrl) URLS[x.path] = x.signedUrl; }); }
  if (UH_OPEN === id && data.length) renderAdmin();
}

/* ---------- nový úklid ručně ---------- */
function uNovyForm(units) {
  const xs = units.filter(inProvoz);
  return `<div class="section karta"><h2>Nový úklid</h2><div class="row2"><div class="field"><label for="un-unit">Apartmán</label><select id="un-unit">${xs.map(u => `<option value="${esc(u.id)}">${esc(u.label)}${myObjs().length > 1 ? ', ' + esc(OBJECTS[u.obj].name) : ''}</option>`).join('')}</select></div>
    <div class="field"><label for="un-datum">Den</label><input id="un-datum" type="date" value="${UH_DEN}" min="${today()}"></div></div>
    <div class="row2"><div class="field"><label for="un-typ">Typ</label><select id="un-typ">${Object.entries(UTYP).map(([k, t]) => `<option value="${k}" ${k === 'hloubkovy' ? 'selected' : ''}>${t}</option>`).join('')}</select></div>
    <div class="field"><label for="un-pozn">Poznámka</label><input id="un-pozn" placeholder="např. umýt i okna na chodbě"></div></div>
    <div class="acts"><button class="btn" onclick="uZalozit()">Přidat</button><button class="btn ghost" onclick="UH_NOVY=false;renderAdmin()">Zrušit</button></div></div>`;
}
async function uZalozit() {
  const u = unitById($('un-unit').value), datum = $('un-datum').value; if (!u) return toast('Vyberte apartmán.'); if (!datum || datum < today()) return toast('Vyberte den ode dneška.');
  const typ = $('un-typ').value, poznamka = $('un-pozn').value.trim();
  await run(async () => {
    const row = { objekt_id: u.obj, jednotka_id: u.id, datum, typ, poznamka: poznamka || null };
    if (MODE === 'demo') UKLIDY.push(uMap({ ...row, id: uid(), stav: 'ceka', zdroj: 'rucne' }));
    else { const { data, error } = await SB.from('uklidy').insert(row).select().single(); if (error) throw error; UKLIDY.push(uMap(data)); }
    UH_NOVY = false; if (datum <= plusDays(7)) UH_DEN = datum; renderAdmin();
  }, 'Úklid přidán.');
}

/* ---------- detail ---------- */
function uDetail(u) {
  const b = unitById(u.unit), muj = u.prirazeno === ME.id, edit = (muj && uUklizi() || uSprava()) && ['probiha', 'vraceno'].includes(u.stav), id = q(u.id);
  const pol = u.checklist.length ? u.checklist : uPolozky(u.obj, u.typ).map(t => ({ t, ok: false })), ok = pol.filter(x => x.ok).length;
  const fakt = [u.odjezd && ['Odjezd', (u.odjel ? 'host už odjel' : `do ${uCas(u.odjezd)}`) + (u.hoste ? ', ' + hostu(u.hoste) : '')], u.prijezd && ['Další příjezd', `${uDen(String(u.prijezd).slice(0, 10))} v ${uCas(u.prijezd)}${u.dalsiHoste ? ', ' + hostu(u.dalsiHoste) : ''}`],
    ['Uklízí', u.prirazeno ? (muj ? 'vy' : esc(userName(u.prirazeno))) : 'zatím nikdo'], u.zahajeno && ['Začátek', uMistniCas(u.zahajeno)], u.dokonceno && ['Dokončeno', uMistniCas(u.dokonceno)],
    u.zkontrolovano && ['Zkontroloval(a)', esc(userName(u.zkontroloval)) + ' v ' + uMistniCas(u.zkontrolovano)], b.pokojStav && ['Pokoj v Previo', PREVIO_STAV[b.pokojStav]]].filter(Boolean);
  const pradlo = Object.keys(u.pradlo).length || !edit ? u.pradlo : uPradloPro(u);
  let akce = '';
  if (u.stav === 'ceka' && uUklizi() && (!u.prirazeno || muj || uSprava())) akce = `<button class="btn" onclick="uZacit('${id}')">Začít uklízet</button>` + (u.prirazeno ? (muj && !uSprava() ? `<button class="btn ghost" onclick="uPridelit('${id}','')">Vrátit mezi volné</button>` : '') : uSprava() ? '' : `<button class="btn ghost" onclick="uPridelit('${id}','${q(ME.id)}')">Vzít si na později</button>`);
  if (edit) akce = `<button class="btn" onclick="uHotovo('${id}')">${u.stav === 'vraceno' ? 'Opraveno, hotovo' : 'Uklizeno'}</button><span class="note">${ok} z ${pol.length} splněno</span>`;
  if (u.stav === 'hotovo' && uSprava()) akce = UH_VRATIT ? `<div class="field" style="flex:1 1 100%"><label for="uh-duvod">Co je potřeba dodělat</label><textarea id="uh-duvod"></textarea></div><button class="btn" onclick="uVratit('${id}')">Vrátit k dodělání</button><button class="btn ghost" onclick="UH_VRATIT=false;renderAdmin()">Zrušit</button>`
    : `<button class="btn" onclick="uZkontrolovat('${id}')">Zkontrolováno, v pořádku</button><button class="btn ghost" onclick="UH_VRATIT=true;renderAdmin();$('uh-duvod').focus()">Vrátit k dodělání</button>`;
  return `<button class="link-btn uh-zpet" onclick="UH_OPEN=null;UH_VRATIT=false;renderAdmin();scrollTo(0,0)">← Zpět na plán</button>
  ${u.stav === 'vraceno' ? `<div class="banner warn"><span><b>Úklid se vrátil k dodělání.</b> ${esc(u.vraceno)}</span></div>` : ''}
  <div class="section karta"><div class="uh-hlava"><h2>${esc(uNazev(u))}</h2>${uStitek(u)}</div><p class="sub">${UTYP[u.typ]}, ${uDen(u.datum).toLowerCase()}</p>
    <dl class="uh-fakta">${fakt.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>
    ${u.poznamka && !edit ? `<p class="uh-pozn">${esc(u.poznamka)}</p>` : ''}${u.previoChyba && uSprava() ? `<p class="note zle">${esc(u.previoChyba)}</p>` : ''}
    ${akce && !edit ? `<div class="acts uh-akce">${akce}</div>` : ''}</div>
  ${u.stav === 'ceka' && !edit ? '' : uFotky(u, 'pred', edit)}
  <div class="section karta"><h2>Checklist</h2>${u.stav === 'ceka' ? '<p class="sub">Odškrtávat půjde, až úklid začnete.</p>' : ''}
    <div class="uh-check">${pol.map((x, i) => `<label class="${x.ok ? 'ok' : ''}"><input type="checkbox" ${x.ok ? 'checked' : ''} ${edit ? '' : 'disabled'} onchange="uSkrtni('${id}',${i},this.checked)"><span>${esc(x.t)}</span></label>`).join('')}</div></div>
  ${u.stav === 'ceka' && !edit ? '' : uFotky(u, 'po', edit)}
  ${edit || Object.keys(pradlo).length ? `<div class="section karta"><h2>Vyměněné prádlo</h2>${edit ? `<p class="sub">Předvyplněno podle počtu hostů (${u.dalsiHoste ?? u.hoste ?? 2}), upravte podle skutečnosti.</p>` : ''}<div class="uh-kusy">
    ${[...new Set(uPradloVzor(u.obj).map(p => p.nazev).concat(Object.keys(pradlo)))].filter(k => edit || pradlo[k]).map(k => `<div><span>${esc(k)}</span>${edit ? `<span class="uh-pocet"><button aria-label="Ubrat: ${esc(k)}" onclick="uPradloZmen('${id}','${q(k)}',-1)">−</button><b>${pradlo[k] || 0}</b><button aria-label="Přidat: ${esc(k)}" onclick="uPradloZmen('${id}','${q(k)}',1)">+</button></span>` : `<b>${pradlo[k]} ks</b>`}</div>`).join('')}</div></div>` : ''}
  ${edit ? `<div class="section karta"><div class="field"><label for="uh-pozn">Poznámka k úklidu</label><textarea id="uh-pozn" onchange="uPoznamka('${id}',this.value)" placeholder="např. host tu nechal nabíječku, je na recepci">${esc(u.poznamka)}</textarea></div>
    <div class="acts"><button class="btn ghost small" onclick="uInventura('${id}')">Něco chybí nebo je rozbité</button></div></div>` : ''}
  ${uSprava() && !uHotovy(u) ? `<div class="acts" style="margin-bottom:24px"><button class="link-btn" onclick="uZrusit('${id}')">Zrušit tento úklid</button></div>` : ''}
  ${edit ? `<div class="uh-lista">${akce}</div>` : ''}`;
}
function uFotky(u, typ, edit) {
  const xs = UFOTKY.filter(f => f.uklid === u.id && f.typ === typ); if (!xs.length && !edit) return '';
  return `<div class="section karta"><h2>${typ === 'pred' ? 'Fotky před úklidem' : 'Fotky po úklidu'}</h2>${edit ? `<p class="sub">${typ === 'pred' ? 'Hlavně když host něco poničil nebo nechal nepořádek.' : 'Postel, koupelna a kuchyň. Čas se ukládá sám.'}</p>` : ''}
    <div class="uh-foto">${xs.map(f => `<figure><img src="${esc(photoUrl(f.cesta) || '')}" alt="${typ === 'pred' ? 'Před úklidem' : 'Po úklidu'}" loading="lazy" onclick="lightbox(this.src)"><figcaption>${uMistniCas(f.kdy)}${edit ? `<button class="link-btn" onclick="uFotoSmaz('${q(f.id)}')">Smazat</button>` : ''}</figcaption></figure>`).join('')}
    ${edit ? `<label class="uh-pridat"><span>Přidat fotky</span><input type="file" accept="image/*" multiple onchange="uFotoPridej('${q(u.id)}','${typ}',[...this.files])"></label>` : ''}</div></div>`;
}
const uNajdi = id => UKLIDY.find(u => u.id === id);
function uZacit(id) {
  const u = uNajdi(id), p = { stav: 'probiha', prirazeno: u.prirazeno || ME.id, checklist: uPolozky(u.obj, u.typ).map(t => ({ t, ok: false })), pradlo: ['hloubkovy', 'po_rekonstrukci'].includes(u.typ) ? {} : uPradloPro(u) };
  return uAkce(id, p, p, 'Můžete začít.');
}
/* odškrtnutí se ukáže hned a uloží na pozadí (poslední stav vyhrává) */
const UH_FRONTA = {};
function uPozdeji(u, pole) {
  UH_FRONTA[u.id] ||= { pole: {} }; const f = UH_FRONTA[u.id]; Object.assign(f.pole, pole); clearTimeout(f.t);
  f.t = setTimeout(() => uDopis(u).catch(() => {}), 500);
}
async function uDopis(u) {
  const f = UH_FRONTA[u.id]; if (!f) return; clearTimeout(f.t); delete UH_FRONTA[u.id]; if (MODE === 'demo') return;
  const { error } = await SB.from('uklidy').update(f.pole).eq('id', u.id);
  if (error) { UH_FRONTA[u.id] = { pole: { ...f.pole, ...(UH_FRONTA[u.id]?.pole || {}) } }; toast('Neuloženo, zkontrolujte připojení.', 5000); throw error; }   // zůstane ve frontě, odejde s další změnou nebo dokončením
}
addEventListener('beforeunload', e => { if (Object.keys(UH_FRONTA).length || UH_SOUBORY) e.preventDefault(); });
function uSkrtni(id, i, v) { const u = uNajdi(id); if (!u.checklist.length) u.checklist = uPolozky(u.obj, u.typ).map(t => ({ t, ok: false })); u.checklist[i].ok = v; uPozdeji(u, { checklist: u.checklist }); renderAdmin(); }
function uPradloZmen(id, k, o) { const u = uNajdi(id); if (!Object.keys(u.pradlo).length) u.pradlo = uPradloPro(u); u.pradlo[k] = Math.max(0, Math.min(99, (u.pradlo[k] || 0) + o)); uPozdeji(u, { pradlo: u.pradlo }); renderAdmin(); }
function uPoznamka(id, v) { const u = uNajdi(id); u.poznamka = v.trim(); uPozdeji(u, { poznamka: u.poznamka || null }); }
async function uFotoPridej(id, typ, soubory) {
  const u = uNajdi(id); if (!soubory.length) return;
  UH_SOUBORY++;
  try {
    await run(async () => {
      for (const f of soubory.slice(0, 12)) {
        const [cesta] = await uploadMany([f], `j/${u.unit}/k-${u.id}`);
        if (MODE === 'demo') { UFOTKY.push({ id: uid(), uklid: id, cesta, typ, kdo: ME.id, kdy: new Date().toISOString() }); continue; }
        const { data, error } = await SB.from('uklidy_fotky').insert({ uklid_id: id, cesta, typ }).select().single(); if (error) throw error;
        URLS[cesta] = await signed(cesta); UFOTKY.push(fMap(data));
      }
    }, soubory.length === 1 ? 'Fotka uložená.' : 'Fotky uložené.');
  } finally { UH_SOUBORY--; if (UH_OPEN === id) renderAdmin(); }
}
async function uFotoSmaz(id) {
  await run(async () => { if (MODE !== 'demo') { const { error } = await SB.from('uklidy_fotky').delete().eq('id', id); if (error) throw error; } UFOTKY = UFOTKY.filter(f => f.id !== id); renderAdmin(); }, 'Fotka smazaná.');
}
async function uHotovo(id) {
  const u = uNajdi(id), zb = u.checklist.filter(x => !x.ok), pozn = $('uh-pozn') ? $('uh-pozn').value.trim() : u.poznamka; u.poznamka = pozn;
  if (UH_SOUBORY) return toast('Ještě se nahrávají fotky, chviličku.');
  if (zb.length && !pozn) { toast(`Zbývá: ${zb.slice(0, 3).map(x => x.t).join(', ')}${zb.length > 3 ? ` a ${zb.length - 3} další` : ''}. Pokud to nejde, napište proč do poznámky.`, 6500); $('uh-pozn').focus(); return; }
  const p = { stav: 'hotovo', checklist: u.checklist, pradlo: u.pradlo };
  try { await run(async () => { const f = UH_FRONTA[id]; if (f) { clearTimeout(f.t); delete UH_FRONTA[id]; } if (!u.prirazeno) { p.prirazeno = ME.id; } await uUloz(u, { ...p, poznamka: pozn }, { ...p, poznamka: pozn || null }); }, 'Hotovo, děkujeme!'); }
  catch (e) { return renderAdmin(); }
  UH_OPEN = null; renderAdmin(); scrollTo(0, 0); await uDoPrevia(u);
}
async function uZkontrolovat(id) { await uAkce(id, { stav: 'zkontrolovano' }, { stav: 'zkontrolovano' }, 'Zkontrolováno.'); if (uNajdi(id)?.stav === 'zkontrolovano') await uDoPrevia(uNajdi(id)); }
async function uVratit(id) {
  const t = $('uh-duvod').value.trim(); if (!t) return toast('Napište, co je potřeba dodělat.');
  UH_VRATIT = false; await uAkce(id, { stav: 'vraceno', vraceno: t }, { stav: 'vraceno', vraceno_duvod: t }, 'Vráceno k dodělání.'); if (uNajdi(id)?.stav === 'vraceno') await uDoPrevia(uNajdi(id));
}
async function uZrusit(id) { if (!confirm('Zrušit tento úklid? Zmizí z plánu.')) return; UH_OPEN = null; await uAkce(id, { stav: 'zruseno' }, { stav: 'zruseno' }, 'Úklid zrušen.'); }
async function uInventura(id) { const u = uNajdi(id); await uDopis(u).catch(() => {}); UKLID_UNIT = u.unit; INV_STATE = {}; renderAdmin(); scrollTo(0, 0); }   // po uložení inventury se vrátí do rozdělaného úklidu

/* =====================================================================
   PŘEHLED PRO VÝPLATU
   ===================================================================== */
const uMesice = () => [0, 1, 2].map(k => { const x = new Date(); x.setDate(1); x.setMonth(x.getMonth() - k); return iso(x).slice(0, 7); });
const uMesicText = m => { const x = new Date(m + '-01T12:00').toLocaleDateString('cs-CZ', { month: 'long', year: 'numeric' }); return x[0].toUpperCase() + x.slice(1); };
const uMinut = u => u.zahajeno && u.dokonceno ? Math.max(1, Math.round((new Date(u.dokonceno) - new Date(u.zahajeno)) / 60000)) : null;
const uDoba = m => m == null ? '–' : m < 60 ? m + ' min' : `${Math.floor(m / 60)} h ${m % 60} min`;
function uVyplataData() {
  if (!uMesice().includes(UH_MESIC)) UH_MESIC = uMesice()[0];
  return uMoje().filter(u => uHotovy(u) && u.datum.startsWith(UH_MESIC) && (uSprava() || u.prirazeno === ME.id)).sort((a, b) => a.datum.localeCompare(b.datum));
}
const uCastka = u => UODMENY[u.id]?.castka || 0;
function uVyplata() {
  const xs = uVyplataData(), lide = {}; xs.forEach(u => (lide[u.prirazeno || ''] ||= []).push(u));
  const vyber = `<div class="uh-hlava"><h2>${uSprava() ? 'Hotové úklidy' : 'Moje úklidy'}</h2><select class="uh-mesic" aria-label="Měsíc" onchange="UH_MESIC=this.value;renderAdmin()">${uMesice().map(m => `<option value="${m}" ${m === UH_MESIC ? 'selected' : ''}>${uMesicText(m)}</option>`).join('')}</select></div>`;
  if (!xs.length) return `<div class="section karta">${vyber}<div class="empty">V tomto měsíci zatím není hotový žádný úklid.</div></div>`;
  const pr = {}; xs.forEach(u => Object.entries(u.pradlo).forEach(([k, n]) => { if (n) pr[k] = (pr[k] || 0) + n; }));
  const bezSazby = uSprava() && xs.some(u => !uCastka(u));
  return `<div class="section karta">${vyber}
    <div class="tscroll"><table class="t"><thead><tr><th>Kdo</th><th class="num">Úklidů</th><th class="num">Průměrná doba</th><th class="num">Odměna</th></tr></thead><tbody>
    ${Object.entries(lide).map(([k, us]) => { const m = us.map(uMinut).filter(Boolean); return `<tr><td><b>${k ? esc(k === ME.id ? ME.jmeno || 'já' : userName(k)) : 'Neuvedeno'}</b><div class="sm">${Object.keys(UTYP).map(t => [UTYP[t], us.filter(u => u.typ === t).length]).filter(x => x[1]).map(x => `${x[0].toLowerCase()} ${x[1]}`).join(', ')}</div></td><td class="num">${us.length}</td><td class="num">${uDoba(m.length ? Math.round(m.reduce((a, b) => a + b, 0) / m.length) : null)}</td><td class="num"><b>${fmt(us.reduce((a, u) => a + uCastka(u), 0))}</b></td></tr>`; }).join('')}</tbody></table></div>
    ${bezSazby ? `<p class="note">Některé úklidy mají nulovou odměnu. Sazby se nastavují v <button class="link-btn" onclick="UH_TAB='nastaveni';renderAdmin()">Nastavení</button> a platí pro úklidy dokončené potom, starší částky upravte níže.</p>` : ''}
    ${uSprava() ? '<div class="acts"><button class="btn ghost small" onclick="uExport()">Stáhnout CSV</button></div>' : ''}</div>
  ${Object.keys(pr).length ? karta('Použité prádlo', `<div class="uh-pradlo">${Object.entries(pr).map(([k, n]) => `<div><b>${n}</b><span>${esc(k)}</span></div>`).join('')}</div>`, uSprava() ? 'Součet za měsíc, hodí se ke kontrole faktury z prádelny' : 'Součet za měsíc') : ''}
  <div class="section karta"><h2>Jednotlivě</h2><div class="tscroll"><table class="t"><thead><tr><th>Den</th><th>Apartmán</th>${uSprava() ? '<th>Kdo</th>' : ''}<th class="num">Doba</th><th class="num">Odměna</th></tr></thead><tbody>
    ${xs.slice().reverse().map(u => `<tr><td>${uDenKratce(u.datum)}</td><td><button class="link-btn" onclick="uOtevri('${q(u.id)}')">${esc(uNazev(u))}</button><div class="sm">${UTYP[u.typ]}${u.stav === 'hotovo' && (UNAST[u.obj] || {}).kontrola ? ', čeká na kontrolu' : ''}</div></td>${uSprava() ? `<td>${esc(u.prirazeno ? userName(u.prirazeno) : '–')}</td>` : ''}<td class="num">${uDoba(uMinut(u))}</td>
      <td class="num">${uSprava() ? `<input class="uh-castka" type="number" min="0" step="10" inputmode="numeric" aria-label="Odměna v Kč, ${esc(lbl(u.unit))}" value="${uCastka(u)}" onchange="uCastkaZmen('${q(u.id)}',this.value)">` : fmt(uCastka(u))}</td></tr>`).join('')}</tbody></table></div></div>`;
}
async function uCastkaZmen(id, v) {
  const n = Math.max(0, Math.round(+v || 0));
  await run(async () => { if (MODE !== 'demo') { const { error } = await SB.from('uklidy_odmeny').update({ castka: n }).eq('uklid_id', id); if (error) throw error; } UODMENY[id] = { ...(UODMENY[id] || {}), castka: n }; renderAdmin(); }, 'Odměna uložena.');
}
function uExport() {
  const b = s => { const x = String(s ?? ''); return `"${(/^[=+\-@\t]/.test(x) ? "'" + x : x).replace(/"/g, '""')}"`; }, xs = uVyplataData();
  const L = [['Datum', 'Objekt', 'Apartmán', 'Typ', 'Kdo', 'Začátek', 'Konec', 'Minut', 'Odměna Kč', 'Stav', 'Prádlo'].map(b).join(';')].concat(xs.map(u => [u.datum, OBJECTS[u.obj]?.name, lbl(u.unit), UTYP[u.typ], u.prirazeno ? userName(u.prirazeno) : '', uMistniCas(u.zahajeno), uMistniCas(u.dokonceno), uMinut(u) ?? '', uCastka(u), USTAV[u.stav], Object.entries(u.pradlo).filter(x => x[1]).map(([k, n]) => `${k} ${n}`).join(', ')].map(b).join(';')));
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['﻿' + L.join('\n')], { type: 'text/csv;charset=utf-8' })); a.download = `uklidy-${UH_MESIC}.csv`; a.click();
}

/* =====================================================================
   NASTAVENÍ (vedení)
   ===================================================================== */
function uNastaveni() {
  const objs = adminObjects(); let o = CUR_OBJ !== 'all' ? CUR_OBJ : UH_OBJ; if (!objs.some(x => x.id === o)) o = objs[0]?.id; if (UH_OBJ !== o) { UH_OBJ = o; UH_POKOJE = null; }
  const n = UNAST[o] || {}, sz = USAZBY[o] || {}, pr = uPradloVzor(o);
  return `${CUR_OBJ === 'all' && objs.length > 1 ? `<div class="field uh-resort"><label for="us-obj">Resort</label><select id="us-obj" onchange="UH_OBJ=this.value;UH_POKOJE=null;renderAdmin()">${objs.map(x => `<option value="${x.id}" ${x.id === o ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select></div>` : ''}
  <div class="section karta"><h2>Pravidla</h2>
    <div class="checks" style="margin-bottom:16px"><label><input type="checkbox" id="us-kontrola" ${n.kontrola ? 'checked' : ''}> Hotový úklid ještě kontroluje vedoucí</label></div>
    <div class="field uh-uzke"><label for="us-prubezny">Průběžný úklid každých kolik nocí (prázdné = neplánovat)</label><input id="us-prubezny" type="number" min="1" max="30" inputmode="numeric" value="${n.prubezny ?? ''}"></div>
    <h3>Odměna za úklid v Kč</h3><div class="uh-sazby">${Object.entries(UTYP).map(([k, t]) => `<div class="field"><label for="us-s-${k}">${t}</label><input id="us-s-${k}" type="number" min="0" step="10" inputmode="numeric" value="${sz[k] ?? ''}"></div>`).join('')}</div>
    <p class="note">Sazby vidí jen vedení. Každá uklízečka vidí jen svoji odměnu.</p></div>
  <div class="section karta"><h2>Checklisty</h2><p class="sub">Co řádek, to jeden bod. Změna platí pro úklidy, které teprve začnou.</p>
    ${Object.entries(UTYP).map(([k, t]) => `<details class="uh-det"><summary>${t}<small>${uPolozky(o, k).length} bodů</small></summary><div class="field"><textarea id="us-c-${k}" aria-label="Checklist: ${t}" rows="${Math.min(18, uPolozky(o, k).length + 1)}">${esc(uPolozky(o, k).join('\n'))}</textarea></div></details>`).join('')}</div>
  <div class="section karta"><h2>Prádlo</h2><p class="sub">Z toho se předvyplní počty podle počtu hostů, kteří přijedou.</p>
    <div class="tscroll"><table class="t uh-ptab"><thead><tr><th>Druh</th><th>Na hosta</th><th>Na apartmán</th></tr></thead><tbody id="us-pradlo">${pr.concat([{}, {}]).map(p => `<tr><td><input aria-label="Druh prádla" value="${esc(p.nazev || '')}" placeholder="přidat druh"></td><td><input aria-label="Kusů na hosta" type="number" min="0" max="9" value="${p.na_hosta || ''}"></td><td><input aria-label="Kusů na apartmán" type="number" min="0" max="20" value="${p.na_byt || ''}"></td></tr>`).join('')}</tbody></table></div></div>
  <div class="acts" style="margin-bottom:24px"><button class="btn" onclick="uNastUloz('${q(o)}')">Uložit nastavení</button></div>
  ${uParovani(o)}`;
}
async function uNastUloz(o) {
  const cele = id => { const v = $(id).value.trim(); return v === '' ? null : Math.max(0, Math.round(+v || 0)); };
  const prubezny = cele('us-prubezny'); if (prubezny !== null && (prubezny < 1 || prubezny > 30)) return toast('Průběžný úklid může být každých 1 až 30 nocí.');
  const pradlo = [...$('us-pradlo').rows].map(r => { const [a, b, c] = [...r.querySelectorAll('input')].map(i => i.value.trim()); return { nazev: a, na_hosta: +b || 0, na_byt: +c || 0 }; }).filter(p => p.nazev);
  const kontrola = $('us-kontrola').checked, sazby = Object.keys(UTYP).map(t => [t, cele('us-s-' + t)]).filter(x => x[1] !== null), sab = Object.keys(UTYP).map(t => [t, $('us-c-' + t).value.split('\n').map(x => x.trim()).filter(Boolean)]);
  await run(async () => {
    if (MODE !== 'demo') for (const [t, b, k] of [['uklidy_nastaveni', [{ objekt_id: o, kontrola, prubezny_dny: prubezny, pradlo }], 'objekt_id'], ['uklidy_sazby', sazby.map(([typ, castka]) => ({ objekt_id: o, typ, castka })), 'objekt_id,typ'], ['uklidy_sablony', sab.map(([typ, polozky]) => ({ objekt_id: o, typ, polozky })), 'objekt_id,typ']]) {
      if (!b.length) continue; const { error } = await SB.from(t).upsert(b, { onConflict: k }); if (error) throw error;
    }
    UNAST[o] = { ...(UNAST[o] || {}), kontrola, prubezny, pradlo }; USAZBY[o] = { ...(USAZBY[o] || {}), ...Object.fromEntries(sazby) }; USABLONY[o] = Object.fromEntries(sab); renderAdmin();
  }, 'Nastavení uloženo.');
}
/* ---------- párování apartmánů s pokoji v Previo ---------- */
const uCislo = s => (String(s).match(/(\d+)\D*$/) || [])[1] || null;
function uParovani(o) {
  const xs = UNITS.filter(u => u.obj === o).sort((a, b) => a.label.localeCompare(b.label, 'cs', { numeric: true })), maji = xs.filter(u => u.pokoj).length;
  let h = '';
  if (MODE === 'demo') h = '<p class="note">V ukázce není Previo připojené.</p>';
  else if (!xs.length) h = '<p class="note">Nejdřív přidejte apartmány v části Apartmány a vlastníci.</p>';
  else if (!UH_POKOJE) h = `<button class="btn ghost" onclick="uPokojeNacti('${q(o)}')">Načíst pokoje z Previa</button>`;
  else if (!UH_POKOJE.pripojeno) h = '<p class="note">Previo pro tento resort není připojené. Klíč patří do proměnných na Netlify.</p>';
  else {
    const obs = new Set(xs.map(u => u.pokoj).filter(Boolean)), navrh = {};
    xs.filter(u => !u.pokoj).forEach(u => { const c = uCislo(u.label), m = UH_POKOJE.pokoje.filter(p => !obs.has(p.id) && uCislo(p.nazev) === c), j = xs.filter(x => uCislo(x.label) === c); if (c && m.length === 1 && j.length === 1) navrh[u.id] = m[0].id; });
    h = `<div class="uh-par">${xs.map(u => `<label><span>${esc(u.label)}${navrh[u.id] ? '<small>návrh, zkontrolujte</small>' : ''}</span><select data-unit="${esc(u.id)}"><option value="">Nespárováno</option>${UH_POKOJE.pokoje.map(p => `<option value="${p.id}" ${p.id === (u.pokoj || navrh[u.id]) ? 'selected' : ''}>${esc(p.nazev)}${p.druh ? ', ' + esc(p.druh) : ''}</option>`).join('')}</select></label>`).join('')}</div>
      <div class="acts" style="margin-top:16px"><button class="btn" onclick="uPokojeUloz('${q(o)}')">Uložit párování</button></div>`;
  }
  return `<div class="section karta"><h2>Pokoje v Previo</h2><p class="sub">Spárováno ${maji} z ${xs.length}. Bez spárování se úklid z odjezdu nevytvoří a recepce neuvidí, že je uklizeno.</p>${h}</div>`;
}
async function uPokojeNacti(o) { await run(async () => { UH_POKOJE = await fn('portal-uklid', { akce: 'pokoje', objekt: o }); renderAdmin(); }); }
async function uPokojeUloz(o) {
  const volby = [...document.querySelectorAll('.uh-par select')].map(s => [s.dataset.unit, +s.value || null]), idp = volby.map(x => x[1]).filter(Boolean);
  if (new Set(idp).size !== idp.length) return toast('Jeden pokoj z Previa je vybraný u dvou apartmánů.', 5000);
  await run(async () => {
    const zm = volby.filter(([id, p]) => (unitById(id).pokoj || null) !== p);
    for (const [id] of zm.filter(([id]) => unitById(id).pokoj)) await uPokojZapis(id, null);   // nejdřív uvolnit, ať jde pokoje prohodit
    for (const [id, p] of zm.filter(x => x[1])) await uPokojZapis(id, p);
    UH_POKOJE = null; const v = await fn('portal-uklid', { akce: 'nacist', objekt: o }); await loadUklidy(); renderAdmin(); if (!v.ok) throw new Error(v.zprava);
  }, 'Spárováno, plán je načtený.');
}
async function uPokojZapis(id, p) {
  const { data, error } = await SB.from('jednotky').update({ previo_pokoj: p, previo_uklid: null }).eq('id', id).select('id'); if (error) throw error; if (!data.length) throw new Error('Párování může ukládat jen správce.');
  const u = unitById(id); u.pokoj = p; u.pokojStav = null;
}

/* ---------- stránka Dnes ---------- */
function dnesUklid() {
  if (!uUklizi()) return '';
  const zb = uZbyva(), kon = uSprava() ? uKeKontrole() : [], xs = (ME.role === 'uklid' ? zb.filter(u => u.prirazeno === ME.id || !u.prirazeno) : kon.concat(zb)).sort(uRazeni);
  if (!xs.length && ME.role !== 'uklid') return '';
  return karta('Úklid dnes', xs.slice(0, 6).map(u => radek(esc(uNazev(u)), esc(uPopis(u) + (u.prirazeno ? (u.prirazeno === ME.id ? '' : ', ' + userName(u.prirazeno)) : ', nepřiděleno')), uStitek(u), `uOtevri('${q(u.id)}')`)).join('')
    + (xs.length > 6 ? `<button class="link-btn" style="margin:12px 0" onclick="UH_DEN=null;jdi('uklid')">Celý plán (${xs.length})</button>` : '') || '<div class="empty">Na dnešek nemáte nic přidělené.</div>');
}

/* ---------- ukázka ---------- */
const _uhDemo = demoModules;
demoModules = function () {
  _uhDemo();
  const dd = plusDays, T = (n, h) => dd(n) + 'T' + h + ':00', pred = min => new Date(Date.now() - min * 6e4).toISOString();
  if (!TEAM.rapotin.some(p => p.id === 'demo-uklid2')) TEAM.rapotin = TEAM.vila = TEAM.kouty = TEAM.rapotin.concat([{ id: 'demo-uklid2', jmeno: 'Alena', role: 'uklid' }]);
  UNAST = { rapotin: { kontrola: true, prubezny: 4 }, vila: { kontrola: false } }; USABLONY = {}; UODMENY = {}; UFOTKY = []; UKLIDY = [];
  USAZBY = { rapotin: { odjezd: 350, prubezny: 180, hloubkovy: 900, po_rekonstrukci: 1200 }, vila: { odjezd: 350, prubezny: 180, hloubkovy: 900 } };
  const nove = (obj, label, x) => { const b = UNITS.find(u => u.obj === obj && u.label === label); if (!b) return null; const u = uMap({ id: uid(), objekt_id: obj, jednotka_id: b.id, datum: dd(0), typ: 'odjezd', stav: 'ceka', zdroj: 'previo', ...x }); UKLIDY.push(u); return u; };
  const hot = (u, kdo, start, min, skr) => { if (!u) return; u.prirazeno = kdo; u.checklist = uPolozky(u.obj, u.typ).map((t, i) => ({ t, ok: !skr || i < skr })); u.pradlo = uPradloPro(u); u.zahajeno = start; if (min) { u.dokonceno = new Date(new Date(start).getTime() + min * 6e4).toISOString(); UODMENY[u.id] = { kdo, castka: USAZBY[obj0(u)][u.typ] }; } };
  const obj0 = u => u.obj, r = UNITS.filter(u => u.obj === 'rapotin' && inProvoz(u)).map(u => u.label), v = UNITS.filter(u => u.obj === 'vila' && inProvoz(u)).map(u => u.label);
  const L = i => r[i % r.length];
  hot(nove('rapotin', L(0), { stav: 'hotovo', odjezd: T(0, '10:00'), host_odjel: true, hoste: 2, dalsi_prijezd: T(0, '14:00'), dalsi_hoste: 4 }), 'demo-uklid2', pred(130), 55);
  hot(nove('rapotin', L(1), { stav: 'probiha', odjezd: T(0, '10:00'), host_odjel: true, hoste: 3, dalsi_prijezd: T(0, '15:00'), dalsi_hoste: 2 }), 'demo-uklid', pred(25), 0, 5);
  nove('rapotin', L(2), { odjezd: T(0, '10:00'), hoste: 4, dalsi_prijezd: T(0, '16:00'), dalsi_hoste: 2, prirazeno: 'demo-uklid' });
  nove('rapotin', L(3), { odjezd: T(0, '10:00'), hoste: 2, dalsi_prijezd: T(2, '14:00'), dalsi_hoste: 2 });
  nove('rapotin', L(4), { typ: 'prubezny', hoste: 2, prirazeno: 'demo-uklid2' });
  [[1, 5, 2], [1, 6, 4], [2, 0, 2], [3, 2, 3], [4, 1, 2]].forEach(([n, i, h]) => nove('rapotin', L(i), { datum: dd(n), odjezd: T(n, '10:00'), hoste: h, dalsi_prijezd: T(n + (i % 2), '14:00'), dalsi_hoste: 2, prirazeno: i === 6 ? 'demo-uklid' : null }));
  nove('rapotin', L(5), { datum: dd(5), typ: 'hloubkovy', zdroj: 'rucne', poznamka: 'Umýt i okna na balkoně' });
  if (v.length) { nove('vila', v[0], { odjezd: T(0, '10:00'), hoste: 2, dalsi_prijezd: T(1, '15:00'), dalsi_hoste: 2 }); nove('vila', v[v.length - 1], { datum: dd(2), odjezd: T(2, '10:00'), hoste: 2 }); }
  for (let k = 1; k <= 40; k++) { const den = new Date(); den.setDate(den.getDate() - k); den.setHours(10, 15 + k % 30, 0, 0); hot(nove('rapotin', L(k * 3), { datum: dd(-k), typ: k % 5 ? 'odjezd' : 'prubezny', stav: 'zkontrolovano', hoste: 2 + k % 3, zkontroloval: 'demo-provozni', zkontrolovano: new Date(den.getTime() + 9e6).toISOString() }), k % 3 ? 'demo-uklid' : 'demo-uklid2', den.toISOString(), 40 + (k * 7) % 45); }
};
