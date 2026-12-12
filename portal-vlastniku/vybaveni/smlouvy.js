/* Smlouvy bytů a vyúčtování vlastníkům (migrace 015).
   ES modul: ven jde jen to, co je v Object.assign(window, …) na konci. Částky počítá databáze; výpočet níže slouží jen ukázce. */

const TYPY = { garance: 'Garantovaná úplata', podil: 'Podíl z tržeb', pool: 'Pool' };
const DRUHY = { uplata: 'Jiná měsíční úplata', mesicne: 'Každý měsíc navíc (+) nebo méně (−)', jednorazove: 'Jednorázově (+ nebo −)' };
const SKUPINY = [['uplata', 'Úplata', ['uplata', 'akce']], ['vybaveni', 'Vybavení', ['vybaveni']], ['pobyty', 'Pobyty', ['pobyt', 'snizeni']], ['ostatni', 'Ostatní', ['oprava', 'prevod']]];

let smlouvy = [], uzavrena = [], uplaty = {}, opravy = [];
let mesic = null, prehled = null, nacita = 0, otevreny = null, uprava = null, akceU = null, opravaO = false, preskocene = [];

const castka = n => n < 0 ? '−' + fmt(-n) : fmt(n);
const mesicText = m => { const [y, x] = m.split('-'); return `${+x}/${y}`; };
const posledniDen = m => { const [y, x] = m.split('-').map(Number); return `${m}-${new Date(y, x, 0).getDate()}`; };
const soucet = (radky, druhy) => radky.filter(r => druhy.includes(r.druh)).reduce((a, r) => a + r.castka, 0);
const platiDne = (s, den) => s.od <= den && (!s.do || s.do >= den);
const obdobi = x => `${d(x.od)} – ${x.do ? d(x.do) : 'dosud'}`;
const rpc = async (f, p) => { const { data, error } = await SB.rpc(f, p); if (error) throw error; return data; };
const ok = r => { if (r.error) throw r.error; return r.data; };

/* ---------- načtení ---------- */
const doplnitNacteni = loadModules;
loadModules = async function () {
  await doplnitNacteni();
  if (MODE !== 'live' || !ME) return;
  prehled = null;
  try {
    const rok = monthsBack(12);
    const [s, v, u] = await Promise.all([
      VEDENI() ? fetchAll('smlouvy', '*, smlouvy_akce(*)', [['od', false], ['id']]) : [],
      fetchAll('vyuctovani', 'id, jednotka_id, mesic, radky, k_vyplate, zaplaceno', [['mesic', false], ['id']]),
      ME.role === 'spravce' ? rpc('uplaty_mesicne', { p_od: rok[11] + '-01', p_do: rok[0] + '-01' }) : []
    ]);
    smlouvy = s.map(x => ({ id: x.id, unit: x.jednotka_id, typ: x.typ, od: x.od, do: x.do, uplata: x.uplata_mesicni, procento: x.pravidla?.procento ?? null, nociH: x.noci_hlavni, nociM: x.noci_mimo, nociC: x.noci_celkem, poznamka: x.poznamka || '',
      akce: (x.smlouvy_akce || []).map(a => ({ id: a.id, nazev: a.nazev, druh: a.druh, castka: a.castka, od: a.od, do: a.do })).sort((a, b) => a.od < b.od ? -1 : 1) }));
    uzavrena = v.map(x => ({ id: x.id, unit: x.jednotka_id, mesic: x.mesic.slice(0, 7), radky: x.radky, kVyplate: x.k_vyplate, zaplaceno: x.zaplaceno }));
    uplaty = {}; u.forEach(x => uplaty[x.objekt_id + '|' + x.mesic.slice(0, 7)] = x.castka);
  } catch (e) { console.warn(e); }
};
/* úplaty vlastníkům do zisku a ztráty */
const uplatyZa = (obj, m) => MODE === 'demo'
  ? UNITS.filter(u => u.obj === obj).reduce((a, u) => a + soucet(ukazkaRadky(u, m), ['uplata', 'akce']), 0) : uplaty[obj + '|' + m] || 0;

