/* =====================================================================
   Portál NMR – Úkoly (náhrada Trella) + úkoly z e-mailů
   Nástěnka podle stavu nebo plánu, Moje / Zadal(a) jsem / Ke kontrole / Soukromé,
   detail s checklistem, přílohami a komentáři. Navazuje na app.js, moduly.js a provoz.js.
   ===================================================================== */
let UKOLY = [], UK_KOM = [], UK_PRIL = [];
let UK_FILTR = 'moje', UK_POHLED = 'stav', UK_OSOBA = '', UK_PROJEKT = '', UK_Q = '', UK_OPEN = null, UK_EDIT = false, UK_DRAG = null;
let UK_LINK = null;
try { UK_LINK = new URLSearchParams(location.search).get('ukol') || sessionStorage.getItem('ukol-odkaz'); if (UK_LINK) sessionStorage.setItem('ukol-odkaz', UK_LINK); } catch (e) { /* bez úložiště */ }

const UK_STAV = { novy: 'Nové', resi_se: 'Řeší se', ceka: 'Čeká se', kontrola: 'Ke kontrole', hotovo: 'Hotovo', zruseno: 'Zrušeno' };
const UK_STAV_PILL = { novy: 'info', resi_se: 'warn', ceka: 'mut', kontrola: 'warn', hotovo: 'ok', zruseno: 'mut' };
const UK_PLAN = { dnes: 'Dnes', tyden: 'Tento týden', mesic: 'Tento měsíc', pozdeji: 'Později', '': 'Bez plánu' };
const UK_PRIO = { vysoka: 'Vysoká', normalni: 'Normální', nizka: 'Nízká' };
const ukOtevreny = u => !['hotovo', 'zruseno'].includes(u.stav);
const ukPoTerminu = u => ukOtevreny(u) && u.termin && u.termin < today();
const ukSpravuje = u => u.zadal === ME.id || (!u.soukromy && (ME.role === 'spravce' || (u.obj && VEDENI() && (ME.objekty || []).includes(u.obj))));
const ukLide = () => { const m = new Map(); Object.values(TEAM).forEach(l => l.forEach(p => m.set(p.id, p))); if (!m.has(ME.id)) m.set(ME.id, { id: ME.id, jmeno: ME.jmeno || 'já', role: ME.role }); return [...m.values()]; };
const ukJmeno = id => id === ME.id ? 'já' : userName(id);

/* ---------- záložky ---------- */
const _ukTabs = adminTabs;
adminTabs = function () {
  const t = _ukTabs(), i = t.findIndex(x => x[0] === 'dnes');
  t.splice(i + 1, 0, ['ukoly', 'Úkoly']);
  return t;
};
const _ukCount = tabCount;
tabCount = function (k, open) {
  if (k !== 'ukoly') return _ukCount(k, open);
  const n = UKOLY.filter(u => (u.prirazeno === ME.id && ukOtevreny(u) && u.stav !== 'kontrola' && (u.stav === 'novy' || ukPoTerminu(u) || (u.termin && u.termin <= today())))
    || (u.zadal === ME.id && u.prirazeno !== ME.id && u.stav === 'kontrola')).length;
  return n ? `<span class="cnt">${n}</span>` : '';
};
const _ukRizeni = rizeniTab;
rizeniTab = function (tab, units) { return tab === 'ukoly' ? ukolyView() : _ukRizeni(tab, units); };
RIZENI_TABS.push('ukoly');
const _ukSetTab = setAdminTab;
setAdminTab = function (t) { UK_OPEN = null; UK_EDIT = false; _ukSetTab(t); };
const _ukDefault = defaultTab;
defaultTab = function () {
  if (UK_LINK) { UK_OPEN = UK_LINK; UK_LINK = null; try { sessionStorage.removeItem('ukol-odkaz'); } catch (e) { /* */ } return 'ukoly'; }
  return _ukDefault();
};

/* ---------- načtení ---------- */
async function loadUkoly() {
  if (MODE !== 'live') return;
  try {
    const since = plusDays(-60);
    const [uk, kom, pr] = await Promise.all([
      (async () => { const { data, error } = await SB.from('ukoly').select('*').or(`stav.not.in.(hotovo,zruseno),zmeneno.gte.${since}`).order('poradi').order('vytvoreno', { ascending: false }).limit(3000); if (error) throw error; return data; })(),
      fetchAll('ukoly_komentare', '*', [['kdy']]),
      fetchAll('ukoly_prilohy', '*', [['vytvoreno']])
    ]);
    UKOLY = uk.map(ukMap); UK_KOM = kom.map(c => ({ id: c.id, ukol: c.ukol_id, autor: c.autor, jmeno: c.autor_jmeno, text: c.text, zdroj: c.zdroj, kdy: c.kdy }));
    UK_PRIL = pr.map(p => ({ id: p.id, ukol: p.ukol_id, cesta: p.cesta, nazev: p.nazev }));
  } catch (e) { console.warn('úkoly', e); }
}
const ukMap = u => ({ id: u.id, obj: u.objekt_id, projekt: u.projekt || '', nazev: u.nazev, popis: u.popis || '', stav: u.stav, plan: u.plan || '', priorita: u.priorita, termin: u.termin, zadal: u.zadal, prirazeno: u.prirazeno,
  dalsi: u.dalsi || [], soukromy: u.soukromy, checklist: u.checklist || [], zdroj: u.zdroj, emailOdkaz: u.email_odkaz, poradi: u.poradi, vytvoreno: u.vytvoreno, zmeneno: u.zmeneno, dokonceno: u.dokonceno, dokoncil: u.dokoncil });
