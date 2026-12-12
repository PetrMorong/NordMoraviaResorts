/* =====================================================================
   Portál vlastníků NMR – seznam apartmánů a detail bytu pro vedení
   přepínač všechny / moje / cizí · fotky · pojistky a dokumenty jako u vlastníka
   Navazuje na app.js a moduly.js.
   ===================================================================== */
let BYTY_FILTR = 'vse', BYTY_HLEDAT = '', BYT_OPEN = null, BYT_EDIT = false, BYT_NOVY = false;

const bytyMuze = () => ['provozni', 'spravce'].includes(ME && ME.role);
const STAVJ = { dokoncena: ['ok', 'Dokončený'], rozestavena: ['warn', 'Rozestavěný'], nebytovy: ['mut', 'Nebytový'] };

/* Cloudinary umí zmenšit fotku sama; ostatní adresy se vrací beze změny */
function fotoVel(path, w, h) {
  const url = photoUrl(path); if (!url) return null;
  return url.replace(/^(https:\/\/res\.cloudinary\.com\/[^/]+\/image\/upload\/)(?=v\d+\/)/, `$1${h ? `c_fill,g_auto,w_${w},h_${h}` : `c_limit,w_${w}`},f_auto,q_auto/`);
}
function pojistkaStav(u) {
  const list = DOKUMENTY.filter(x => x.unit === u.id && x.typ === 'pojistka');
  if (!list.length) return ['bad', 'Chybí pojistka'];
  if (list.some(x => !x.platnost)) return ['ok', 'Pojistka nahraná'];
  const p = list.map(x => x.platnost).sort().pop();
  return p < today() ? ['bad', 'Pojistka skončila ' + d(p)] : p < plusDays(30) ? ['warn', 'Pojistka končí ' + d(p)] : ['ok', 'Pojistka do ' + d(p)];
}

/* ---------- záložka ---------- */
const _byTabs = adminTabs;
adminTabs = function () {
  const t = _byTabs();
  if (bytyMuze()) { const i = t.findIndex(x => x[0] === 'ukoly'); t.splice(i + 1, 0, ['byty', 'Apartmány']); }
  return t;
};
const _byRizeni = rizeniTab;
rizeniTab = function (tab, units) { return tab === 'byty' && bytyMuze() ? bytyView(units) : _byRizeni(tab, units); };
RIZENI_TABS.push('byty');
const _bySetTab = setAdminTab;
setAdminTab = function (t) { BYT_OPEN = null; BYT_EDIT = BYT_NOVY = false; DOC_FILE = null; _bySetTab(t); };