/* ---------- smlouvy v detailu bytu ---------- */
function smlouvyByt(u) {
  if (!VEDENI()) return '';
  const spr = ME.role === 'spravce', moje = smlouvy.filter(s => s.unit === u.id).sort((a, b) => a.od < b.od ? 1 : -1), dnes = today();
  const karta = s => {
    if (uprava === s.id) return formSmlouvy(u, s);
    const stav = platiDne(s, dnes) ? ['ok', 'Platí'] : s.od > dnes ? ['info', 'Začne ' + d(s.od)] : ['mut', 'Skončila'];
    const noci = s.nociC != null ? `${s.nociC} nocí ročně` : s.nociH != null ? `${s.nociH} v hlavní sezóně a ${s.nociM} mimo ni` : 'podle resortu';
    return `<div class="sm-karta"><div class="sm-hlava"><b>${TYPY[s.typ]}</b><span class="pill ${stav[0]}">${esc(stav[1])}</span>${spr ? `<button class="btn ghost small" onclick="smUpravit('${q(s.id)}')">Upravit</button>` : ''}</div>
      <dl class="bytudaje"><div><dt>Platnost</dt><dd>${obdobi(s)}</dd></div>${s.typ === 'garance' ? `<div><dt>Úplata za měsíc</dt><dd>${fmt(s.uplata)}</dd></div>` : s.procento != null ? `<div><dt>Podíl vlastníka</dt><dd>${String(s.procento).replace('.', ',')} %</dd></div>` : ''}
      <div><dt>Vlastní noci</dt><dd>${noci}</dd></div>${s.poznamka ? `<div><dt>Interní poznámka</dt><dd>${esc(s.poznamka)}</dd></div>` : ''}</dl>
      ${s.akce.length ? `<ul class="sm-akce">${s.akce.map(a => `<li><span><b>${esc(a.nazev)}</b><br>${DRUHY[a.druh]}: ${castka(a.castka)}, ${a.druh === 'jednorazove' ? mesicText(a.od.slice(0, 7)) : obdobi(a)}</span>${spr ? `<button class="link-btn" onclick="smAkceSmazat('${q(a.id)}')">Odebrat</button>` : ''}</li>`).join('')}</ul>` : ''}
      ${spr && s.typ === 'garance' ? (akceU === s.id ? formAkce(s) : `<button class="link-btn" onclick="smAkce('${q(s.id)}')">Přidat akci nebo výjimku</button>`) : ''}</div>`;
  };
  return `<div class="section"><h2>Smlouva a úplata</h2>
    ${moje.map(karta).join('') || (uprava === 'nova' ? '' : '<div class="empty">Byt zatím nemá smlouvu, výplata se proto nepočítá.</div>')}
    ${uprava === 'nova' ? formSmlouvy(u, null) : spr ? `<button class="btn ${moje.length ? 'ghost ' : ''}small" onclick="smUpravit('nova')">${moje.length ? 'Přidat navazující smlouvu' : 'Přidat smlouvu'}</button>` : ''}</div>`;
}
const pole = (id, popis, hodnota, typ = 'text', dalsi = '') => `<div class="field"><label for="${id}">${popis}</label><input id="${id}" type="${typ}" value="${esc(hodnota ?? '')}" ${dalsi}></div>`;
const cislo = id => { const v = $(id)?.value.trim(); return v ? Number(v.replace(',', '.')) : null; };
function formSmlouvy(u, s) {
  const x = s || { typ: OBJECTS[u.obj]?.model === 'pool' ? 'pool' : 'garance', od: u.since || today() }, typ = x._typ || x.typ, uzav = s && uzavrena.some(v => v.unit === u.id);
  return `<div class="sm-karta"><h3>${s ? 'Upravit smlouvu' : 'Nová smlouva'}</h3>
    ${uzav ? '<p class="sub">Už uzavřené měsíce se úpravou nezmění.</p>' : ''}
    <div class="row2"><div class="field"><label for="sm-typ">Typ</label><select id="sm-typ" onchange="smTyp()">${Object.entries(TYPY).map(([k, t]) => `<option value="${k}" ${k === typ ? 'selected' : ''}>${t}</option>`).join('')}</select></div>
      <div id="sm-g" ${typ === 'garance' ? '' : 'hidden'}>${pole('sm-uplata', 'Úplata za měsíc (Kč)', x.uplata, 'number', 'min="0" inputmode="numeric"')}</div>
      <div id="sm-p" ${typ === 'garance' ? 'hidden' : ''}>${pole('sm-procento', 'Podíl vlastníka (%)', x.procento, 'number', 'min="0" max="100" step="0.01" inputmode="decimal"')}</div></div>
    <p class="note" id="sm-pn" ${typ === 'garance' ? 'hidden' : ''}>Smlouvu si portál uloží, výplatu u podílu a poolu ale zatím nepočítá.</p>
    <div class="row2">${pole('sm-od', 'Úplata náleží od', x.od, 'date')}${pole('sm-do', 'Platí do (prázdné = bez konce)', x.do, 'date')}</div>
    <p class="sub">Vlastní noci vyplňte, jen když se liší od resortu: buď celkem za rok, nebo zvlášť pro sezóny.</p>
    <div class="row3">${pole('sm-nc', 'Celkem', x.nociC, 'number', 'min="0" inputmode="numeric"')}${pole('sm-nh', 'V hlavní sezóně', x.nociH, 'number', 'min="0" inputmode="numeric"')}${pole('sm-nm', 'Mimo sezónu', x.nociM, 'number', 'min="0" inputmode="numeric"')}</div>
    ${pole('sm-pozn', 'Interní poznámka (vlastník ji nevidí)', x.poznamka)}
    <div class="acts"><button class="btn" onclick="smUlozit('${q(u.id)}')">Uložit smlouvu</button><button class="btn ghost" onclick="smUpravit(null)">Zrušit</button>${s && !uzav ? `<button class="btn ghost" onclick="smSmazat('${q(s.id)}')">Smazat</button>` : ''}</div></div>`;
}
function smTyp() { const g = $('sm-typ').value === 'garance'; $('sm-g').hidden = !g; $('sm-p').hidden = $('sm-pn').hidden = g; }
function smUpravit(id) { uprava = id; akceU = null; renderAdmin(); }
async function smUlozit(unit) {
  const typ = $('sm-typ').value, n = { typ, od: $('sm-od').value, do: $('sm-do').value || null, uplata: typ === 'garance' ? cislo('sm-uplata') : null, procento: typ === 'garance' ? null : cislo('sm-procento'), nociC: cislo('sm-nc'), nociH: cislo('sm-nh'), nociM: cislo('sm-nm'), poznamka: $('sm-pozn').value.trim() };
  if (!n.od) return toast('Vyplňte, odkdy smlouva platí.');
  if (n.do && n.do < n.od) return toast('Konec smlouvy je dřív než začátek.');
  if (typ === 'garance' && n.uplata == null) return toast('Vyplňte úplatu za měsíc.');
  if (n.nociC != null && (n.nociH != null || n.nociM != null)) return toast('Noci vyplňte buď celkem, nebo zvlášť pro sezóny.');
  if ((n.nociH == null) !== (n.nociM == null)) return toast('Vyplňte noci v hlavní sezóně i mimo ni.');
  const kryje = smlouvy.find(s => s.unit === unit && s.id !== uprava && s.od <= (n.do || '9999') && (s.do || '9999') >= n.od);
  if (kryje) return toast(`Překrývá se se smlouvou ${obdobi(kryje)}. Nejdřív jí nastavte konec.`, 6000);
  const nova = uprava === 'nova', puv = smlouvy.find(s => s.id === uprava);
  await run(async () => {
    if (MODE === 'demo') { if (nova) smlouvy.push({ ...n, id: uid(), unit, akce: [] }); else Object.assign(puv, n); Object.assign(unitById(unit), { nociH: n.nociH, nociM: n.nociM, nociC: n.nociC }); }
    else {
      const row = { typ, od: n.od, do: n.do, uplata_mesicni: n.uplata, pravidla: n.procento == null ? {} : { procento: n.procento }, noci_celkem: n.nociC, noci_hlavni: n.nociH, noci_mimo: n.nociM, poznamka: n.poznamka || null };
      ok(nova ? await SB.from('smlouvy').insert({ ...row, jednotka_id: unit }) : await SB.from('smlouvy').update(row).eq('id', uprava));
    }
    uprava = null; await refresh();
  }, 'Smlouva uložena.');
}
async function smSmazat(id) {
  if (!confirm('Smazat smlouvu i s jejími akcemi?')) return;
  await run(async () => { if (MODE === 'demo') smlouvy = smlouvy.filter(s => s.id !== id); else ok(await SB.from('smlouvy').delete().eq('id', id)); uprava = null; await refresh(); }, 'Smlouva smazána.');
}
function formAkce(s) {
  return `<div class="sm-form">${pole('sa-nazev', 'Název akce (vlastník ho uvidí ve vyúčtování)', '')}
    <div class="row2"><div class="field"><label for="sa-druh">Co se mění</label><select id="sa-druh" onchange="$('sa-do-w').hidden=this.value==='jednorazove'">${Object.entries(DRUHY).map(([k, t]) => `<option value="${k}">${t}</option>`).join('')}</select></div>${pole('sa-castka', 'Částka (Kč)', '', 'number', 'step="1"')}</div>
    <div class="row2">${pole('sa-od', 'Od', today(), 'date')}<div id="sa-do-w">${pole('sa-do', 'Do (prázdné = bez konce)', '', 'date')}</div></div>
    <div class="acts"><button class="btn small" onclick="smAkceUlozit('${q(s.id)}')">Přidat</button><button class="btn ghost small" onclick="smAkce(null)">Zrušit</button></div></div>`;
}
function smAkce(id) { akceU = id; renderAdmin(); }
async function smAkceUlozit(id) {
  const druh = $('sa-druh').value, a = { nazev: $('sa-nazev').value.trim(), druh, castka: Math.round(cislo('sa-castka') ?? NaN), od: $('sa-od').value, do: druh === 'jednorazove' ? null : $('sa-do').value || null };
  if (!a.nazev || Number.isNaN(a.castka) || !a.od) return toast('Vyplňte název, částku a datum.');
  if (druh === 'uplata' && a.castka < 0) return toast('Úplata nemůže být záporná.');
  if (a.do && a.do < a.od) return toast('Konec akce je dřív než začátek.');
  await run(async () => { if (MODE === 'demo') smlouvy.find(s => s.id === id).akce.push({ ...a, id: uid() }); else ok(await SB.from('smlouvy_akce').insert({ ...a, smlouva_id: id })); akceU = null; await refresh(); }, 'Akce přidána.');
}
async function smAkceSmazat(id) {
  if (!confirm('Odebrat akci ze smlouvy? Uzavřené měsíce se nezmění.')) return;
  await run(async () => { if (MODE === 'demo') smlouvy.forEach(s => s.akce = s.akce.filter(a => a.id !== id)); else ok(await SB.from('smlouvy_akce').delete().eq('id', id)); await refresh(); }, 'Akce odebrána.');
}

