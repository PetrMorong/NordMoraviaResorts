/* =====================================================================
   Portál NMR – Doklady a náklady (náhrada Platební tabulky)
   Přehled s filtry (měsíc, objekt, středisko, stav), nahrání dokladu / účtenky z mobilu,
   kontrola → schválení → zaplaceno, upozornění (duplicity), export CSV. Navazuje na app/moduly/provoz/ukoly.js.
   ===================================================================== */
let DOKLADY = [], DOK_PRIL = [], DOK_HIST = [], STREDISKA = [], FIRMY = [];
let DK_MESIC = '', DK_STRED = '', DK_STAV = 'vse', DK_PLATI = '', DK_Q = '', DK_UPOZ = false, DK_OPEN = null, DK_LIMIT = 200, DK_SEL = new Set();

const DK_STAVY = { ke_kontrole: ['warn', 'Ke kontrole'], zkontrolovano: ['info', 'Ke schválení'], schvaleno: ['mut', 'Schváleno – k úhradě'], zaplaceno: ['ok', 'Zaplaceno'], odeslano: ['ok', 'Ve Flexi'], zamitnuto: ['bad', 'Zamítnuto'] };
const DK_PLATIL = { firma: 'Firma (převodem)', karta: 'Firemní karta', hotove: 'Hotově z pokladny', personal: 'Personál (náhrada)' };
const DK_VSE = () => ['spravce', 'asistentka', 'ucetni'].includes(ME.role);
const DK_UCETNI = () => ME.role === 'ucetni';
const dkStred = k => STREDISKA.find(s => s.kod === k) || { kod: k, nazev: k, financni: 'spolecne', bez_dph: false };
const dkKc = n => (Math.round((n || 0) * 100) / 100).toLocaleString('cs-CZ', { minimumFractionDigits: 0, maximumFractionDigits: 2 }) + ' Kč';
const dkPoSplatnosti = x => ['ke_kontrole', 'zkontrolovano', 'schvaleno'].includes(x.stav) && x.platil === 'firma' && x.splatnost && x.splatnost < today();

ROLE_LABEL.asistentka = 'Asistentka (doklady)'; ROLE_LABEL.ucetni = 'Účetní (jen čtení)';

/* ---------- záložky ---------- */
const _dkTabs = adminTabs;
adminTabs = function () {
  const r = ME.role;
  if (r === 'ucetni') return [['doklady', 'Doklady']];
  if (r === 'asistentka') return [['dnes', 'Dnes'], ['doklady', 'Doklady'], ['ukoly', 'Úkoly'], ['prirucka', 'Příručka']];
  const t = _dkTabs();
  if (['provozni', 'spravce'].includes(r)) { const i = t.findIndex(x => x[0] === 'vyplaty'); t.splice(i, 0, ['doklady', 'Doklady']); }
  else { const i = t.findIndex(x => x[0] === 'prirucka'); t.splice(i < 0 ? t.length : i, 0, ['doklady', 'Účtenky']); }
  return t;
};
const _dkDefault = defaultTab;
defaultTab = function () { return ME.role === 'ucetni' ? 'doklady' : _dkDefault(); };
const _dkCount = tabCount;
tabCount = function (k, open) {
  if (k !== 'doklady') return _dkCount(k, open);
  const r = ME.role, n = DOKLADY.filter(x => (r === 'asistentka' && x.stav === 'ke_kontrole') || (r === 'spravce' && x.stav === 'zkontrolovano') || (r === 'provozni' && x.stav === 'ke_kontrole' && x.vlozil !== ME.id)).length;
  return n ? `<span class="cnt">${n}</span>` : '';
};
const _dkRizeni = rizeniTab;
rizeniTab = function (tab, units) { return tab === 'doklady' ? dokladyView() : _dkRizeni(tab, units); };
RIZENI_TABS.push('doklady');
const _dkSetTab = setAdminTab;
setAdminTab = function (t) { DK_OPEN = null; DK_SEL = new Set(); _dkSetTab(t); };

/* ---------- načtení ---------- */
const dkMap = d => ({ id: d.id, firma: d.firma_id, obj: d.objekt_id, stredisko: d.stredisko, jednotka: d.jednotka_id, apartman: d.apartman || '', datum: d.datum, duzp: d.duzp, mesicN: d.mesic_nakladu ? d.mesic_nakladu.slice(0, 7) : '', splatnost: d.datum_splatnosti,
  dodavatel: d.dodavatel, ico: d.dodavatel_ico || '', cislo: d.cislo_dokladu || '', zaklad: d.zaklad, dph: d.dph, celkem: Number(d.celkem), sazba: d.sazba_dph, platil: d.platil, platilJmeno: d.platil_jmeno || '',
  nahrada: d.nahrada_vyplacena, ucet: d.cislo_uctu || '', banka: d.kod_banky || '', vs: d.vs || '', ss: d.ss || '', stav: d.stav, zaplaceno: d.zaplaceno_dne, naskenovano: d.naskenovano, pdf: d.pdf_odkaz || '',
  poznamka: d.poznamka || '', upozorneni: d.upozorneni || '', zdroj: d.zdroj, list: d.zdroj_list || '', flexi: d.flexi_id, vlozil: d.vlozil, zkontroloval: d.zkontroloval, schvalil: d.schvalil, vytvoreno: d.vytvoreno });
