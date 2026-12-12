/* =====================================================================
   Portál NMR – správa: uživatelé, výsledovka měsíce, pravidelné platby a splátky, energie a voda
   Navazuje na app/moduly/provoz/doklady/uklid.js, načítá se před navigace.js.
   ===================================================================== */
let PRAVID = [], MISTA = [], ODECTY = [], LIDE = null;
let FIN_TAB = 'vysledovka', VY_M = null, PR_ED = null, MI_ED = null, LI_ED = null, LI_FILTR = 'tym';

const SP_TYM = ['recepce', 'uklid', 'udrzba', 'restaurace', 'provozni'];       // role vázané na resort
const SP_ROLE = [['recepce', 'Recepce', 'pobyty vlastníků, závady, úklid ke čtení'], ['uklid', 'Úklid', 'úklidy, inventura, závady'], ['udrzba', 'Údržba', 'závady a sklad'], ['restaurace', 'Vedoucí restaurace', 'reporty, sklad, závady'],
  ['provozni', 'Provozní', 'vše v resortu včetně úklidu, dokladů a vyúčtování'], ['asistentka', 'Asistentka', 'kontrola dokladů a platby'], ['ucetni', 'Účetní', 'doklady jen ke čtení'], ['spravce', 'Správce', 'všechno včetně financí a uživatelů']];
const DRUH_MISTA = { elektrina: ['Elektřina', 'kWh'], plyn: ['Plyn', 'm³'], teplo: ['Teplo', 'GJ'], voda: ['Voda', 'm³'] };
const OBDOBI = { 1: 'měsíčně', 3: 'čtvrtletně', 6: 'pololetně', 12: 'ročně' };
const spMes = m => `${+m.slice(5)}/${m.slice(0, 4)}`;
const spCislo = v => { const s = String(v ?? '').replace(/\s/g, '').replace(',', '.'); return s === '' || isNaN(+s) ? null : +s; };
const spObj = (id, v) => `<select id="${id}">${adminObjects().map(o => `<option value="${o.id}" ${o.id === v ? 'selected' : ''}>${esc(o.name)}</option>`).join('')}</select>`;
const spVychozi = () => CUR_OBJ !== 'all' ? CUR_OBJ : (adminObjects()[0] || {}).id;
const spObdobi = (id, v) => `<select id="${id}">${Object.entries(OBDOBI).map(([k, t]) => `<option value="${k}" ${+k === v ? 'selected' : ''}>${t}</option>`).join('')}</select>`;

/* ---------- záložka Energie a voda (provozní zapisuje odečty, správce i odběrná místa) ---------- */
const _spTabs = adminTabs;
adminTabs = function () {
  const t = _spTabs();
  if (VEDENI()) { const i = t.findIndex(x => x[0] === 'vyplaty'); t.splice(i < 0 ? t.length : i + 1, 0, ['energie', 'Energie a voda']); }
  return t;
};
RIZENI_TABS.push('energie');
const _spRizeni = rizeniTab;
rizeniTab = function (tab, units) { return tab === 'energie' ? energieView() : _spRizeni(tab, units); };
const _spSetTab = setAdminTab;
setAdminTab = function (t) { PR_ED = null; MI_ED = null; LI_ED = null; if (t === 'lide' && MODE === 'live') LIDE = null; _spSetTab(t); };

/* ---------- víc provozovatelů: člověk pracuje vždy v jednom, databáze ostatní nepustí ---------- */
let TENANTI = [];
async function nactiTenanty() { const { data } = await SB.from('tenanti').select('id, nazev').order('nazev'); TENANTI = data || []; }
const tenantMenu = () => TENANTI.filter(t => t.id !== ME.tenant).map(t => `<button onclick="prepniTenant('${q(t.id)}')">Přejít do ${esc(t.nazev)}</button>`).join('');
async function prepniTenant(id) { await run(async () => { const { error } = await SB.rpc('prepnout_tenant', { p_tenant: id }); if (error) throw error; location.reload(); }); }

/* ---------- načtení ---------- */
const prMap = p => ({ id: p.id, obj: p.objekt_id, druh: p.druh, nazev: p.nazev, str: p.stredisko, castka: +p.castka, urok: p.urok == null ? null : +p.urok, mesicu: p.mesicu, od: p.od.slice(0, 7), do: p.do_mesice ? p.do_mesice.slice(0, 7) : '', dodavatel: p.dodavatel || '', pozn: p.poznamka || '' });
const miMap = p => ({ id: p.id, obj: p.objekt_id, druh: p.druh, nazev: p.nazev, cislo: p.cislo || '', ean: p.ean || '', dodavatel: p.dodavatel || '', zaloha: p.zaloha == null ? null : +p.zaloha, mesicu: p.mesicu, od: p.od.slice(0, 7), do: p.do_mesice ? p.do_mesice.slice(0, 7) : '', pozn: p.poznamka || '' });
const _spLoad = loadModules;
loadModules = async function () {
  await _spLoad();
  if (MODE !== 'live' || !ME || !VEDENI()) return;
  try {
    const [p, m, o] = await Promise.all([ME.role === 'spravce' ? fetchAll('pravidelne_polozky', '*', [['nazev'], ['id']]) : [], fetchAll('odberna_mista', '*', [['druh'], ['nazev'], ['id']]), fetchAll('odecty', '*', [['datum', false], ['id']])]);
    PRAVID = p.map(prMap); MISTA = m.map(miMap); ODECTY = o.map(x => ({ id: x.id, misto: x.misto_id, datum: x.datum, stav: +x.stav }));
  } catch (e) { console.warn('správa', e); }
};

/* =====================================================================
   UŽIVATELÉ
   ===================================================================== */