/* ---------- výplaty ---------- */
async function nactiPrehled() {
  const ja = ++nacita, m = mesic;
  await null;      // volá se z vykreslování, překreslit se smí až po něm
  try {
    const r = MODE === 'demo' ? ukazkaPrehled(m) : (await rpc('vyuctovani_prehled', { p_mesic: m + '-01' })).map(x => ({ unit: x.jednotka_id, id: x.vyuctovani_id, typ: x.typ, vlastnik: x.vlastnik || '', radky: x.radky || [], kVyplate: x.k_vyplate, uzavreno: !!x.uzavreno, zaplaceno: x.zaplaceno }));
    if (ja === nacita) prehled = { mesic: m, r };
  } catch (e) { if (ja === nacita) prehled = { mesic: m, r: [], chyba: e.message || String(e) }; }
  if (ja === nacita && ADMIN_TAB === 'vyplaty') renderAdmin();
}
const viditelne = () => { const ids = new Set(adminUnits().map(u => u.id)); return prehled.r.filter(x => ids.has(x.unit)); };
vyplatyView = function () {
  mesic ||= monthsBack(2)[1];       // vyplácí se zpětně
  const mesice = monthsBack(12), hl = `<div class="section"><h2>Výplaty vlastníkům za ${mesicText(mesic)}</h2>
    <div class="bar"><div class="field"><label for="vy-mesic">Měsíc</label><select id="vy-mesic" onchange="vyMesic(this.value)">${mesice.map(m => `<option value="${m}" ${m === mesic ? 'selected' : ''}>${mesicText(m)}</option>`).join('')}</select></div>`;
  if (!prehled || prehled.mesic !== mesic) { nactiPrehled(); return hl + '</div><div class="empty">Počítám výplaty…</div></div>'; }
  if (prehled.chyba) return hl + `</div><div class="banner warn"><span>Výplaty se nepodařilo načíst: ${esc(prehled.chyba)}</span></div></div>`;
  const r = viditelne(), otevrene = r.filter(x => !x.uzavreno && x.typ === 'garance'), nezapl = r.filter(x => x.uzavreno && x.kVyplate > 0 && !x.zaplaceno), bez = r.filter(x => !x.typ);
  const bunka = n => n ? castka(n) : '–', celkem = druhy => r.reduce((a, x) => a + soucet(x.radky, druhy), 0), kv = r.reduce((a, x) => a + Math.max(0, x.kVyplate || 0), 0);
  const stav = x => !x.typ ? ['warn', 'Chybí smlouva'] : x.typ !== 'garance' ? ['mut', TYPY[x.typ] + ', zatím nepočítáme'] : x.zaplaceno ? ['ok', 'Vyplaceno ' + d(x.zaplaceno)] : x.uzavreno ? (x.kVyplate < 0 ? ['mut', 'Uzavřeno, převede se dál'] : ['info', 'Uzavřeno, čeká na výplatu']) : ['mut', 'Předběžně'];
  return hl + `<button class="btn ghost small" onclick="vyExport()" ${r.length ? '' : 'disabled'}>Stáhnout pro účetní (CSV)</button><button class="btn ghost small" onclick="vyOprava(true)">Zapsat opravu</button>
      ${nezapl.length ? `<button class="btn ${otevrene.length ? 'ghost ' : ''}small" onclick="vyVyplaceno()">Označit jako vyplacené (${nezapl.length})</button>` : ''}
      ${otevrene.length && CUR_OBJ !== 'all' ? `<button class="btn small" onclick="vyUzavrit()">Uzavřít ${mesicText(mesic)}</button>` : ''}</div>
    ${otevrene.length ? `<p class="sub">Předběžné částky se ještě mění. Uzavřením se měsíc uloží natrvalo a vlastník ho uvidí v portálu.${CUR_OBJ === 'all' ? ' Pro uzavření vyberte jeden resort.' : ''}</p>` : ''}
    ${opravaO ? formOprava() : ''}
    ${preskocene.length ? `<div class="banner warn"><span><b>Neuzavřelo se:</b> ${preskocene.map(x => `${esc(x.byt)} (${esc(x.proc)})`).join(', ')}.</span></div>` : ''}
    ${bez.length ? `<div class="banner warn"><span><b>Bez smlouvy:</b> ${bez.map(x => `<button class="link-btn" onclick="vyByt('${q(x.unit)}')">${esc(lbl(x.unit))}</button>`).join(', ')}. Výplatu spočítáme, až smlouvu doplníte.</span></div>` : ''}
    ${r.length ? `<div class="tscroll"><table class="t"><thead><tr><th>Apartmán</th><th>Vlastník</th>${SKUPINY.map(g => `<th class="num">${g[1]}</th>`).join('')}<th class="num">K výplatě</th></tr></thead><tbody>
    ${r.map(x => `<tr class="klik" onclick="vyDetail('${q(x.unit)}')"><td><button class="link-btn" aria-expanded="${otevreny === x.unit}">${esc(lbl(x.unit))}</button>${CUR_OBJ === 'all' ? `<div class="sm">${esc(OBJECTS[unitById(x.unit).obj].name)}</div>` : ''}<div><span class="pill ${stav(x)[0]}">${esc(stav(x)[1])}</span></div>${x.kVyplate == null ? '' : `<div class="sm-kv">K výplatě <b>${castka(x.kVyplate)}</b></div>`}</td><td>${esc(x.vlastnik || '–')}</td>
      ${SKUPINY.map(g => `<td class="num tabular">${bunka(soucet(x.radky, g[2]))}</td>`).join('')}<td class="num tabular"><b>${x.kVyplate == null ? '–' : castka(x.kVyplate)}</b></td></tr>
      ${otevreny === x.unit ? `<tr><td colspan="${SKUPINY.length + 3}">${radkyHtml(x)}</td></tr>` : ''}`).join('')}
    </tbody><tfoot><tr><td colspan="2">Celkem</td>${SKUPINY.map(g => `<td class="num tabular">${bunka(celkem(g[2]))}</td>`).join('')}<td class="num tabular">${fmt(kv)}</td></tr></tfoot></table></div>` : '<div class="empty">V tomto měsíci není co vyúčtovat.</div>'}</div>`;
};
const radkyHtml = x => x.radky.length ? `<table class="t sm-radky"><tbody>${x.radky.map(r => `<tr><td>${esc(r.popis)}${r.doklad ? `<div class="sm">Doklad: ${esc(r.doklad)}</div>` : ''}</td><td class="num tabular">${castka(r.castka)}</td></tr>`).join('')}
  ${x.kVyplate == null ? '' : `<tr><td><b>${x.kVyplate < 0 ? 'Nedoplatek, odečte se příště' : 'K výplatě'}</b></td><td class="num tabular"><b>${castka(x.kVyplate)}</b></td></tr>`}</tbody></table>` : '<div class="empty">Bez položek.</div>';
