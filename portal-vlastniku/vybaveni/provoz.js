/* =====================================================================
   Portál NMR – řízení provozu
   Dnes · Příručka (postupy, kompetence) · Zácvik · Systémy · Reporty · Finance · Odkazy · Objekty
   Navazuje na app.js a moduly.js.
   ===================================================================== */
let INTEG_LOG = [], POSTUPY = [], PRECTENO = [], CHECKLISTY = [], PLNENI = [], REPORTY = [], FINANCE = [], ODKAZY = [], SYSTEMY = [], ZACVIK = [], ZSABLONY = [];
let PR_KAT = 'vse', PR_Q = '', PR_OPEN = null, PR_EDIT = false, CL_OPEN = null, CL_EDIT = false, RP_STR = null, FIN_OBJ = 'all', FIN_OPEN = null, ZC_OPEN = null;

ROLE_LABEL.recepce = 'Recepce'; ROLE_LABEL.restaurace = 'Vedoucí restaurace';
const VEDENI = () => ['provozni', 'spravce'].includes(ME && ME.role);
const STAFF_ROLES = ['recepce', 'uklid', 'udrzba', 'restaurace', 'provozni'];
const PKAT = { role: 'Role a kompetence', recepce: 'Recepce', uklid: 'Úklid', restaurace: 'Restaurace', wellness: 'Wellness', udrzba: 'Údržba', finance: 'Finance', vlastnici: 'Vlastníci', bezpecnost: 'Bezpečnost', lide: 'Lidé', provoz: 'Provoz' };
const FREK = { denne: 'denně', tydne: 'týdně', mesicne: 'měsíčně', ctvrtletne: 'čtvrtletně', rocne: 'ročně' };
const DNY = ['', 'pondělí', 'úterý', 'středa', 'čtvrtek', 'pátek', 'sobota', 'neděle'];
const STRED = { ubytovani: 'Ubytování', restaurace: 'Restaurace', wellness: 'Wellness', akce: 'Akce a svatby', spolecne: 'Společné' };
const PRISTUP = { admin: ['ok', 'správa'], zapis: ['info', 'práce'], cteni: ['mut', 'náhled'] };
const myObjs = () => adminObjects().map(o => o.id).filter(o => CUR_OBJ === 'all' || o === CUR_OBJ);

/* ---------- záložky podle role (přepisuje moduly.js) ---------- */
adminTabs = function () {
  const r = ME.role, base = [['dnes', 'Dnes']];
  if (r === 'recepce') return base.concat([['pobyty', 'Pobyty vlastníků'], ['zavady', 'Závady'], ['prirucka', 'Příručka'], ['zacvik', 'Můj zácvik'], ['systemy', 'Systémy']]);
  if (r === 'uklid') return base.concat([['uklid', 'Úklid a inventura'], ['zavady', 'Závady'], ['prirucka', 'Příručka'], ['zacvik', 'Můj zácvik'], ['systemy', 'Systémy']]);
  if (r === 'udrzba') return base.concat([['zavady', 'Závady a úkoly'], ['sklad', 'Sklad'], ['prirucka', 'Příručka'], ['zacvik', 'Můj zácvik'], ['systemy', 'Systémy']]);
  if (r === 'restaurace') return base.concat([['reporty', 'Report'], ['zavady', 'Závady'], ['sklad', 'Sklad'], ['prirucka', 'Příručka'], ['zacvik', 'Můj zácvik'], ['systemy', 'Systémy']]);
  const t = [['|p', 'Provoz'], ['dnes', 'Dnes'], ['zavady', 'Závady'], ['uklid', 'Úklid'], ['pobyty', 'Pobyty vlastníků'], ['sklad', 'Sklad'], ['objednavky', 'Objednávky'],
    ['|v', 'Vybavení vlastníků'], ['hlaseni', 'Nahlásit / vyúčtovat'], ['standard', 'Doplnit do všech'], ['pripady', 'Případy'], ['soupisy', 'Soupisy'], ['vzor', 'Standard'],
    ['|r', 'Řízení'], ['prirucka', 'Příručka'], ['zacvik', 'Zácvik'], ['checklisty', 'Checklisty'], ['reporty', 'Reporty'], ['systemy', 'Systémy'], ['odkazy', 'Odkazy'],
    ['|s', 'Správa'], ['vyplaty', 'Výplaty'], ['dokumenty', 'Dokumenty']];
  if (r === 'spravce') t.push(['finance', 'Finance'], ['lide', 'Lidé a přístupy']);
  return t;
};
defaultTab = () => 'dnes';
const _setAdminTab = setAdminTab;
setAdminTab = function (t) { PR_OPEN = null; PR_EDIT = false; CL_EDIT = false; CL_OPEN = null; ZC_OPEN = null; FIN_OPEN = null; _setAdminTab(t); };
const _tabCount = tabCount;
tabCount = function (k, open) {
  let n = 0;
  if (k === 'dnes') n = dueToday().filter(x => !x.done).length;
  else if (k === 'prirucka') n = unreadForMe().length;
  else if (k === 'zacvik') { const z = myZacvik(); n = z && !z.dokonceno ? zacvikItems(z).filter(i => !i.done).length : 0; }
  else return _tabCount(k, open);
  return n ? `<span class="cnt">${n}</span>` : '';
};
function rizeniTab(tab, units) {
  if (tab === 'dnes') return dnesView(units);
  if (tab === 'prirucka') return priruckaView();
  if (tab === 'zacvik') return zacvikView();
  if (tab === 'checklisty') return checklistyAdmin();
  if (tab === 'reporty') return reportyView();
  if (tab === 'finance') return financeView();
  if (tab === 'systemy') return systemyView();
  if (tab === 'odkazy') return odkazyView();
  return '';
}

/* =====================================================================
   NAČTENÍ
   ===================================================================== */
async function loadRizeni() {
  const safe = async p => { try { return await p; } catch (e) { console.warn(e); return []; } };
  const since = plusDays(-120);
  const [po, pr, cl, pl, rp, fi, od, sy, zc, zs] = await Promise.all([
    safe(fetchAll('postupy', '*', [['kategorie'], ['nazev']])), safe(fetchAll('postupy_precteno', '*', [['kdy', false]])),
    safe(fetchAll('checklisty', '*', [['objekt_id'], ['frekvence'], ['nazev']])),
    safe((async () => { const { data, error } = await SB.from('checklisty_plneni').select('*').gte('datum', since).order('datum', { ascending: false }).limit(5000); if (error) throw error; return data; })()),
    safe(fetchAll('reporty', '*', [['od', false]])), safe(fetchAll('finance', '*', [['mesic', false]])), safe(fetchAll('odkazy', '*', [['kategorie'], ['poradi']])),
    safe(fetchAll('systemy', '*', [['kategorie'], ['poradi']])), safe(fetchAll('zacvik', '*', [['zacatek', false]])), safe(fetchAll('zacvik_sablony', '*', [['role']]))
  ]);
  if (ME && ME.role === 'spravce') { try { const { data } = await SB.from('integrace_log').select('*').order('kdy', { ascending: false }).limit(20); INTEG_LOG = data || []; } catch (e) { INTEG_LOG = []; } }
  POSTUPY = po.map(p => ({ id: p.id, obj: p.objekt_id, kat: p.kategorie, nazev: p.nazev, obsah: p.obsah, role: p.role || [], odpovida: p.odpovida || '', verze: p.verze, stav: p.stav, revize: p.revize_do, zdroj: p.zdroj || '', vzor: p.vzor, akt: p.aktualizovano }));
  PRECTENO = pr.map(x => ({ postup: x.postup_id, user: x.uzivatel_id, verze: x.verze, kdy: x.kdy }));
  CHECKLISTY = cl.map(c => ({ id: c.id, obj: c.objekt_id, nazev: c.nazev, popis: c.popis || '', role: c.role, frek: c.frekvence, den: c.den, cas: c.cas || '', polozky: c.polozky || [], aktivni: c.aktivni, vzor: c.vzor }));
  PLNENI = pl.map(p => ({ id: p.id, cl: p.checklist_id, datum: p.datum, kdo: p.provedl, kdy: p.kdy, stav: p.stav || [], pozn: p.poznamka || '' }));
  REPORTY = rp.map(r => ({ id: r.id, obj: r.objekt_id, str: r.stredisko, od: r.od, do: r.do, kdo: r.zadal, h: r.hodnoty || {}, hodnoceni: r.hodnoceni, povedlo: r.povedlo || '', nepovedlo: r.nepovedlo || '', potrebuji: r.potrebuji || '', kdy: r.vytvoreno }));
  FINANCE = fi.map(f => ({ id: f.id, obj: f.objekt_id, str: f.stredisko, mesic: String(f.mesic).slice(0, 7), typ: f.typ, kat: f.kategorie, castka: f.castka, pozn: f.poznamka || '', zdroj: f.zdroj }));
  ODKAZY = od.map(o => ({ id: o.id, obj: o.objekt_id, kat: o.kategorie, nazev: o.nazev, url: o.url, role: o.role || [] }));
  SYSTEMY = sy.map(s => ({ id: s.id, kat: s.kategorie, nazev: s.nazev, ucel: s.ucel || '', url: s.url || '', objekty: s.objekty || [], pristupy: s.pristupy || {}, spravce: s.spravce || '', navod: s.navod || '' }));
  ZACVIK = zc.map(z => ({ id: z.id, user: z.uzivatel_id, obj: z.objekt_id, role: z.role, sablona: z.sablona_id, mentor: z.mentor, zacatek: z.zacatek, stav: z.stav || {}, dokonceno: z.dokonceno }));
  ZSABLONY = zs.map(s => ({ id: s.id, role: s.role, obj: s.objekt_id, nazev: s.nazev, polozky: s.polozky || [] }));
}
const _loadModules = loadModules;
loadModules = async function () { await _loadModules(); await loadRizeni(); };

/* =====================================================================
   CHECKLISTY – co je dnes na řadě
   ===================================================================== */