async function nactiLidi() {
  if (MODE === 'demo') {
    LIDE = { ceka: [], lide: (TEAM.rapotin || []).map(p => ({ id: p.id, jmeno: p.jmeno.replace(/ \(.*\)$/, ''), email: p.id.replace('demo-', '') + '@ukazka.cz', role: p.role, objekty: p.role === 'spravce' ? [] : p.role === 'provozni' ? ['rapotin', 'vila'] : ['rapotin'], byty: [] }))
      .concat([{ id: 'demo-vlastnik', jmeno: 'Ukázkový vlastník', email: 'vlastnik@ukazka.cz', role: 'vlastnik', objekty: [], byty: ['u-267/1'] }]) };
    return;
  }
  try {
    const [u, o, b, c] = await Promise.all([SB.rpc('tenant_lide').then(r => { if (r.error) throw r.error; return r.data; }), fetchAll('provozni_objekty', 'uzivatel_id, objekt_id', [['uzivatel_id'], ['objekt_id']]),
      fetchAll('vlastnici_jednotek', 'uzivatel_id, jednotka_id', [['uzivatel_id'], ['jednotka_id']]), fetchAll('pripravene_role', '*', [['email']])]);
    LIDE = { lide: u.map(x => ({ ...x, email: x.email || '', objekty: o.filter(y => y.uzivatel_id === x.id).map(y => y.objekt_id), byty: b.filter(y => y.uzivatel_id === x.id).map(y => y.jednotka_id) })), ceka: c };
  } catch (e) { LIDE = { lide: [], ceka: [], chyba: e.message || String(e) }; }
  if (ADMIN_TAB === 'lide') renderAdmin();
}
const liSkupina = x => x.role !== 'vlastnik' ? 'tym' : x.byty.length ? 'vlastnici' : 'bez';
const liNazev = r => (SP_ROLE.find(x => x[0] === r) || [])[1] || r;
const liObjekty = (x, pre, skryt) => `<fieldset class="sp-zask" id="${pre}-objs" ${skryt ? 'hidden' : ''}><legend>Resorty</legend>${Object.values(OBJECTS).map(o => `<label><input type="checkbox" value="${o.id}" ${x.includes(o.id) ? 'checked' : ''}> ${esc(o.name)}</label>`).join('')}</fieldset>`;
const liRole = (r, pre) => `<div class="field"><label for="${pre}-role">Role</label><select id="${pre}-role" onchange="liPrepni('${pre}')">${SP_ROLE.map(([k, t, p]) => `<option value="${k}" ${k === r ? 'selected' : ''}>${t} – ${p}</option>`).join('')}</select></div>`;
function liPrepni(pre) { $(pre + '-objs').hidden = !SP_TYM.includes($(pre + '-role').value); }
const liVybrane = pre => [...document.querySelectorAll(`#${pre}-objs input:checked`)].map(x => x.value);
const liKde = x => x.role === 'vlastnik' ? x.byty.map(b => (unitById(b) || {}).label || '?').join(', ') : SP_TYM.includes(x.role) ? x.objekty.map(o => OBJECTS[o]?.name || o).join(', ') || 'bez resortu' : 'všechny resorty';