/* ---------- seznam ---------- */
function bytyView(units) {
  const open = BYT_OPEN && units.find(u => u.id === BYT_OPEN); if (open) return bytDetail(open);
  if (BYT_NOVY) return bytNovyForm();
  const moje = units.filter(u => u.mine).length;
  const chip = (k, t, n) => `<button class="chip ${BYTY_FILTR === k ? 'on' : ''}" aria-pressed="${BYTY_FILTR === k}" onclick="BYTY_FILTR='${k}';renderAdmin()">${t} (${n})</button>`;
  return `<div class="section"><h2>Apartmány</h2>
    <div class="bar"><div class="filters" style="margin:0">${chip('vse', 'Všechny', units.length)}${chip('moje', 'Moje', moje)}${chip('cizi', 'Cizí', units.length - moje)}</div>
      <div class="field"><input type="search" aria-label="Hledat apartmán" placeholder="Hledat číslo nebo vlastníka" value="${esc(BYTY_HLEDAT)}" oninput="BYTY_HLEDAT=this.value;$('byty-list').innerHTML=bytyKarty(adminUnits())"></div>
      ${ME.role === 'spravce' ? '<button class="btn" onclick="BYT_NOVY=true;renderAdmin()">Přidat apartmán</button>' : ''}</div>
    ${!moje ? `<div class="banner warn"><span><b>Žádný byt zatím není označený jako váš.</b> ${ME.role === 'spravce' ? 'Otevřete byt, dejte Upravit a zaškrtněte „Můj byt“.' : 'Označuje je správce.'}</span></div>` : ''}
    <div id="byty-list">${bytyKarty(units)}</div></div>`;
}
function bytyKarty(units) {
  const s = BYTY_HLEDAT.trim().toLowerCase();
  const list = units.filter(u => (BYTY_FILTR === 'vse' || !!u.mine === (BYTY_FILTR === 'moje')) && (!s || `${u.label} ${u.owner || ''} ${u.kategorie || ''}`.toLowerCase().includes(s)))
    .sort((a, b) => a.obj.localeCompare(b.obj) || a.label.localeCompare(b.label, 'cs', { numeric: true }));
  if (!list.length) return '<div class="empty">Nic neodpovídá výběru.</div>';
  return `<div class="bytgrid">${list.map(u => { const f = (u.fotky || [])[0], url = f && fotoVel(f, 480, 320), p = pojistkaStav(u), st = STAVJ[u.stavJ];
    return `<button class="bytcard" onclick="openByt('${q(u.id)}')">
      <span class="bytfoto">${url ? `<img src="${esc(url)}" alt="" loading="lazy">` : ICONS['Celý byt'] + '<small>bez fotky</small>'}</span>
      <span class="byttxt"><b>${esc(u.label)}</b>${CUR_OBJ === 'all' ? `<span>${esc(OBJECTS[u.obj].name)}</span>` : ''}
        <span>${[u.kategorie, u.dispozice, u.plocha ? String(u.plocha).replace('.', ',') + ' m²' : ''].filter(Boolean).map(esc).join(' · ')}</span>
        <span>${esc(u.owner || 'bez vlastníka')}</span>
        <span class="tags">${u.mine ? '<span class="pill info">Můj</span>' : ''}${st && u.stavJ !== 'dokoncena' ? `<span class="pill ${st[0]}">${st[1]}</span>` : ''}${inProvoz(u) || p[0] === 'ok' ? `<span class="pill ${p[0]}">${esc(p[1])}</span>` : ''}</span></span></button>`; }).join('')}</div>`;
}
function openByt(id) { BYT_OPEN = id; BYT_EDIT = BYT_NOVY = false; DOC_FILE = null; renderAdmin(); scrollTo(0, 0); }

/* ---------- nový apartmán ---------- */
function bytNovyForm() {
  return `<div class="section"><h2>Nový apartmán</h2><p class="sub">Dostane soupis vybavení podle standardu resortu. Ostatní údaje doplníte po založení.</p>
    <div class="row2"><div class="field"><label for="nu-obj">Resort</label><select id="nu-obj">${adminObjects().map(o => `<option value="${o.id}" ${CUR_OBJ === o.id ? 'selected' : ''}>${esc(o.name)}</option>`).join('')}</select></div>
      <div class="field"><label for="nu-label">Označení</label><input id="nu-label" placeholder="např. 267/5"></div></div>
    <div class="row2"><div class="field"><label for="nu-owner">Vlastník</label><input id="nu-owner" placeholder="např. Manželé Novákovi"></div>
      <div class="field"><label for="nu-since">V provozu od (nevyplňujte, pokud ještě neběží)</label><input id="nu-since" type="date"></div></div>
    <div class="acts"><button class="btn" onclick="bytZalozit()">Přidat apartmán</button><button class="btn ghost" onclick="BYT_NOVY=false;renderAdmin()">Zrušit</button></div></div>`;
}
async function bytZalozit() {
  const obj = $('nu-obj').value, label = $('nu-label').value.trim(); if (!label) return toast('Vyplňte označení.');
  if (UNITS.some(u => u.obj === obj && u.label === label)) return toast('Apartmán s tímto označením už existuje.');
  await run(async () => {
    const id = await DB.createUnit(obj, label, $('nu-owner').value.trim(), $('nu-since').value);
    BYT_NOVY = false; BYT_OPEN = (unitById(id) || {}).id || null; await refresh();
    const u = UNITS.find(x => x.obj === obj && x.label === label); if (u) { openByt(u.id); BYT_EDIT = true; renderAdmin(); }
  }, 'Apartmán přidán.');
}