async function loadDoklady() {
  if (MODE !== 'live' || !ME || ME.role === 'vlastnik') return;
  try {
    const od = `${new Date().getFullYear() - 1}-01-01`, out = [];
    for (let from = 0; ; from += 1000) {
      const { data, error } = await SB.from('doklady').select('*').gte('datum', od).order('datum', { ascending: false }).order('vytvoreno', { ascending: false }).range(from, from + 999);
      if (error) throw error; out.push(...data); if (data.length < 1000) break;
    }
    const [st, fi, pr, hi] = await Promise.all([fetchAll('strediska', '*', [['poradi']]), fetchAll('firmy', '*', [['nazev']]), fetchAll('doklady_prilohy', '*', [['vytvoreno']]),
      (async () => { const { data } = await SB.from('doklady_historie').select('*').order('kdy', { ascending: false }).limit(2000); return data || []; })()]);
    DOKLADY = out.map(dkMap); STREDISKA = st; FIRMY = fi;
    DOK_PRIL = pr.map(p => ({ id: p.id, doklad: p.doklad_id, cesta: p.cesta, nazev: p.nazev })); DOK_HIST = hi.map(h => ({ doklad: h.doklad_id, kdo: h.kdo_jmeno, co: h.co, kdy: h.kdy }));
  } catch (e) { console.warn('doklady', e); }
}
const _dkLoad = loadModules;
loadModules = async function () { await _dkLoad(); await loadDoklady(); };

/* ---------- uložení ---------- */
const DK_SLOUPCE = { firma: 'firma_id', obj: 'objekt_id', stredisko: 'stredisko', jednotka: 'jednotka_id', apartman: 'apartman', datum: 'datum', duzp: 'duzp', mesicN: 'mesic_nakladu', splatnost: 'datum_splatnosti', dodavatel: 'dodavatel', ico: 'dodavatel_ico',
  cislo: 'cislo_dokladu', zaklad: 'zaklad', dph: 'dph', celkem: 'celkem', sazba: 'sazba_dph', platil: 'platil', platilJmeno: 'platil_jmeno', nahrada: 'nahrada_vyplacena', ucet: 'cislo_uctu', banka: 'kod_banky', vs: 'vs', ss: 'ss',
  stav: 'stav', zaplaceno: 'zaplaceno_dne', naskenovano: 'naskenovano', pdf: 'pdf_odkaz', poznamka: 'poznamka', upozorneni: 'upozorneni' };
const dkRow = p => { const r = {}; Object.entries(p).forEach(([k, v]) => { if (DK_SLOUPCE[k]) r[DK_SLOUPCE[k]] = v === '' ? null : k === 'mesicN' && v ? v + '-01' : v; }); return r; };
async function dkUlozit(ids, patch, msg) {
  ids = [].concat(ids);
  return run(async () => {
    if (MODE === 'demo') {
      ids.forEach(id => { const x = DOKLADY.find(d => d.id === id); if (!x) return;
        if (patch.stav === 'zkontrolovano' && !['spravce', 'asistentka'].includes(ME.role)) throw new Error('Kontrolu potvrzuje asistentka nebo správce.');
        if (['schvaleno', 'zamitnuto'].includes(patch.stav) && ME.role !== 'spravce') throw new Error('Schvaluje jen správce.');
        if (patch.stav && patch.stav !== x.stav) DOK_HIST.unshift({ doklad: id, kdo: ME.jmeno || ME.role, co: 'Stav: ' + patch.stav, kdy: new Date().toISOString() });
        if (patch.stav === 'zaplaceno' && !x.zaplaceno) x.zaplaceno = today();
        Object.assign(x, patch); });
    } else {
      const { error } = await SB.from('doklady').update(dkRow(patch)).in('id', ids); if (error) throw error;
    }
    DK_SEL = new Set(); await refresh();
  }, msg);
}
async function dkZalozit(p, files) {
  return run(async () => {
    let id;
    if (MODE === 'demo') {
      id = uid(); const dup = p.vs && DOKLADY.find(d => d.vs === p.vs && d.celkem === p.celkem && d.dodavatel.toLowerCase().trim() === p.dodavatel.toLowerCase().trim());
      DOKLADY.unshift(Object.assign({ id, stav: ME.role === 'spravce' ? (p.stav || 'ke_kontrole') : 'ke_kontrole', zdroj: 'portal', vlozil: ME.id, vytvoreno: new Date().toISOString(), upozorneni: dup ? 'Možná duplicita: stejný VS, částka i dodavatel už v dokladech je.' : '' }, p));
      for (const f of files || []) DOK_PRIL.push({ id: uid(), doklad: id, cesta: URL.createObjectURL(f), nazev: f.name });
    } else {
      const { data, error } = await SB.from('doklady').insert(Object.assign(dkRow(p), { vlozil: ME.id, zdroj: 'portal' })).select('id').single(); if (error) throw error; id = data.id;
      for (const f of files || []) {
        const blob = /^image\//.test(f.type) ? await shrink(f) : f;
        const cesta = `d/${id}/${Date.now()}-${f.name.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w.-]+/g, '_').slice(-80)}`;
        const up = await SB.storage.from('vybaveni').upload(cesta, blob, { contentType: blob.type || f.type }); if (up.error) throw up.error;
        const r = await SB.from('doklady_prilohy').insert({ doklad_id: id, cesta, nazev: f.name }); if (r.error) throw r.error;
      }
    }
    await refresh(); return id;
  }, 'Doklad uložen.');
}

/* =====================================================================
   PŘEHLED
   ===================================================================== */
