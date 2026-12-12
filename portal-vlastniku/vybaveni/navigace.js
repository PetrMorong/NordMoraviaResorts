/* =====================================================================
   Portál NMR – navigace podle návrhu ve Figmě
   levé menu se skupinami · horní lišta (resort, hledání, Nový) · na mobilu spodní lišta · úvodní stránky Dnes a Přehled
   Načítá se jako poslední a spouští aplikaci.
   ===================================================================== */
let NAV_SKUPINA = null, TYM_OPEN = null;

/* ---------- ikony (čárové, 20 px) ---------- */
const IK_CESTY = {
  dnes: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  ukoly: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="m8.5 12 2.5 2.5 4.5-5"/>',
  zavady: '<path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94z"/>',
  uklid: '<path d="M3 5v14M3 16h18M21 19v-8H3M7 11V8h5v3"/>',
  pobyty: '<rect x="3" y="4" width="18" height="17" rx="2"/><path d="M3 10h18M8 2v4M16 2v4"/>',
  sklad: '<path d="m12 2.5 8.5 4.7v9.6L12 21.5l-8.5-4.7V7.2z"/><path d="m3.8 7.3 8.2 4.6 8.2-4.6M12 12v9.5"/>',
  jednotky: '<path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z"/><path d="M9 21v-8h6v8"/>',
  finance: '<path d="M5 2.5v19l2.3-1.5 2.4 1.5 2.3-1.5 2.3 1.5 2.4-1.5 2.3 1.5v-19l-2.3 1.5-2.4-1.5L12 4 9.7 2.5 7.3 4z"/><path d="M9 9h6M9 14h6"/>',
  tym: '<circle cx="9" cy="7" r="4"/><path d="M2 21v-2a4 4 0 0 1 4-4h6a4 4 0 0 1 4 4v2M16 3.1a4 4 0 0 1 0 7.8M22 21v-2a4 4 0 0 0-3-3.9"/>',
  dokumenty: '<path d="M3 19V5a1.5 1.5 0 0 1 1.5-1.5H9l2.5 3h8A1.5 1.5 0 0 1 21 8v11a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 19z"/>',
  vpravo: '<path d="m9 6 6 6-6 6"/>', dolu: '<path d="m6 9 6 6 6-6"/>', plus: '<path d="M12 5v14M5 12h14"/>',
  hledat: '<circle cx="11" cy="11" r="7"/><path d="m20.5 20.5-4.5-4.5"/>', vice: '<path d="M4 6h16M4 12h16M4 18h16"/>', zavrit: '<path d="M6 6l12 12M18 6 6 18"/>'
};
const IK = k => `<svg class="ik" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${IK_CESTY[k] || ''}</svg>`;

/* ---------- co kam patří ---------- */
const NAV_IKONA = { dnes: 'dnes', ukoly: 'ukoly', zavady: 'zavady', uklid: 'uklid', pobyty: 'pobyty', sklad: 'sklad', doklady: 'finance', reporty: 'finance', prirucka: 'dokumenty', zacvik: 'tym', systemy: 'dokumenty', energie: 'finance' };
const NAV_HLAVNI = ['dnes', 'ukoly', 'zavady', 'uklid', 'pobyty'];
const NAV_SKUPINY = [
  ['sklad', 'Sklad a nákup', 'sklad', ['sklad', 'objednavky']],
  ['jednotky', 'Apartmány a vlastníci', 'jednotky', ['byty', 'pripady', 'soupisy', 'vzor']],
  ['finance', 'Finance', 'finance', ['finance', 'doklady', 'vyplaty', 'energie']],
  ['tym', 'Tým a postupy', 'tym', ['prirucka', 'zacvik', 'checklisty', 'reporty', 'lide']],
  ['dokumenty', 'Dokumenty a systémy', 'dokumenty', ['dokumenty', 'systemy', 'odkazy']]
];
const NAV_NAZEV = { finance: 'Přehled financí', hlaseni: 'Nahlásit / vyúčtovat vybavení', standard: 'Doplnit do všech jednotek' };
const NAV_KRATCE = { uklid: 'Úklid', zavady: 'Závady', pobyty: 'Pobyty', zacvik: 'Zácvik' };
const OWNER_NAV = [['prehled', 'Přehled', 'dnes'], ['soupis', 'Soupis vybavení', 'ukoly'], ['pobyty', 'Moje pobyty', 'pobyty'], ['zavady', 'Nahlásit závadu', 'zavady'], ['dokumenty', 'Dokumenty', 'dokumenty'], ['zmeny', 'Změny a výměny', 'sklad'], ['vyuctovani', 'Vyúčtování', 'finance']];