/* ---------- úprava údajů (jen správce) ---------- */
function bytForm(u) {
  const pole = (k, t, v, typ, dalsi) => `<div class="field"><label for="be-${k}">${t}</label><input id="be-${k}" type="${typ || 'text'}" value="${esc(v ?? '')}" ${dalsi || ''}></div>`;
  const kat = (KATEGORIE[u.obj] || []).map(k => k.nazev); if (u.kategorie && !kat.includes(u.kategorie)) kat.push(u.kategorie);
  return `<div class="row2">${pole('owner', 'Vlastník', u.owner)}${pole('budouci', 'Budoucí vlastník', u.budouci)}</div>
    <div class="row2">${pole('since', 'V provozu od', u.since, 'date')}${pole('dokonceni', 'Předání do', u.dokonceni, 'date')}</div>
    <div class="row2"><div class="field"><label for="be-kategorie">Kategorie</label><select id="be-kategorie"><option value="">–</option>${kat.map(k => `<option ${k === u.kategorie ? 'selected' : ''}>${esc(k)}</option>`).join('')}</select></div>
      ${pole('uplata', 'Úplata za měsíc (Kč)', u.uplata, 'number', 'min="0" inputmode="numeric"')}</div>
    <div class="row2">${pole('dispozice', 'Dispozice', u.dispozice)}${pole('plocha', 'Plocha (m²)', u.plocha, 'number', 'min="0" step="0.01" inputmode="decimal"')}</div>
    <div class="row2">${pole('podlazi', 'Podlaží', u.podlazi)}
      <div class="field"><label for="be-stavJ">Stav</label><select id="be-stavJ">${Object.entries(STAVJ).map(([k, v]) => `<option value="${k}" ${k === (u.stavJ || 'dokoncena') ? 'selected' : ''}>${v[1]}</option>`).join('')}</select></div></div>
    <div class="checks" style="margin-bottom:16px"><label><input type="checkbox" id="be-mine" ${u.mine ? 'checked' : ''}> Můj byt (vlastním ho já, rodina nebo moje firma)</label></div>
    <div class="acts"><button class="btn" onclick="bytUlozit('${q(u.id)}')">Uložit</button><button class="btn ghost" onclick="BYT_EDIT=false;renderAdmin()">Zrušit</button></div>`;
}
async function bytUlozit(id) {
  const u = unitById(id), v = k => $('be-' + k).value.trim(), cislo = k => v(k) === '' ? null : +v(k);
  const nove = { owner: v('owner'), budouci: v('budouci'), since: v('since') || null, dokonceni: v('dokonceni') || null, kategorie: v('kategorie'), uplata: cislo('uplata'), dispozice: v('dispozice'), plocha: cislo('plocha'), podlazi: v('podlazi'), stavJ: v('stavJ'), mine: $('be-mine').checked };
  const patch = Object.fromEntries(Object.entries(nove).filter(([k, x]) => String(x ?? '') !== String(u[k] ?? (k === 'mine' ? false : k === 'stavJ' ? 'dokoncena' : ''))));   // posílá se jen to, co se změnilo
  if (!Object.keys(patch).length) { BYT_EDIT = false; return renderAdmin(); }
  await run(async () => { await DB.updateUnit(u, patch); Object.assign(u, patch); BYT_EDIT = false; renderAdmin(); }, 'Uloženo.');
}
function bytPristup(u) {
  if (OWNERS_CACHE === null) DB.owners().then(x => { OWNERS_CACHE = x; if (BYT_OPEN === u.id && !BYT_EDIT) renderAdmin(); }).catch(() => { OWNERS_CACHE = []; });
  const maji = (OWNERS_CACHE || []).filter(v => v.jednotka_id === u.id).map(v => v.uzivatele?.email).filter(Boolean);
  return `<div class="section"><h2>Přístup vlastníka do portálu</h2>
    <p class="sub">${maji.length ? 'Přístup má: ' + maji.map(esc).join(', ') : MODE === 'live' ? 'Zatím nemá přístup nikdo.' : 'V ukázce se pozvánky neposílají.'}</p>
    <div class="field"><label for="byt-email">E-mail vlastníka</label><input id="byt-email" type="email" inputmode="email"></div>
    <button class="btn" onclick="bytPozvat('${q(u.id)}')">Pozvat vlastníka</button></div>`;
}
async function bytPozvat(id) {
  const email = $('byt-email').value.trim(); if (!email) return toast('Zadejte e-mail.');
  await run(async () => { const r = await DB.invite({ email, role: 'vlastnik', jednotka_id: id, jmeno: unitById(id).owner }); OWNERS_CACHE = null; renderAdmin(); toast(MODE === 'demo' ? 'Ukázka: pozvánka se neposlala.' : r.novy ? 'Pozvánka odeslána.' : 'Účet už existoval, je přiřazený k apartmánu.'); });
}