function dkFiltrovane(bezMesice) {
  const qq = DK_Q.toLowerCase().trim();
  return DOKLADY.filter(x => {
    if (CUR_OBJ !== 'all' && x.obj !== CUR_OBJ) return false;
    if (!DK_VSE() && !VEDENI() && x.vlozil !== ME.id) return false;
    if (!bezMesice && DK_MESIC && dkMesic(x) !== DK_MESIC) return false;
    if (DK_STRED && x.stredisko !== DK_STRED) return false;
    if (DK_STAV === 'otevrene' && !['ke_kontrole', 'zkontrolovano', 'schvaleno'].includes(x.stav)) return false;
    if (DK_STAV === 'nezaplaceno' && !(['ke_kontrole', 'zkontrolovano', 'schvaleno'].includes(x.stav) && x.platil === 'firma')) return false;
    if (!['vse', 'otevrene', 'nezaplaceno'].includes(DK_STAV) && x.stav !== DK_STAV) return false;
    if (DK_PLATI && x.platil !== DK_PLATI) return false;
    if (DK_UPOZ && !x.upozorneni) return false;
    if (qq && !(x.dodavatel + ' ' + x.poznamka + ' ' + x.vs + ' ' + x.cislo + ' ' + x.apartman + ' ' + x.platilJmeno).toLowerCase().includes(qq)) return false;
    return true;
  });
}
function dokladyView() {
  if (DK_OPEN) { const x = DK_OPEN === 'new' ? null : DOKLADY.find(d => d.id === DK_OPEN); if (x || DK_OPEN === 'new') return dkForm(x); }
  const mesice = [...new Set(DOKLADY.map(dkMesic))].sort().reverse();
  const list = dkFiltrovane().sort((a, b) => String(b.datum).localeCompare(String(a.datum)) || String(b.vytvoreno).localeCompare(String(a.vytvoreno)));
  const sum = list.reduce((a, x) => a + x.celkem, 0), nezapl = list.filter(x => ['ke_kontrole', 'zkontrolovano', 'schvaleno'].includes(x.stav) && x.platil === 'firma');
  const poSpl = list.filter(dkPoSplatnosti), upoz = DOKLADY.filter(x => x.upozorneni && (CUR_OBJ === 'all' || x.obj === CUR_OBJ)).length;
  const poStred = Object.entries(list.reduce((a, x) => { a[x.stredisko] = (a[x.stredisko] || 0) + x.celkem; return a; }, {})).sort((a, b) => b[1] - a[1]), maxS = Math.max(1, ...poStred.map(x => Math.abs(x[1])));
  const naRade = { asistentka: DOKLADY.filter(x => x.stav === 'ke_kontrole').length, spravce: DOKLADY.filter(x => x.stav === 'zkontrolovano').length }[ME.role] || 0;
  const hromadne = DK_SEL.size && !DK_UCETNI() ? `<div class="banner"><span>Vybráno ${DK_SEL.size} · ${dkKc([...DK_SEL].reduce((a, id) => a + (DOKLADY.find(x => x.id === id) || {}).celkem || 0, 0))}</span><span>
    ${['spravce', 'asistentka'].includes(ME.role) ? `<button class="btn ghost small" onclick="dkUlozit([...DK_SEL],{stav:'zkontrolovano'},'Zkontrolováno.')">Zkontrolováno</button>` : ''}
    ${ME.role === 'spravce' ? `<button class="btn small" onclick="dkUlozit([...DK_SEL],{stav:'schvaleno'},'Schváleno.')">Schválit</button>` : ''}
    ${['spravce', 'asistentka'].includes(ME.role) ? `<button class="btn ok small" onclick="dkUlozit([...DK_SEL],{stav:'zaplaceno'},'Označeno jako zaplacené.')">Zaplaceno</button>` : ''}
    <button class="link-btn" onclick="DK_SEL=new Set();renderAdmin()">zrušit výběr</button></span></div>` : '';
  const vlastni = !DK_VSE() && !VEDENI();
  return `<div class="section"><div class="bar" style="justify-content:space-between"><h2 style="margin:0">${vlastni ? 'Moje účtenky a doklady' : 'Doklady a náklady'}</h2>
      <div style="display:flex;gap:8px;flex-wrap:wrap">${DK_UCETNI() ? '' : `<button class="btn small" onclick="DK_OPEN='new';renderAdmin()">+ Nahrát doklad</button>`}
      <button class="btn ghost small" onclick="dkExport()">Export CSV</button></div></div>
    ${vlastni ? '<p class="sub">Vyfoťte účtenku nebo nahrajte fakturu, vyplňte středisko a kdo platil. Kontrolu a proplacení řeší kancelář.</p>' : ''}
    ${naRade ? `<div class="banner warn"><span>${ME.role === 'spravce' ? 'Ke schválení' : 'Ke kontrole'}: <b>${naRade}</b></span><button class="btn small" onclick="DK_STAV='${ME.role === 'spravce' ? 'zkontrolovano' : 'ke_kontrole'}';DK_MESIC='';renderAdmin()">Zobrazit</button></div>` : ''}
    ${upoz && !vlastni ? `<div class="banner"><span>Upozornění (možné duplicity, chybějící údaje z importu): <b>${upoz}</b></span><button class="btn ghost small" onclick="DK_UPOZ=true;DK_MESIC='';DK_STAV='vse';renderAdmin()">Zobrazit</button></div>` : ''}
    <div class="bar">
      <div class="field" style="margin:0"><select onchange="DK_MESIC=this.value;DK_LIMIT=200;renderAdmin()"><option value="">Všechny měsíce</option>${mesice.map(m => `<option value="${m}" ${DK_MESIC === m ? 'selected' : ''}>${m.slice(5)}/${m.slice(0, 4)}</option>`).join('')}</select></div>
      <div class="field" style="margin:0"><select onchange="DK_STRED=this.value;renderAdmin()"><option value="">Všechna střediska</option>${STREDISKA.filter(s => s.aktivni !== false).map(s => `<option value="${s.kod}" ${DK_STRED === s.kod ? 'selected' : ''}>${esc(s.nazev)}</option>`).join('')}</select></div>
      <div class="field" style="margin:0"><select onchange="DK_PLATI=this.value;renderAdmin()"><option value="">Kdokoli platil</option>${Object.entries(DK_PLATIL).map(([k, v]) => `<option value="${k}" ${DK_PLATI === k ? 'selected' : ''}>${v}</option>`).join('')}</select></div>
      <div class="field" style="flex:1;min-width:160px;margin:0"><input placeholder="Dodavatel, VS, poznámka…" value="${esc(DK_Q)}" oninput="DK_Q=this.value;clearTimeout(window._dkq);window._dkq=setTimeout(renderAdmin,250)"></div></div>
    <div class="filters">${[['vse', 'Vše'], ['ke_kontrole', 'Ke kontrole'], ['zkontrolovano', 'Ke schválení'], ['nezaplaceno', 'K úhradě'], ['zaplaceno', 'Zaplaceno'], ['odeslano', 'Ve Flexi'], ['zamitnuto', 'Zamítnuto']]
      .map(([k, t]) => `<button class="chip ${DK_STAV === k ? 'on' : ''}" onclick="DK_STAV='${k}';renderAdmin()">${t}</button>`).join('')}
      ${DK_UPOZ ? `<button class="chip on" onclick="DK_UPOZ=false;renderAdmin()">⚠ jen s upozorněním ✕</button>` : ''}</div>
    <div class="tiles"><div class="tile"><div class="k">Dokladů</div><div class="v tabular">${list.length}</div></div>
      <div class="tile"><div class="k">Celkem</div><div class="v tabular">${fmt(sum)}</div></div>
      <div class="tile"><div class="k">K úhradě</div><div class="v tabular">${fmt(nezapl.reduce((a, x) => a + x.celkem, 0))}</div></div>
      <div class="tile"><div class="k">Po splatnosti</div><div class="v tabular" style="${poSpl.length ? 'color:var(--critical)' : ''}">${poSpl.length}</div></div></div>
    ${hromadne}
    <div class="tscroll"><table class="t dkt"><thead><tr>${DK_UCETNI() ? '' : `<th><input type="checkbox" onchange="dkVybratVse(this.checked)"></th>`}<th>Datum</th><th>Dodavatel</th><th>Středisko</th><th class="num">Celkem</th><th>Splatnost</th><th>Stav</th></tr></thead><tbody>
    ${list.slice(0, DK_LIMIT).map(x => `<tr class="${x.upozorneni ? 'upoz' : ''}" onclick="if(event.target.type!=='checkbox'){DK_OPEN='${q(x.id)}';renderAdmin();scrollTo(0,0)}" style="cursor:pointer">
      ${DK_UCETNI() ? '' : `<td><input type="checkbox" ${DK_SEL.has(x.id) ? 'checked' : ''} onchange="dkVyber('${q(x.id)}',this.checked)"></td>`}
      <td>${d(x.datum)}</td><td><b>${esc(x.dodavatel)}</b>${x.upozorneni ? ' ⚠' : ''}${DOK_PRIL.some(p => p.doklad === x.id) || x.pdf ? ' 📎' : ''}
        <div class="sm">${[x.apartman, x.platil !== 'firma' ? DK_PLATIL[x.platil] + (x.platilJmeno ? ' – ' + x.platilJmeno : '') : '', CUR_OBJ === 'all' ? OBJECTS[x.obj]?.name : '', x.poznamka].filter(Boolean).map(esc).join(' · ')}</div></td>
      <td>${esc(dkStred(x.stredisko).nazev)}</td><td class="num tabular" style="${x.celkem < 0 ? 'color:var(--good)' : ''}">${dkKc(x.celkem)}</td>
      <td class="${dkPoSplatnosti(x) ? 'bad' : ''}">${x.splatnost ? d(x.splatnost) : ''}</td><td>${pill(...(DK_STAVY[x.stav] || ['mut', x.stav]))}</td></tr>`).join('') || `<tr><td colspan="7"><div class="empty">Žádné doklady.</div></td></tr>`}
    </tbody></table></div>
    ${list.length > DK_LIMIT ? `<button class="btn ghost small" onclick="DK_LIMIT+=300;renderAdmin()">Zobrazit další (${list.length - DK_LIMIT})</button>` : ''}</div>
    ${poStred.length > 1 ? `<div class="section"><h2>Podle středisek${DK_MESIC ? ' – ' + DK_MESIC.slice(5) + '/' + DK_MESIC.slice(0, 4) : ''}</h2>
      ${poStred.map(([k, v]) => `<div class="stbar" onclick="DK_STRED='${k}';renderAdmin()"><span>${esc(dkStred(k).nazev)}</span><div><i style="width:${Math.abs(v) / maxS * 100}%"></i></div><b class="tabular">${fmt(v)}</b></div>`).join('')}</div>` : ''}`;
}
function dkVyber(id, on) { on ? DK_SEL.add(id) : DK_SEL.delete(id); renderAdmin(); }
function dkVybratVse(on) { DK_SEL = new Set(on ? dkFiltrovane().slice(0, DK_LIMIT).filter(x => !['odeslano'].includes(x.stav)).map(x => x.id) : []); renderAdmin(); }
function dkExport() {
  const list = dkFiltrovane(), h = ['Datum', 'DUZP', 'Splatnost', 'Dodavatel', 'IČO', 'Číslo dokladu', 'Firma', 'Objekt', 'Středisko', 'Apartmán', 'Základ', 'DPH', 'Celkem', 'Sazba', 'Platil', 'Kdo', 'Účet', 'Banka', 'VS', 'Stav', 'Zaplaceno', 'Poznámka', 'Upozornění'];
  const c = v => { const s = v == null ? '' : String(v); return /[;"\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  const num = v => v == null || v === '' ? '' : String(v).replace('.', ',');
  const rows = list.map(x => [x.datum, x.duzp, x.splatnost, x.dodavatel, x.ico, x.cislo, (FIRMY.find(f => f.id === x.firma) || {}).nazev || x.firma, OBJECTS[x.obj]?.name || x.obj, dkStred(x.stredisko).nazev, x.apartman,
    num(x.zaklad), num(x.dph), num(x.celkem), x.sazba, DK_PLATIL[x.platil], x.platilJmeno, x.ucet, x.banka, x.vs, (DK_STAVY[x.stav] || [])[1], x.zaplaceno, x.poznamka, x.upozorneni].map(c).join(';'));
  const blob = new Blob(['﻿' + [h.join(';'), ...rows].join('\n')], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `doklady-${DK_MESIC || 'vse'}.csv`; a.click();
}

/* =====================================================================
   DETAIL / FORMULÁŘ
   ===================================================================== */
function dkForm(x) {
  const nove = !x, r = ME.role;
  const v = x || { firma: (FIRMY[0] || {}).id || 'mori-reality', obj: CUR_OBJ !== 'all' ? CUR_OBJ : (ME.objekty || [])[0] || 'rapotin', stredisko: '', datum: today(), splatnost: '', dodavatel: '', ico: '', cislo: '', zaklad: null, dph: null, celkem: '',
    sazba: '', platil: ['spravce', 'asistentka'].includes(r) ? 'firma' : 'personal', platilJmeno: ['spravce', 'asistentka'].includes(r) ? '' : (ME.jmeno || ''), ucet: '', banka: '', vs: '', poznamka: '', jednotka: null, apartman: '', stav: 'ke_kontrole' };
  const lze = !DK_UCETNI() && (nove || ['spravce', 'asistentka'].includes(r) || (x.vlozil === ME.id && x.stav === 'ke_kontrole') || (VEDENI() && ['ke_kontrole', 'zkontrolovano'].includes(x.stav)));
  const dis = lze ? '' : 'disabled';
  const pr = x ? DOK_PRIL.filter(p => p.doklad === x.id) : [], hist = x ? DOK_HIST.filter(h => h.doklad === x.id) : [];
  const jednotky = UNITS.filter(u => u.obj === v.obj).sort((a, b) => a.label.localeCompare(b.label, 'cs', { numeric: true }));
  const akce = [];
  if (x && !DK_UCETNI()) {
    if (x.stav === 'ke_kontrole' && ['spravce', 'asistentka'].includes(r)) akce.push(`<button class="btn small" onclick="dkUlozit('${q(x.id)}',{stav:'zkontrolovano'},'Zkontrolováno.')">Zkontrolováno</button>`);
    if (['ke_kontrole', 'zkontrolovano'].includes(x.stav) && r === 'spravce') akce.push(`<button class="btn ok small" onclick="dkUlozit('${q(x.id)}',{stav:'schvaleno'},'Schváleno.')">Schválit</button>`, `<button class="btn danger small" onclick="dkUlozit('${q(x.id)}',{stav:'zamitnuto'},'Zamítnuto.')">Zamítnout</button>`);
    if (['schvaleno', 'zkontrolovano', 'ke_kontrole'].includes(x.stav) && ['spravce', 'asistentka'].includes(r)) akce.push(`<button class="btn ghost small" onclick="dkUlozit('${q(x.id)}',{stav:'zaplaceno'},'Zaplaceno.')">Zaplaceno</button>`);
    if (x.stav === 'zaplaceno' && ['spravce', 'asistentka'].includes(r)) akce.push(`<span class="note">Odeslání do ABRA Flexi přibude ve fázi 4.</span>`);
    if (x.upozorneni && ['spravce', 'asistentka'].includes(r)) akce.push(`<button class="btn ghost small" onclick="dkUlozit('${q(x.id)}',{upozorneni:''},'Upozornění vyřešeno.')">Upozornění vyřešeno</button>`);
  }
  return `<div class="section"><div class="bar"><button class="btn ghost small" onclick="DK_OPEN=null;renderAdmin()">← Doklady</button>${x ? pill(...(DK_STAVY[x.stav] || ['mut', x.stav])) : ''}</div>
    <h2>${nove ? 'Nahrát doklad' : esc(x.dodavatel) + ' · ' + dkKc(x.celkem)}</h2>
    ${x && x.upozorneni ? `<div class="banner warn"><span>⚠ ${esc(x.upozorneni)}</span></div>` : ''}
    ${akce.length ? `<div class="bar">${akce.join('')}</div>` : ''}
    ${nove ? `<div class="field"><label>Fotka účtenky / PDF faktury</label><input id="dk-f" type="file" accept="image/*,application/pdf" capture="environment" multiple></div>` : ''}
    <div class="row2"><div class="field"><label>Dodavatel *</label><input id="dk-dod" value="${esc(v.dodavatel)}" ${dis} list="dk-dodl"><datalist id="dk-dodl">${[...new Set(DOKLADY.map(d => d.dodavatel))].slice(0, 300).map(s => `<option value="${esc(s)}">`).join('')}</datalist></div>
      <div class="field"><label>IČO dodavatele</label><input id="dk-ico" value="${esc(v.ico)}" ${dis} inputmode="numeric"></div></div>
    <div class="row2"><div class="field"><label>Datum *</label><input id="dk-dat" type="date" value="${esc(v.datum || '')}" ${dis}></div>
      <div class="field"><label>Splatnost</label><input id="dk-spl" type="date" value="${esc(v.splatnost || '')}" ${dis}></div></div>
    <div class="row2"><div class="field"><label>Celkem s DPH (Kč) * – dobropis záporně</label><input id="dk-cel" type="number" step="0.01" inputmode="decimal" value="${v.celkem ?? ''}" ${dis}></div>
      <div class="field"><label>Sazba DPH</label><select id="dk-saz" ${dis} onchange="dkDopocet()">${[['', '–'], ['21', '21 %'], ['12', '12 %'], ['0', 'bez DPH']].map(([k, t]) => `<option value="${k}" ${String(v.sazba ?? '') === k ? 'selected' : ''}>${t}</option>`).join('')}</select></div></div>
    <div class="row2"><div class="field"><label>Základ (Kč)</label><input id="dk-zak" type="number" step="0.01" value="${v.zaklad ?? ''}" ${dis}></div>
      <div class="field"><label>DPH (Kč)</label><input id="dk-dph" type="number" step="0.01" value="${v.dph ?? ''}" ${dis}></div></div>
    <div class="row2"><div class="field"><label>Firma *</label><select id="dk-fir" ${dis}>${FIRMY.filter(f => f.aktivni !== false).map(f => `<option value="${f.id}" ${v.firma === f.id ? 'selected' : ''}>${esc(f.nazev)}</option>`).join('')}</select></div>
      <div class="field"><label>Objekt *</label><select id="dk-obj" ${dis} onchange="dkObjZmena()">${adminObjects().map(o => `<option value="${o.id}" ${v.obj === o.id ? 'selected' : ''}>${esc(o.name)}</option>`).join('')}</select></div></div>
    <div class="row2"><div class="field"><label>Středisko *</label><select id="dk-str" ${dis}><option value="">– vyberte –</option>${STREDISKA.filter(s => s.aktivni !== false && (!s.duverne || DK_VSE() || s.kod === v.stredisko)).map(s => `<option value="${s.kod}" ${v.stredisko === s.kod ? 'selected' : ''}>${esc(s.nazev)}</option>`).join('')}</select></div>
      <div class="field"><label>Apartmán (vybavení → účtovat vlastníkovi)</label><select id="dk-jed" ${dis}><option value="">–</option>${jednotky.map(u => `<option value="${u.id}" ${v.jednotka === u.id ? 'selected' : ''}>${esc(u.label)}</option>`).join('')}</select></div></div>
    <div class="row2"><div class="field"><label>Kdo platil</label><select id="dk-pla" ${dis}>${Object.entries(DK_PLATIL).map(([k, t]) => `<option value="${k}" ${v.platil === k ? 'selected' : ''}>${t}</option>`).join('')}</select></div>
      <div class="field"><label>Jméno (když platil personál)</label><input id="dk-plj" value="${esc(v.platilJmeno)}" ${dis}></div></div>
    <div class="row2"><div class="field"><label>Číslo účtu</label><input id="dk-uc" value="${esc(v.ucet)}" ${dis} placeholder="123456789 nebo 19-123456789"></div>
      <div class="row2" style="gap:8px"><div class="field"><label>Kód banky</label><input id="dk-ban" value="${esc(v.banka)}" ${dis} inputmode="numeric" maxlength="4"></div><div class="field"><label>VS</label><input id="dk-vs" value="${esc(v.vs)}" ${dis} inputmode="numeric"></div></div></div>
    <div class="row2"><div class="field"><label>Číslo dokladu</label><input id="dk-cis" value="${esc(v.cislo)}" ${dis}></div>
      <div class="field"><label>Náklad patří do měsíce</label><input id="dk-mes" type="month" value="${esc(v.mesicN || '')}" ${dis} title="Prázdné = podle data plnění"></div></div>
    <div class="row2">
      <div class="field"><label>Odkaz na PDF (Google Disk)</label><input id="dk-pdf" value="${esc(v.pdf || '')}" ${dis} placeholder="https://drive.google.com/…"></div></div>
    <div class="field"><label>Poznámka</label><input id="dk-poz" value="${esc(v.poznamka)}" ${dis} placeholder="např. fa k opravnému dokladu"></div>
    ${lze ? `<button class="btn" onclick="dkUlozitForm(${x ? `'${q(x.id)}'` : 'null'})">${nove ? 'Uložit doklad' : 'Uložit změny'}</button>` : ''}
    ${x && (ME.role === 'spravce' || (x.vlozil === ME.id && x.stav === 'ke_kontrole')) ? `<button class="btn danger small" style="margin-left:8px" onclick="dkSmazat('${q(x.id)}')">Smazat</button>` : ''}
    ${x && x.ucet && x.banka && x.stav !== 'zaplaceno' && x.platil === 'firma' ? `<p class="note" style="margin-top:12px">QR platba: <code>${esc(dkSpd(x))}</code> – QR kód a hromadný příkaz přibudou ve fázi 3.</p>` : ''}
    ${x ? `<h3 style="margin:18px 0 6px">Soubory</h3><div class="ukpril">${pr.map(p => `<a href="#" onclick="ukOtevritPrilohu('${q(p.cesta)}');return false">📎 ${esc(p.nazev || 'soubor')}</a>`).join('')}${x.pdf ? `<a href="${odkazUrl(x.pdf)}" target="_blank" rel="noopener">📄 PDF na Disku</a>` : ''}${!pr.length && !x.pdf ? '<span class="note">žádné</span>' : ''}</div>
      ${!DK_UCETNI() ? `<label class="btn ghost small" style="margin-top:8px;display:inline-block">Přidat fotku / PDF<input type="file" hidden multiple accept="image/*,application/pdf" onchange="dkPridatSoubor('${q(x.id)}',[...this.files])"></label>` : ''}
      <h3 style="margin:18px 0 6px">Historie</h3><div class="ukkom">${hist.map(h => `<div class="ukk sys">${esc(h.kdo || '')} · ${esc(h.co)} · ${new Date(h.kdy).toLocaleString('cs-CZ')}</div>`).join('')}
      ${x.zdroj === 'import' ? `<div class="ukk sys">Importováno z platební tabulky (${esc(x.list)})</div>` : ''}</div>` : ''}</div>`;
}
function dkSpd(x) { // Short Payment Descriptor (QR platba) – fáze 3 z toho vygeneruje QR kód
  const ucet = x.ucet.replace(/\s/g, ''), m = ucet.match(/^(?:(\d{1,6})-)?(\d{2,10})$/);
  if (!m || !/^\d{4}$/.test(x.banka)) return '';
  const bban = x.banka + (m[1] || '').padStart(6, '0') + m[2].padStart(10, '0');
  const num = BigInt(bban + '123500'), chk = String(98n - (num % 97n)).padStart(2, '0');
  return `SPD*1.0*ACC:CZ${chk}${bban}*AM:${Math.abs(x.celkem).toFixed(2)}*CC:CZK${x.vs ? '*X-VS:' + x.vs : ''}*MSG:${x.dodavatel.normalize('NFD').replace(/[̀-ͯ*]/g, '').slice(0, 40)}`;
}
function dkObjZmena() { const o = $('dk-obj').value; $('dk-jed').innerHTML = '<option value="">–</option>' + UNITS.filter(u => u.obj === o).map(u => `<option value="${u.id}">${esc(u.label)}</option>`).join(''); }
function dkDopocet() {
  const s = $('dk-saz').value, c = +$('dk-cel').value; if (s === '' || !c) return;
  const z = Math.round(c / (1 + s / 100) * 100) / 100; $('dk-zak').value = z; $('dk-dph').value = Math.round((c - z) * 100) / 100;
}
async function dkUlozitForm(id) {
  const n = k => { const v = $(k).value; return v === '' ? null : Math.round(+v * 100) / 100; };
  const jed = $('dk-jed').value || null, u = jed ? UNITS.find(x => x.id === jed) : null;
  const p = { dodavatel: $('dk-dod').value.trim(), ico: $('dk-ico').value.trim(), datum: $('dk-dat').value, splatnost: $('dk-spl').value || null, celkem: n('dk-cel'), sazba: $('dk-saz').value === '' ? null : +$('dk-saz').value,
    zaklad: n('dk-zak'), dph: n('dk-dph'), firma: $('dk-fir').value, obj: $('dk-obj').value, stredisko: $('dk-str').value, jednotka: jed, apartman: u ? u.label : '', platil: $('dk-pla').value, platilJmeno: $('dk-plj').value.trim(),
    ucet: $('dk-uc').value.trim(), banka: $('dk-ban').value.trim(), vs: $('dk-vs').value.trim(), cislo: $('dk-cis').value.trim(), mesicN: $('dk-mes').value, pdf: $('dk-pdf').value.trim(), poznamka: $('dk-poz').value.trim() };
  if (!p.dodavatel || !p.datum || p.celkem == null || !p.stredisko || !p.firma || !p.obj) return toast('Vyplňte dodavatele, datum, částku, firmu, objekt a středisko.');
  if (p.banka && !/^\d{4}$/.test(p.banka)) return toast('Kód banky má 4 číslice.');
  if (p.platil === 'personal' && !p.platilJmeno) return toast('Napište, kdo z personálu platil.');
  if (id) { await dkUlozit(id, p, 'Uloženo.'); return; }
  const files = [...($('dk-f').files || [])];
  const nid = await dkZalozit(p, files); DK_OPEN = nid; renderAdmin();
}
async function dkPridatSoubor(id, files) {
  await run(async () => {
    for (const f of files) {
      if (MODE === 'demo') { DOK_PRIL.push({ id: uid(), doklad: id, cesta: URL.createObjectURL(f), nazev: f.name }); continue; }
      const blob = /^image\//.test(f.type) ? await shrink(f) : f, cesta = `d/${id}/${Date.now()}-${f.name.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w.-]+/g, '_').slice(-80)}`;
      const up = await SB.storage.from('vybaveni').upload(cesta, blob, { contentType: blob.type || f.type }); if (up.error) throw up.error;
      const r = await SB.from('doklady_prilohy').insert({ doklad_id: id, cesta, nazev: f.name }); if (r.error) throw r.error;
    }
    await refresh();
  }, 'Nahráno.');
}
async function dkSmazat(id) { if (!confirm('Smazat doklad?')) return; await run(async () => { if (MODE === 'demo') DOKLADY = DOKLADY.filter(x => x.id !== id); else { const { error } = await SB.from('doklady').delete().eq('id', id); if (error) throw error; } DK_OPEN = null; await refresh(); }, 'Smazáno.'); }

/* ---------- Dnes ---------- */
function dokladyDnes() {
  const r = ME.role, out = [];
  if (r === 'asistentka' || r === 'spravce') { const n = DOKLADY.filter(x => x.stav === 'ke_kontrole').length; if (n && r === 'asistentka') out.push(['warn', `Doklady ke kontrole: ${n}`, 'ke_kontrole']); }
  if (r === 'spravce') { const n = DOKLADY.filter(x => x.stav === 'zkontrolovano').length; if (n) out.push(['warn', `Doklady ke schválení: ${n}`, 'zkontrolovano']); }
  if (['spravce', 'asistentka'].includes(r)) {
    const ps = DOKLADY.filter(dkPoSplatnosti); if (ps.length) out.push(['bad', `Nezaplacené po splatnosti: ${ps.length} (${fmt(ps.reduce((a, x) => a + x.celkem, 0))})`, 'nezaplaceno']);
    const brzy = DOKLADY.filter(x => x.stav === 'schvaleno' && x.platil === 'firma' && x.splatnost && x.splatnost >= today() && x.splatnost <= plusDays(3)); if (brzy.length) out.push(['info', `Splatné do 3 dnů: ${brzy.length}`, 'nezaplaceno']);
  }
  return out.length ? `<div class="section"><h2>Doklady</h2><div class="alerts">${out.map(([c, t, s]) => `<button class="alert ${c}" onclick="DK_STAV='${s}';DK_MESIC='';setAdminTab('doklady')">${esc(t)} →</button>`).join('')}</div></div>` : '';
}

/* ---------- Finance: náklady z dokladů ---------- */
const dphOdhad = s => s.bez_dph ? 0 : s.dph_odhad == null ? 21 : +s.dph_odhad;   // doklady bez rozepsané DPH
function dokladyNaklady(obj, m) {
  const by = {};
  DOKLADY.filter(x => x.obj === obj && dkMesic(x) === m && x.stav !== 'zamitnuto').forEach(x => {
    const s = dkStred(x.stredisko), zaklad = x.zaklad != null ? Number(x.zaklad) : x.celkem / (1 + dphOdhad(s) / 100), k = s.financni + '|' + s.nazev;
    by[k] = by[k] || { castka: 0, odhad: false, n: 0 }; by[k].castka += zaklad; by[k].n++; if (x.zaklad == null && dphOdhad(s)) by[k].odhad = true;
  });
  return Object.entries(by).map(([k, v]) => { const [str, kat] = k.split('|'); return { str, typ: 'naklad', kat, castka: v.castka, src: v.odhad ? 'doklady-odhad' : 'doklady', pozn: `${v.n} dokladů${v.odhad ? ', základ odhadem' : ''}` }; });
}

/* ---------- demo ---------- */
function demoDoklady() {
  STREDISKA = [['kuchyne', 'Kuchyň', 'restaurace'], ['bar', 'Bar', 'restaurace'], ['provoz', 'Provoz', 'spolecne'], ['ubytovani', 'Ubytování', 'ubytovani'], ['uklid', 'Úklid a prádlo', 'ubytovani'], ['udrzba', 'Údržba', 'spolecne'],
    ['reklama', 'Reklama a marketing', 'spolecne'], ['akce', 'Akce', 'akce'], ['svatba', 'Svatby', 'akce'], ['wellness', 'Wellness a masáže', 'wellness'], ['vybaveni_hotelu', 'Vybavení hotelu', 'ubytovani'],
    ['vybaveni_kuchyne', 'Vybavení kuchyně a baru', 'restaurace'], ['najem', 'Nájmy', 'spolecne'], ['sluzby', 'Služby (účetní, školení, poradci)', 'spolecne'], ['mzdy', 'Mzdy a odměny', 'spolecne']]
    .map(([kod, nazev, financni], i) => ({ kod, nazev, financni, poradi: i, bez_dph: ['mzdy', 'najem'].includes(kod), duverne: kod === 'mzdy', aktivni: true }));
  FIRMY = [{ id: 'mori-reality', nazev: 'Mori Reality s.r.o.', aktivni: true }, { id: 'mori-holding', nazev: 'Mori Holding s.r.o.', aktivni: true }];
  const D = (dny, dod, cel, str, extra) => Object.assign({ id: uid(), firma: 'mori-reality', obj: 'rapotin', stredisko: str, jednotka: null, apartman: '', datum: plusDays(dny), duzp: null, splatnost: null, dodavatel: dod, ico: '', cislo: '',
    zaklad: null, dph: null, celkem: cel, sazba: null, platil: 'firma', platilJmeno: '', ucet: '', banka: '', vs: '', ss: '', stav: 'zaplaceno', zaplaceno: plusDays(dny + 3), naskenovano: true, pdf: '', poznamka: '', upozorneni: '',
    zdroj: 'import', list: 'ukázka', vlozil: 'demo-spravce', vytvoreno: new Date(Date.now() + dny * 864e5).toISOString() }, extra);
  const vel = ['Velkoobchod potravin', 'Pekárna U Nádraží', 'Zelenina Morava', 'Nápoje Jeseníky', 'Drogerie', 'Prádelna Šumperk', 'Stavebniny', 'Reklama online', 'Energie a.s.', 'Elektro market'];
  DOKLADY = [];
  for (let i = 0; i < 70; i++) { const k = i % 10, str = ['kuchyne', 'kuchyne', 'kuchyne', 'bar', 'uklid', 'uklid', 'udrzba', 'reklama', 'provoz', 'vybaveni_hotelu'][k];
    DOKLADY.push(D(-3 - i * 2, vel[k], Math.round((800 + (i * 377) % 9000) * 100) / 100, str, { platil: i % 9 === 0 ? 'hotove' : i % 13 === 0 ? 'personal' : 'firma', platilJmeno: i % 13 === 0 ? 'Eva' : '' })); }
  DOKLADY.push(D(-2, 'Velkoobchod potravin', 6239.99, 'kuchyne', { stav: 'schvaleno', zaplaceno: null, splatnost: plusDays(1), ucet: '123456789', banka: '0300', vs: '742401369' }),
    D(-1, 'Velkoobchod potravin', 6239.99, 'kuchyne', { stav: 'ke_kontrole', zaplaceno: null, splatnost: plusDays(1), ucet: '123456789', banka: '0300', vs: '742401369', zdroj: 'portal', upozorneni: 'Možná duplicita: stejný VS, částka i dodavatel už v dokladech je.' }),
    D(-1, 'Supermarket', 412.5, 'kuchyne', { stav: 'ke_kontrole', zaplaceno: null, platil: 'personal', platilJmeno: 'Eva', zdroj: 'portal', vlozil: 'demo-restaurace', poznamka: 'máslo a smetana na víkend' }),
    D(-5, 'Nábytek Online', 8990, 'vybaveni_hotelu', { stav: 'zkontrolovano', zaplaceno: null, splatnost: plusDays(9), jednotka: 'u-267/3', apartman: '267/3', ucet: '19-2000145399', banka: '0800', vs: '20261204', poznamka: 'křeslo – účtovat vlastníkovi' }),
    D(-9, 'Stavebniny', 3120, 'udrzba', { stav: 'schvaleno', zaplaceno: null, splatnost: plusDays(-2), ucet: '987654321', banka: '0100', vs: '55012' }),
    D(-12, 'Velkoobchod potravin', -235, 'kuchyne', { poznamka: 'dobropis k vrácenému zboží' }),
    D(-15, 'Mzdy listopad', 186000, 'mzdy', { platil: 'firma' }));
  DOK_PRIL = []; DOK_HIST = [];
}
const _dkDemo = demoModules;
demoModules = function () { _dkDemo(); demoDoklady(); };

// start aplikace (boot) je na konci navigace.js