function liRadek(x) {
  const ja = x.id === ME.id, skup = liSkupina(x);
  if (LI_ED !== x.id) return `<div class="sp-radek"><div><b>${esc(x.jmeno || x.email)}</b>${ja ? ' ' + pill('info', 'vy') : ''}${x.jmeno ? `<small>${esc(x.email)}</small>` : ''}</div><div><span>${skup === 'bez' ? 'Bez přístupu' : skup === 'vlastnici' ? 'Vlastník' : esc(liNazev(x.role))}</span><small>${esc(liKde(x))}</small></div><button class="btn ghost small" onclick="LI_ED='${q(x.id)}';renderAdmin()">Upravit</button></div>`;
  const role = x.role === 'vlastnik' ? 'recepce' : x.role;
  return `<div class="sp-uprava"><h3>${esc(x.email)}</h3>
    <div class="row2"><div class="field"><label for="le-jm">Jméno</label><input id="le-jm" value="${esc(x.jmeno || '')}"></div>${ja ? '<div class="field"><label>Role</label><p class="note" style="margin:10px 0 0">Správce. Vaši roli může změnit jen jiný správce.</p></div>' : liRole(role, 'le')}</div>
    ${ja ? '' : liObjekty(x.objekty, 'le', !SP_TYM.includes(role))}
    ${x.byty.length ? `<p class="note">${x.role === 'vlastnik' ? 'Teď je vlastník. Uložením dostane i přístup do backoffice, byt mu zůstane.' : 'Je zároveň vlastník. Byt mu zůstane i po změně role.'}</p>` : ''}
    <div class="sp-akce"><button class="btn" onclick="liUlozit('${q(x.id)}')">Uložit</button><button class="btn ghost" onclick="LI_ED=null;renderAdmin()">Zrušit</button>${ja || skup === 'bez' ? '' : `<button class="btn danger" onclick="liOdebrat('${q(x.id)}')">Odebrat přístup</button>`}</div></div>`;
}
lideView = function () {
  if (ME.role !== 'spravce') return '<div class="section"><div class="empty">Jen pro správce.</div></div>';
  if (!LIDE) { nactiLidi(); if (!LIDE) return '<div class="section"><div class="empty">Načítám uživatele…</div></div>'; }
  const n = k => LIDE.lide.filter(x => liSkupina(x) === k).length;
  const xs = LIDE.lide.filter(x => liSkupina(x) === LI_FILTR).sort((a, b) => (a.jmeno || a.email).localeCompare(b.jmeno || b.email, 'cs'));
  return `<div class="section"><h2>Uživatelé</h2><p class="sub">Kdo se do portálu dostane a co v něm vidí. Změna platí hned.</p>
    ${LIDE.chyba ? `<div class="banner warn"><span>Uživatele se nepodařilo načíst: ${esc(LIDE.chyba)}</span><button class="btn small" onclick="LIDE=null;renderAdmin()">Zkusit znovu</button></div>` : ''}
    <div class="filters">${[['tym', 'Tým'], ['vlastnici', 'Vlastníci'], ['bez', 'Bez přístupu']].filter(([k]) => k !== 'bez' || n(k)).map(([k, t]) => `<button class="chip ${LI_FILTR === k ? 'on' : ''}" onclick="LI_FILTR='${k}';LI_ED=null;renderAdmin()">${t} (${n(k)})</button>`).join('')}</div>
    ${xs.map(liRadek).join('') || `<div class="empty">${{ tym: 'Zatím tu nikdo není. Prvního přidáte níže.', vlastnici: 'Zatím žádný vlastník. Vlastníky zvete v detailu apartmánu.', bez: 'Nikdo.' }[LI_FILTR]}</div>`}
    ${LIDE.ceka.length ? `<h3 style="margin:22px 0 4px">Čeká na první přihlášení</h3>${LIDE.ceka.map(c => `<div class="sp-radek"><div><b>${esc(c.jmeno || c.email)}</b>${c.jmeno ? `<small>${esc(c.email)}</small>` : ''}</div><div><span>${esc(liNazev(c.role))}</span><small>${esc((c.objekty || []).map(o => OBJECTS[o]?.name || o).join(', '))}</small></div><button class="btn ghost small" onclick="liZrusitCekani('${q(c.email)}')">Zrušit</button></div>`).join('')}` : ''}</div>
  <div class="section"><h2>Přidat uživatele</h2><p class="sub">Přijde mu e-mail s odkazem do backoffice, heslo nepotřebuje. Vlastníky bytů zvete v detailu apartmánu.</p>
    <div class="row2"><div class="field"><label for="np-email">E-mail</label><input id="np-email" type="email" autocomplete="off"></div><div class="field"><label for="np-name">Jméno</label><input id="np-name" autocomplete="off"></div></div>
    ${liRole('uklid', 'np')}${liObjekty([spVychozi()], 'np')}
    <div class="sp-akce"><button class="btn" onclick="inviteStaff()">Přidat a poslat pozvánku</button></div></div>`;
};
inviteStaff = async function () {
  const email = $('np-email').value.trim().toLowerCase(), role = $('np-role').value, objekty = SP_TYM.includes(role) ? liVybrane('np') : [], jmeno = $('np-name').value.trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return toast('Zadejte platný e-mail.');
  if (SP_TYM.includes(role) && !objekty.length) return toast('Vyberte aspoň jeden resort.');
  const uz = LIDE.lide.find(x => x.email.toLowerCase() === email);
  if (uz && uz.role !== 'vlastnik') { LI_FILTR = 'tym'; LI_ED = uz.id; renderAdmin(); return toast('Tento uživatel už existuje, upravte ho tady.'); }
  if (role === 'spravce' && !confirm(`${jmeno || email} uvidí všechno včetně financí a bude moct spravovat uživatele. Pokračovat?`)) return;
  await run(async () => {
    const r = await DB.invite({ email, role, objekty, jmeno });
    if (MODE === 'demo') { if (uz) Object.assign(uz, { role, objekty, jmeno: jmeno || uz.jmeno }); else LIDE.lide.push({ id: uid(), email, jmeno, role, objekty, byty: [] }); } else { LIDE = null; await loadTeam(); }
    LI_FILTR = 'tym'; renderAdmin(); toast(r.novy ? 'Pozvánka odeslána.' : 'Účet už existoval, role je nastavená.');
  });
};
async function liUlozit(id) {
  const x = LIDE.lide.find(y => y.id === id), ja = id === ME.id, role = ja ? 'spravce' : $('le-role').value, objekty = ja ? x.objekty : SP_TYM.includes(role) ? liVybrane('le') : [], jmeno = $('le-jm').value.trim();
  if (SP_TYM.includes(role) && !objekty.length) return toast('Vyberte aspoň jeden resort.');
  if (role === 'spravce' && x.role !== 'spravce' && !confirm(`${x.jmeno || x.email} uvidí všechno včetně financí a bude moct spravovat uživatele. Pokračovat?`)) return;
  await run(async () => {
    if (MODE === 'demo') Object.assign(x, { role, objekty, jmeno: jmeno || x.jmeno });
    else { const { error } = await SB.rpc('uzivatel_nastavit', { p_id: id, p_role: role, p_objekty: objekty, p_jmeno: jmeno }); if (error) throw error; LIDE = null; await loadTeam(); }
    LI_ED = null; LI_FILTR = 'tym'; renderAdmin();
  }, 'Uloženo.');
}
async function liOdebrat(id) {
  const x = LIDE.lide.find(y => y.id === id), vlastnik = x.role === 'vlastnik', jm = x.jmeno || x.email;
  if (!confirm(vlastnik ? `${jm}: odebrat přístup k bytům (${x.byty.map(b => unitById(b)?.label).join(', ')})? Údaje o bytech zůstanou.` : `${jm}: odebrat přístup do backoffice? Historie práce zůstane.${x.byty.length ? ' Svůj byt uvidí dál jako vlastník.' : ''}`)) return;
  await run(async () => {
    if (MODE === 'demo') Object.assign(x, { role: 'vlastnik', objekty: [], byty: vlastnik ? [] : x.byty });
    else { const { error } = await SB.rpc('uzivatel_odebrat', { p_id: id, p_i_byty: vlastnik }); if (error) throw error; LIDE = null; await loadTeam(); }
    LI_ED = null; LI_FILTR = 'tym'; renderAdmin();
  }, 'Přístup odebrán.');
}
async function liZrusitCekani(email) {
  if (!confirm(`Zrušit připravenou roli pro ${email}?`)) return;
  await run(async () => { const { error } = await SB.from('pripravene_role').delete().eq('email', email); if (error) throw error; LIDE = null; renderAdmin(); }, 'Zrušeno.');
}

/* =====================================================================
   NÁKLADY, KTERÉ SE OPAKUJÍ
   ===================================================================== */