const _ukLoad = loadModules;
loadModules = async function () { await _ukLoad(); await loadUkoly(); };

/* ---------- uložení ---------- */
function ukRow(p) {
  const m = { obj: 'objekt_id', projekt: 'projekt', nazev: 'nazev', popis: 'popis', stav: 'stav', plan: 'plan', priorita: 'priorita', termin: 'termin', prirazeno: 'prirazeno', dalsi: 'dalsi', soukromy: 'soukromy', checklist: 'checklist', poradi: 'poradi' };
  const r = {}; Object.entries(p).forEach(([k, v]) => { if (m[k]) r[m[k]] = v === '' && !['popis'].includes(k) ? null : v; }); return r;
}
async function ukUlozit(id, patch, msg) {
  return run(async () => {
    if (MODE === 'demo') {
      const u = UKOLY.find(x => x.id === id), old = Object.assign({}, u);
      if (patch.stav === 'hotovo' && u.zadal !== ME.id && u.prirazeno !== u.zadal && ME.role !== 'spravce') patch.stav = 'kontrola';
      Object.assign(u, patch, { zmeneno: new Date().toISOString() });
      if (patch.stav && patch.stav !== old.stav) { UK_KOM.push({ id: uid(), ukol: id, autor: ME.id, jmeno: '', text: 'Stav: ' + UK_STAV[patch.stav].toLowerCase(), zdroj: 'system', kdy: new Date().toISOString() }); if (patch.stav === 'hotovo') u.dokonceno = new Date().toISOString(); }
      if ('prirazeno' in patch && patch.prirazeno !== old.prirazeno) UK_KOM.push({ id: uid(), ukol: id, autor: ME.id, text: 'Předáno: ' + ukJmeno(patch.prirazeno), zdroj: 'system', kdy: new Date().toISOString() });
    } else {
      const { error } = await SB.from('ukoly').update(ukRow(patch)).eq('id', id); if (error) throw error;
    }
    await refresh();
  }, msg);
}
async function ukZalozit(p, soubory) {
  return run(async () => {
    let id;
    if (MODE === 'demo') { id = uid(); UKOLY.unshift(Object.assign({ id, stav: 'novy', plan: '', priorita: 'normalni', checklist: [], dalsi: [], zadal: ME.id, zdroj: 'portal', vytvoreno: new Date().toISOString(), zmeneno: new Date().toISOString(), poradi: 0 }, p)); }
    else {
      const { data, error } = await SB.from('ukoly').insert(ukRow(p)).select('id').single(); if (error) throw error; id = data.id;
      if (soubory && soubory.length) await ukNahrat(id, soubory, true);
      if (p.prirazeno && p.prirazeno !== ME.id && !p.soukromy) ukUpozornit(id);
    }
    await refresh(); return id;
  }, 'Úkol založen.');
}
async function ukUpozornit(id) {
  try { const { data } = await SB.auth.getSession(); await fetch('/.netlify/functions/portal-ukoly', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + data.session.access_token }, body: JSON.stringify({ ukol: id }) }); } catch (e) { console.warn(e); }
}
async function ukNahrat(id, files, tiche) {
  const go = async () => {
    for (const f of files) {
      const blob = /^image\//.test(f.type) ? await shrink(f) : f;
      const cesta = `u/${id}/${Date.now()}-${f.name.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w.-]+/g, '_').slice(-80)}`;
      if (MODE === 'demo') { UK_PRIL.push({ id: uid(), ukol: id, cesta: URL.createObjectURL(blob), nazev: f.name }); continue; }
      const { error } = await SB.storage.from('vybaveni').upload(cesta, blob, { contentType: blob.type || f.type }); if (error) throw error;
      const r = await SB.from('ukoly_prilohy').insert({ ukol_id: id, cesta, nazev: f.name }); if (r.error) throw r.error;
    }
  };
  if (tiche) return go();
  return run(async () => { await go(); await refresh(); }, 'Nahráno.');
}

/* =====================================================================
   SEZNAM / NÁSTĚNKA
   ===================================================================== */