function vyMesic(m) { mesic = m; otevreny = null; preskocene = []; renderAdmin(); }
function vyDetail(id) { otevreny = otevreny === id ? null : id; renderAdmin(); }
function vyByt(id) { jdi('byty'); openByt(id); }
async function vyUzavrit() {
  const r = viditelne().filter(x => !x.uzavreno && x.typ === 'garance');
  if (!confirm(`Uzavřít ${mesicText(mesic)} pro ${OBJECTS[CUR_OBJ].name}? Počet bytů: ${r.length}, k výplatě ${fmt(r.reduce((a, x) => a + Math.max(0, x.kVyplate || 0), 0))}. Uzavřený měsíc už nejde změnit, jen opravit v dalším.`)) return;
  await run(async () => {
    const v = MODE === 'demo' ? ukazkaUzavrit(r) : await rpc('uzavrit_mesic', { p_objekt: CUR_OBJ, p_mesic: mesic + '-01' });
    preskocene = v.preskoceno || []; prehled = null; await refresh(); toast(`Uzavřeno bytů: ${v.uzavreno}.`);
  });
}
async function vyVyplaceno() {
  const r = viditelne().filter(x => x.uzavreno && x.kVyplate > 0 && !x.zaplaceno);
  if (!confirm(`Označit výplaty za ${mesicText(mesic)} jako odeslané dnes? Počet: ${r.length}, celkem ${fmt(r.reduce((a, x) => a + x.kVyplate, 0))}. Portál peníze neposílá.`)) return;
  await run(async () => {
    if (MODE === 'demo') uzavrena.forEach(v => { if (r.some(x => x.id === v.id)) v.zaplaceno = today(); }); else await rpc('vyuctovani_vyplaceno', { p_ids: r.map(x => x.id), p_datum: today() });
    prehled = null; await refresh();
  }, 'Označeno jako vyplacené.');
}
function formOprava() {
  return `<div class="sm-karta"><h3>Oprava vyúčtování</h3><p class="sub">Započte se v nejbližším neuzavřeném měsíci a vlastník ji uvidí i s důvodem.</p>
    <div class="row2"><div class="field"><label for="vo-byt">Apartmán</label><select id="vo-byt">${adminUnits().filter(u => smlouvy.some(s => s.unit === u.id)).map(u => `<option value="${esc(u.id)}">${esc(u.label)}${CUR_OBJ === 'all' ? ', ' + esc(OBJECTS[u.obj].name) : ''}</option>`).join('')}</select></div>${pole('vo-castka', 'Částka: + doplatíme, − strhneme (Kč)', '', 'number', 'step="1"')}</div>
    ${pole('vo-duvod', 'Důvod', '')}<div class="acts"><button class="btn small" onclick="vyOpravaUlozit()">Zapsat opravu</button><button class="btn ghost small" onclick="vyOprava(false)">Zrušit</button></div></div>`;
}
function vyOprava(x) { opravaO = x; renderAdmin(); }
async function vyOpravaUlozit() {
  const o = { jednotka_id: $('vo-byt').value, castka: Math.round(cislo('vo-castka') || 0), duvod: $('vo-duvod').value.trim() };
  if (!o.jednotka_id) return toast('Opravu jde zapsat jen k bytu se smlouvou.');
  if (!o.castka || !o.duvod) return toast('Vyplňte částku a důvod.');
  await run(async () => { if (MODE === 'demo') opravy.push({ ...o, id: uid() }); else ok(await SB.from('vyuctovani_opravy').insert(o)); opravaO = false; prehled = null; await refresh(); }, 'Oprava zapsána.');
}
function vyExport() {
  const bunka = x => '"' + String(x ?? '').replace(/^(?=[=+@\t\r]|-(?!\d))/, "'").replace(/"/g, '""') + '"';     // text začínající = + @ by Excel bral jako vzorec
  const L = [['mesic', 'resort', 'apartman', 'vlastnik', 'variabilni_symbol', ...SKUPINY.map(g => g[0]), 'k_vyplate', 'stav', 'polozky']].concat(viditelne().map(x => { const u = unitById(x.unit);
    return [mesicText(mesic), OBJECTS[u.obj].name, u.label, x.vlastnik, u.label.replace(/\D/g, ''), ...SKUPINY.map(g => soucet(x.radky, g[2])), x.kVyplate ?? '', x.zaplaceno ? 'vyplaceno' : x.uzavreno ? 'uzavreno' : 'predbezne', x.radky.map(r => `${r.popis} ${r.castka}${r.doklad ? ' [' + r.doklad + ']' : ''}`).join(' | ')]; }));
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['﻿' + L.map(r => r.map(bunka).join(';')).join('\n')], { type: 'text/csv;charset=utf-8' })); a.download = `vyplaty-${mesic}.csv`; a.click();
}