const spPlati = (p, m) => p.od <= m && (!p.do || p.do >= m);
const dkMesic = x => String(x.mesicN || x.duzp || x.datum).slice(0, 7);          // měsíc, do kterého náklad patří
const bezDia = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const maDoklad = (obj, m, dod) => !!dod && DOKLADY.some(x => x.obj === obj && x.stav !== 'zamitnuto' && dkMesic(x) === m && bezDia(x.dodavatel).includes(bezDia(dod)));
/* pravidelná částka se počítá jen do chvíle, než za měsíc přijde skutečný doklad */
function pravidelneNaklady(obj, m) {
  const out = [], en = dkStred('energie');
  PRAVID.filter(p => p.obj === obj && spPlati(p, m)).forEach(p => {
    if (p.druh === 'splatka') { if (p.urok) out.push({ str: 'spolecne', typ: 'naklad', kat: 'Úroky', castka: p.urok / p.mesicu, src: 'pravidelne', pozn: p.nazev }); return; }
    if (maDoklad(obj, m, p.dodavatel)) return;
    const s = dkStred(p.str); out.push({ str: s.financni, typ: 'naklad', kat: s.nazev, castka: p.castka / p.mesicu, src: 'pravidelne', pozn: p.nazev });
  });
  MISTA.filter(p => p.obj === obj && p.zaloha && spPlati(p, m) && !maDoklad(obj, m, p.dodavatel)).forEach(p =>
    out.push({ str: en.financni, typ: 'naklad', kat: en.nazev === 'energie' ? 'Energie a voda' : en.nazev, castka: p.zaloha / p.mesicu / (p.druh === 'voda' ? 1.12 : 1.21), src: 'pravidelne', pozn: 'záloha ' + p.nazev }));
  return out;
}
const splatkyMesice = (obj, m) => PRAVID.filter(p => p.obj === obj && p.druh === 'splatka' && spPlati(p, m)).map(p => ({ nazev: p.nazev, castka: (p.castka - (p.urok || 0)) / p.mesicu, bezUroku: p.urok == null }));

/* =====================================================================
   FINANCE: zisk a ztráta · vývoj a import · pravidelné platby
   ===================================================================== */
const _finPrehled = financeView;
financeView = function () {
  if (ME.role !== 'spravce') return _finPrehled();
  const t = [['vysledovka', 'Zisk a ztráta'], ['vyvoj', 'Vývoj a import'], ['pravidelne', 'Pravidelné platby']];
  return `<div class="filters">${t.map(([k, n]) => `<button aria-pressed="${FIN_TAB === k}" class="chip ${FIN_TAB === k ? 'on' : ''}" onclick="FIN_TAB='${k}';PR_ED=null;renderAdmin()">${n}</button>`).join('')}</div>`
    + (FIN_TAB === 'vysledovka' ? vysledovkaView() : FIN_TAB === 'pravidelne' ? pravidelneView() : _finPrehled());
};