function isDue(c, dt) {
  const dIso = iso(dt), dow = ((dt.getDay() + 6) % 7) + 1, dim = new Date(dt.getFullYear(), dt.getMonth() + 1, 0).getDate(), day = dt.getDate();
  if (c.frek === 'denne') return true;
  if (c.frek === 'tydne') return dow === (c.den || 1);
  if (c.frek === 'mesicne') return day === Math.min(c.den || 1, dim);
  if (c.frek === 'ctvrtletne') return dt.getMonth() % 3 === 0 && day === Math.min(c.den || 1, dim);
  if (c.frek === 'rocne') { const start = new Date(dt.getFullYear(), 0, 0); return Math.round((dt - start) / 864e5) === (c.den || 1); }
  return false;
}
function lastDue(c) { const dt = new Date(); for (let i = 0; i < 370; i++) { if (isDue(c, dt)) return iso(dt); dt.setDate(dt.getDate() - 1); } return today(); }
const mineCl = c => c.aktivni !== false && myObjs().includes(c.obj) && (VEDENI() ? true : c.role === ME.role);
const myClRole = () => ME.role === 'spravce' ? 'provozni' : ME.role;
function dueAll() {
  return CHECKLISTY.filter(mineCl).map(c => { const d = lastDue(c), p = PLNENI.find(x => x.cl === c.id && x.datum === d); return { c, datum: d, p, done: !!p, late: !p && d < today() }; })
    .filter(x => x.datum === today() || (x.c.frek !== 'denne' && x.late));
}
function dueToday() { return dueAll().filter(x => x.c.role === myClRole()); }
function clItem(it) { return typeof it === 'string' ? { text: it, hodnota: false } : { text: it.text, hodnota: !!it.hodnota }; }
function clCard(x) {
  const c = x.c, open = CL_OPEN === c.id + x.datum, items = c.polozky.map(clItem), st = (x.p && x.p.stav) || [];
  const done = x.p ? st.filter(s => s && s.ok).length : 0;
  let h = `<div class="card ${x.late ? 'urgc' : ''}"><div class="card-h" style="cursor:pointer" onclick="CL_OPEN=CL_OPEN==='${q(c.id + x.datum)}'?null:'${q(c.id + x.datum)}';renderAdmin()">
    <b>${esc(c.nazev)}</b> ${x.done ? pill('ok', 'Hotovo') : x.late ? pill('bad', 'Nesplněno – ' + d(x.datum)) : pill('warn', c.cas || 'dnes')}
    ${VEDENI() ? pill('mut', ROLE_LABEL[c.role] || c.role) : ''} ${CUR_OBJ === 'all' ? `<span class="note">${esc(OBJECTS[c.obj]?.name || '')}</span>` : ''}</div>
    ${x.done ? `<div class="sm">${esc(userName(x.p.kdo))} · ${String(x.p.kdy).slice(11, 16)} · ${done}/${items.length}</div>` : ''}`;
  if (open) {
    h += `<div style="margin-top:10px">${items.map((it, i) => { const s = st[i] || {};
      return `<label class="clrow"><input type="checkbox" id="cl-${i}" ${s.ok ? 'checked' : ''}> <span>${esc(it.text)}</span>${it.hodnota ? `<input class="clval" id="cv-${i}" value="${esc(s.hodnota || '')}" placeholder="hodnota">` : ''}</label>`; }).join('')}
      <div class="field" style="margin-top:8px"><input id="cl-pozn" placeholder="Poznámka (nepovinné)" value="${esc(x.p ? x.p.pozn : '')}"></div>
      ${c.popis ? `<p class="note">${esc(c.popis)}</p>` : ''}
      <button class="btn small" onclick="saveCl('${q(c.id)}','${x.datum}')">${x.done ? 'Uložit změny' : 'Hotovo'}</button></div>`;
  }
  return h + '</div>';
}
async function saveCl(id, datum) {
  const c = CHECKLISTY.find(x => x.id === id), items = c.polozky.map(clItem);
  const stav = items.map((it, i) => ({ ok: $('cl-' + i).checked, hodnota: it.hodnota ? $('cv-' + i).value.trim() : undefined }));
  const missing = items.filter((it, i) => !stav[i].ok);
  if (missing.length && !confirm(`Nezaškrtnuto ${missing.length} bodů. Uložit i tak?`)) return;
  const pozn = $('cl-pozn').value.trim(), ex = PLNENI.find(p => p.cl === id && p.datum === datum);
  await run(async () => {
    if (MODE === 'demo') { if (ex) Object.assign(ex, { stav, pozn, kdo: ME.id, kdy: new Date().toISOString() }); else PLNENI.unshift({ id: uid(), cl: id, datum, kdo: ME.id, kdy: new Date().toISOString(), stav, pozn }); }
    else { const { error } = await SB.from('checklisty_plneni').upsert({ checklist_id: id, datum, stav, poznamka: pozn || null, provedl: ME.id, kdy: new Date().toISOString() }, { onConflict: 'checklist_id,datum' }); if (error) throw error; }
    CL_OPEN = null; await refresh();
  }, 'Uloženo.');
}
function compliance(days) {
  const out = []; const dt = new Date();
  for (let i = 0; i < days; i++) { const di = iso(dt); CHECKLISTY.filter(mineCl).filter(c => isDue(c, dt)).forEach(c => out.push({ c, datum: di, done: PLNENI.some(p => p.cl === c.id && p.datum === di) })); dt.setDate(dt.getDate() - 1); }
  return out;
}

/* =====================================================================
   DNES
   ===================================================================== */
function teamToday() {
  const all = dueAll().filter(x => x.c.role !== myClRole()), by = {};
  all.forEach(x => { const k = x.c.role; by[k] ||= []; by[k].push(x); });
  if (!all.length) return '';
  return `<div class="section"><h2>Tým dnes</h2><p class="sub">Checklisty ostatních rolí – klikněte pro detail nebo doplnění.</p>
    ${Object.entries(by).map(([r, xs]) => `<details class="card"><summary><b>${esc(ROLE_LABEL[r] || r)}</b> ${xs.every(x => x.done) ? pill('ok', 'vše hotovo') : pill(xs.some(x => x.late) ? 'bad' : 'warn', xs.filter(x => x.done).length + ' / ' + xs.length)}</summary>
      <div style="margin-top:8px">${xs.map(clCard).join('')}</div></details>`).join('')}</div>`;
}
function dnesView(units) {
  const due = dueToday(), r = ME.role, alerts = [];
  const zav = zavadyFor().filter(z => !['hotovo', 'zruseno'].includes(z.stav));
  const urg = zav.filter(z => z.priorita === 'urgentni'), mine = zav.filter(z => z.prirazeno === ME.id);
  if (urg.length) alerts.push(['bad', `Urgentní závady: ${urg.length}`, 'zavady']);
  if (mine.length) alerts.push(['warn', `Přiřazené tobě: ${mine.length}`, 'zavady']);
  const unread = unreadForMe(); if (unread.length) alerts.push(['info', `K přečtení: ${unread.length}`, 'prirucka']);
  const z = myZacvik(); if (z && !z.dokonceno) alerts.push(['info', `Zácvik: hotovo ${zacvikItems(z).filter(i => i.done).length} z ${zacvikItems(z).length}`, 'zacvik']);
  if (['recepce', 'provozni', 'spravce'].includes(r)) {
    const req = POBYTY.filter(p => p.stav === 'pozadavek' && myObjs().includes(p.cilObj)); if (req.length) alerts.push(['warn', `Žádosti vlastníků o pobyt: ${req.length}`, 'pobyty']);
    const arr = POBYTY.filter(p => p.stav === 'potvrzeno' && myObjs().includes(p.cilObj) && (p.od === today() || p.od === plusDays(1)));
    arr.forEach(p => alerts.push(['info', `Vlastník přijíždí ${p.od === today() ? 'dnes' : 'zítra'}: ${lbl(p.cilUnit || p.unit)}`, 'pobyty']));
  }
  if (['udrzba', 'restaurace', 'provozni', 'spravce'].includes(r)) { const low = skladFor().filter(s => s.skladem < s.minimum); if (low.length) alerts.push(['warn', `Dochází ve skladu: ${low.length}`, 'sklad']); }
  if (VEDENI()) {
    const soon = DOKUMENTY.filter(x => myObjs().includes(x.obj) && x.platnost && x.platnost < plusDays(30)); if (soon.length) alerts.push(['warn', `Končí platnost dokumentů: ${soon.length}`, 'dokumenty']);
    const stale = zav.filter(x => String(x.vytvoreno).slice(0, 10) < plusDays(-7)); if (stale.length) alerts.push(['bad', `Závady starší 7 dnů: ${stale.length}`, 'zavady']);
    const rev = POSTUPY.filter(p => p.revize && p.revize < today() && p.stav !== 'archiv'); if (rev.length) alerts.push(['info', `Postupy po revizi: ${rev.length}`, 'prirucka']);
    const need = REPORTY.filter(x => myObjs().includes(x.obj) && x.potrebuji && x.od >= plusDays(-35)); if (need.length) alerts.push(['info', `„Potřebuji od vedení“ v reportech: ${need.length}`, 'reporty']);
  }
  if (r === 'restaurace') { const last = REPORTY.filter(x => x.str === 'restaurace' && myObjs().includes(x.obj)).sort((a, b) => b.do.localeCompare(a.do))[0]; if (!last || last.do < plusDays(-8)) alerts.push(['warn', 'Chybí týdenní report restaurace', 'reporty']); }
  const comp = VEDENI() ? compliance(7) : [], pct = comp.length ? Math.round(comp.filter(x => x.done).length / comp.length * 100) : null;
  const hello = new Date().getHours() < 11 ? 'Dobré ráno' : new Date().getHours() < 18 ? 'Dobrý den' : 'Dobrý večer';
  return `<div class="section"><h2>${hello}${ME.jmeno ? ', ' + esc(ME.jmeno) : ''} · ${d(today())}</h2>
    <p class="sub">Tvoje úkoly na dnes. Co není hotové, je vidět i provozní.</p>
    ${alerts.length ? `<div class="alerts">${alerts.map(([c, t, tab]) => `<button class="alert ${c}" onclick="setAdminTab('${tab}')">${esc(t)} →</button>`).join('')}</div>` : '<div class="empty">Nic naléhavého. 👍</div>'}</div>
    ${VEDENI() ? teamToday() : ''}
    ${typeof dokladyDnes === 'function' ? dokladyDnes() : ''}
    ${typeof ukolyDnes === 'function' ? ukolyDnes() : ''}
    <div class="section"><h2>Moje checklisty</h2>${due.length ? due.sort((a, b) => a.done - b.done || b.late - a.late).map(clCard).join('') : '<div class="empty">Na dnes nic.</div>'}</div>
    ${VEDENI() && pct != null ? `<div class="section"><h2>Plnění checklistů – posledních 7 dní: ${pct} %</h2>
      <div class="tscroll"><table class="t"><thead><tr><th>Checklist</th><th>Role</th><th class="num">Splněno</th></tr></thead><tbody>
      ${Object.values(comp.reduce((a, x) => { const k = x.c.id; a[k] ||= { c: x.c, n: 0, d: 0 }; a[k].n++; if (x.done) a[k].d++; return a; }, {})).sort((a, b) => a.d / a.n - b.d / b.n)
        .map(x => `<tr><td>${esc(x.c.nazev)}${CUR_OBJ === 'all' ? `<div class="sm">${esc(OBJECTS[x.c.obj]?.name || '')}</div>` : ''}</td><td>${esc(ROLE_LABEL[x.c.role] || x.c.role)}</td><td class="num">${x.d < x.n ? pill(x.d / x.n < .7 ? 'bad' : 'warn', x.d + '/' + x.n) : pill('ok', x.d + '/' + x.n)}</td></tr>`).join('')}</tbody></table></div></div>` : ''}`;
}

/* =====================================================================
   PŘÍRUČKA
   ===================================================================== */