function ukFiltrovane() {
  const qq = UK_Q.toLowerCase(), objs = myObjs();
  return UKOLY.filter(u => {
    if (u.obj && CUR_OBJ !== 'all' && u.obj !== CUR_OBJ) return false;
    if (u.obj && !objs.includes(u.obj) && u.zadal !== ME.id && u.prirazeno !== ME.id && ME.role !== 'spravce') return false;
    if (UK_FILTR === 'moje' && u.prirazeno !== ME.id && !(u.soukromy && u.zadal === ME.id) && !(u.dalsi || []).includes(ME.id)) return false;
    if (UK_FILTR === 'zadal' && !(u.zadal === ME.id && u.prirazeno && u.prirazeno !== ME.id)) return false;
    if (UK_FILTR === 'kontrola' && !(u.stav === 'kontrola' && (u.zadal === ME.id || (VEDENI() && ukSpravuje(u))))) return false;
    if (UK_FILTR === 'soukrome' && !(u.soukromy && u.zadal === ME.id)) return false;
    if (UK_FILTR === 'vse' && u.soukromy && u.zadal !== ME.id) return false;
    if (UK_OSOBA && u.prirazeno !== UK_OSOBA) return false;
    if (UK_PROJEKT && u.projekt !== UK_PROJEKT) return false;
    if (qq && !(u.nazev + ' ' + u.popis + ' ' + u.projekt).toLowerCase().includes(qq)) return false;
    if (!ukOtevreny(u) && String(u.dokonceno || u.zmeneno).slice(0, 10) < plusDays(-14)) return false;
    return true;
  });
}
function ukKarta(u) {
  const ch = u.checklist || [], hotovo = ch.filter(x => x.ok).length, kom = UK_KOM.filter(c => c.ukol === u.id && c.zdroj !== 'system').length, pr = UK_PRIL.filter(p => p.ukol === u.id).length;
  return `<div class="ukcard ${u.priorita === 'vysoka' ? 'prio' : ''} ${ukPoTerminu(u) ? 'late' : ''}" draggable="true" ondragstart="UK_DRAG='${q(u.id)}'" onclick="UK_OPEN='${q(u.id)}';UK_EDIT=false;renderAdmin();scrollTo(0,0)">
    <div class="ukname">${u.soukromy ? '🔒 ' : ''}${esc(u.nazev)}</div>
    <div class="ukmeta">${u.termin ? `<span class="${ukPoTerminu(u) ? 'bad' : u.termin <= plusDays(1) && ukOtevreny(u) ? 'warn' : ''}">${d(u.termin)}</span>` : ''}
      ${u.prirazeno && u.prirazeno !== ME.id ? `<span>→ ${esc(ukJmeno(u.prirazeno))}</span>` : ''}${u.zadal && u.zadal !== ME.id && u.prirazeno === ME.id ? `<span>od ${esc(ukJmeno(u.zadal))}</span>` : ''}
      ${u.projekt ? `<span class="tag">${esc(u.projekt)}</span>` : ''}${ch.length ? `<span>☑ ${hotovo}/${ch.length}</span>` : ''}${kom ? `<span>💬 ${kom}</span>` : ''}${pr ? `<span>📎 ${pr}</span>` : ''}${u.zdroj === 'email' ? '<span>✉</span>' : ''}
      ${UK_POHLED === 'plan' ? `<span class="pill ${UK_STAV_PILL[u.stav]}" style="font-size:10px">${UK_STAV[u.stav]}</span>` : ''}</div></div>`;
}
function ukSloupce(list) {
  if (UK_POHLED === 'plan') return ['dnes', 'tyden', 'mesic', 'pozdeji', ''].map(k => [k, UK_PLAN[k], list.filter(u => ukOtevreny(u) && (u.plan || '') === k)]).concat([['hotovo', 'Hotovo', list.filter(u => u.stav === 'hotovo')]]);
  return ['novy', 'resi_se', 'ceka', 'kontrola', 'hotovo'].map(k => [k, UK_STAV[k], list.filter(u => u.stav === k)]);
}
function ukRazeni(a, b) { return (b.priorita === 'vysoka') - (a.priorita === 'vysoka') || (a.termin || '9999').localeCompare(b.termin || '9999') || (a.poradi - b.poradi) || String(b.vytvoreno).localeCompare(String(a.vytvoreno)); }
function ukolyView() {
  if (UK_OPEN) { const u = UKOLY.find(x => x.id === UK_OPEN); if (u) return UK_EDIT ? ukForm(u) : ukDetail(u); }
  if (UK_EDIT === 'new') return ukForm(null);
  const list = ukFiltrovane().sort(ukRazeni), lide = ukLide(), projekty = [...new Set(UKOLY.map(u => u.projekt).filter(Boolean))].sort();
  const filtry = [['moje', 'Moje'], ['zadal', 'Zadal(a) jsem'], ['kontrola', `Ke kontrole${UKOLY.filter(u => u.stav === 'kontrola' && u.zadal === ME.id && u.prirazeno !== ME.id).length ? ' (' + UKOLY.filter(u => u.stav === 'kontrola' && u.zadal === ME.id && u.prirazeno !== ME.id).length + ')' : ''}`], ...(VEDENI() ? [['vse', 'Vše']] : []), ['soukrome', 'Soukromé']];
  const late = list.filter(ukPoTerminu).length;
  return `<div class="section"><div class="bar" style="justify-content:space-between"><h2 style="margin:0">Úkoly</h2>
      <div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn small" onclick="UK_EDIT='new';renderAdmin()">+ Nový úkol</button></div></div>
    <div class="filters">${filtry.map(([k, t]) => `<button class="chip ${UK_FILTR === k ? 'on' : ''}" onclick="UK_FILTR='${k}';UK_POHLED=(['moje','soukrome'].includes('${k}')?UK_POHLED:'stav');renderAdmin()">${t}</button>`).join('')}</div>
    <div class="bar">
      <div class="field" style="flex:1;min-width:160px;margin:0"><input placeholder="Hledat…" value="${esc(UK_Q)}" oninput="UK_Q=this.value;clearTimeout(window._ukq);window._ukq=setTimeout(renderAdmin,250)"></div>
      ${VEDENI() || UK_FILTR === 'zadal' ? `<div class="field" style="margin:0"><select onchange="UK_OSOBA=this.value;renderAdmin()"><option value="">Všichni řešitelé</option>${lide.map(p => `<option value="${esc(p.id)}" ${UK_OSOBA === p.id ? 'selected' : ''}>${esc(p.id === ME.id ? 'já' : p.jmeno)}</option>`).join('')}</select></div>` : ''}
      ${projekty.length ? `<div class="field" style="margin:0"><select onchange="UK_PROJEKT=this.value;renderAdmin()"><option value="">Všechny projekty</option>${projekty.map(p => `<option ${UK_PROJEKT === p ? 'selected' : ''}>${esc(p)}</option>`).join('')}</select></div>` : ''}
      ${['moje', 'soukrome'].includes(UK_FILTR) ? `<div class="seg" style="margin:0"><button class="${UK_POHLED === 'stav' ? 'on' : ''}" onclick="UK_POHLED='stav';renderAdmin()">Podle stavu</button><button class="${UK_POHLED === 'plan' ? 'on' : ''}" onclick="UK_POHLED='plan';renderAdmin()">Podle plánu</button></div>` : ''}</div>
    ${['moje', 'soukrome'].includes(UK_FILTR) || UK_OSOBA ? `<div class="ukquick"><input id="uk-rychly" placeholder="Rychle přidat úkol${UK_POHLED === 'plan' ? ' na dnes' : ''} a Enter…" onkeydown="if(event.key==='Enter')ukRychly()"></div>` : ''}
    ${late ? `<div class="banner warn"><span>Po termínu: <b>${late}</b></span></div>` : ''}
    <div class="kanban">${ukSloupce(list).map(([k, t, xs]) => `<div class="kcol" ondragover="event.preventDefault();this.classList.add('over')" ondragleave="this.classList.remove('over')" ondrop="this.classList.remove('over');ukDrop('${k}')">
      <div class="kcol-h">${t} <span class="note">${xs.length}</span></div>${xs.map(ukKarta).join('') || '<div class="kempty">–</div>'}</div>`).join('')}</div>
    <p class="note">Na počítači karty přetahujte mezi sloupci. Na mobilu kartu otevřete a změňte stav tlačítkem.${ME.role === 'spravce' ? ' E-maily, které pošlete lidem z týmu, se tu objeví samy (✉) – nechcete-li úkol, dejte do předmětu [info].' : ''}</p></div>`;
}
async function ukRychly() {
  const v = $('uk-rychly').value.trim(); if (!v) return;
  const p = { nazev: v, prirazeno: UK_OSOBA || ME.id, obj: CUR_OBJ !== 'all' ? CUR_OBJ : (UK_FILTR === 'soukrome' || ME.role === 'spravce' ? null : (ME.objekty || [])[0] || null), soukromy: UK_FILTR === 'soukrome',
    plan: UK_POHLED === 'plan' ? 'dnes' : null, projekt: UK_PROJEKT || null };
  await ukZalozit(p); setTimeout(() => $('uk-rychly') && $('uk-rychly').focus(), 50);
}
async function ukDrop(k) {
  const u = UKOLY.find(x => x.id === UK_DRAG); UK_DRAG = null; if (!u) return;
  const patch = UK_POHLED === 'plan' ? (k === 'hotovo' ? { stav: 'hotovo' } : { plan: k || null, ...(u.stav === 'hotovo' ? { stav: 'resi_se' } : {}) }) : { stav: k };
  if (patch.stav === 'hotovo' && u.stav === 'kontrola' && u.zadal !== ME.id && ME.role !== 'spravce') return toast('Hotovo potvrzuje ten, kdo úkol zadal.');
  await ukUlozit(u.id, patch, patch.stav === 'hotovo' && u.zadal !== ME.id && ME.role !== 'spravce' && u.prirazeno !== u.zadal ? 'Odesláno ke kontrole.' : null);
}