const VY_SKUPINY = [['primo', 'Přímé náklady', /kuchyň|^bar|suroviny|prádlo|úklid|provize|^akce|svatb|wellness|^ubytování/i], ['lide', 'Mzdy a odměny', /mzdy/i], ['vlastnici', 'Úplaty vlastníkům', /úplaty/i], ['rezie', 'Provoz a režie', /./]];
const vySkupina = kat => /vybavení/i.test(kat) ? 'rezie' : VY_SKUPINY.find(s => s[2].test(kat))[0];
function vysledovka(objs, m) {
  const casti = objs.map(o => ({ o, f: finMonth(o, m) })).filter(x => x.f.rows.length), rows = casti.flatMap(x => x.f.rows);
  const souhrn = xs => Object.values(xs.reduce((a, r) => { const x = a[r.kat] ||= { kat: r.kat, castka: 0, src: new Set() }; x.castka += r.castka; x.src.add(r.src); return a; }, {})).sort((a, b) => b.castka - a.castka);
  const soucet = xs => xs.reduce((a, r) => a + r.castka, 0), nakl = rows.filter(r => r.typ === 'naklad'), vynosy = souhrn(rows.filter(r => r.typ === 'vynos'));
  const skupiny = VY_SKUPINY.map(([k, n]) => { const r = souhrn(nakl.filter(x => vySkupina(x.kat) === k)); return { k, n, r, s: soucet(r) }; });
  const v = soucet(vynosy), n = soucet(nakl), spl = objs.flatMap(o => splatkyMesice(o, m));
  // co v číslech chybí – aby se neúplný výsledek netvářil jako hotový
  const chybi = [];
  casti.forEach(({ o, f }) => {
    const jm = objs.length > 1 ? (OBJECTS[o]?.name || o) + ': ' : '', vy = s => f.rows.some(r => r.typ === 'vynos' && r.str === s), na = re => f.rows.some(r => r.typ === 'naklad' && re.test(r.kat));
    if (!vy('ubytovani')) chybi.push(jm + 'tržby ubytování');
    if (!vy('restaurace') && na(/kuchyň|^bar|suroviny/i)) chybi.push(jm + 'tržby restaurace a baru (nákup surovin v nákladech je)');
    if (f.bezNakladu) chybi.push(jm + 'faktury a účtenky za tento měsíc');
    if (!na(/mzdy a dpp/i)) chybi.push(jm + (na(/mzdy/i) ? 'mzdy zaměstnanců (zatím jen fakturované odměny)' : 'mzdy'));
    if (OBJECTS[o]?.model === 'najem' && !na(/úplaty/i)) chybi.push(jm + 'smlouvy a úplaty vlastníkům bytů');
    const bez = MISTA.filter(p => p.obj === o && spPlati(p, m) && !p.zaloha && !maDoklad(o, m, p.dodavatel)); if (bez.length) chybi.push(jm + 'cena: ' + bez.map(p => p.nazev).join(', '));
  });
  if (spl.some(x => x.bezUroku)) chybi.push('úrok u splátek (' + spl.filter(x => x.bezUroku).map(x => x.nazev).join(', ') + ')');
  return { m, casti, vynosy, skupiny, v, n, z: v - n, spl, jistina: soucet(spl), chybi, kontrola: DOKLADY.filter(x => objs.includes(x.obj) && dkMesic(x) === m && x.stav !== 'zamitnuto' && x.upozorneni).length };
}
const vyObjs = () => CUR_OBJ === 'all' ? Object.keys(OBJECTS) : [CUR_OBJ];
const vyKc = n => (Math.round(n) < 0 ? '−' : '') + fmt(Math.abs(Math.round(n)));
const VY_ZDROJ = { report: 'z reportu', auto: 'podle smluv', rucne: 'zadáno ručně', import: 'import', ucetnictvi: 'z účetnictví', doklady: 'z dokladů', 'doklady-odhad': 'z dokladů, DPH zčásti odhadem', pravidelne: 'pravidelná platba' };
function vysledovkaView() {
  const mesice = monthsBack(13); VY_M ||= mesice[1];
  const x = vysledovka(vyObjs(), VY_M), dalsi = mesice[mesice.indexOf(VY_M) + 1], pp = dalsi ? vysledovka(vyObjs(), dalsi) : null, p = pp && pp.casti.length ? pp : null, skP = k => p ? p.skupiny.find(y => y.k === k) : { s: 0, r: [] };
  const pct = n => x.v ? (n / x.v * 100).toLocaleString('cs-CZ', { maximumFractionDigits: 1 }) + ' %' : '';
  const predtim = (sk, kat) => { if (!p) return ''; const r = (sk === 'v' ? p.vynosy : skP(sk).r).find(y => y.kat === kat); return r ? vyKc(r.castka) : '–'; };
  const R = sk => r => `<tr><td>${sk !== 'v' && [...r.src].some(s => s.startsWith('doklady')) ? `<button class="link-btn" onclick="vyDoklady('${q(r.kat)}')">${esc(r.kat)}</button>` : esc(r.kat)}<small>${[...r.src].map(s => VY_ZDROJ[s] || s).join(', ')}</small></td><td class="num">${vyKc(r.castka)}</td><td class="num vy-pct">${pct(r.castka)}</td><td class="num vy-pred">${predtim(sk, r.kat)}</td></tr>`;
  const S = (t, n, pn, tr = '') => `<tr class="vy-s ${tr}"><th scope="row">${t}</th><td class="num">${vyKc(n)}</td><td class="num vy-pct">${pct(n)}</td><td class="num vy-pred">${p ? vyKc(pn) : ''}</td></tr>`;
  const primo = x.skupiny[0], zle = x.z < 0, pz = p || { v: 0, n: 0, z: 0, jistina: 0 };
  return `<div class="section vy"><div class="bar vy-hl"><div class="field"><label for="vy-m">Měsíc</label><select id="vy-m" onchange="VY_M=this.value;renderAdmin()">${mesice.map(m => `<option value="${m}" ${m === VY_M ? 'selected' : ''}>${spMes(m)}</option>`).join('')}</select></div>
      <span style="flex:1"></span><button class="btn ghost small" onclick="vyCsv()">Export CSV</button><button class="btn ghost small" onclick="print()">Tisk</button></div>
    ${!x.casti.length ? `<div class="empty">Za ${spMes(VY_M)} nejsou žádná data.</div>` : `<p class="vy-ver">${CUR_OBJ === 'all' ? 'Všechny resorty' : esc(OBJECTS[CUR_OBJ].name)}, ${spMes(VY_M)}</p>
    <p class="vy-vysl ${zle ? 'zle' : 'dobre'}"><b class="display">${vyKc(x.z)}</b><span>${x.chybi.length ? (zle ? 'předběžná ztráta' : 'předběžný zisk') : zle ? 'ztráta' : 'zisk'}</span></p>
    ${x.chybi.length ? `<div class="banner warn vy-chybi"><div><b>Výsledek není konečný. Chybí:</b><ul>${x.chybi.map(c => `<li>${esc(c)}</li>`).join('')}</ul></div></div>` : ''}
    <div class="tscroll"><table class="t vy-t"><thead><tr><th>Bez DPH</th><th class="num">${spMes(VY_M)}</th><th class="num vy-pct">% výnosů</th><th class="num vy-pred">${p ? spMes(p.m) : ''}</th></tr></thead><tbody>
      ${x.vynosy.map(R('v')).join('')}${S('Výnosy celkem', x.v, pz.v)}
      ${primo.r.map(R('primo')).join('')}${S('Zbývá po přímých nákladech', x.v - primo.s, pz.v - skP('primo').s)}
      ${x.skupiny.slice(1).filter(s => s.r.length).map(s => s.r.map(R(s.k)).join('') + (s.r.length > 1 ? S(s.n + ' celkem', s.s, skP(s.k).s, 'vy-mezi') : '')).join('')}
      ${S('Náklady celkem', x.n, pz.n)}${S(zle ? 'Ztráta' : 'Zisk', x.z, pz.z, 'vy-konec')}</tbody>
      ${x.spl.length ? `<tbody class="vy-splatky">${x.spl.map(s => `<tr><td>Splátka: ${esc(s.nazev)}<small>jistina, výsledek nemění, ale odejde z účtu</small></td><td class="num">${vyKc(s.castka)}</td><td class="vy-pct"></td><td class="vy-pred"></td></tr>`).join('')}${S('Zůstane po splátkách', x.z - x.jistina, pz.z - pz.jistina)}</tbody>` : ''}</table></div>
    ${x.kontrola ? `<p class="note">Dokladů s upozorněním (možná duplicita, nejasný měsíc): ${x.kontrola}. <button class="link-btn" onclick="vyDoklady('',true)">Projít</button></p>` : ''}
    <p class="note">Náklad patří do měsíce podle plnění, ne podle zaplacení. Měsíc jde u dokladu změnit. Kde doklad nemá rozepsanou DPH, je základ odhad.</p>`}</div>`;
}
function vyDoklady(kat, upoz) { const s = STREDISKA.find(x => x.nazev === kat); jdi('doklady'); DK_MESIC = VY_M; DK_STRED = s ? s.kod : ''; DK_STAV = 'vse'; DK_UPOZ = !!upoz; DK_Q = ''; DK_PLATI = ''; renderAdmin(); }
function vyCsv() {
  const x = vysledovka(vyObjs(), VY_M), n = v => String(Math.round(v)), c = s => /[;"\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s, L = [['Skupina', 'Položka', 'Částka bez DPH (Kč)']];
  x.vynosy.forEach(r => L.push(['Výnosy', r.kat, n(r.castka)])); L.push(['Výnosy', 'Celkem', n(x.v)]);
  x.skupiny.forEach(s => { s.r.forEach(r => L.push([s.n, r.kat, n(r.castka)])); if (s.r.length) L.push([s.n, 'Celkem', n(s.s)]); });
  L.push(['Výsledek', x.z < 0 ? 'Ztráta' : 'Zisk', n(x.z)]); x.spl.forEach(s => L.push(['Splátky (jistina)', s.nazev, n(s.castka)])); x.chybi.forEach(t => L.push(['Chybí', t, '']));
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['﻿' + L.map(r => r.map(c).join(';')).join('\n')], { type: 'text/csv;charset=utf-8' })); a.download = `zisk-ztrata-${VY_M}.csv`; a.click();
}