const visibleP = p => (p.stav !== 'archiv' || VEDENI()) && (p.stav !== 'navrh' || VEDENI()) && (VEDENI() || !p.role.length || p.role.includes(ME.role)) && (!p.obj || myObjs().includes(p.obj) || CUR_OBJ === 'all');
const isRead = p => PRECTENO.some(x => x.postup === p.id && x.user === ME.id && x.verze === p.verze);
const forMe = p => p.stav === 'platny' && (!p.role.length || p.role.includes(ME.role));
function unreadForMe() { return POSTUPY.filter(p => visibleP(p) && forMe(p) && !isRead(p)); }
function md(src) {
  const inl = s => esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/(^|[^*])\*(?!\s)(.+?)\*/g, '$1<i>$2</i>')
    .replace(/\[(.+?)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>').replace(/(^|\s)(https?:\/\/[^\s<]+)/g, '$1<a href="$2" target="_blank" rel="noopener">$2</a>');
  const L = String(src || '').split('\n'), out = []; let list = null, table = null;
  const close = () => { if (list) { out.push(`</${list}>`); list = null; } if (table) { out.push('</tbody></table></div>'); table = null; } };
  for (const raw of L) {
    const l = raw.replace(/\s+$/, '');
    let m;
    if (!l.trim()) { close(); continue; }
    if ((m = l.match(/^(#{1,4})\s+(.*)/))) { close(); const n = Math.min(4, m[1].length + 1); out.push(`<h${n}>${inl(m[2])}</h${n}>`); continue; }
    if ((m = l.match(/^>\s?(.*)/))) { close(); out.push(`<div class="mdnote">${inl(m[1])}</div>`); continue; }
    if (/^\|/.test(l)) { if (/^\|[\s:|-]+\|$/.test(l)) continue; const cells = l.split('|').slice(1, -1).map(c => inl(c.trim())); if (!table) { close(); table = 1; out.push('<div class="tscroll"><table class="t mdt"><tbody>'); } out.push('<tr>' + cells.map(c => `<td>${c}</td>`).join('') + '</tr>'); continue; }
    if ((m = l.match(/^\s*[-*]\s+\[( |x)\]\s+(.*)/i))) { if (list !== 'ul') { close(); list = 'ul'; out.push('<ul class="mdcheck">'); } out.push(`<li>${m[1].trim() ? '☑' : '☐'} ${inl(m[2])}</li>`); continue; }
    if ((m = l.match(/^\s*[-*]\s+(.*)/))) { if (list !== 'ul') { close(); list = 'ul'; out.push('<ul>'); } out.push(`<li>${inl(m[1])}</li>`); continue; }
    if ((m = l.match(/^\s*\d+[.)]\s+(.*)/))) { if (list !== 'ol') { close(); list = 'ol'; out.push('<ol>'); } out.push(`<li>${inl(m[1])}</li>`); continue; }
    close(); out.push(`<p>${inl(l)}</p>`);
  }
  close(); return out.join('');
}
function priruckaView() {
  if (PR_OPEN) { const p = POSTUPY.find(x => x.id === PR_OPEN); if (p) return PR_EDIT ? postupEditor(p) : postupDetail(p); }
  if (PR_EDIT === 'new') return postupEditor(null);
  const all = POSTUPY.filter(visibleP), qq = PR_Q.toLowerCase();
  const list = all.filter(p => (PR_KAT === 'vse' || (PR_KAT === 'neprecteno' ? forMe(p) && !isRead(p) : PR_KAT === 'navrh' ? p.stav === 'navrh' || p.vzor : p.kat === PR_KAT)) && (!qq || (p.nazev + ' ' + p.obsah).toLowerCase().includes(qq)));
  const kats = [...new Set(all.map(p => p.kat))].sort((a, b) => (a === 'role' ? -1 : b === 'role' ? 1 : (PKAT[a] || a).localeCompare(PKAT[b] || b)));
  const myRole = all.find(p => p.kat === 'role' && p.role.includes(ME.role));
  return `${myRole && !VEDENI() ? `<div class="section highlight"><h2>${esc(myRole.nazev)}</h2><p class="sub">Co je tvoje práce, co smíš rozhodnout sama a kdy volat provozní.</p><button class="btn small" onclick="PR_OPEN='${q(myRole.id)}';renderAdmin()">Otevřít</button></div>` : ''}
    <div class="section"><h2>Příručka – postupy, procesy, manuály</h2>
    <p class="sub">${VEDENI() ? 'Vše na jednom místě. Postupy označené „vzor“ jsou obecné z praxe – upravte je na míru a zrušte označení. „Návrh“ vidí jen vedení.' : 'Postupy pro tvoji práci. Po přečtení klikni „Přečetl/a jsem“ – při změně postupu se znovu objeví.'}</p>
    <div class="bar"><div class="field" style="flex:1;min-width:200px"><input placeholder="Hledat…" value="${esc(PR_Q)}" oninput="PR_Q=this.value;clearTimeout(window._prq);window._prq=setTimeout(renderAdmin,250)"></div>
      ${VEDENI() ? `<button class="btn small" onclick="PR_EDIT='new';renderAdmin()">+ Nový postup</button>` : ''}</div>
    <div class="filters">${[['vse', 'Vše'], ['neprecteno', `Nepřečtené (${unreadForMe().length})`], ...(VEDENI() ? [['navrh', 'Návrhy a vzory']] : []), ...kats.map(k => [k, PKAT[k] || k])].map(([k, t]) => `<button class="chip ${PR_KAT === k ? 'on' : ''}" onclick="PR_KAT='${q(k)}';renderAdmin()">${esc(t)}</button>`).join('')}</div>
    ${list.length ? list.map(p => `<div class="card prcard" onclick="PR_OPEN='${q(p.id)}';PR_EDIT=false;renderAdmin();scrollTo(0,0)"><div class="card-h"><b>${esc(p.nazev)}</b>
      ${forMe(p) && !isRead(p) ? pill('warn', 'nepřečteno') : ''}${p.stav === 'navrh' ? pill('bad', 'návrh – aktualizovat') : ''}${p.vzor ? pill('info', 'vzor') : ''}${p.revize && p.revize < today() ? pill('mut', 'po revizi') : ''}</div>
      <div class="sm">${esc(PKAT[p.kat] || p.kat)} · ${p.role.length ? p.role.map(r => ROLE_LABEL[r] || r).join(', ') : 'všichni'}${p.obj ? ' · ' + esc(OBJECTS[p.obj]?.name || '') : ''} · verze ${p.verze}</div></div>`).join('') : '<div class="empty">Nic nenalezeno.</div>'}</div>`;
}
function postupDetail(p) {
  const readers = VEDENI() ? PRECTENO.filter(x => x.postup === p.id && x.verze === p.verze) : [];
  const team = Object.values(TEAM).flat().filter((v, i, a) => a.findIndex(x => x.id === v.id) === i && (!p.role.length || p.role.includes(v.role)));
  return `<div class="section"><div class="bar"><button class="btn ghost small" onclick="PR_OPEN=null;renderAdmin()">← Příručka</button>
      ${VEDENI() ? `<button class="btn ghost small" onclick="PR_EDIT=true;renderAdmin()">Upravit</button>` : ''}<button class="btn ghost small" onclick="window.print()">Tisk</button></div>
    <h1 class="display" style="font-size:26px;margin:4px 0 6px">${esc(p.nazev)}</h1>
    <div class="note">${esc(PKAT[p.kat] || p.kat)} · pro: ${p.role.length ? p.role.map(r => ROLE_LABEL[r] || r).join(', ') : 'všechny'} · verze ${p.verze} · aktualizováno ${d(String(p.akt || '').slice(0, 10))}${p.odpovida ? ' · odpovídá ' + esc(p.odpovida) : ''}${p.revize ? ' · revize do ' + d(p.revize) : ''}${p.zdroj ? ' · zdroj: ' + (/^https?:/.test(p.zdroj) ? `<a href="${odkazUrl(p.zdroj)}" target="_blank" rel="noopener">odkaz</a>` : esc(p.zdroj)) : ''}</div>
    <div class="mdbody">${md(p.obsah)}</div>
    ${forMe(p) ? (isRead(p) ? `<div class="banner ok"><span>Přečteno (verze ${p.verze}).</span></div>` : `<button class="btn" onclick="markRead('${q(p.id)}')">Přečetl/a jsem a rozumím</button>`) : ''}
    ${VEDENI() ? `<div class="note" style="margin-top:14px"><b>Přečetli (verze ${p.verze}):</b> ${readers.length ? readers.map(x => esc(userName(x.user))).join(', ') : 'zatím nikdo'}${team.length ? ` · <b>chybí:</b> ${team.filter(t => !readers.some(r => r.user === t.id)).map(t => esc(t.jmeno)).join(', ') || '–'}` : ''}</div>` : ''}</div>`;
}
async function markRead(id) {
  const p = POSTUPY.find(x => x.id === id);
  await run(async () => {
    if (MODE === 'demo') PRECTENO.push({ postup: id, user: ME.id, verze: p.verze, kdy: new Date().toISOString() });
    else { const { error } = await SB.from('postupy_precteno').insert({ postup_id: id, uzivatel_id: ME.id, verze: p.verze }); if (error && !/duplicate/i.test(error.message)) throw error; }
    await refresh();
  }, 'Díky!');
}
function postupEditor(p) {
  const x = p || { nazev: '', kat: 'provoz', obsah: '', role: [], odpovida: '', stav: 'platny', revize: plusDays(180), zdroj: '', obj: null, vzor: false };
  return `<div class="section"><div class="bar"><button class="btn ghost small" onclick="PR_EDIT=false;${p ? '' : 'PR_OPEN=null;'}renderAdmin()">← Zpět</button></div>
    <h2>${p ? 'Upravit postup' : 'Nový postup'}</h2><p class="sub">Text píšete jako v e-mailu: <code># Nadpis</code>, <code>- odrážka</code>, <code>1. krok</code>, <code>**tučně**</code>, <code>- [ ] úkol</code>. Změna textu = nová verze, všichni ji musí znovu potvrdit.</p>
    <div class="row2"><div class="field"><label>Název</label><input id="pe-n" value="${esc(x.nazev)}"></div>
      <div class="field"><label>Kategorie</label><select id="pe-k">${Object.entries(PKAT).map(([k, v]) => `<option value="${k}" ${k === x.kat ? 'selected' : ''}>${v}</option>`).join('')}</select></div></div>
    <div class="field"><label>Pro koho</label><div class="checks">${STAFF_ROLES.map(r => `<label><input type="checkbox" class="pe-r" value="${r}" ${x.role.includes(r) ? 'checked' : ''}> ${ROLE_LABEL[r]}</label>`).join('')}<span class="note">(nic = všichni zaměstnanci)</span></div></div>
    <div class="row2"><div class="field"><label>Objekt</label><select id="pe-o"><option value="">Všechny objekty</option>${adminObjects().map(o => `<option value="${o.id}" ${o.id === x.obj ? 'selected' : ''}>${esc(o.name)}</option>`).join('')}</select></div>
      <div class="field"><label>Stav</label><select id="pe-s">${[['platny', 'Platný'], ['navrh', 'Návrh (vidí jen vedení)'], ['archiv', 'Archiv']].map(([k, v]) => `<option value="${k}" ${k === x.stav ? 'selected' : ''}>${v}</option>`).join('')}</select></div></div>
    <div class="row2"><div class="field"><label>Odpovídá / aktualizuje</label><input id="pe-od" value="${esc(x.odpovida)}"></div>
      <div class="field"><label>Revize do</label><input id="pe-rv" type="date" value="${esc(x.revize || '')}"></div></div>
    <div class="field"><label>Odkaz na zdroj (Disk)</label><input id="pe-z" value="${esc(x.zdroj)}" placeholder="https://drive.google.com/…"></div>
    <div class="field"><label>Text</label><textarea id="pe-t" style="min-height:380px;font-family:ui-monospace,monospace;font-size:13px">${esc(x.obsah)}</textarea></div>
    ${x.vzor ? `<label class="checks" style="margin-bottom:10px"><label><input type="checkbox" id="pe-vz" checked> Stále jen vzor (zrušte, až je upravený na míru)</label></label>` : ''}
    <button class="btn" onclick="savePostup(${p ? `'${q(p.id)}'` : 'null'})">Uložit</button>
    ${p ? `<button class="btn danger small" style="margin-left:8px" onclick="archivPostup('${q(p.id)}')">Archivovat</button>` : ''}</div>`;
}
async function savePostup(id) {
  const row = { nazev: $('pe-n').value.trim(), kategorie: $('pe-k').value, role: [...document.querySelectorAll('.pe-r:checked')].map(x => x.value), objekt_id: $('pe-o').value || null,
    stav: $('pe-s').value, odpovida: $('pe-od').value.trim() || null, revize_do: $('pe-rv').value || null, zdroj: $('pe-z').value.trim() || null, obsah: $('pe-t').value, vzor: $('pe-vz') ? $('pe-vz').checked : false };
  if (!row.nazev) return toast('Vyplňte název.');
  await run(async () => {
    if (MODE === 'demo') {
      const p = id && POSTUPY.find(x => x.id === id), m = { nazev: row.nazev, kat: row.kategorie, role: row.role, obj: row.objekt_id, stav: row.stav, odpovida: row.odpovida || '', revize: row.revize_do, zdroj: row.zdroj || '', obsah: row.obsah, vzor: row.vzor, akt: new Date().toISOString() };
      if (p) { if (p.obsah !== row.obsah) m.verze = p.verze + 1; Object.assign(p, m); } else { const n = Object.assign({ id: uid(), verze: 1 }, m); POSTUPY.push(n); id = n.id; }
    } else if (id) { const { error } = await SB.from('postupy').update(row).eq('id', id); if (error) throw error; }
    else { const { data, error } = await SB.from('postupy').insert(row).select('id').single(); if (error) throw error; id = data.id; }
    PR_EDIT = false; PR_OPEN = id; await refresh();
  }, 'Uloženo.');
}
async function archivPostup(id) { if (!confirm('Archivovat postup?')) return; await run(async () => { if (MODE === 'demo') POSTUPY.find(x => x.id === id).stav = 'archiv'; else { const { error } = await SB.from('postupy').update({ stav: 'archiv' }).eq('id', id); if (error) throw error; } PR_EDIT = false; PR_OPEN = null; await refresh(); }, 'Archivováno.'); }

/* ---------- správa checklistů (vedení) ---------- */
function checklistyAdmin() {
  const list = CHECKLISTY.filter(c => myObjs().includes(c.obj));
  const ed = CL_EDIT && CL_EDIT !== 'new' ? CHECKLISTY.find(c => c.id === CL_EDIT) : null;
  if (CL_EDIT) { const c = ed || { nazev: '', role: 'recepce', frek: 'denne', den: null, cas: '', polozky: [], obj: CUR_OBJ !== 'all' ? CUR_OBJ : adminObjects()[0]?.id, popis: '', aktivni: true };
    const lines = c.polozky.map(clItem).map(i => (i.hodnota ? '= ' : '') + i.text).join('\n');
    return `<div class="section"><div class="bar"><button class="btn ghost small" onclick="CL_EDIT=false;renderAdmin()">← Checklisty</button></div><h2>${ed ? 'Upravit checklist' : 'Nový checklist'}</h2>
      <div class="row2"><div class="field"><label>Název</label><input id="ce-n" value="${esc(c.nazev)}"></div><div class="field"><label>Objekt</label><select id="ce-o">${adminObjects().map(o => `<option value="${o.id}" ${o.id === c.obj ? 'selected' : ''}>${esc(o.name)}</option>`).join('')}</select></div></div>
      <div class="row2"><div class="field"><label>Kdo plní</label><select id="ce-r">${STAFF_ROLES.map(r => `<option value="${r}" ${r === c.role ? 'selected' : ''}>${ROLE_LABEL[r]}</option>`).join('')}</select></div>
        <div class="field"><label>Jak často</label><select id="ce-f">${Object.entries(FREK).map(([k, v]) => `<option value="${k}" ${k === c.frek ? 'selected' : ''}>${v}</option>`).join('')}</select></div></div>
      <div class="row2"><div class="field"><label>Den (týdně 1 = po … 7 = ne; měsíčně den v měsíci)</label><input id="ce-d" type="number" min="1" max="366" value="${c.den || ''}"></div><div class="field"><label>Kdy (text)</label><input id="ce-c" value="${esc(c.cas)}" placeholder="např. do 9:00"></div></div>
      <div class="field"><label>Body – každý na řádek; řádek začínající „=“ vyžaduje hodnotu (např. teplota)</label><textarea id="ce-p" style="min-height:200px">${esc(lines)}</textarea></div>
      <div class="field"><label>Popis / odkaz na postup</label><input id="ce-popis" value="${esc(c.popis)}"></div>
      <label class="checks"><label><input type="checkbox" id="ce-a" ${c.aktivni !== false ? 'checked' : ''}> Aktivní</label></label>
      <div style="margin-top:12px"><button class="btn" onclick="saveChecklist(${ed ? `'${q(ed.id)}'` : 'null'})">Uložit</button></div></div>`; }
  return `<div class="section"><h2>Checklisty</h2><p class="sub">Opakované úkoly – v záložce Dnes se objeví té roli, která je plní, ve správný den. Nesplněné vidíte v přehledu plnění.</p>
    <div class="bar"><button class="btn small" onclick="CL_EDIT='new';renderAdmin()">+ Nový checklist</button></div>
    <div class="tscroll"><table class="t"><thead><tr><th>Checklist</th><th>Kdo</th><th>Kdy</th><th class="num">Bodů</th><th></th></tr></thead><tbody>
    ${list.map(c => `<tr><td><b>${esc(c.nazev)}</b>${c.vzor ? ' ' + pill('info', 'vzor') : ''}${c.aktivni === false ? ' ' + pill('mut', 'vypnuto') : ''}<div class="sm">${esc(OBJECTS[c.obj]?.name || '')}</div></td><td>${esc(ROLE_LABEL[c.role] || c.role)}</td>
      <td>${FREK[c.frek]}${c.frek === 'tydne' ? ' · ' + DNY[c.den || 1] : c.frek !== 'denne' && c.den ? ' · ' + c.den + '.' : ''}${c.cas ? `<div class="sm">${esc(c.cas)}</div>` : ''}</td><td class="num">${c.polozky.length}</td>
      <td><button class="btn ghost small" onclick="CL_EDIT='${q(c.id)}';renderAdmin()">Upravit</button></td></tr>`).join('')}</tbody></table></div></div>`;
}
async function saveChecklist(id) {
  const pol = $('ce-p').value.split('\n').map(s => s.trim()).filter(Boolean).map(s => s.startsWith('=') ? { text: s.slice(1).trim(), hodnota: true } : s);
  const row = { nazev: $('ce-n').value.trim(), objekt_id: $('ce-o').value, role: $('ce-r').value, frekvence: $('ce-f').value, den: +$('ce-d').value || null, cas: $('ce-c').value.trim() || null, polozky: pol, popis: $('ce-popis').value.trim() || null, aktivni: $('ce-a').checked, vzor: false };
  if (!row.nazev || !pol.length) return toast('Vyplňte název a aspoň jeden bod.');
  await run(async () => {
    if (MODE === 'demo') { const m = { nazev: row.nazev, obj: row.objekt_id, role: row.role, frek: row.frekvence, den: row.den, cas: row.cas || '', polozky: pol, popis: row.popis || '', aktivni: row.aktivni, vzor: false }; if (id) Object.assign(CHECKLISTY.find(c => c.id === id), m); else CHECKLISTY.push(Object.assign({ id: uid() }, m)); }
    else if (id) { const { error } = await SB.from('checklisty').update(row).eq('id', id); if (error) throw error; }
    else { const { error } = await SB.from('checklisty').insert(row); if (error) throw error; }
    CL_EDIT = false; await refresh();
  }, 'Uloženo.');
}

/* =====================================================================
   ZÁCVIK (onboarding)
   ===================================================================== */
const myZacvik = () => ZACVIK.find(z => z.user === ME.id && myObjs().concat(ME.objekty || []).includes(z.obj));
function zacvikItems(z) {
  const s = ZSABLONY.find(x => x.id === z.sablona) || ZSABLONY.find(x => x.role === z.role && (!x.obj || x.obj === z.obj)) || { polozky: [] };
  return s.polozky.map((it, i) => { const p = it.postup ? POSTUPY.find(x => x.nazev === it.postup && x.stav !== 'archiv') : null;
    const readOk = p ? PRECTENO.some(r => r.postup === p.id && r.user === z.user && r.verze === p.verze) : false, st = z.stav[i] || {};
    return Object.assign({}, it, { i, postupId: p ? p.id : null, done: it.typ === 'postup' ? readOk || !!st.hotovo : !!st.hotovo, kdo: st.kdo, kdy: st.kdy }); });
}
function zacvikView() {
  if (!VEDENI()) {
    const z = myZacvik();
    if (!z) return `<div class="section"><h2>Můj zácvik</h2><div class="empty">Zácvik zatím nebyl zahájen – ozvi se provozní.</div></div>`;
    return zacvikDetail(z, false);
  }
  if (ZC_OPEN) { const z = ZACVIK.find(x => x.id === ZC_OPEN); if (z) return zacvikDetail(z, true); }
  const list = ZACVIK.filter(z => myObjs().includes(z.obj)), team = [...new Map(myObjs().flatMap(o => (TEAM[o] || []).map(p => [p.id, Object.assign({ obj: o }, p)]))).values()].filter(p => p.role !== 'spravce');
  return `<div class="section"><h2>Zácvik nových lidí</h2><p class="sub">Každá role má svůj plán na první týden: přečíst postupy, získat přístupy, stínování, samostatná práce pod dohledem. Postupy se odškrtnou samy, když je nováček v Příručce potvrdí. Dokončení potvrzuje provozní.</p>
    ${list.length ? list.map(z => { const it = zacvikItems(z), dn = it.filter(i => i.done).length;
      return `<div class="card prcard" onclick="ZC_OPEN='${q(z.id)}';renderAdmin()"><div class="card-h"><b>${esc(userName(z.user))}</b> ${pill('mut', ROLE_LABEL[z.role] || z.role)} ${z.dokonceno ? pill('ok', 'Zaškolen/a ' + d(String(z.dokonceno).slice(0, 10))) : pill('warn', dn + ' / ' + it.length)}</div>
        <div class="meter"><i style="width:${it.length ? dn / it.length * 100 : 0}%"></i></div><div class="sm">${esc(OBJECTS[z.obj]?.name || '')} · od ${d(z.zacatek)}${z.mentor ? ' · mentor ' + esc(userName(z.mentor)) : ''}</div></div>`; }).join('') : '<div class="empty">Zatím žádný zácvik.</div>'}
    <h2 style="margin-top:18px">Zahájit zácvik</h2>
    <p class="sub">Nováčka nejdřív pozvěte (Lidé a přístupy), pak zde zahajte zácvik.</p>
    <div class="row2"><div class="field"><label>Kdo</label><select id="zc-u">${team.map(p => `<option value="${esc(p.id)}|${esc(p.obj)}|${esc(p.role)}">${esc(p.jmeno)} · ${ROLE_LABEL[p.role] || p.role} · ${esc(OBJECTS[p.obj]?.name || '')}</option>`).join('')}</select></div>
      <div class="field"><label>Mentor</label><select id="zc-m"><option value="">–</option>${team.filter(p => p.role !== 'recepce' || true).map(p => `<option value="${esc(p.id)}">${esc(p.jmeno)}</option>`).join('')}</select></div></div>
    <button class="btn" onclick="startZacvik()">Zahájit</button></div>
    <div class="section"><h2>Plány zácviku podle rolí</h2>${ZSABLONY.map(s => `<details class="card"><summary><b>${esc(s.nazev)}</b> <span class="note">${s.polozky.length} kroků</span></summary>
      <ol style="margin:10px 0 0 18px;font-size:13px">${s.polozky.map(i => `<li>Den ${i.den}: ${esc(i.text)}</li>`).join('')}</ol></details>`).join('')}</div>`;
}
function zacvikDetail(z, admin) {
  const it = zacvikItems(z), dn = it.filter(i => i.done).length, days = [...new Set(it.map(i => i.den))].sort((a, b) => a - b);
  const TYPL = { postup: 'Přečíst', ukol: 'Úkol', pristup: 'Přístupy', stin: 'Stínování' };
  return `<div class="section">${admin ? `<div class="bar"><button class="btn ghost small" onclick="ZC_OPEN=null;renderAdmin()">← Zácvik</button></div>` : ''}
    <h2>${admin ? 'Zácvik · ' + esc(userName(z.user)) : 'Můj zácvik'} – ${esc(ROLE_LABEL[z.role] || z.role)}</h2>
    <p class="sub">Hotovo ${dn} z ${it.length}. ${admin ? '' : 'Postupy otevři a potvrď „Přečetl/a jsem“ – odškrtnou se samy. Ostatní body odškrtni, až je máš hotové; stínování potvrdí provozní.'}</p>
    <div class="meter" style="margin-bottom:14px"><i style="width:${it.length ? dn / it.length * 100 : 0}%"></i></div>
    ${days.map(dd => `<div class="invroom">Den ${dd}</div>` + it.filter(i => i.den === dd).map(i => `<div class="zcrow ${i.done ? 'done' : ''}">
      <span class="pill ${i.done ? 'ok' : 'mut'}">${TYPL[i.typ] || i.typ}</span>
      <span style="flex:1">${i.typ === 'postup' && i.postupId ? `<a href="#" onclick="setAdminTab('prirucka');PR_OPEN='${q(i.postupId)}';renderAdmin();return false">${esc(i.postup)}</a>` : esc(i.text)}${i.kdo ? `<span class="note"> · ${esc(userName(i.kdo))}</span>` : ''}</span>
      ${i.typ !== 'postup' || !i.postupId ? `<input type="checkbox" style="width:22px;height:22px" ${i.done ? 'checked' : ''} ${(!admin && ['stin'].includes(i.typ)) || z.dokonceno ? 'disabled' : ''} onchange="zcTick('${q(z.id)}',${i.i},this.checked)">` : (i.done ? '✓' : '')}</div>`).join('')).join('')}
    ${admin && !z.dokonceno ? `<div style="margin-top:14px"><button class="btn" ${dn < it.length ? 'disabled title="Nejdřív dokončit všechny body"' : ''} onclick="zcFinish('${q(z.id)}')">Potvrdit dokončení zácviku</button></div>` : ''}
    ${z.dokonceno ? `<div class="banner ok" style="margin-top:12px"><span>Zácvik dokončen ${d(String(z.dokonceno).slice(0, 10))}.</span></div>` : ''}</div>`;
}
async function zcTick(id, i, on) {
  const z = ZACVIK.find(x => x.id === id), stav = Object.assign({}, z.stav, { [i]: on ? { hotovo: true, kdo: ME.id, kdy: new Date().toISOString() } : { hotovo: false } });
  await run(async () => { if (MODE === 'demo') z.stav = stav; else { const { error } = await SB.from('zacvik').update({ stav }).eq('id', id); if (error) throw error; } await refresh(); });
}
async function zcFinish(id) { await run(async () => { const z = ZACVIK.find(x => x.id === id); if (MODE === 'demo') z.dokonceno = new Date().toISOString(); else { const { error } = await SB.from('zacvik').update({ dokonceno: new Date().toISOString() }).eq('id', id); if (error) throw error; } await refresh(); }, 'Zácvik potvrzen.'); }
async function startZacvik() {
  const v = $('zc-u').value; if (!v) return toast('Vyberte člověka.'); const [user, obj, role] = v.split('|'), mentor = $('zc-m').value || null;
  const s = ZSABLONY.find(x => x.role === role && (!x.obj || x.obj === obj)); if (!s) return toast('Pro tuto roli není plán zácviku.');
  await run(async () => {
    if (MODE === 'demo') ZACVIK.push({ id: uid(), user, obj, role, sablona: s.id, mentor, zacatek: today(), stav: {}, dokonceno: null });
    else { const { error } = await SB.from('zacvik').insert({ uzivatel_id: user, objekt_id: obj, role, sablona_id: s.id, mentor }); if (error) throw error; }
    await refresh();
  }, 'Zácvik zahájen – nováček ho uvidí po přihlášení.');
}

/* =====================================================================
   SYSTÉMY A PŘÍSTUPY (bez hesel)
   ===================================================================== */
function systemyView() {
  const objs = myObjs(), list = SYSTEMY.filter(s => (!s.objekty.length || s.objekty.some(o => objs.includes(o))) && (VEDENI() || s.pristupy[ME.role]));
  const kats = [...new Set(list.map(s => s.kat))];
  return `<div class="section"><h2>Systémy a přístupy</h2>
    <p class="sub">${VEDENI() ? 'Kdo má kam přístup. Hesla sem nepatří – jsou ve správci hesel. Při odchodu kolegy projděte jeho řádky a změňte hesla sdílených účtů.' : 'Systémy, se kterými pracuješ. Přihlašovací údaje ti předá provozní přes správce hesel – nikdy je neposílej e-mailem ani WhatsAppem.'}</p>
    ${kats.map(k => `<div class="invroom">${esc(k)}</div><div class="tscroll"><table class="t"><thead><tr><th>Systém</th>${VEDENI() ? STAFF_ROLES.map(r => `<th>${ROLE_LABEL[r]}</th>`).join('') : '<th>Tvůj přístup</th>'}<th></th></tr></thead><tbody>
      ${list.filter(s => s.kat === k).map(s => `<tr><td><b>${esc(s.nazev)}</b><div class="sm">${esc(s.ucel)}${s.objekty.length ? ' · ' + s.objekty.map(o => esc(OBJECTS[o]?.name || o)).join(', ') : ''}</div>${s.navod ? `<div class="sm">${esc(s.navod)}</div>` : ''}</td>
        ${VEDENI() ? STAFF_ROLES.map(r => `<td>${s.pristupy[r] ? pill(...PRISTUP[s.pristupy[r]]) : '<span class="note">–</span>'}</td>`).join('') : `<td>${pill(...(PRISTUP[s.pristupy[ME.role]] || ['mut', '–']))}</td>`}
        <td>${s.url ? `<a class="btn ghost small" href="${odkazUrl(s.url)}" target="_blank" rel="noopener">Otevřít</a>` : ''}</td></tr>`).join('')}</tbody></table></div>`).join('') || '<div class="empty">Zatím nic.</div>'}</div>`;
}

/* =====================================================================
   REPORTY – hotel a restaurace
   ===================================================================== */
const RFIELDS = {
  ubytovani: [['trzba', 'Tržby ubytování bez DPH (Kč)'], ['noci_prodane', 'Prodané noci (pokojonoci)'], ['noci_k_dispozici', 'Noci k dispozici'], ['hoste', 'Počet hostů'], ['recenze', 'Průměr recenzí (0–10)'], ['stiznosti', 'Počet stížností']],
  restaurace: [['trzba_jidlo', 'Tržby jídlo bez DPH (Kč)'], ['trzba_napoje', 'Tržby nápoje bez DPH (Kč)'], ['hoste', 'Počet hostů (couvertů)'], ['zasoba_zacatek', 'Zásoba na začátku (Kč)'], ['nakup', 'Nákup surovin (Kč)'], ['zasoba_konec', 'Zásoba na konci (Kč)'], ['odpisy', 'Odpisy / zmetky (Kč)'], ['hodiny', 'Odpracované hodiny personálu'], ['mzdy', 'Mzdové náklady (Kč)']],
  wellness: [['trzba', 'Tržby wellness bez DPH (Kč)'], ['rezervace', 'Počet rezervací'], ['naklady', 'Náklady (chemie, energie, prádlo) (Kč)']],
  akce: [['trzba', 'Tržby akcí bez DPH (Kč)'], ['akce', 'Počet akcí'], ['hoste', 'Počet hostů'], ['naklady', 'Přímé náklady (Kč)']]
};
function kpi(r) {
  const h = r.h, n = k => +h[k] || 0, out = [];
  if (r.str === 'ubytovani') { if (n('noci_k_dispozici')) out.push(['Obsazenost', Math.round(n('noci_prodane') / n('noci_k_dispozici') * 100) + ' %']); if (n('noci_prodane')) out.push(['Průměrná cena / noc (ADR)', fmt(n('trzba') / n('noci_prodane'))]); if (n('noci_k_dispozici')) out.push(['RevPAR', fmt(n('trzba') / n('noci_k_dispozici'))]); }
  if (r.str === 'restaurace') { const tr = n('trzba_jidlo') + n('trzba_napoje'), spot = n('zasoba_zacatek') + n('nakup') - n('zasoba_konec');
    out.push(['Tržby celkem', fmt(tr)]); if (tr && (n('nakup') || n('zasoba_zacatek'))) out.push(['Food & beverage cost', Math.round(spot / tr * 100) + ' %']); if (tr && n('mzdy')) out.push(['Mzdy z tržeb', Math.round(n('mzdy') / tr * 100) + ' %']);
    if (n('hoste')) out.push(['Průměrná útrata', fmt(tr / n('hoste'))]); if (n('hodiny')) out.push(['Tržba / hodinu práce', fmt(tr / n('hodiny'))]); if (tr) out.push(['Hrubý zisk (po surovinách a mzdách)', fmt(tr - spot - n('mzdy'))]); }
  if (r.str === 'wellness') { if (n('rezervace')) out.push(['Tržba / rezervace', fmt(n('trzba') / n('rezervace'))]); out.push(['Výsledek', fmt(n('trzba') - n('naklady'))]); }
  if (r.str === 'akce') { out.push(['Výsledek', fmt(n('trzba') - n('naklady'))]); if (n('hoste')) out.push(['Tržba / host', fmt(n('trzba') / n('hoste'))]); }
  return out;
}
const reportTrzba = r => r.str === 'restaurace' ? (+r.h.trzba_jidlo || 0) + (+r.h.trzba_napoje || 0) : +r.h.trzba || 0;
function reportyView() {
  const strs = ME.role === 'restaurace' ? ['restaurace'] : ['ubytovani', 'restaurace', 'wellness', 'akce'];
  RP_STR = strs.includes(RP_STR) ? RP_STR : strs[0];
  const objs = adminObjects().filter(o => CUR_OBJ === 'all' || o.id === CUR_OBJ), lastMon = (() => { const x = new Date(); x.setDate(x.getDate() - ((x.getDay() + 6) % 7) - 7); return x; })();
  const defOd = iso(lastMon), defDo = (() => { const x = new Date(lastMon); x.setDate(x.getDate() + 6); return iso(x); })();
  const list = REPORTY.filter(r => r.str === RP_STR && myObjs().includes(r.obj)).sort((a, b) => b.od.localeCompare(a.od));
  const trend = list.slice(0, 10).reverse(), max = Math.max(1, ...trend.map(reportTrzba));
  return `<div class="section"><h2>Report ${STRED[RP_STR].toLowerCase()}</h2>
    <p class="sub">${RP_STR === 'restaurace' ? 'Vyplňuje vedoucí restaurace každé pondělí za minulý týden.' : 'Vyplňuje provozní – týdně nebo za měsíc.'} Čísla bez DPH. Portál spočítá ukazatele, vedení uvidí trend a co od nich potřebujete.</p>
    ${strs.length > 1 ? `<div class="filters">${strs.map(s => `<button class="chip ${RP_STR === s ? 'on' : ''}" onclick="RP_STR='${s}';renderAdmin()">${STRED[s]}</button>`).join('')}</div>` : ''}
    <div class="row2"><div class="field"><label>Objekt</label><select id="rp-o">${objs.map(o => `<option value="${o.id}">${esc(o.name)}</option>`).join('')}</select></div>
      <div class="row2" style="gap:8px"><div class="field"><label>Od</label><input id="rp-od" type="date" value="${defOd}"></div><div class="field"><label>Do</label><input id="rp-do" type="date" value="${defDo}"></div></div></div>
    <div class="row2">${RFIELDS[RP_STR].map(([k, t]) => `<div class="field"><label>${t}</label><input class="rp-f" data-k="${k}" type="number" step="any" inputmode="decimal"></div>`).join('')}</div>
    <div class="field"><label>Jak se období vydařilo (1–5)</label><div class="stars">${[1, 2, 3, 4, 5].map(i => `<label><input type="radio" name="rp-h" value="${i}"> ${i}</label>`).join('')}</div></div>
    <div class="field"><label>Co se povedlo</label><textarea id="rp-p"></textarea></div>
    <div class="field"><label>Co se nepovedlo / problémy</label><textarea id="rp-n"></textarea></div>
    <div class="field"><label>Co potřebuji od vedení</label><textarea id="rp-c"></textarea></div>
    <button class="btn" onclick="saveReport()">Odeslat report</button></div>
    ${trend.length > 1 ? `<div class="section"><h2>Tržby – posledních ${trend.length} reportů</h2><div class="bars">${trend.map(r => `<div class="barcol" title="${fmt(reportTrzba(r))}"><i style="height:${reportTrzba(r) / max * 100}%"></i><span>${d(r.od).replace(/\s?\d{4}$/, '')}</span></div>`).join('')}</div></div>` : ''}
    <div class="section"><h2>Odeslané reporty</h2>${list.length ? list.map(r => `<div class="card"><div class="card-h"><b>${d(r.od)} – ${d(r.do)}</b> ${esc(OBJECTS[r.obj]?.name || '')} ${r.hodnoceni ? pill(r.hodnoceni >= 4 ? 'ok' : r.hodnoceni >= 3 ? 'warn' : 'bad', '★ ' + r.hodnoceni) : ''} <span class="note">${esc(userName(r.kdo))}</span></div>
      <div class="kpis">${kpi(r).map(([k, v]) => `<div><span>${esc(k)}</span><b>${esc(v)}</b></div>`).join('')}</div>
      ${r.povedlo ? `<div class="sm"><b>Povedlo:</b> ${esc(r.povedlo)}</div>` : ''}${r.nepovedlo ? `<div class="sm"><b>Nepovedlo:</b> ${esc(r.nepovedlo)}</div>` : ''}${r.potrebuji ? `<div class="sm" style="color:var(--warn)"><b>Potřebuji:</b> ${esc(r.potrebuji)}</div>` : ''}</div>`).join('') : '<div class="empty">Zatím žádný report.</div>'}</div>`;
}
async function saveReport() {
  const h = {}; document.querySelectorAll('.rp-f').forEach(i => { if (i.value !== '') h[i.dataset.k] = +i.value; });
  const row = { objekt_id: $('rp-o').value, stredisko: RP_STR, od: $('rp-od').value, do: $('rp-do').value, hodnoty: h, hodnoceni: +(document.querySelector('input[name=rp-h]:checked') || {}).value || null,
    povedlo: $('rp-p').value.trim() || null, nepovedlo: $('rp-n').value.trim() || null, potrebuji: $('rp-c').value.trim() || null };
  if (!row.od || !row.do || row.do < row.od) return toast('Zkontrolujte období.'); if (!Object.keys(h).length) return toast('Vyplňte aspoň tržby.');
  await run(async () => {
    if (MODE === 'demo') { REPORTY = REPORTY.filter(r => !(r.obj === row.objekt_id && r.str === RP_STR && r.od === row.od && r.do === row.do)); REPORTY.unshift({ id: uid(), obj: row.objekt_id, str: RP_STR, od: row.od, do: row.do, kdo: ME.id, h, hodnoceni: row.hodnoceni, povedlo: row.povedlo || '', nepovedlo: row.nepovedlo || '', potrebuji: row.potrebuji || '' }); }
    else { const { error } = await SB.from('reporty').upsert(row, { onConflict: 'objekt_id,stredisko,od,do' }); if (error) throw error; }
    await refresh();
  }, 'Report odeslán. Díky!');
}

/* =====================================================================
   FINANCE – jsme v zisku? (jen správce)
   ===================================================================== */
const FKAT_V = ['Tržby ubytování', 'Tržby restaurace', 'Tržby wellness', 'Tržby akce', 'Ostatní výnosy'];
const FKAT_N = ['Úplaty vlastníkům', 'Suroviny a zboží', 'Mzdy a DPP', 'Energie', 'Provize portálů a platební brány', 'Marketing', 'Údržba a opravy', 'Prádlo a úklid', 'Software a systémy', 'Nájem a pojištění', 'Ostatní náklady'];
const ym = dt => dt.toISOString().slice(0, 7);
function monthsBack(n) { const out = []; const x = new Date(); x.setDate(1); for (let i = 0; i < n; i++) { out.push(`${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}`); x.setMonth(x.getMonth() - 1); } return out; }
function overlapShare(r, m) { const ms = new Date(m + '-01T00:00:00'), me = new Date(ms.getFullYear(), ms.getMonth() + 1, 0), a = new Date(r.od + 'T00:00:00'), b = new Date(r.do + 'T00:00:00');
  const s = Math.max(a, ms), e = Math.min(b, me); if (e < s) return 0; return (Math.round((e - s) / 864e5) + 1) / (Math.round((b - a) / 864e5) + 1); }
function finMonth(obj, m) {
  const rows = [], has = (str, typ) => FINANCE.some(f => f.obj === obj && f.mesic === m && f.str === str && f.typ === typ),
    zDokladu = str => DOKLADY.some(x => x.obj === obj && x.stav !== 'zamitnuto' && dkMesic(x) === m && dkStred(x.stredisko).financni === str);   // nákupy z reportu i z dokladů by se počítaly dvakrát
  FINANCE.filter(f => f.obj === obj && f.mesic === m).forEach(f => rows.push({ str: f.str, typ: f.typ, kat: f.kat, castka: f.castka, src: f.zdroj, pozn: f.pozn }));
  // odhad z reportů, kde za středisko a měsíc nejsou účetní data
  REPORTY.filter(r => r.obj === obj).forEach(r => { const sh = overlapShare(r, m); if (!sh) return; const T = !has(r.str, 'vynos'), N = !has(r.str, 'naklad'); const n = k => (+r.h[k] || 0) * sh;
    if (r.str === 'restaurace') { if (T) rows.push({ str: 'restaurace', typ: 'vynos', kat: 'Tržby restaurace', castka: n('trzba_jidlo') + n('trzba_napoje'), src: 'report' });
      const spot = n('zasoba_zacatek') + n('nakup') - n('zasoba_konec'); if (spot && N && !zDokladu('restaurace')) rows.push({ str: 'restaurace', typ: 'naklad', kat: 'Suroviny a zboží', castka: spot, src: 'report' }); if (n('mzdy') && N) rows.push({ str: 'restaurace', typ: 'naklad', kat: 'Mzdy a DPP', castka: n('mzdy'), src: 'report' }); }
    else { if (T) rows.push({ str: r.str, typ: 'vynos', kat: 'Tržby ' + STRED[r.str].toLowerCase().split(' ')[0], castka: n('trzba'), src: 'report' }); if (n('naklady') && N && !zDokladu(r.str)) rows.push({ str: r.str, typ: 'naklad', kat: 'Ostatní náklady', castka: n('naklady'), src: 'report' }); } });
  // náklady z dokladů (portál → Doklady), pokud za měsíc nejsou náklady z účetnictví
  if (typeof dokladyNaklady === 'function' && !FINANCE.some(f => f.obj === obj && f.mesic === m && f.typ === 'naklad' && f.zdroj === 'ucetnictvi'))
    dokladyNaklady(obj, m).forEach(r => rows.push(r));
  // bez dokladů, účetnictví a reportu za měsíc by tržby ukazovaly falešný zisk (doklad zpětně zařazený z dalšího měsíce nestačí)
  const bezNakladu = !rows.some(r => r.typ === 'naklad' && !r.src.startsWith('doklady')) && !DOKLADY.some(x => x.obj === obj && x.stav !== 'zamitnuto' && dkMesic(x) === m && String(x.datum).slice(0, 7) === m);
  if (typeof pravidelneNaklady === 'function') pravidelneNaklady(obj, m).forEach(r => rows.push(r));
  // úplaty vlastníkům (garantovaný nájem) – automaticky, pokud nejsou zapsané
  if (!FINANCE.some(f => f.obj === obj && f.mesic === m && f.kat === 'Úplaty vlastníkům')) {
    const end = m + '-28', sum = UNITS.filter(u => u.obj === obj && u.since && u.since <= end && u.uplata && OBJECTS[obj]?.model === 'najem').reduce((a, u) => a + u.uplata, 0);
    if (sum) rows.push({ str: 'ubytovani', typ: 'naklad', kat: 'Úplaty vlastníkům', castka: sum, src: 'auto' });
  }
  const v = rows.filter(r => r.typ === 'vynos').reduce((a, r) => a + r.castka, 0), nk = rows.filter(r => r.typ === 'naklad').reduce((a, r) => a + r.castka, 0);
  return { rows, v, n: nk, z: v - nk, odhad: rows.some(r => !['rucne', 'import', 'ucetnictvi', 'doklady'].includes(r.src)), bezNakladu, bezTrzeb: !rows.some(r => r.typ === 'vynos') };
}
function financeView() {
  if (ME.role !== 'spravce') return '<div class="section"><div class="empty">Jen pro správce.</div></div>';
  const objs = (FIN_OBJ === 'all' ? Object.keys(OBJECTS) : [FIN_OBJ]), months = monthsBack(12);
  const cur = months[0];
  const data = months.map(m => { const vse = objs.map(o => finMonth(o, m)), per = vse.filter(x => x.rows.length && !x.bezTrzeb && !x.bezNakladu); return { m, jenTrzby: vse.some(x => !x.bezTrzeb) ? vse.reduce((a, x) => a + x.v, 0) : 0, v: per.reduce((a, x) => a + x.v, 0), n: per.reduce((a, x) => a + x.n, 0), z: per.reduce((a, x) => a + x.z, 0), odhad: per.some(x => x.odhad), per, prazdny: !per.length, bezi: m === cur }; });
  const yr = String(new Date().getFullYear()), ytd = data.filter(x => x.m.startsWith(yr) && !x.bezi && !x.prazdny), zY = ytd.reduce((a, x) => a + x.z, 0), vY = ytd.reduce((a, x) => a + x.v, 0);
  const missing = objs.filter(o => months.slice(1, 4).some(m => { const f = finMonth(o, m); return f.rows.length && f.bezTrzeb; }));
  const maxAbs = Math.max(1, ...data.map(x => Math.abs(x.z)));
  const open = FIN_OPEN && data.find(x => x.m === FIN_OPEN);
  const byStr = open ? Object.entries(open.per.flatMap(p => p.rows).reduce((a, r) => { a[r.str] ||= { v: 0, n: 0, rows: [] }; a[r.str][r.typ === 'vynos' ? 'v' : 'n'] += r.castka; a[r.str].rows.push(r); return a; }, {})) : [];
  return `<div class="section ${zY >= 0 ? '' : 'highlight'}"><h2>Jsme v zisku? ${yr}</h2><p class="sub">Počítá se ${ytd.length} uzavřených měsíců, ve kterých jsou tržby i náklady. Neúplné měsíce a resorty by zkreslily výsledek, proto v něm nejsou.</p>
    ${missing.length ? `<div class="banner warn"><span>Chybí tržby za poslední měsíce: <b>${missing.map(o => esc(OBJECTS[o].name)).join(', ')}</b>. Doplňte je importem z účetnictví nebo ať provozní vyplní report.</span></div>` : ''}
    <div class="tiles"><div class="tile"><div class="k">Výsledek ${yr} (${ytd.length} měs.)</div><div class="v tabular" style="color:${zY >= 0 ? 'var(--good)' : 'var(--critical)'}">${zY >= 0 ? '' : '−'}${fmt(Math.abs(zY))}</div></div>
      <div class="tile"><div class="k">Výnosy ${yr}</div><div class="v tabular">${fmt(vY)}</div></div>
      <div class="tile"><div class="k">Marže ${yr}</div><div class="v tabular">${vY ? Math.round(zY / vY * 100) + ' %' : '–'}</div></div>
      <div class="tile"><div class="k">Minulý měsíc</div><div class="v tabular" style="color:${data[1].z >= 0 ? 'var(--good)' : 'var(--critical)'}">${data[1].prazdny ? '–' : (data[1].z < 0 ? '−' : '') + fmt(Math.abs(data[1].z))}</div></div></div>
    <div class="bar"><div class="field"><select onchange="FIN_OBJ=this.value;FIN_OPEN=null;renderAdmin()"><option value="all">Všechny objekty</option>${Object.values(OBJECTS).map(o => `<option value="${o.id}" ${FIN_OBJ === o.id ? 'selected' : ''}>${esc(o.name)}</option>`).join('')}</select></div>
      <span class="note">Bez DPH. Tržby z Previa, Reservia a Dotykačky, náklady z Dokladů a pravidelných plateb. „Odhad“ = z reportů provozu, úplat vlastníkům nebo dokladů bez rozepsaného DPH.</span></div>
    <div class="pl">${data.slice().reverse().filter(x => !x.prazdny || x.m >= data.filter(y => !y.prazdny).map(y => y.m).sort()[0]).map(x => `<div class="plcol ${FIN_OPEN === x.m ? 'on' : ''}" onclick="FIN_OPEN='${x.m}';renderAdmin()" title="${x.m}: ${fmt(x.z)}">
      <div class="pos">${x.z > 0 ? `<i style="height:${x.z / maxAbs * 100}%"></i>` : ''}</div><div class="neg">${x.z < 0 ? `<i style="height:${-x.z / maxAbs * 100}%"></i>` : ''}</div><span>${x.m.slice(5)}/${x.m.slice(2, 4)}</span></div>`).join('')}</div>
    <div class="tscroll"><table class="t"><thead><tr><th>Měsíc</th><th class="num">Výnosy</th><th class="num">Náklady</th><th class="num">Výsledek</th><th class="num">Marže</th></tr></thead><tbody>
    ${data.map(x => `<tr style="cursor:pointer" onclick="FIN_OPEN='${x.m}';renderAdmin()"><td>${x.m.slice(5)}/${x.m.slice(0, 4)} ${x.bezi ? pill('info', 'běží') : ''}${x.prazdny ? pill('mut', x.jenTrzby ? 'chybí náklady' : 'bez tržeb') : x.odhad ? pill('mut', 'odhad') : ''}</td><td class="num">${x.prazdny ? x.jenTrzby ? fmt(x.jenTrzby) : '–' : fmt(x.v)}</td><td class="num">${x.prazdny ? '–' : fmt(x.n)}</td>
      <td class="num">${x.prazdny ? '–' : ''}${x.prazdny ? '' : `<b style="color:${x.z >= 0 ? 'var(--good)' : 'var(--critical)'}">${x.z < 0 ? '−' : ''}${fmt(Math.abs(x.z))}</b>`}</td><td class="num">${x.v ? Math.round(x.z / x.v * 100) + ' %' : '–'}</td></tr>`).join('')}</tbody></table></div></div>
    ${open ? `<div class="section"><h2>${open.m.slice(5)}/${open.m.slice(0, 4)} po střediscích</h2>${byStr.map(([s, x]) => `<div class="card"><div class="card-h"><b>${STRED[s] || s}</b> výnosy ${fmt(x.v)} · náklady ${fmt(x.n)} · <b style="color:${x.v - x.n >= 0 ? 'var(--good)' : 'var(--critical)'}">${fmt(x.v - x.n)}</b></div>
      ${x.rows.map(r => `<div class="sm">${r.typ === 'vynos' ? '+' : '−'} ${esc(r.kat)}: ${fmt(r.castka)} <span class="note">(${{ report: 'z reportu', auto: 'automaticky', rucne: 'zadáno', import: 'import', ucetnictvi: 'účetnictví', doklady: 'z dokladů', pravidelne: 'pravidelná platba', 'doklady-odhad': 'z dokladů, základ odhadem' }[r.src] || r.src})${r.pozn ? ' ' + esc(r.pozn) : ''}</span></div>`).join('')}</div>`).join('') || '<div class="empty">Žádná data.</div>'}</div>` : ''}
    <div class="section"><h2>Napojení: Previo, Reservio a Dotykačka</h2>
      <p class="sub">Tržby bez DPH za ubytování (Previo, podle nocí v měsíci), wellness (Reservio) a restauraci (Dotykačka) se načítají samy každou noc za aktuální a minulý měsíc. Náklady přijdou z Dokladů.</p>
      ${INTEG_LOG.length ? `<div class="tscroll"><table class="t"><thead><tr><th>Kdy</th><th>Zdroj</th><th>Měsíc</th><th>Výsledek</th></tr></thead><tbody>${INTEG_LOG.slice(0, 8).map(l => `<tr><td>${new Date(l.kdy).toLocaleString('cs-CZ')}</td><td>${esc(l.integrace)}</td><td>${String(l.mesic || '').slice(0, 7)}</td><td>${l.ok ? pill('ok', l.radku + ' řádků') : pill('bad', 'chyba')} <span class="sm">${esc(l.zprava || '')}</span></td></tr>`).join('')}</tbody></table></div>` : '<p class="note">Zatím neproběhlo – na Netlify chybí klíče nebo import ještě neběžel.</p>'}
      <div class="bar" style="margin-top:10px"><div class="field" style="margin:0"><input id="fi-im" type="month" value="${ym(new Date(new Date().setDate(0)))}"></div>
        <button class="btn ghost small" onclick="finImport(true)">Zkusit nanečisto</button><button class="btn small" onclick="finImport(false)">Načíst a uložit</button></div>
      <pre id="fi-im-out" class="note" style="white-space:pre-wrap"></pre></div>
    <div class="section"><h2>Zadat výnos / náklad</h2>
      <div class="row2"><div class="field"><label>Měsíc</label><input id="fi-m" type="month" value="${ym(new Date(new Date().setDate(0)))}"></div><div class="field"><label>Objekt</label><select id="fi-o">${Object.values(OBJECTS).map(o => `<option value="${o.id}">${esc(o.name)}</option>`).join('')}</select></div></div>
      <div class="row2"><div class="field"><label>Středisko</label><select id="fi-s">${Object.entries(STRED).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></div>
        <div class="field"><label>Typ</label><select id="fi-t" onchange="$('fi-k').innerHTML=(this.value==='vynos'?FKAT_V:FKAT_N).map(k=>'<option>'+k+'</option>').join('')"><option value="naklad">Náklad</option><option value="vynos">Výnos</option></select></div></div>
      <div class="row2"><div class="field"><label>Kategorie</label><select id="fi-k">${FKAT_N.map(k => `<option>${k}</option>`).join('')}</select></div><div class="field"><label>Částka bez DPH (Kč)</label><input id="fi-c" type="number" inputmode="numeric"></div></div>
      <div class="field"><label>Poznámka</label><input id="fi-p"></div><button class="btn" onclick="saveFin()">Uložit</button>
      <h2 style="margin-top:20px">Import z účetnictví (CSV)</h2>
      <p class="sub">Sloupce oddělené středníkem: <code>mesic;objekt;stredisko;typ;kategorie;castka;poznamka</code> – např. <code>2026-11;rapotin;restaurace;naklad;Energie;18500;faktura ČEZ</code>. Středisko: ubytovani, restaurace, wellness, akce, spolecne. Typ: vynos / naklad.</p>
      <input type="file" accept=".csv,text/csv" onchange="importFin(this.files[0])"></div>`;
}
async function finImport(nanecisto) {
  if (MODE === 'demo') return toast('V ukázce import neběží.');
  await run(async () => {
    const { data } = await SB.auth.getSession();
    const r = await fetch('/.netlify/functions/portal-finance-import', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + data.session.access_token }, body: JSON.stringify({ mesic: $('fi-im').value, nanecisto }) });
    const j = await r.json(); if (!r.ok) throw new Error(j.chyba || r.status);
    $('fi-im-out').textContent = j.vysledek.map(v => `${v.zdroj} ${v.mesic}: ` + (v.zapnuto === false ? 'není nastaveno' : v.chyba ? 'CHYBA ' + v.chyba : v.radky.map(x => `${x.kategorie} ${fmt(x.castka)} (${x.poznamka})`).join('; ') || 'nic') + (v.upozorneni ? '\n  Pozor: ' + [].concat(v.upozorneni).join('; ') : '')).join('\n');
    if (!nanecisto) await refresh();
  });
}
async function saveFin() {
  const c = Math.round(+$('fi-c').value); if (!c) return toast('Zadejte částku.');
  const row = { objekt_id: $('fi-o').value, stredisko: $('fi-s').value, mesic: $('fi-m').value + '-01', typ: $('fi-t').value, kategorie: $('fi-k').value, castka: c, poznamka: $('fi-p').value.trim() || null, zdroj: 'rucne' };
  await run(async () => { if (MODE === 'demo') FINANCE.push({ id: uid(), obj: row.objekt_id, str: row.stredisko, mesic: row.mesic.slice(0, 7), typ: row.typ, kat: row.kategorie, castka: c, pozn: row.poznamka || '', zdroj: 'rucne' });
    else { const { error } = await SB.from('finance').insert(row); if (error) throw error; } await refresh(); }, 'Uloženo.');
}
async function importFin(file) {
  if (!file) return; const text = await file.text(), rows = [];
  text.replace(/^﻿/, '').split(/\r?\n/).forEach((l, i) => { const c = l.split(';').map(x => x.trim().replace(/^"|"$/g, '')); if (c.length < 6 || !/^\d{4}-\d{2}/.test(c[0])) return;
    const castka = Math.round(+c[5].replace(/\s/g, '').replace(',', '.')); if (!castka || !OBJECTS[c[1]] || !STRED[c[2]] || !['vynos', 'naklad'].includes(c[3])) return;
    rows.push({ objekt_id: c[1], stredisko: c[2], mesic: c[0].slice(0, 7) + '-01', typ: c[3], kategorie: c[4] || 'Ostatní', castka, poznamka: c[6] || null, zdroj: 'import' }); });
  if (!rows.length) return toast('V souboru nejsou platné řádky.');
  if (!confirm(`Importovat ${rows.length} řádků?`)) return;
  await run(async () => { if (MODE === 'demo') rows.forEach(r => FINANCE.push({ id: uid(), obj: r.objekt_id, str: r.stredisko, mesic: r.mesic.slice(0, 7), typ: r.typ, kat: r.kategorie, castka: r.castka, pozn: r.poznamka || '', zdroj: 'import' }));
    else { const { error } = await SB.from('finance').insert(rows); if (error) throw error; } await refresh(); }, `Importováno ${rows.length} řádků.`);
}

/* =====================================================================
   ODKAZY (rozcestník Disku)
   ===================================================================== */
function odkazyView() {
  const list = ODKAZY.filter(o => !o.obj || myObjs().includes(o.obj)), kats = [...new Set(list.map(o => o.kat))];
  return `<div class="section"><h2>Odkazy – rozcestník Disku</h2><p class="sub">Tabulky a složky, které ještě žijí na Google Disku. Postupně je přesouváme do portálu (závady, sklad, pojistky, finance).</p>
    ${kats.map(k => `<div class="invroom">${esc(k)}</div><div class="linkgrid">${list.filter(o => o.kat === k).map(o => `<div class="linkitem"><a href="${odkazUrl(o.url)}" target="_blank" rel="noopener">${esc(o.nazev)}</a>${ME.role === 'spravce' ? `<button class="link-btn" onclick="delOdkaz('${q(o.id)}')">odebrat</button>` : ''}</div>`).join('')}</div>`).join('') || '<div class="empty">Zatím žádné odkazy.</div>'}
    ${ME.role === 'spravce' ? `<h2 style="margin-top:18px">Přidat odkaz</h2><div class="row2"><div class="field"><label>Název</label><input id="od-n"></div><div class="field"><label>Kategorie</label><input id="od-k" value="Provoz"></div></div>
      <div class="field"><label>URL</label><input id="od-u" placeholder="https://…"></div><button class="btn" onclick="addOdkaz()">Přidat</button>` : ''}</div>`;
}
async function addOdkaz() { const url = $('od-u').value.trim(), n = $('od-n').value.trim(); if (!/^https:\/\//.test(url) || !n) return toast('Vyplňte název a https odkaz.');
  await run(async () => { const row = { nazev: n, kategorie: $('od-k').value.trim() || 'Ostatní', url }; if (MODE === 'demo') ODKAZY.push({ id: uid(), kat: row.kategorie, nazev: n, url, role: [] }); else { const { error } = await SB.from('odkazy').insert(row); if (error) throw error; } await refresh(); }, 'Přidáno.'); }
async function delOdkaz(id) { if (!confirm('Odebrat odkaz?')) return; await run(async () => { if (MODE === 'demo') ODKAZY = ODKAZY.filter(o => o.id !== id); else { const { error } = await SB.from('odkazy').delete().eq('id', id); if (error) throw error; } await refresh(); }); }

/* =====================================================================
   OBJEKTY – nový objekt (Kouty) a kopie šablon
   ===================================================================== */
function objektyBox() {
  if (ME.role !== 'spravce') return '';
  return `<div class="section"><h2>Objekty</h2><p class="sub">Nový objekt (např. Kouty) dostane checklisty zkopírované z existujícího objektu. Postupy bez objektu platí všude, standard vybavení a kategorie se nastaví v záložce Standard.</p>
    <div class="tscroll"><table class="t"><thead><tr><th>Objekt</th><th>Model</th><th class="num">Jednotek</th><th class="num">Checklistů</th></tr></thead><tbody>
    ${Object.values(OBJECTS).map(o => `<tr><td><b>${esc(o.name)}</b><div class="sm">${esc(o.place)}</div></td><td>${esc(o.modelLabel)}</td><td class="num">${UNITS.filter(u => u.obj === o.id).length}</td><td class="num">${CHECKLISTY.filter(c => c.obj === o.id).length}</td></tr>`).join('')}</tbody></table></div>
    <div class="row2" style="margin-top:12px"><div class="field"><label>Zkopírovat checklisty z</label><select id="ob-z">${Object.values(OBJECTS).map(o => `<option value="${o.id}">${esc(o.name)}</option>`).join('')}</select></div>
      <div class="field"><label>do</label><select id="ob-d">${Object.values(OBJECTS).map(o => `<option value="${o.id}" ${o.id === 'kouty' ? 'selected' : ''}>${esc(o.name)}</option>`).join('')}</select></div></div>
    <button class="btn small" onclick="copyTemplates()">Zkopírovat</button></div>`;
}
async function copyTemplates() {
  const z = $('ob-z').value, d2 = $('ob-d').value; if (z === d2) return toast('Vyberte dva různé objekty.');
  await run(async () => {
    let n = 0;
    if (MODE === 'demo') CHECKLISTY.filter(c => c.obj === z).forEach(c => { if (!CHECKLISTY.some(x => x.obj === d2 && x.nazev === c.nazev)) { CHECKLISTY.push(Object.assign({}, c, { id: uid(), obj: d2 })); n++; } });
    else { const { data, error } = await SB.rpc('kopirovat_sablony', { p_z: z, p_do: d2 }); if (error) throw error; n = data; }
    await refresh(); toast(`Zkopírováno ${n} checklistů.`);
  });
}

/* =====================================================================
   DEMO
   ===================================================================== */
function demoRizeni() {
  const dd = n => plusDays(n), ago = h => new Date(Date.now() - h * 36e5).toISOString();
  POSTUPY = VZORY.postupy.map((p, i) => ({ id: 'p' + i, obj: null, kat: p.kategorie, nazev: p.nazev, obsah: p.obsah, role: p.role, odpovida: 'Provozní', verze: 1, stav: 'platny', revize: dd(180), zdroj: '', vzor: true, akt: ago(400) }));
  POSTUPY.push({ id: 'p-navrh', obj: 'rapotin', kat: 'restaurace', nazev: 'Snídaně – nákup podle počtu hostů (ukázka návrhu)', obsah: '> **K aktualizaci:** určit novou odpovědnou osobu.\n\n1. Den předem stáhnout z Previa počet osob na 4 dny.\n2. Počet × **1,2** = nákup.\n3. Pečivo denně.', role: ['provozni'], odpovida: 'Provozní', verze: 1, stav: 'navrh', revize: dd(20), zdroj: '', vzor: false, akt: ago(200) });
  TEAM.rapotin = TEAM.rapotin.concat([{ id: 'demo-recepce', jmeno: 'Lucie (recepce)', role: 'recepce' }, { id: 'demo-restaurace', jmeno: 'Eva (restaurace)', role: 'restaurace' }]);
  PRECTENO = POSTUPY.filter(p => p.role.includes('uklid')).map(p => ({ postup: p.id, user: 'demo-uklid', verze: 1, kdy: ago(300) }))
    .concat(['Role a kompetence: Recepční', 'Příjezd hosta (check-in)', 'Odjezd hosta (check-out)'].map(n => ({ postup: POSTUPY.find(p => p.nazev === n).id, user: 'demo-recepce', verze: 1, kdy: ago(30) })));
  CHECKLISTY = []; ['rapotin', 'vila'].forEach(o => VZORY.checklisty.forEach((c, i) => CHECKLISTY.push({ id: o + '-c' + i, obj: o, nazev: c.nazev, popis: '', role: c.role, frek: c.frekvence, den: c.den, cas: c.cas, polozky: c.polozky, aktivni: true, vzor: true })));
  PLNENI = [];
  for (let k = 1; k <= 7; k++) { const dt = new Date(); dt.setDate(dt.getDate() - k); CHECKLISTY.filter(c => c.obj === 'rapotin' && isDue(c, dt)).forEach((c, j) => { if ((k + j) % 4) PLNENI.push({ id: uid(), cl: c.id, datum: iso(dt), kdo: 'demo-' + (c.role === 'recepce' ? 'recepce' : c.role), kdy: ago(k * 24), stav: c.polozky.map(() => ({ ok: true })), pozn: '' }); }); }
  const wk = k => { const x = new Date(); x.setDate(x.getDate() - ((x.getDay() + 6) % 7) - 7 * k); const e = new Date(x); e.setDate(e.getDate() + 6); return [iso(x), iso(e)]; };
  REPORTY = [];
  Array.from({ length: 26 }, (_, i) => { const f = 1 + Math.sin(i / 2.3) * .12; return [i + 1, Math.round(92000 * f), Math.round(39000 * f), Math.round(590 * f), Math.round(50000 * f), 30500]; }).forEach(([k, j, n, h, nak, mz], i) => { const [od, doo] = wk(k);
    REPORTY.push({ id: uid(), obj: 'rapotin', str: 'restaurace', od, do: doo, kdo: 'demo-restaurace', h: { trzba_jidlo: j, trzba_napoje: n, hoste: h, zasoba_zacatek: 60000, nakup: nak, zasoba_konec: 61000 + (i % 3) * 1500, odpisy: 1200, hodiny: 260, mzdy: mz }, hodnoceni: [4, 3, 5, 3, 4, 4][i % 6],
      povedlo: ['Svatební hostina bez chyb', 'Nové polední menu – víc hostů', 'Rekordní sobota', '', 'Rychlejší výdej snídaní', ''][i % 6], nepovedlo: ['', 'Výpadek dodávky pečiva', '', 'Málo lidí na směně v neděli', '', ''][i % 6], potrebuji: i < 6 ? ['', '', '', 'Brigádníka na víkendy', '', 'Novou myčku – stará teče'][i] : '' }); });
  [612000, 548000, 701000, 812000, 865000, 590000].map((t, i) => [i + 1, 'ubytovani', { trzba: t, noci_prodane: Math.round(t / 1520), noci_k_dispozici: 1140, hoste: Math.round(t / 740), recenze: 9.1 - i % 3 * .1, stiznosti: i % 3 }]).forEach(([k, s, h]) => {
    const x = new Date(); x.setDate(1); x.setMonth(x.getMonth() - k); const e = new Date(x.getFullYear(), x.getMonth() + 1, 0);
    REPORTY.push({ id: uid(), obj: 'rapotin', str: s, od: iso(x), do: iso(e), kdo: 'demo-provozni', h, hodnoceni: 4, povedlo: 'Obsazenost víkendů přes 90 %', nepovedlo: 'Pomalé odpovědi na e-maily o víkendu', potrebuji: k === 1 ? 'Zaškolit druhou recepční' : '' }); });
  [[1, 'wellness', { trzba: 64000, rezervace: 118, naklady: 21000 }], [1, 'akce', { trzba: 182000, akce: 2, hoste: 140, naklady: 96000 }]].forEach(([k, s, h]) => { const x = new Date(); x.setDate(1); x.setMonth(x.getMonth() - k); const e = new Date(x.getFullYear(), x.getMonth() + 1, 0);
    REPORTY.push({ id: uid(), obj: 'rapotin', str: s, od: iso(x), do: iso(e), kdo: 'demo-provozni', h, hodnoceni: 4, povedlo: '', nepovedlo: '', potrebuji: '' }); });
  FINANCE = []; monthsBack(7).slice(1).forEach((m, i) => { [['ubytovani', 'naklad', 'Energie', 68000 + i * 3000], ['spolecne', 'naklad', 'Software a systémy', 14500], ['ubytovani', 'naklad', 'Provize portálů a platební brány', 61000 - i * 2000], ['ubytovani', 'naklad', 'Prádlo a úklid', 74000], ['spolecne', 'naklad', 'Marketing', 50000], ['ubytovani', 'naklad', 'Mzdy a DPP', 98000]]
    .forEach(([s, t, k, c]) => FINANCE.push({ id: uid(), obj: 'rapotin', str: s, mesic: m, typ: t, kat: k, castka: c, pozn: '', zdroj: 'import' })); });
  ODKAZY = [{ id: 'o1', kat: 'Provoz', nazev: 'Ukázka: Pojistky – přehled', url: 'https://drive.google.com/', role: [] }, { id: 'o2', kat: 'Finance', nazev: 'Ukázka: Finance Rapotín', url: 'https://drive.google.com/', role: [] }, { id: 'o3', kat: 'Finance', nazev: 'Ukázka: Faktury přijaté', url: 'https://drive.google.com/', role: [] }];
  SYSTEMY = [['rezervace', 'Previo', 'PMS – rezervace, evidence, úklidy', { recepce: 'zapis', uklid: 'cteni', provozni: 'admin' }], ['rezervace', 'Booking.com extranet', 'Rezervace a zprávy', { recepce: 'zapis', provozni: 'admin' }], ['rezervace', 'Reservio – wellness', 'Privátní wellness', { recepce: 'zapis', uklid: 'cteni', provozni: 'admin' }],
    ['pokladna', 'Dotykačka', 'Pokladna restaurace', { restaurace: 'zapis', provozni: 'admin' }], ['ucetnictvi', 'Digitoo', 'Účetní doklady', { recepce: 'zapis', restaurace: 'zapis', udrzba: 'zapis', provozni: 'admin' }], ['zamky', 'Smartkey', 'Zámky apartmánů, PINy', { recepce: 'zapis', uklid: 'cteni', provozni: 'admin' }],
    ['technika', 'Ovládání wellness', 'Sauna, vířivka', { recepce: 'cteni', udrzba: 'zapis', provozni: 'admin' }], ['ucetnictvi', 'Bankovnictví', 'Platby k autorizaci', { provozni: 'zapis' }]]
    .map(([kat, nazev, ucel, pristupy], i) => ({ id: 's' + i, kat, nazev, ucel, url: '', objekty: [], pristupy, spravce: 'Správce', navod: '' }));
  ZSABLONY = Object.entries(VZORY.zacvik).map(([role, polozky]) => ({ id: 'zs-' + role, role, obj: null, nazev: 'Zácvik – ' + (ROLE_LABEL[role] || role), polozky }));
  ZACVIK = [{ id: 'z1', user: 'demo-recepce', obj: 'rapotin', role: 'recepce', sablona: 'zs-recepce', mentor: 'demo-provozni', zacatek: dd(-2), stav: { 2: { hotovo: true, kdo: 'demo-provozni', kdy: ago(40) }, 0: { hotovo: true, kdo: 'demo-recepce', kdy: ago(44) } }, dokonceno: null }];
}
const _demoModules = demoModules;
demoModules = function () { _demoModules(); demoRizeni(); };