/* logo a ozdoba v menu podle značky objektu */
const ZNACKY = {
  'theme-nmr': { logo: '<span class="nmr-logo" role="img" aria-label="Nord Moravia Resorts &amp; Wellness"><svg viewBox="0 0 90 104" fill="none" aria-hidden="true"><path d="M14,90 L14,14 L76,90 L76,14" stroke="#B8922E" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/></svg><span aria-hidden="true"><b>NORD MORAVIA</b><small>Resorts &amp; Wellness</small></span></span>', motiv: '<svg class="nv-motiv" viewBox="0 0 90 104" fill="none" aria-hidden="true"><path d="M14,90 L14,14 L76,90 L76,14" stroke="#B8922E" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/></svg>' },
  'theme-cd': { logo: '<img src="../../cerveny-dvur/images/logo-light.svg" alt="Resort Červený dvůr">', motiv: `<svg class="nv-motiv" viewBox="0 0 125 216" aria-hidden="true" fill="currentColor">${[0, 1, 2, 3].map(i => `<path d="M0 ${27 + i * 41} 58 ${i * 41}v25L0 ${52 + i * 41}zM71 ${i * 41}l54 24v26L71 ${25 + i * 41}z"/>`).join('')}</svg>` },
  'theme-vr': { logo: '<img src="../../vila-republika/images/logo-light.svg" alt="Vila Republika">', motiv: '<img class="nv-motiv" src="../../vila-republika/images/symbol.svg" alt="">' },
  'theme-sk': { logo: '<img src="../../soutok-kouty/images/logo-light.svg" alt="Soutok Kouty">', motiv: '<svg class="nv-motiv" viewBox="0 0 150 190" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.2"><path d="M60 1h110v110H60zM20 60h90v90H20zM80 90h100v99H80z"/></svg>' }
};
const znacka = () => ZNACKY[Object.keys(ZNACKY).find(t => document.body.classList.contains(t))] || ZNACKY['theme-nmr'];

const navTabs = () => adminTabs().filter(x => !x[0].startsWith('|')).map(([k, t]) => [k, NAV_NAZEV[k] || t]);
const navMa = k => navTabs().some(x => x[0] === k);
const navText = k => (navTabs().find(x => x[0] === k) || [])[1] || '';
function navPocet(k) {
  const ids = adminUnits().map(u => u.id), open = EVENTS.filter(e => ids.includes(e.unit) && ['vymahani', 'vyzva', 'navrh'].includes(e.stav));
  return +((tabCount(k, open) || '').match(/>(\d+)</) || [])[1] || 0;
}
const cntHtml = n => n ? `<span class="nv-n">${n}</span>` : '';