/* ---------- pravidelné platby a splátky ---------- */
function prRadek(p, m) {
  const sp = p.druh === 'splatka', pod = [sp ? '' : dkStred(p.str).nazev, CUR_OBJ === 'all' ? OBJECTS[p.obj]?.name : '', 'od ' + spMes(p.od) + (p.do ? ' do ' + spMes(p.do) : '')].filter(Boolean).join(', ');
  return `<div class="sp-radek ${spPlati(p, m) ? '' : 'stare'}"><div><b>${esc(p.nazev)}</b><small>${esc(pod)}</small></div><div><span class="tabular">${dkKc(p.castka)} ${OBDOBI[p.mesicu]}</span><small>${sp ? (p.urok == null ? 'úrok není zadaný' : 'z toho úrok ' + dkKc(p.urok)) : p.dodavatel ? 'nahradí ji doklad od „' + esc(p.dodavatel) + '“' : ''}</small></div><button class="btn ghost small" onclick="PR_ED='${q(p.id)}';renderAdmin()">Upravit</button></div>`;
}
function pravidelneView() {
  const objs = vyObjs(), m = today().slice(0, 7);
  const cast = (t, druh, sub) => {
    const l = PRAVID.filter(p => objs.includes(p.obj) && p.druh === druh), s = l.filter(p => spPlati(p, m)).reduce((a, p) => a + p.castka / p.mesicu, 0);
    return `<div class="section"><h2>${t}</h2><p class="sub">${sub}</p>${l.map(p => PR_ED === p.id ? prForm(p) : prRadek(p, m)).join('') || (PR_ED === 'new-' + druh ? '' : '<div class="empty">Zatím nic.</div>')}${l.length ? `<p class="sp-soucet">Teď měsíčně <b class="tabular">${dkKc(s)}</b></p>` : ''}
      ${PR_ED === 'new-' + druh ? prForm({ druh, obj: spVychozi(), od: m, mesicu: 1 }) : `<button class="btn" onclick="PR_ED='new-${druh}';renderAdmin()">${druh === 'splatka' ? 'Přidat splátku' : 'Přidat náklad'}</button>`}</div>`;
  };
  return cast('Nájem a jiné stálé náklady', 'naklad', 'Zadáte jednou a započítají se každý měsíc. Když přijde doklad od stejného dodavatele, použije se doklad.')
    + cast('Splátky', 'splatka', 'Úvěry a leasingy. Do nákladů jde jen úrok, jistina se odečte až pod výsledkem.')
    + `<p class="note">Zálohy na elektřinu, plyn a vodu se zadávají u odběrných míst. <button class="link-btn" onclick="jdi('energie')">Energie a voda</button></p>`;
}
function prForm(p) {
  const sp = p.druh === 'splatka';
  return `<div class="sp-uprava"><div class="row2"><div class="field"><label for="pr-n">Název</label><input id="pr-n" value="${esc(p.nazev || '')}" placeholder="${sp ? 'např. Úvěr na rekonstrukci' : 'např. Nájem budovy'}"></div><div class="field"><label for="pr-o">Objekt</label>${spObj('pr-o', p.obj)}</div></div>
    <div class="row2"><div class="field"><label for="pr-c">${sp ? 'Splátka celkem (Kč)' : 'Částka bez DPH (Kč)'}</label><input id="pr-c" inputmode="decimal" value="${p.castka ?? ''}"></div><div class="field"><label for="pr-me">Jak často</label>${spObdobi('pr-me', p.mesicu)}</div></div>
    ${sp ? `<div class="field"><label for="pr-u">Z toho úrok (Kč)</label><input id="pr-u" inputmode="decimal" value="${p.urok ?? ''}" placeholder="podle splátkového kalendáře"></div>`
      : `<div class="row2"><div class="field"><label for="pr-s">Středisko</label><select id="pr-s">${STREDISKA.filter(s => s.aktivni !== false).map(s => `<option value="${s.kod}" ${s.kod === (p.str || 'najem') ? 'selected' : ''}>${esc(s.nazev)}</option>`).join('')}</select></div><div class="field"><label for="pr-d">Dodavatel na dokladu</label><input id="pr-d" value="${esc(p.dodavatel || '')}" placeholder="aby se nepočítal dvakrát"></div></div>`}
    <div class="row2"><div class="field"><label for="pr-od">Od měsíce</label><input id="pr-od" type="month" value="${p.od || ''}"></div><div class="field"><label for="pr-do">Do měsíce (prázdné = pořád)</label><input id="pr-do" type="month" value="${p.do || ''}"></div></div>
    ${p.id ? '<p class="note">Když se částka změní, ukončete tuto platbu posledním měsícem a přidejte novou. Starší měsíce tak zůstanou správně.</p>' : ''}
    <div class="sp-akce"><button class="btn" onclick="prUlozit(${p.id ? `'${q(p.id)}'` : 'null'},'${p.druh}')">Uložit</button><button class="btn ghost" onclick="PR_ED=null;renderAdmin()">Zrušit</button>${p.id ? `<button class="btn danger" onclick="spSmazat('pravidelne_polozky','${q(p.id)}')">Smazat</button>` : ''}</div></div>`;
}
async function prUlozit(id, druh) {
  const sp = druh === 'splatka', c = spCislo($('pr-c').value), u = sp ? spCislo($('pr-u').value) : null, od = $('pr-od').value, doo = $('pr-do').value, nazev = $('pr-n').value.trim();
  if (!nazev || !(c > 0) || !od) return toast('Vyplňte název, částku a od kdy platí.');
  if (u != null && (u < 0 || u > c)) return toast('Úrok nemůže být vyšší než splátka.');
  if (doo && doo < od) return toast('Konec je dřív než začátek.');
  await spUlozit('pravidelne_polozky', id, { objekt_id: $('pr-o').value, druh, nazev, stredisko: sp ? null : $('pr-s').value, castka: c, urok: u, mesicu: +$('pr-me').value, od: od + '-01', do_mesice: doo ? doo + '-01' : null, dodavatel: sp ? null : $('pr-d').value.trim() || null });
}
const SP_TAB = { pravidelne_polozky: [() => PRAVID, v => { PRAVID = v; }, prMap], odberna_mista: [() => MISTA, v => { MISTA = v; }, miMap] };
async function spUlozit(tab, id, row) {
  await run(async () => {
    const [g, s, map] = SP_TAB[tab];
    if (MODE === 'demo') { const x = map({ ...row, id: id || uid() }); s(id ? g().map(y => y.id === id ? x : y) : g().concat(x)); }
    else { const { error } = await (id ? SB.from(tab).update(row).eq('id', id) : SB.from(tab).insert(row)); if (error) throw error; }
    PR_ED = null; MI_ED = null; await refresh();
  }, 'Uloženo.');
}
async function spSmazat(tab, id) {
  if (!confirm(tab === 'odberna_mista' ? 'Smazat odběrné místo i s odečty?' : 'Smazat platbu? Zmizí i ze starších měsíců.')) return;
  await run(async () => { const [g, s] = SP_TAB[tab]; if (MODE === 'demo') s(g().filter(x => x.id !== id)); else { const { error } = await SB.from(tab).delete().eq('id', id); if (error) throw error; } PR_ED = null; MI_ED = null; await refresh(); }, 'Smazáno.');
}