/* ---------- vlastník ---------- */
function vyuctovaniVlastnik(u) {
  const v = uzavrena.filter(x => x.unit === u.id).sort((a, b) => a.mesic < b.mesic ? 1 : -1);
  return `<div class="section"><h2>Měsíční vyúčtování</h2>${v.map((x, i) => `<details class="sm-mesic" ${i ? '' : 'open'}><summary><b>${mesicText(x.mesic)}</b><span class="tabular">${castka(x.kVyplate)}</span><span class="pill ${x.zaplaceno ? 'ok' : 'mut'}">${x.zaplaceno ? 'Vyplaceno ' + d(x.zaplaceno) : x.kVyplate > 0 ? 'Čeká na výplatu' : 'Převede se dál'}</span></summary>${radkyHtml(x)}</details>`).join('') || '<div class="empty">První vyúčtování se tu objeví po uzavření měsíce.</div>'}</div>`;
}

/* ---------- ukázka (fiktivní data bez databáze) ---------- */
function ukazkaRadky(u, m) {
  const hotove = uzavrena.find(v => v.unit === u.id && v.mesic === m); if (hotove) return hotove.radky;
  const konec = posledniDen(m), dnu = +konec.slice(8), r = [];
  smlouvy.filter(s => s.unit === u.id && s.typ === 'garance').forEach(s => {
    const dny = Array.from({ length: dnu }, (_, i) => `${m}-${String(i + 1).padStart(2, '0')}`).filter(x => platiDne(s, x)); if (!dny.length) return;
    r.push({ druh: 'uplata', popis: 'Garantovaná úplata' + (dny.length < dnu ? ` (${dny.length} z ${dnu} dnů)` : ''), castka: Math.round(dny.reduce((a, x) => a + (s.akce.filter(k => k.druh === 'uplata' && platiDne(k, x)).pop()?.castka ?? s.uplata), 0) / dnu) });
    s.akce.filter(k => k.druh === 'mesicne').forEach(k => { const n = dny.filter(x => platiDne(k, x)).length; if (n) r.push({ druh: 'akce', popis: k.nazev, castka: Math.round(k.castka * n / dnu) }); });
    s.akce.filter(k => k.druh === 'jednorazove' && k.od.slice(0, 7) === m).forEach(k => r.push({ druh: 'akce', popis: k.nazev, castka: k.castka }));
  });
  return r;
}
function ukazkaPrehled(m) {
  const konec = posledniDen(m);
  return UNITS.map(u => {
    const v = uzavrena.find(x => x.unit === u.id && x.mesic === m); if (v) return { unit: u.id, id: v.id, typ: 'garance', vlastnik: u.owner, radky: v.radky, kVyplate: v.kVyplate, uzavreno: true, zaplaceno: v.zaplaceno };
    const typ = smlouvy.find(s => s.unit === u.id && s.od <= konec && (s.do || '9999') >= m + '-01')?.typ || null, r = ukazkaRadky(u, m).slice();
    EVENTS.filter(e => e.unit === u.id && ['k_zapocteni', 'souhlas'].includes(e.stav) && e.date <= konec).forEach(e => r.push({ druh: 'vybaveni', id: e.id, popis: e.item + (e.ks > 1 ? ` (${e.ks} ks)` : ''), castka: -e.cena * e.ks, doklad: e.doklad }));
    POBYTY.filter(p => p.unit === u.id && p.stav === 'potvrzeno' && !p.vyuctovano && p.do <= konec).forEach(p => { r.push({ druh: 'pobyt', id: p.id, popis: `Vlastní pobyt ${d(p.od)}–${d(p.do)}: úklid`, castka: -(p.uklid + p.priplatek) }); if (p.snizeni) r.push({ druh: 'snizeni', popis: `Noci nad limit: ${p.nad}`, castka: -p.snizeni }); });
    opravy.filter(o => o.jednotka_id === u.id && !o.hotovo).forEach(o => r.push({ druh: 'oprava', id: o.id, popis: 'Oprava: ' + o.duvod, castka: o.castka }));
    const pred = uzavrena.filter(x => x.unit === u.id && x.mesic < m).sort((a, b) => a.mesic < b.mesic ? 1 : -1)[0]; if (pred && pred.kVyplate < 0) r.push({ druh: 'prevod', popis: 'Nedoplatek z ' + mesicText(pred.mesic), castka: pred.kVyplate });
    return typ || r.length || (u.since && u.since <= konec) ? { unit: u.id, id: null, typ, vlastnik: u.owner, radky: r, kVyplate: typ === 'garance' ? r.reduce((a, x) => a + x.castka, 0) : null, uzavreno: false, zaplaceno: null } : null;
  }).filter(Boolean);
}
function ukazkaUzavrit(r) {
  r.forEach(x => {
    uzavrena.push({ id: uid(), unit: x.unit, mesic, radky: x.radky, kVyplate: x.kVyplate, zaplaceno: null });
    const ids = x.radky.map(y => y.id).filter(Boolean);
    EVENTS.filter(e => ids.includes(e.id)).forEach(e => { e.stav = 'zapocteno'; e.mesic = mesicText(mesic); }); POBYTY.filter(p => ids.includes(p.id)).forEach(p => p.vyuctovano = mesicText(mesic)); opravy.filter(o => ids.includes(o.id)).forEach(o => o.hotovo = true);
  });
  return { uzavreno: r.length, preskoceno: [] };
}
const puvodniUkazka = buildDemo;
buildDemo = function () {
  puvodniUkazka();
  opravy = []; uzavrena = []; prehled = null;
  smlouvy = UNITS.filter(u => u.since && u.uplata && u.label !== 'Apartmán 5').map(u => ({ id: 'sm-' + u.id, unit: u.id, typ: 'garance', od: u.since, do: null, uplata: u.uplata, procento: null, nociH: null, nociM: null, nociC: null, poznamka: '', akce: [] }));
  const s = l => smlouvy.find(x => x.unit === 'u-' + l), [, m1, m2] = monthsBack(3);
  if (s('267/1')) s('267/1').akce.push({ id: 'ak1', nazev: 'Uvítací bonus', druh: 'jednorazove', castka: 2000, od: m1 + '-01', do: null });
  ['Apartmán 1', 'Apartmán 2'].forEach(l => { const u = UNITS.find(x => x.label === l); uzavrena.push({ id: 'vy-' + u.id, unit: u.id, mesic: m2, radky: ukazkaRadky(u, m2), kVyplate: u.uplata, zaplaceno: m1 + '-15' }); });
  const a5 = UNITS.find(u => u.label === 'Apartmán 5'); if (a5) { smlouvy.push({ id: 'sm-a5', unit: a5.id, typ: 'podil', od: a5.since, do: null, uplata: null, procento: 50, nociH: null, nociM: null, nociC: 21, poznamka: '', akce: [] }); a5.uplata = null; a5.nociC = 21; }
};

Object.assign(window, { smlouvyByt, smTyp, smUpravit, smUlozit, smSmazat, smAkce, smAkceUlozit, smAkceSmazat, vyMesic, vyDetail, vyByt, vyUzavrit, vyVyplaceno, vyOprava, vyOpravaUlozit, vyExport, vyuctovaniVlastnik, uplatyZa });