/* =====================================================================
   DETAIL
   ===================================================================== */
function ukDetail(u) {
  const ch = u.checklist || [], kom = UK_KOM.filter(c => c.ukol === u.id).sort((a, b) => String(a.kdy).localeCompare(String(b.kdy))), pr = UK_PRIL.filter(p => p.ukol === u.id);
  const resitel = u.prirazeno === ME.id || (u.dalsi || []).includes(ME.id), spr = ukSpravuje(u), mojeZadani = u.zadal === ME.id;
  const akce = [];
  if (ukOtevreny(u) && u.stav !== 'kontrola' && (resitel || spr)) {
    if (u.stav !== 'resi_se') akce.push(`<button class="btn small" onclick="ukUlozit('${q(u.id)}',{stav:'resi_se'})">Řeším</button>`);
    if (u.stav !== 'ceka') akce.push(`<button class="btn ghost small" onclick="ukCeka('${q(u.id)}')">Čeká se na…</button>`);
    akce.push(`<button class="btn ok small" onclick="ukUlozit('${q(u.id)}',{stav:'hotovo'},'${!mojeZadani && ME.role !== 'spravce' && u.prirazeno !== u.zadal ? 'Odesláno ke kontrole.' : 'Hotovo.'}')">Hotovo</button>`);
  }
  if (u.stav === 'kontrola' && (mojeZadani || ME.role === 'spravce')) akce.push(`<button class="btn ok small" onclick="ukUlozit('${q(u.id)}',{stav:'hotovo'},'Potvrzeno.')">Potvrdit hotovo</button>`, `<button class="btn ghost small" onclick="ukVratit('${q(u.id)}')">Vrátit k řešení</button>`);
  if (!ukOtevreny(u) && spr) akce.push(`<button class="btn ghost small" onclick="ukUlozit('${q(u.id)}',{stav:'resi_se'})">Znovu otevřít</button>`);
  return `<div class="section"><div class="bar"><button class="btn ghost small" onclick="UK_OPEN=null;renderAdmin()">← Úkoly</button>
      ${spr ? `<button class="btn ghost small" onclick="UK_EDIT=true;renderAdmin()">Upravit</button>` : ''}${u.emailOdkaz && mojeZadani ? `<a class="btn ghost small" href="${esc(u.emailOdkaz)}" target="_blank" rel="noopener">Otevřít e-mail</a>` : ''}</div>
    <h1 class="display" style="font-size:24px;margin:4px 0 8px">${u.soukromy ? '🔒 ' : ''}${esc(u.nazev)}</h1>
    <div class="ukinfo">${pill(UK_STAV_PILL[u.stav], UK_STAV[u.stav])}
      <span><b>Řeší:</b> ${esc(u.prirazeno ? ukJmeno(u.prirazeno) : '–')}</span><span><b>Zadal(a):</b> ${esc(ukJmeno(u.zadal))}</span>
      ${u.termin ? `<span class="${ukPoTerminu(u) ? 'bad' : ''}"><b>Termín:</b> ${d(u.termin)}</span>` : ''}${u.priorita !== 'normalni' ? `<span><b>Priorita:</b> ${UK_PRIO[u.priorita]}</span>` : ''}
      ${u.obj ? `<span>${esc(OBJECTS[u.obj]?.name || u.obj)}</span>` : ''}${u.projekt ? `<span class="tag">${esc(u.projekt)}</span>` : ''}
      ${(u.dalsi || []).length ? `<span><b>Vidí také:</b> ${u.dalsi.map(x => esc(ukJmeno(x))).join(', ')}</span>` : ''}${u.zdroj === 'email' ? '<span>✉ z e-mailu</span>' : u.zdroj === 'trello' ? '<span>z Trella</span>' : ''}</div>
    ${akce.length ? `<div class="bar" style="margin-top:12px">${akce.join('')}</div>` : ''}
    ${resitel && ukOtevreny(u) ? `<div class="bar"><span class="note">Můj plán:</span>${['dnes', 'tyden', 'mesic', 'pozdeji'].map(k => `<button class="chip ${u.plan === k ? 'on' : ''}" onclick="ukUlozit('${q(u.id)}',{plan:${u.plan === k ? 'null' : `'${k}'`}})">${UK_PLAN[k]}</button>`).join('')}</div>` : ''}
    ${u.popis ? `<div class="mdbody">${md(u.popis)}</div>` : ''}
    ${ch.length || spr || resitel ? `<h3 style="margin:16px 0 6px">Checklist ${ch.length ? `<span class="note">${ch.filter(x => x.ok).length}/${ch.length}</span>` : ''}</h3>
      ${ch.map((x, i) => `<label class="clrow"><input type="checkbox" ${x.ok ? 'checked' : ''} ${resitel || spr ? '' : 'disabled'} onchange="ukCheck('${q(u.id)}',${i},this.checked)"> <span>${esc(x.text)}</span></label>`).join('')}
      ${resitel || spr ? `<div class="ukquick" style="margin-top:6px"><input id="uk-bod" placeholder="Přidat bod a Enter…" onkeydown="if(event.key==='Enter')ukBod('${q(u.id)}')"></div>` : ''}` : ''}
    <h3 style="margin:16px 0 6px">Přílohy</h3>
    <div class="ukpril" id="uk-pril">${pr.map(p => `<a href="#" onclick="ukOtevritPrilohu('${q(p.cesta)}');return false">📎 ${esc(p.nazev || p.cesta.split('/').pop())}</a>`).join('') || '<span class="note">žádné</span>'}</div>
    <label class="btn ghost small" style="margin-top:8px;display:inline-block">Přidat soubor / fotku<input type="file" multiple hidden onchange="ukNahrat('${q(u.id)}',[...this.files])"></label>
    <h3 style="margin:18px 0 6px">Komentáře a historie</h3>
    <div class="ukkom">${kom.map(c => c.zdroj === 'system' ? `<div class="ukk sys">${esc(c.jmeno || ukJmeno(c.autor))} · ${esc(c.text)} · ${new Date(c.kdy).toLocaleString('cs-CZ', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' })}</div>`
      : `<div class="ukk ${c.autor === ME.id ? 'me' : ''}"><div class="sm"><b>${esc(c.autor ? ukJmeno(c.autor) : c.jmeno || '?')}</b> · ${new Date(c.kdy).toLocaleString('cs-CZ', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' })}${c.zdroj === 'email' ? ' · ✉' : ''}</div><div style="white-space:pre-wrap">${esc(c.text)}</div></div>`).join('') || '<div class="note">Zatím nic.</div>'}</div>
    <div class="field" style="margin-top:8px"><textarea id="uk-kom" placeholder="Napsat komentář…" style="min-height:70px"></textarea></div>
    <button class="btn small" onclick="ukKomentar('${q(u.id)}')">Odeslat</button>
    ${mojeZadani || ME.role === 'spravce' ? `<button class="btn danger small" style="margin-left:8px" onclick="ukSmazat('${q(u.id)}')">Smazat úkol</button>` : ''}</div>`;
}
async function ukOtevritPrilohu(cesta) { try { window.open(await signed(cesta), '_blank'); } catch (e) { toast('Chyba: ' + e.message); } }
async function ukCheck(id, i, on) { const u = UKOLY.find(x => x.id === id), ch = (u.checklist || []).map((x, j) => j === i ? Object.assign({}, x, { ok: on }) : x); await ukUlozit(id, { checklist: ch }); }
async function ukBod(id) { const v = $('uk-bod').value.trim(); if (!v) return; const u = UKOLY.find(x => x.id === id); await ukUlozit(id, { checklist: (u.checklist || []).concat([{ text: v, ok: false }]) }); setTimeout(() => $('uk-bod') && $('uk-bod').focus(), 50); }
async function ukCeka(id) { const na = prompt('Na co / na koho se čeká?'); if (na === null) return; await ukUlozit(id, { stav: 'ceka' }); if (na.trim()) await ukKomentarText(id, 'Čeká se: ' + na.trim()); }
async function ukVratit(id) { const proc = prompt('Co je potřeba dodělat?'); if (proc === null) return; await ukUlozit(id, { stav: 'resi_se' }, 'Vráceno k řešení.'); if (proc.trim()) await ukKomentarText(id, 'Vráceno: ' + proc.trim()); }
async function ukKomentar(id) { const t = $('uk-kom').value.trim(); if (!t) return; await ukKomentarText(id, t); }
async function ukKomentarText(id, t) {
  await run(async () => {
    if (MODE === 'demo') UK_KOM.push({ id: uid(), ukol: id, autor: ME.id, text: t, zdroj: 'portal', kdy: new Date().toISOString() });
    else { const { error } = await SB.from('ukoly_komentare').insert({ ukol_id: id, autor: ME.id, autor_jmeno: ME.jmeno || null, text: t }); if (error) throw error; }
    await refresh();
  });
}
async function ukSmazat(id) { if (!confirm('Smazat úkol včetně komentářů?')) return; await run(async () => { if (MODE === 'demo') UKOLY = UKOLY.filter(u => u.id !== id); else { const { error } = await SB.from('ukoly').delete().eq('id', id); if (error) throw error; } UK_OPEN = null; await refresh(); }, 'Smazáno.'); }

/* ---------- formulář ---------- */
function ukForm(u) {
  const x = u || { nazev: '', popis: '', prirazeno: UK_FILTR === 'zadal' && UK_OSOBA ? UK_OSOBA : (UK_FILTR === 'zadal' ? '' : ME.id), obj: CUR_OBJ !== 'all' ? CUR_OBJ : (ME.role === 'spravce' ? '' : (ME.objekty || [])[0] || ''), projekt: UK_PROJEKT, termin: '', priorita: 'normalni', plan: '', soukromy: UK_FILTR === 'soukrome', dalsi: [], checklist: [] };
  const lide = ukLide(), projekty = [...new Set(UKOLY.map(v => v.projekt).filter(Boolean))].sort();
  return `<div class="section"><div class="bar"><button class="btn ghost small" onclick="UK_EDIT=false;renderAdmin()">← Zpět</button></div>
    <h2>${u ? 'Upravit úkol' : 'Nový úkol'}</h2>
    <div class="field"><label>Co je potřeba udělat</label><input id="uf-n" value="${esc(x.nazev)}" placeholder="např. Doplnit obraz u ping-pongu"></div>
    <div class="row2"><div class="field"><label>Komu</label><select id="uf-p"><option value="">– nikomu –</option>${lide.map(p => `<option value="${esc(p.id)}" ${x.prirazeno === p.id ? 'selected' : ''}>${esc(p.id === ME.id ? 'mně' : p.jmeno)}${p.role ? ' · ' + (ROLE_LABEL[p.role] || p.role) : ''}</option>`).join('')}</select></div>
      <div class="field"><label>Termín</label><input id="uf-t" type="date" value="${esc(x.termin || '')}"></div></div>
    <div class="row2"><div class="field"><label>Objekt</label><select id="uf-o">${ME.role === 'spravce' || x.soukromy ? '<option value="">Firma / bez objektu</option>' : ''}${adminObjects().map(o => `<option value="${o.id}" ${x.obj === o.id ? 'selected' : ''}>${esc(o.name)}</option>`).join('')}</select></div>
      <div class="field"><label>Projekt / skupina</label><input id="uf-pr" list="uf-prl" value="${esc(x.projekt || '')}" placeholder="např. Restaurace, Kouty, Weby"><datalist id="uf-prl">${projekty.map(p => `<option value="${esc(p)}">`).join('')}</datalist></div></div>
    <div class="row2"><div class="field"><label>Priorita</label><select id="uf-pri">${Object.entries(UK_PRIO).map(([k, v]) => `<option value="${k}" ${x.priorita === k ? 'selected' : ''}>${v}</option>`).join('')}</select></div>
      <div class="field"><label>Plán</label><select id="uf-pl"><option value="">–</option>${['dnes', 'tyden', 'mesic', 'pozdeji'].map(k => `<option value="${k}" ${x.plan === k ? 'selected' : ''}>${UK_PLAN[k]}</option>`).join('')}</select></div></div>
    <div class="field"><label>Podrobnosti</label><textarea id="uf-d" style="min-height:140px">${esc(x.popis)}</textarea></div>
    ${u ? '' : `<div class="field"><label>Checklist (každý bod na řádek, nepovinné)</label><textarea id="uf-ch" style="min-height:70px"></textarea></div>
      <div class="field"><label>Fotky / soubory</label><input id="uf-f" type="file" multiple></div>`}
    <div class="field"><label>Vidí také</label><div class="checks">${lide.filter(p => p.id !== ME.id).map(p => `<label><input type="checkbox" class="uf-da" value="${esc(p.id)}" ${(x.dalsi || []).includes(p.id) ? 'checked' : ''}> ${esc(p.jmeno)}</label>`).join('') || '<span class="note">–</span>'}</div></div>
    <label class="checks" style="margin-bottom:12px"><label><input type="checkbox" id="uf-s" ${x.soukromy ? 'checked' : ''}> 🔒 Soukromý (vidím jen já)</label></label>
    <button class="btn" onclick="ukUlozitForm(${u ? `'${q(u.id)}'` : 'null'})">${u ? 'Uložit' : 'Založit úkol'}</button></div>`;
}
async function ukUlozitForm(id) {
  const p = { nazev: $('uf-n').value.trim(), prirazeno: $('uf-p').value || null, termin: $('uf-t').value || null, obj: $('uf-o').value || null, projekt: $('uf-pr').value.trim() || null,
    priorita: $('uf-pri').value, plan: $('uf-pl').value || null, popis: $('uf-d').value.trim(), soukromy: $('uf-s').checked, dalsi: [...document.querySelectorAll('.uf-da:checked')].map(i => i.value) };
  if (!p.nazev) return toast('Napište, co je potřeba udělat.');
  if (p.soukromy && p.prirazeno && p.prirazeno !== ME.id) return toast('Soukromý úkol nemůžete zadat někomu jinému.');
  if (!p.obj && ME.role !== 'spravce' && !p.soukromy) return toast('Vyberte objekt.');
  if (id) { await ukUlozit(id, p, 'Uloženo.'); UK_EDIT = false; renderAdmin(); return; }
  p.checklist = ($('uf-ch').value || '').split('\n').map(s => s.trim()).filter(Boolean).map(text => ({ text, ok: false }));
  const files = [...($('uf-f').files || [])];
  const nid = await ukZalozit(p, files);
  if (MODE === 'demo' && files.length) await ukNahrat(nid, files, true);
  UK_EDIT = false; UK_OPEN = nid; renderAdmin();
}

/* ---------- Dnes ---------- */
function ukolyDnes() {
  const moje = UKOLY.filter(u => u.prirazeno === ME.id && ukOtevreny(u) && u.stav !== 'kontrola' && (ukPoTerminu(u) || (u.termin && u.termin <= plusDays(2)) || u.plan === 'dnes' || u.stav === 'novy')).sort(ukRazeni);
  const kontrola = UKOLY.filter(u => u.stav === 'kontrola' && u.zadal === ME.id && u.prirazeno !== ME.id);
  const zadane = UKOLY.filter(u => u.zadal === ME.id && u.prirazeno && u.prirazeno !== ME.id && ukPoTerminu(u));
  if (!moje.length && !kontrola.length && !zadane.length) return '';
  const blok = (t, xs, f) => xs.length ? `<div class="ukdnes"><div class="invroom">${t}</div>${xs.slice(0, 8).map(ukKarta).join('')}${xs.length > 8 ? `<button class="link-btn" onclick="UK_FILTR='${f}';setAdminTab('ukoly')">a dalších ${xs.length - 8} →</button>` : ''}</div>` : '';
  return `<div class="section"><h2>Úkoly</h2>${blok('Moje – na řadě', moje, 'moje')}${blok('Ke kontrole', kontrola, 'kontrola')}${blok('Zadal(a) jsem – po termínu', zadane, 'zadal')}</div>`;
}

/* ---------- demo ---------- */
function demoUkoly() {
  const dd = n => plusDays(n), ago = h => new Date(Date.now() - h * 36e5).toISOString();
  const U = (nazev, prirazeno, extra) => Object.assign({ id: uid(), obj: 'rapotin', projekt: '', nazev, popis: '', stav: 'novy', plan: '', priorita: 'normalni', termin: null, zadal: 'demo-spravce', prirazeno, dalsi: [], soukromy: false, checklist: [], zdroj: 'portal', vytvoreno: ago(30), zmeneno: ago(5), poradi: 0 }, extra);
  UKOLY = [
    U('Doplnit obraz u ping-pongu a srovnat obrazy u baru', 'demo-provozni', { zdroj: 'email', termin: dd(-1), popis: 'U ping-pongu chybí obraz – dal bych tam historickou podobu zámečku. Jeden obraz u baru je nakřivo.\n\nTiskárnu z okna přesunout jinam.', stav: 'resi_se' }),
    U('Burger do stálé nabídky', 'demo-restaurace', { zdroj: 'email', projekt: 'Restaurace', stav: 'kontrola', popis: 'Burger měl dobrý ohlas – přidat do stálé nabídky, bude na banneru.', dokoncil: 'demo-restaurace' }),
    U('Týdenní menu nahrát do online menu', 'demo-restaurace', { projekt: 'Restaurace', termin: dd(0), checklist: [{ text: 'Polévky', ok: true }, { text: 'Hlavní jídla', ok: false }, { text: 'Ceny', ok: false }] }),
    U('Návod na zprávy v rezervaci wellness – zaškolit recepci', 'demo-provozni', { zdroj: 'email', termin: dd(3), dalsi: ['demo-recepce'] }),
    U('Cena privátního wellness pro 4+ osob (prádlo)', 'demo-provozni', { termin: dd(5), priorita: 'vysoka' }),
    U('Měsíční přehled provozu za listopad', 'demo-provozni', { termin: dd(-6), priorita: 'vysoka', stav: 'novy' }),
    U('Zkontrolovat kapající baterii 267/3 po opravě', 'demo-recepce', { zadal: 'demo-provozni', termin: dd(1) }),
    U('Objednat mrazák a lednici do kuchyně', 'demo-restaurace', { projekt: 'Restaurace', stav: 'ceka', termin: dd(7) }),
    U('Podepsat smlouvu – kávovar', 'demo-spravce', { obj: null, soukromy: true, plan: 'dnes', projekt: 'Smlouvy' }),
    U('Kouty – rozpočet vybavení apartmánů', 'demo-spravce', { obj: null, soukromy: true, plan: 'tyden', projekt: 'Kouty' }),
    U('Web restaurace – texty a fotky', 'demo-spravce', { obj: null, soukromy: true, plan: 'mesic', projekt: 'Weby' }),
    U('Otevírací doba od 30. 12.', 'demo-provozni', { stav: 'hotovo', dokonceno: ago(20), dalsi: ['demo-restaurace'] })
  ];
  UK_KOM = [
    { id: uid(), ukol: UKOLY[1].id, autor: 'demo-restaurace', text: 'Burger máme v plánu do nového lístku. Do té doby burgerový víkend – 3 druhy. Bulky udržíme, až dorazí mrazák.', zdroj: 'email', kdy: ago(20) },
    { id: uid(), ukol: UKOLY[1].id, autor: 'demo-restaurace', text: 'Stav: ke kontrole', zdroj: 'system', kdy: ago(19) },
    { id: uid(), ukol: UKOLY[0].id, autor: 'demo-provozni', text: 'Obraz objednán v tiskárně, dorazí ve čtvrtek.', zdroj: 'portal', kdy: ago(4) }
  ];
  UK_PRIL = [];
}
const _ukDemo = demoModules;
demoModules = function () { _ukDemo(); demoUkoly(); };

boot();