/* =====================================================================
   ENERGIE A VODA
   ===================================================================== */
const enCis = n => n.toLocaleString('cs-CZ', { maximumFractionDigits: 2 });
function miKarta(p) {
  if (MI_ED === p.id) return miForm(p);
  const od = ODECTY.filter(o => o.misto === p.id).sort((a, b) => b.datum.localeCompare(a.datum)), [druh, j] = DRUH_MISTA[p.druh], chybi = '<span class="note">chybí</span>';
  const radky = od.slice(0, 12).map((o, i) => { const pr = od[i + 1], s = pr ? o.stav - pr.stav : null, dni = pr ? Math.round((new Date(o.datum) - new Date(pr.datum)) / 864e5) : 0;
    return `<tr><td>${d(o.datum)}</td><td class="num tabular">${enCis(o.stav)}</td><td class="num tabular">${s == null ? '–' : s < 0 ? pill('warn', 'nižší než minule') : `${enCis(s)} <span class="note">za ${dni} dní</span>`}</td></tr>`; }).join('');
  return `<div class="section karta"><div class="sp-hl"><div><h2>${esc(p.nazev)}</h2><p class="sub">${esc([druh, p.dodavatel, CUR_OBJ === 'all' ? OBJECTS[p.obj]?.name : '', p.do ? 'do ' + spMes(p.do) : ''].filter(Boolean).join(', '))}</p></div>${ME.role === 'spravce' ? `<button class="btn ghost small" onclick="MI_ED='${q(p.id)}';renderAdmin()">Upravit</button>` : ''}</div>
    <dl class="bytudaje sp-udaje"><div><dt>Číslo měřidla</dt><dd>${esc(p.cislo) || chybi}</dd></div>${p.druh === 'voda' && !p.ean ? '' : `<div><dt>${p.druh === 'plyn' ? 'EIC' : p.druh === 'elektrina' ? 'EAN' : 'Odběrné místo'}</dt><dd style="overflow-wrap:anywhere">${esc(p.ean) || chybi}</dd></div>`}<div><dt>Záloha s DPH</dt><dd>${p.zaloha ? dkKc(p.zaloha) + ' ' + OBDOBI[p.mesicu] : chybi}</dd></div></dl>
    ${p.pozn ? `<p class="note">${esc(p.pozn)}</p>` : ''}
    ${radky ? `<div class="tscroll"><table class="t"><thead><tr><th>Odečet</th><th class="num">Stav (${j})</th><th class="num">Spotřeba</th></tr></thead><tbody>${radky}</tbody></table></div>` : ''}
    <div class="sp-odecet"><input type="date" id="od-d-${esc(p.id)}" aria-label="Datum odečtu" value="${today()}" max="${today()}"><input id="od-s-${esc(p.id)}" inputmode="decimal" aria-label="Stav měřidla v ${j}" placeholder="Stav (${j})"><button class="btn small" onclick="odPridat('${q(p.id)}')">Zapsat odečet</button></div></div>`;
}
function energieView() {
  const objs = myObjs(), xs = MISTA.filter(p => objs.includes(p.obj));
  return (ME.role !== 'spravce' ? '' : MI_ED === 'new' ? miForm({ obj: spVychozi(), druh: 'elektrina', od: today().slice(0, 7), mesicu: 1 }) : `<p style="margin:0 0 18px"><button class="btn" onclick="MI_ED='new';renderAdmin()">Přidat odběrné místo</button></p>`)
    + (xs.map(miKarta).join('') || '<div class="section"><div class="empty">Zatím tu není žádné odběrné místo.</div></div>');
}
function miForm(p) {
  return `<div class="section"><h2>${p.id ? 'Upravit odběrné místo' : 'Nové odběrné místo'}</h2>
    <div class="row2"><div class="field"><label for="mi-n">Název</label><input id="mi-n" value="${esc(p.nazev || '')}" placeholder="např. Elektřina – hlavní budova"></div><div class="field"><label for="mi-o">Objekt</label>${spObj('mi-o', p.obj)}</div></div>
    <div class="row2"><div class="field"><label for="mi-d">Druh</label><select id="mi-d">${Object.entries(DRUH_MISTA).map(([k, t]) => `<option value="${k}" ${k === p.druh ? 'selected' : ''}>${t[0]}</option>`).join('')}</select></div><div class="field"><label for="mi-do">Dodavatel</label><input id="mi-do" value="${esc(p.dodavatel || '')}" placeholder="TEDOM, ŠPVS…"></div></div>
    <div class="row2"><div class="field"><label for="mi-c">Číslo elektroměru / vodoměru</label><input id="mi-c" value="${esc(p.cislo || '')}"></div><div class="field"><label for="mi-e">EAN nebo EIC z faktury</label><input id="mi-e" value="${esc(p.ean || '')}"></div></div>
    <div class="row2"><div class="field"><label for="mi-z">Záloha s DPH (Kč)</label><input id="mi-z" inputmode="decimal" value="${p.zaloha ?? ''}"></div><div class="field"><label for="mi-me">Jak často se platí</label>${spObdobi('mi-me', p.mesicu)}</div></div>
    <div class="row2"><div class="field"><label for="mi-od">Od měsíce</label><input id="mi-od" type="month" value="${p.od || ''}"></div><div class="field"><label for="mi-k">Do měsíce (prázdné = pořád)</label><input id="mi-k" type="month" value="${p.do || ''}"></div></div>
    <div class="field"><label for="mi-p">Poznámka</label><input id="mi-p" value="${esc(p.pozn || '')}"></div>
    <div class="sp-akce"><button class="btn" onclick="miUlozit(${p.id ? `'${q(p.id)}'` : 'null'})">Uložit</button><button class="btn ghost" onclick="MI_ED=null;renderAdmin()">Zrušit</button>${p.id ? `<button class="btn danger" onclick="spSmazat('odberna_mista','${q(p.id)}')">Smazat</button>` : ''}</div></div>`;
}
async function miUlozit(id) {
  const v = k => $('mi-' + k).value.trim(), z = spCislo(v('z')), druh = v('d'), ean = v('e').replace(/\s/g, '');
  if (!v('n') || !v('od')) return toast('Vyplňte název a od kdy platí.');
  if (v('z') && !(z > 0)) return toast('Záloha musí být kladné číslo.');
  if (druh === 'elektrina' && ean && !/^\d{18}$/.test(ean)) return toast('EAN odběrného místa má 18 číslic.');
  if (v('k') && v('k') < v('od')) return toast('Konec je dřív než začátek.');
  await spUlozit('odberna_mista', id, { objekt_id: v('o'), druh, nazev: v('n'), dodavatel: v('do') || null, cislo: v('c') || null, ean: ean || null, zaloha: z, mesicu: +v('me'), od: v('od') + '-01', do_mesice: v('k') ? v('k') + '-01' : null, poznamka: v('p') || null });
}
async function odPridat(id) {
  const datum = $('od-d-' + id).value, stav = spCislo($('od-s-' + id).value); if (!datum || stav == null || stav < 0) return toast('Vyplňte datum a stav měřidla.');
  const min = ODECTY.filter(o => o.misto === id && o.datum < datum).sort((a, b) => b.datum.localeCompare(a.datum))[0];
  if (min && stav < min.stav && !confirm('Stav je nižší než minulý odečet. Je měřidlo vyměněné? Zapsat i tak?')) return;
  await run(async () => {
    if (MODE === 'demo') ODECTY = ODECTY.filter(o => !(o.misto === id && o.datum === datum)).concat({ id: uid(), misto: id, datum, stav });
    else { const { error } = await SB.from('odecty').upsert({ misto_id: id, datum, stav }, { onConflict: 'misto_id,datum' }); if (error) throw error; }
    await refresh();
  }, 'Odečet zapsán.');
}