/* ---------- detail ---------- */
function bytDetail(u) {
  const fot = u.fotky || [], docs = DOKUMENTY.filter(x => x.unit === u.id), p = pojistkaStav(u), st = STAVJ[u.stavJ];
  const uprava = BYT_EDIT && ME.role === 'spravce';
  const udaje = [['Vlastník', u.owner || '–'], ['Budoucí vlastník', u.budouci], ['Předání do', u.dokonceni ? d(u.dokonceni) : ''], ['Kategorie', u.kategorie], ['Dispozice', u.dispozice], ['Plocha', u.plocha ? String(u.plocha).replace('.', ',') + ' m²' : ''], ['Podlaží', u.podlazi],
    ['V provozu od', u.since ? d(u.since) : ''], ['Úplata / měsíc', u.uplata != null ? fmt(u.uplata) : '']].filter(x => x[1]);
  return `<div class="section"><div class="bar"><button class="btn ghost small" onclick="BYT_OPEN=null;BYT_EDIT=false;DOC_FILE=null;renderAdmin()">← Všechny apartmány</button>
      <button class="btn ghost small" onclick="bytSoupis('${q(u.id)}')">Soupis vybavení</button>
      <button class="btn ghost small" onclick="openOwner('${q(u.id)}')">Zobrazit jako vlastník</button>
      ${ME.role === 'spravce' && !uprava ? '<button class="btn small" onclick="BYT_EDIT=true;renderAdmin()">Upravit</button>' : ''}</div>
    <h2>${esc(OBJECTS[u.obj].name)} · ${esc(u.label)}</h2>
    <div class="item-tags">${u.mine ? '<span class="pill info">Můj</span>' : ''}${st ? `<span class="pill ${st[0]}">${st[1]}</span>` : ''}<span class="pill ${p[0]}">${esc(p[1])}</span></div>
    ${uprava ? bytForm(u) : `<dl class="bytudaje">${udaje.map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>`}</div>
    ${ME.role === 'spravce' && !uprava ? bytPristup(u) : ''}

    <div class="section"><h2>Fotky</h2>
    ${fot.length ? `<div class="bytfotky">${fot.map((f, i) => `<figure><img src="${esc(fotoVel(f, 480, 320) || '')}" alt="Fotka ${i + 1}" loading="lazy" onclick="lightbox('${q(fotoVel(f, 1600) || '')}')">
      <figcaption>${i ? `<button class="link-btn" onclick="bytFotkaHlavni('${q(u.id)}',${i})">Nastavit jako hlavní</button>` : '<span>Hlavní fotka</span>'}<button class="link-btn" onclick="bytFotkaSmazat('${q(u.id)}',${i})">Odebrat</button></figcaption></figure>`).join('')}</div>` : '<div class="empty">Zatím žádné fotky.</div>'}
    <div class="field" style="margin-top:14px"><label for="byt-foto">Přidat fotky (můžete vybrat víc najednou)</label><input id="byt-foto" type="file" accept="image/*" multiple onchange="bytFotkyNahrat('${q(u.id)}',this)"></div></div>

    <div class="section"><h2>Pojistky a dokumenty</h2>
    ${p[0] !== 'ok' ? `<div class="banner warn"><span><b>${esc(p[1])}.</b> Nahrajte pojistnou smlouvu níže.</span></div>` : ''}
    ${docTable(docs, true)}
    <h2 style="margin-top:20px">Nahrát dokument</h2>
    <div class="row2"><div class="field"><label for="bd-typ">Typ</label><select id="bd-typ">${Object.entries(DTYP).map(([k, v]) => `<option value="${k}" ${k === 'pojistka' ? 'selected' : ''}>${v}</option>`).join('')}</select></div>
      <div class="field"><label for="bd-plat">Platnost do (pojistka, revize)</label><input type="date" id="bd-plat"></div></div>
    <div class="row2"><div class="field"><label for="bd-nazev">Název, u pojistky pojišťovna a číslo smlouvy</label><input id="bd-nazev" placeholder="např. Kooperativa 1234567890"></div>
      <div class="field"><label for="bd-file">Soubor (PDF nebo fotka)</label><input id="bd-file" type="file" accept="application/pdf,image/*" onchange="DOC_FILE=this.files[0]"></div></div>
    <div class="checks" style="margin-bottom:14px"><label><input type="checkbox" id="bd-pv" checked> Vidí i vlastník v portálu</label></div>
    <button class="btn" onclick="bytDokument('${q(u.id)}')">Nahrát dokument</button></div>`;
}
function bytSoupis(id) { setAdminTab('soupisy'); EDIT_UNIT = id; renderAdmin(); scrollTo(0, 0); }
async function bytDokument(id) {
  const u = unitById(id); if (!DOC_FILE) return toast('Vyberte soubor.');
  const typ = $('bd-typ').value, n = $('bd-nazev').value.trim();
  await saveDoc({ obj: u.obj, unit: u.id, typ, nazev: n ? (typ === 'pojistka' ? 'Pojistka – ' + n : n) : DTYP[typ], platnost: $('bd-plat').value || null, proVlastniky: $('bd-pv').checked }, DOC_FILE, 'Dokument nahrán.');
}

/* ---------- fotky ---------- */
async function bytFotkyUloz(u, fotky) { await DB.updateUnit(u, { fotky }); u.fotky = fotky; }
async function bytFotkyNahrat(id, inp) {
  const u = unitById(id), files = [...inp.files].filter(f => /^image\//.test(f.type)); if (!files.length) return toast('Vyberte fotky.');
  await run(async () => { const nove = await uploadMany(files, `j/${u.id}/f-${uid()}`); await bytFotkyUloz(u, (u.fotky || []).concat(nove)); await refresh(); }, files.length > 1 ? 'Fotky nahrány.' : 'Fotka nahrána.');
}
async function bytFotkaHlavni(id, i) { const u = unitById(id), f = u.fotky.slice(); f.unshift(f.splice(i, 1)[0]); await run(async () => { await bytFotkyUloz(u, f); renderAdmin(); }, 'Hlavní fotka změněna.'); }
async function bytFotkaSmazat(id, i) {
  if (!confirm('Odebrat fotku z apartmánu?')) return;
  const u = unitById(id), pryc = u.fotky[i];
  await run(async () => {
    await bytFotkyUloz(u, u.fotky.filter((_, j) => j !== i));
    if (MODE === 'live' && pryc.startsWith('j/')) await SB.storage.from('vybaveni').remove([pryc]);   // soubor maže jen správce; jinak zůstane v úložišti
    renderAdmin();
  }, 'Fotka odebrána.');
}

/* ---------- ukázka ---------- */
const _byDemo = buildDemo;
buildDemo = function () {
  _byDemo();
  const c = 'https://res.cloudinary.com/morireality/image/upload/v1/Rapotin/', ma = { '267/1': ['DSC02565-HDR_1_-min_mnuwxp', 'DSC02526-HDR_1_-min_yoj7ld'], '267/4': ['LL401874-HDR-min_scd0ze', 'LL401865-HDR-min_yqr64i'], '267/19': ['DSC01033-HDR_xqgb3o'], '267/20': ['DSC00976-HDR_oz08jg'] };
  UNITS.forEach(u => { u.fotky = (ma[u.label] || []).map(x => c + x + '.jpg'); u.mine = ['267/4', '267/25', 'Apartmán 1'].includes(u.label); });
};