/* ---------- rám stránky ---------- */
function kresliNavigaci() {
  const on = VIEW === 'admin' || VIEW === 'owner';
  document.body.classList.toggle('shell', on); document.body.classList.remove('menu-on', 'hledat-on');
  if (!on) { ['nav', 'lista', 'spodni'].forEach(i => { $(i).innerHTML = ''; }); return; }
  VIEW === 'admin' ? navAdmin() : navVlastnik();
}
const navPol = (k, t, ik, akt, fn, n, sub) => `<button class="nv ${sub ? 'sub' : ''} ${akt ? 'on' : ''}" ${akt ? 'aria-current="page"' : ''} onclick="${fn}">${sub ? '' : IK(ik)}<span>${esc(t)}</span>${cntHtml(n)}</button>`;
function navRam(polozky, vyber) {
  const z = znacka();
  $('nav').innerHTML = `<div class="nv-top"><div class="nv-logo">${z.logo}</div><button class="nv-x" aria-label="Zavřít menu" onclick="menuMobil(false)">${IK('zavrit')}</button></div>
    ${vyber ? `<div class="nv-vyber">${vyber}</div>` : ''}<div class="nv-list">${polozky}</div>${z.motiv}
    <div class="nv-user"><button onclick="pop('p-user')" aria-haspopup="true"><span><b>${esc(ME.jmeno || ROLE_LABEL[ME.role] || ME.role)}</b><small>${esc(ME.email || '')}</small></span>${IK('vpravo')}</button>
      <div class="pop" id="p-user">${tenantMenu()}<button onclick="logout()">Odhlásit</button></div></div>`;
}
/* spodní lišta na mobilu: víc než 5 položek = první 4 a „Více“ */
function navSpodni(xs, akt, vzdyVice) {
  const vice = vzdyVice || xs.length > 5, prvni = vice ? xs.slice(0, 4) : xs;
  $('spodni').innerHTML = prvni.map(([k, t, ik, fn]) => `<button class="${akt === k ? 'on' : ''}" ${akt === k ? 'aria-current="page"' : ''} onclick="${fn}">${IK(ik)}<span>${esc(t)}</span></button>`).join('')
    + (vice ? `<button class="${prvni.some(x => x[0] === akt) ? '' : 'on'}" onclick="menuMobil(true)">${IK('vice')}<span>Více</span></button>` : '');
}
function menuMobil(v) { document.body.classList.toggle('menu-on', v); }
function hledatMobil() { if (document.body.classList.toggle('hledat-on')) $('nv-q').focus(); }
function zavriPop() { document.querySelectorAll('.pop.on').forEach(x => x.classList.remove('on')); }
function pop(id) { const e = $(id), on = !e.classList.contains('on'); zavriPop(); e.classList.toggle('on', on); }
document.addEventListener('click', e => { if (!e.target.closest('.nv-user,.nv-novy,.nv-hledat')) zavriPop(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape') { zavriPop(); document.body.classList.remove('menu-on', 'hledat-on'); } });
const navVyber = (popis, fn, moznosti) => `<label class="nv-resort"><select aria-label="${popis}" onchange="${fn}(this.value)">${moznosti.map(([v, t, on]) => `<option value="${esc(v)}" ${on ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select>${IK('dolu')}</label>`;

/* ---------- tým ---------- */
function navAdmin() {
  const go = k => `jdi('${k}')`, objs = adminObjects(), tabs = navTabs();
  const vyber = objs.length > 1 ? navVyber('Resort', 'zmenResort', [['all', 'Všechny objekty', CUR_OBJ === 'all']].concat(objs.map(o => [o.id, o.name, CUR_OBJ === o.id]))) : '';
  const pol = (k, sub) => navPol(k, navText(k), NAV_IKONA[k], ADMIN_TAB === k, go(k), navPocet(k), sub);
  let h, hlavni = tabs.map(x => x[0]);
  if (VEDENI()) {
    hlavni = NAV_HLAVNI.filter(navMa);
    h = hlavni.map(k => pol(k)).join('') + '<hr>' + NAV_SKUPINY.map(([g, t, ik, ks]) => {
      const m = ks.filter(navMa), otevrena = NAV_SKUPINA === g; if (!m.length) return '';
      return `<button class="nv ${otevrena ? 'open' : ''} ${m.includes(ADMIN_TAB) ? 'tady' : ''}" aria-expanded="${otevrena}" onclick="navSkupina('${g}')">${IK(ik)}<span>${t}</span>${cntHtml(m.reduce((s, k) => s + navPocet(k), 0))}${IK(otevrena ? 'dolu' : 'vpravo')}</button>`
        + (otevrena ? m.map(k => pol(k, true)).join('') : '');
    }).join('');
  } else h = hlavni.map(k => pol(k)).join('');
  navRam(h, vyber);

  const hledani = navMa('byty') || navMa('doklady'), novy = navNovy();
  $('lista').innerHTML = `<div class="nv-mlogo">${znacka().logo}</div>${vyber ? `<div class="nv-vyber">${vyber}</div>` : ''}
    ${hledani ? `<div class="nv-hledat">${IK('hledat')}<input id="nv-q" type="search" autocomplete="off" aria-label="Hledat" placeholder="${navMa('byty') ? 'Hledat jednotku, vlastníka nebo doklad' : 'Hledat doklad'}" oninput="navHledej(this.value)" onfocus="navHledej(this.value)" onkeydown="if(event.key==='Enter'){const b=document.querySelector('#p-hledat button');if(b)b.click()}"><div class="pop" id="p-hledat"></div></div>` : ''}
    <span class="nv-mezera"></span><span class="nv-stitek demo-only">Ukázka, fiktivní data</span>
    ${hledani ? `<button class="nv-ikbtn" aria-label="Hledat" onclick="hledatMobil()">${IK('hledat')}</button>` : ''}
    ${novy.length ? `<div class="nv-novy"><button class="nv-btn" aria-label="Nový" aria-haspopup="true" onclick="pop('p-novy')">${IK('plus')}<span>Nový</span></button><div class="pop" id="p-novy">${novy.map(x => x ? `<button onclick="${x[2]}">${IK(x[1])}${x[0]}</button>` : '<hr>').join('')}</div></div>` : ''}`;
  navSpodni(hlavni.map(k => [k, NAV_KRATCE[k] || navText(k), NAV_IKONA[k] || 'dokumenty', go(k)]), ADMIN_TAB, VEDENI());
}
function navSkupina(g) { NAV_SKUPINA = NAV_SKUPINA === g ? null : g; navAdmin(); }
function jdi(k) { setAdminTab(k); scrollTo(0, 0); }
function zmenResort(v) { CUR_OBJ = v; EDIT_UNIT = null; BYT_OPEN = null; UKLID_UNIT = null; UH_OPEN = null; UH_NOVY = false; applyTheme(v); renderAdmin(); }
const _nvSetTab = setAdminTab;
setAdminTab = function (t) { const g = NAV_SKUPINY.find(x => x[3].includes(t)); NAV_SKUPINA = g ? g[0] : null; _nvSetTab(t); };

function navNovy() {
  const x = [];
  if (navMa('ukoly')) x.push(['Úkol', 'ukoly', 'novyUkol()']);
  if (navMa('zavady')) x.push(['Závada', 'zavady', 'novaZavada()']);
  if (navMa('doklady') && ME.role !== 'ucetni') x.push(['Doklad', 'finance', "jdi('doklady');DK_OPEN='new';renderAdmin()"]);
  if (navMa('objednavky')) x.push(['Objednávka', 'sklad', "SKLAD_KAT='malo';jdi('sklad')"]);   // objednávka vzniká z toho, co ve skladu dochází
  if (navMa('hlaseni')) x.push(null, [NAV_NAZEV.hlaseni, 'finance', "jdi('hlaseni')"], [NAV_NAZEV.standard, 'jednotky', "jdi('standard')"]);
  return x;
}
function novyUkol() { jdi('ukoly'); UK_EDIT = 'new'; renderAdmin(); }
function novaZavada() { jdi('zavady'); const f = document.querySelector('#view-admin details.quick'); if (f) f.open = true; const p = $('zf-popis'); if (p) p.focus(); }

/* ---------- hledání ---------- */
function navHledej(v) {
  const s = v.trim().toLowerCase(), box = $('p-hledat');
  if (s.length < 2) { box.classList.remove('on'); return; }
  const j = navMa('byty') ? adminUnits().filter(u => `${u.label} ${u.owner || ''} ${u.budouci || ''}`.toLowerCase().includes(s)).slice(0, 6) : [];
  const dk = navMa('doklady') ? DOKLADY.filter(x => `${x.dodavatel} ${x.cislo} ${x.vs} ${x.ico} ${x.celkem}`.toLowerCase().includes(s)).slice(0, 6) : [];
  box.innerHTML = (j.length ? '<div class="pop-h">Jednotky</div>' + j.map(u => `<button onclick="setAdminTab('byty');openByt('${q(u.id)}')"><span>${esc(u.label)}<small>${esc(u.owner || 'bez vlastníka')}${CUR_OBJ === 'all' ? ', ' + esc(OBJECTS[u.obj].name) : ''}</small></span></button>`).join('') : '')
    + (dk.length ? '<div class="pop-h">Doklady</div>' + dk.map(x => `<button onclick="jdi('doklady');DK_OPEN='${q(x.id)}';renderAdmin()"><span>${esc(x.dodavatel)}<small>${d(x.datum)}, ${fmt(x.celkem)}${x.cislo ? ', ' + esc(x.cislo) : ''}</small></span></button>`).join('') : '') || '<div class="pop-h">Nic jsme nenašli</div>';
  box.classList.add('on');
}

/* ---------- nadpis stránky ---------- */
function nadpisStranky(units) {
  if (ADMIN_TAB === 'dnes') {
    const hod = new Date().getHours(), p = hod < 11 ? 'Dobré ráno' : hod < 18 ? 'Dobrý den' : 'Dobrý večer', den = new Date().toLocaleDateString('cs-CZ', { weekday: 'long' }), n = units.length;
    return `<div class="nadpis"><h1 class="display">${p}${ME.jmeno ? ', ' + esc(ME.jmeno) : ''}</h1><p>${den[0].toUpperCase() + den.slice(1)} ${d(today())}${VEDENI() ? `, ${n} ${n === 1 ? 'jednotka' : n > 1 && n < 5 ? 'jednotky' : 'jednotek'}` : ''}</p></div>`;
  }
  const g = VEDENI() && NAV_SKUPINY.find(x => x[3].includes(ADMIN_TAB));
  return `<div class="nadpis">${g ? `<p>${g[1]}</p>` : ''}<h1 class="display">${esc(navText(ADMIN_TAB))}</h1></div>`;
}
/* první nadpis v obsahu, který jen opakuje název stránky, se schová */
function bezOpakovani(koren) {
  const h1 = koren.querySelector('.nadpis h1'), h2 = koren.querySelector('.section h2');
  if (h1 && h2 && h1.textContent.trim().toLowerCase() === h2.textContent.trim().toLowerCase()) h2.hidden = true;
}

/* ---------- stránka Dnes ---------- */
const radek = (t, sub, st, fn) => `<button class="radek" onclick="${fn}"><span><b>${t}</b>${sub ? `<small>${sub}</small>` : ''}</span>${st}</button>`;
const stitek = (t, zle) => `<span class="stitek ${zle ? 'zle' : ''}">${esc(t)}</span>`;
const dlazdice = (n, t, fn) => `<button class="dlazdice ${n ? '' : 'nula'}" onclick="${fn}"><b class="display">${n}</b><span>${esc(t)}</span></button>`;
const karta = (t, obsah, sub) => `<div class="section karta"><h2>${t}</h2>${sub ? `<p class="sub">${sub}</p>` : ''}${obsah}</div>`;
function clRadek(x) {
  const k = x.c.id + x.datum; if (CL_OPEN === k) return clCard(x);
  return radek(esc(x.c.nazev), esc(ROLE_LABEL[x.c.role] || x.c.role) + (CUR_OBJ === 'all' ? ', ' + esc(OBJECTS[x.c.obj]?.name || '') : ''),
    x.done ? stitek('Hotovo') : x.late ? stitek('Nesplněno od ' + d(x.datum).replace(/\s*\d{4}$/, ''), true) : stitek(x.c.cas || 'Dnes'), `CL_OPEN='${q(k)}';renderAdmin()`);
}
function dnesDlazdice(zav) {
  const r = ME.role, out = [], objs = myObjs();
  if (navMa('zavady')) out.push(dlazdice(zav.filter(z => z.priorita === 'urgentni').length, 'Urgentní závady', "ZAV_FILTER='otevrene';jdi('zavady')"));
  if (['spravce', 'asistentka'].includes(r)) { const ps = DOKLADY.filter(dkPoSplatnosti); out.push(dlazdice(ps.length, 'Po splatnosti' + (ps.length ? ', ' + fmt(ps.reduce((a, x) => a + x.celkem, 0)) : ''), "DK_STAV='nezaplaceno';DK_MESIC='';jdi('doklady')")); }
  else if (navMa('zavady')) out.push(dlazdice(zav.filter(z => z.prirazeno === ME.id).length, 'Závady přiřazené mně', "ZAV_FILTER='moje';jdi('zavady')"));
  if (navMa('pobyty')) out.push(dlazdice(POBYTY.filter(p => p.stav === 'pozadavek' && objs.includes(p.cilObj)).length, 'Žádosti vlastníků o pobyt', "jdi('pobyty')"));
  if (navMa('sklad')) out.push(dlazdice(skladFor().filter(s => s.skladem < s.minimum).length, 'Dochází ve skladu', "SKLAD_KAT='malo';jdi('sklad')"));
  return out.length ? `<div class="dlazdice-r">${out.join('')}</div>` : '';
}
function dnesUpozorneni(units, zav) {
  const r = ME.role, objs = myObjs(), out = [], U = (t, n, tab, zle, pred) => { if (n) out.push(radek(esc(t), '', stitek(n, zle), `${pred || ''}jdi('${tab}')`)); };
  if (navMa('pobyty')) POBYTY.filter(p => p.stav === 'potvrzeno' && objs.includes(p.cilObj) && (p.od === today() || p.od === plusDays(1))).forEach(p => out.push(radek('Vlastník přijíždí', esc(lbl(p.cilUnit || p.unit)), stitek(p.od === today() ? 'Dnes' : 'Zítra'), "jdi('pobyty')")));
  if (r === 'spravce') U('Závady přiřazené mně', zav.filter(z => z.prirazeno === ME.id).length, 'zavady', false, "ZAV_FILTER='moje';");
  if (canBill()) { const ids = units.map(u => u.id); U('Návrhy neodeslané vlastníkům', EVENTS.filter(e => ids.includes(e.unit) && ['vyzva', 'navrh'].includes(e.stav) && !e.upozorneno).length, 'pripady', true); }
  if (navMa('prirucka')) U('K přečtení', unreadForMe().length, 'prirucka');
  const z = myZacvik(); if (z && !z.dokonceno) { const xs = zacvikItems(z); out.push(radek('Můj zácvik', '', stitek(`${xs.filter(i => i.done).length} / ${xs.length}`), "jdi('zacvik')")); }
  if (r === 'asistentka') U('Doklady ke kontrole', DOKLADY.filter(x => x.stav === 'ke_kontrole').length, 'doklady', false, "DK_STAV='ke_kontrole';DK_MESIC='';");
  if (r === 'spravce') U('Doklady ke schválení', DOKLADY.filter(x => x.stav === 'zkontrolovano').length, 'doklady', false, "DK_STAV='zkontrolovano';DK_MESIC='';");
  if (['spravce', 'asistentka'].includes(r)) U('Splatné do 3 dnů', DOKLADY.filter(x => x.stav === 'schvaleno' && x.platil === 'firma' && x.splatnost && x.splatnost >= today() && x.splatnost <= plusDays(3)).length, 'doklady', false, "DK_STAV='nezaplaceno';DK_MESIC='';");
  if (VEDENI()) {
    U('Končí platnost dokumentů', DOKUMENTY.filter(x => objs.includes(x.obj) && x.platnost && x.platnost < plusDays(30)).length, 'dokumenty');
    U('Závady starší 7 dnů', zav.filter(x => String(x.vytvoreno).slice(0, 10) < plusDays(-7)).length, 'zavady', true);
    U('Postupy po revizi', POSTUPY.filter(p => p.revize && p.revize < today() && p.stav !== 'archiv').length, 'prirucka');
    U('Potřebuji od vedení', REPORTY.filter(x => objs.includes(x.obj) && x.potrebuji && x.od >= plusDays(-35)).length, 'reporty');
  }
  if (r === 'restaurace') { const last = REPORTY.filter(x => x.str === 'restaurace' && objs.includes(x.obj)).sort((a, b) => b.do.localeCompare(a.do))[0]; if (!last || last.do < plusDays(-8)) out.push(radek('Chybí týdenní report restaurace', '', stitek('Doplnit', true), "jdi('reporty')")); }
  return out.length ? karta('Další upozornění', out.join('')) : '';
}
function dnesUkoly() {
  const moje = UKOLY.filter(u => u.prirazeno === ME.id && ukOtevreny(u) && u.stav !== 'kontrola' && (ukPoTerminu(u) || (u.termin && u.termin <= plusDays(2)) || u.plan === 'dnes' || u.stav === 'novy'));
  const zadane = UKOLY.filter(u => u.zadal === ME.id && u.prirazeno && u.prirazeno !== ME.id && (u.stav === 'kontrola' || ukPoTerminu(u)));
  const poradi = u => ukPoTerminu(u) ? 0 : u.stav === 'kontrola' ? 1 : 2, xs = moje.concat(zadane).sort((a, b) => poradi(a) - poradi(b) || ukRazeni(a, b));
  return karta('Úkoly', xs.length ? xs.slice(0, 8).map(u => radek(esc(u.nazev), [u.termin && d(u.termin), u.prirazeno !== ME.id && esc(ukJmeno(u.prirazeno)), esc(u.projekt)].filter(Boolean).slice(0, 2).join(', '),
    ukPoTerminu(u) ? stitek('Po termínu', true) : stitek(u.stav === 'kontrola' ? 'Ke kontrole' : 'Na řadě'), `jdi('ukoly');UK_OPEN='${q(u.id)}';renderAdmin()`)).join('') + (xs.length > 8 ? `<button class="link-btn" style="margin:12px 0" onclick="jdi('ukoly')">Všechny úkoly (${xs.length})</button>` : '') : '<div class="empty">Nic není na řadě.</div>');
}
function dnesTym() {
  if (!VEDENI()) return '';
  const tym = {}; dueAll().filter(x => x.c.role !== myClRole()).forEach(x => (tym[x.c.role] ||= []).push(x));
  const comp = compliance(7), pct = comp.length ? Math.round(comp.filter(x => x.done).length / comp.length * 100) : null;
  const slabe = Object.values(comp.reduce((a, x) => { const o = a[x.c.id] ||= { c: x.c, n: 0, d: 0 }; o.n++; if (x.done) o.d++; return a; }, {})).filter(x => x.d < x.n).sort((a, b) => a.d / a.n - b.d / b.n).slice(0, 3);
  return (Object.keys(tym).length ? karta('Tým dnes', Object.entries(tym).map(([k, xs]) => radek(esc(ROLE_LABEL[k] || k), '', stitek(`${xs.filter(x => x.done).length} / ${xs.length}`, xs.some(x => x.late)), `TYM_OPEN=TYM_OPEN==='${k}'?null:'${k}';renderAdmin()`)
      + (TYM_OPEN === k ? `<div class="vnor">${xs.map(clRadek).join('')}</div>` : '')).join('')) : '')
    + (pct != null ? karta(`Plnění checklistů: ${pct} %`, slabe.map(x => radek(esc(x.c.nazev), esc(ROLE_LABEL[x.c.role] || x.c.role), stitek(`${x.d} / ${x.n}`, true), "jdi('checklisty')")).join(''), 'Posledních 7 dní' + (slabe.length === 3 ? ', nejslabší tři' : '')) : '');
}
dnesView = function (units) {
  const zav = zavadyFor().filter(z => !['hotovo', 'zruseno'].includes(z.stav)), due = dueToday().sort((a, b) => a.done - b.done || b.late - a.late);
  const vedle = (ME.role === 'uklid' ? '' : dnesUklid()) + dnesUpozorneni(units, zav) + dnesTym();
  return `${dnesDlazdice(zav)}<div class="dnes ${vedle ? '' : 'jeden'}"><div>${ME.role === 'uklid' ? dnesUklid() : ''}${dnesUkoly()}${due.length || ME.role !== 'asistentka' ? karta('Moje checklisty', due.length ? due.map(clRadek).join('') : '<div class="empty">Na dnes nic.</div>') : ''}</div>${vedle ? `<div>${vedle}</div>` : ''}</div>`;
};

/* ---------- vlastník ---------- */
function jdiVlastnik(k) { OWNER_TAB = k; renderOwner(); scrollTo(0, 0); }
function navVlastnik() {
  const u = unitById(CUR_UNIT), tym = ME.role !== 'vlastnik', moje = (ME.units || []).map(unitById).filter(Boolean), ceka = EVENTS.filter(e => e.unit === CUR_UNIT && ['navrh', 'vyzva'].includes(e.stav)).length;
  const vyber = moje.length > 1 && !tym ? navVyber('Apartmán', 'openOwner', moje.map(x => [x.id, `${x.label}, ${OBJECTS[x.obj].name}`, x.id === u.id])) : '';
  navRam(OWNER_NAV.map(([k, t, ik]) => navPol(k, t, ik, OWNER_TAB === k, `jdiVlastnik('${k}')`, k === 'prehled' ? ceka : 0)).join(''), vyber);
  $('lista').innerHTML = `<div class="nv-mlogo">${znacka().logo}</div>${vyber ? `<div class="nv-vyber">${vyber}</div>` : `<b class="nv-byt">${esc(u.label)}</b>`}<span class="nv-mezera"></span><span class="nv-stitek demo-only">Ukázka, fiktivní data</span>
    ${tym ? '<button class="nv-btn" onclick="openAdmin()">Zpět do správy</button>' : ''}`;
  const kr = { soupis: 'Soupis', pobyty: 'Pobyty', zavady: 'Závada' };
  navSpodni(OWNER_NAV.map(([k, t, ik]) => [k, kr[k] || t, ik, `jdiVlastnik('${k}')`]), OWNER_TAB);
}
function nadpisVlastnik(u, o) {
  if (OWNER_TAB !== 'prehled') return `<div class="nadpis"><p>${esc(u.label)}</p><h1 class="display">${(OWNER_NAV.find(x => x[0] === OWNER_TAB) || [])[1]}</h1></div>`;
  return `<div class="nadpis"><h1 class="display">${/^\d/.test(u.label) ? 'Apartmán ' : ''}${esc(u.label)}</h1><p>${[u.owner, o.place, o.modelLabel].filter(Boolean).map(esc).join(', ')}</p></div>`;
}

/* ---------- start: až po modulech (smlouvy.js) ---------- */
document.addEventListener('DOMContentLoaded', boot);