/* ---------- ukázka ---------- */
const _spDemo = demoModules;
demoModules = function () {
  _spDemo();
  STREDISKA.push({ kod: 'energie', nazev: 'Energie a voda', financni: 'spolecne', poradi: 20, bez_dph: false, dph_odhad: 21, aktivni: true });
  const od = monthsBack(8)[7];
  LIDE = null;
  PRAVID = [{ id: 'pr1', obj: 'rapotin', druh: 'naklad', nazev: 'Nájem budovy', str: 'najem', castka: 45000, urok: null, mesicu: 1, od, do: '', dodavatel: '', pozn: '' }, { id: 'pr2', obj: 'rapotin', druh: 'splatka', nazev: 'Úvěr na vybavení', str: null, castka: 18500, urok: 4200, mesicu: 1, od, do: '', dodavatel: '', pozn: '' }];
  MISTA = [{ id: 'mi1', obj: 'rapotin', druh: 'elektrina', nazev: 'Elektřina – hlavní budova', cislo: '1234567', ean: '859182400000000000', dodavatel: 'Dodavatel energie', zaloha: 24000, mesicu: 1, od, do: '', pozn: '' }, { id: 'mi2', obj: 'rapotin', druh: 'voda', nazev: 'Voda – hlavní budova', cislo: 'V-4821', ean: '', dodavatel: 'Vodárna', zaloha: 9600, mesicu: 3, od, do: '', pozn: '' }];
  ODECTY = [[-62, 48210], [-31, 52890], [-1, 57940]].map(([n, stav], i) => ({ id: 'od' + i, misto: 'mi1', datum: plusDays(n), stav }));
};
