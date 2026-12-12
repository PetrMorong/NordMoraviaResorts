/* =====================================================================
   Portál vlastníků NMR – vybavení apartmánů
   Režimy:  LIVE = Supabase (nastavení z /.netlify/functions/portal-config)
            DEMO = fiktivní data v prohlížeči (když Supabase není nastavené, nebo ?demo=1)
   Pravidla odpovídají čl. 7 Smlouvy o zajištění využití; limity jsou u každého objektu v DB.
   ===================================================================== */
const DEFAULT_RULES = { rocniLimit:5000, limitPolozka:3000, lhutaNamitka:14, lhutaVyzva:30, drobneOpravy:2500 };
const ROOMS = ['Kuchyňský kout','Obývací pokoj','Ložnice','Pokoj','Předsíň','Koupelna / WC','Celý byt'];
const ICONS = {
  'Kuchyňský kout':'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M4 11h16v8a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>',
  'Obývací pokoj':'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M3 12a2 2 0 0 1 4 0v3h10v-3a2 2 0 0 1 4 0v6H3z"/><path d="M6 10V8a3 3 0 0 1 3-3h6a3 3 0 0 1 3 3v2"/></svg>',
  'Ložnice':'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M3 18V8M21 18v-5a3 3 0 0 0-3-3H9v5"/><path d="M3 15h18"/><circle cx="6" cy="11.5" r="1.5"/></svg>',
  'Pokoj':'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M3 18V8M21 18v-5a3 3 0 0 0-3-3H9v5"/><path d="M3 15h18"/></svg>',
  'Předsíň':'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="6" y="3" width="12" height="18" rx="1"/><circle cx="15" cy="12" r=".8" fill="currentColor"/></svg>',
  'Koupelna / WC':'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M4 12h16v2a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5z"/><path d="M6 12V6a2 2 0 0 1 4 0"/></svg>',
  'Celý byt':'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M3 11l9-7 9 7v9H3z"/><path d="M10 20v-5h4v5"/></svg>'
};

/* ---------- stav aplikace ---------- */
let MODE = 'demo', SB = null, ME = null;
let OBJECTS = {}, UNITS = [], INV = {}, STD = {}, EVENTS = [], URLS = {};
let VIEW = 'login', CUR_UNIT = null, CUR_OBJ = 'all', ROOM_FILTER = 'Vše', OWNER_TAB = 'soupis', ADMIN_TAB = 'hlaseni';
let EDIT_UNIT = null, STD_OBJ = null, FORM_FILES = [];

/* ---------- pomocné ---------- */
const $ = id => document.getElementById(id);
const fmt = n => Math.round(n || 0).toLocaleString('cs-CZ') + ' Kč';
const iso = (d = new Date()) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const today = () => iso();
const d = s => { if (!s) return '–'; const x = new Date(String(s).slice(0,10) + 'T12:00'); return x.getDate() + '. ' + (x.getMonth() + 1) + '. ' + x.getFullYear(); };
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]));
const q = s => esc(String(s)).replace(/\\/g, '\\\\');
const unitById = id => UNITS.find(u => u.id === id);
const objOf = unitId => OBJECTS[unitById(unitId)?.obj] || {};
const R = objId => (OBJECTS[objId] && OBJECTS[objId].rules) || DEFAULT_RULES;
const daysLeft = s => Math.ceil((new Date(s + 'T12:00') - new Date(today() + 'T12:00')) / 86400000);
const plusDays = n => { const x = new Date(); x.setDate(x.getDate() + n); return iso(x); };
const curMonth = () => { const x = new Date(); return (x.getMonth() + 1) + '/' + x.getFullYear(); };
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : 'id-' + Math.random().toString(36).slice(2));
const ownerLabel = u => u.budouci ? `${u.owner || '–'} → ${u.budouci} (budoucí)` : (u.owner || '');
const lbl = unitId => { const u = unitById(unitId); return u ? u.label : '?'; };
function toast(t, ms = 2800) { const el = $('toast'); el.textContent = t; el.classList.add('on'); clearTimeout(toast._t); toast._t = setTimeout(() => el.classList.remove('on'), ms); }
function photoUrl(path) { if (!path) return null; if (/^(data:|blob:|https?:|\/|\.\.)/.test(path)) return path; return URLS[path] || null; }
function itemPhoto(it) {
  if (it.photo) return { url: photoUrl(it.photo), std: false };
  const s = it.stdId && Object.values(STD).flat().find(x => x.id === it.stdId);
  if (s && s.photo) return { url: photoUrl(s.photo), std: true };
  return null;
}
async function run(fn, okMsg) {
  document.body.classList.add('busy-wait');
  try { const r = await fn(); if (okMsg) toast(okMsg); return r; }
  catch (e) { console.error(e); toast('Chyba: ' + (e.message || e), 6000); throw e; }
  finally { document.body.classList.remove('busy-wait'); }
}

/* zmenšení fotky z mobilu před nahráním (max 1600 px, JPEG) */
async function shrink(file) {
  try {
    const bmp = await createImageBitmap(file);
    const k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas'); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.82));
    return blob || file;
  } catch { return file; }
}
const blobUrl = b => URL.createObjectURL(b);

/* =====================================================================
   DATOVÁ VRSTVA – stejné rozhraní pro DEMO i LIVE
   ===================================================================== */
const DB = {
  async load() { if (MODE === 'live') await liveLoad(); },
  async insertEvents(list) {
    if (MODE === 'demo') { list.forEach(e => EVENTS.push(Object.assign({ photos: [] }, e))); return; }
    const rows = list.map(e => evRow(e));
    const { error } = await SB.from('udalosti').insert(rows); if (error) throw error;
    for (const e of list) for (const f of (e._files || [])) {
      const path = `j/${e.unit}/u-${e.id}/${uid()}.jpg`;
      await upload(path, f);
      const r = await SB.from('udalost_fotky').insert({ udalost_id: e.id, cesta: path }); if (r.error) throw r.error;
    }
  },
  async updateEvent(id, patch) {
    if (MODE === 'demo') { Object.assign(EVENTS.find(e => e.id === id), patch); return; }
    const row = {}; const map = { stav:'stav', mesic:'mesic', note:'poznamka', typ:'typ', deadline:'lhuta', polozkaId:'polozka_id', upozorneno:'upozorneno' };
    for (const k in patch) if (map[k]) row[map[k]] = patch[k];
    const { error } = await SB.from('udalosti').update(row).eq('id', id); if (error) throw error;
  },
  async insertItem(it) {
    if (MODE === 'demo') { (INV[it.unit] ||= []).push(it); return; }
    const { error } = await SB.from('polozky').insert(itemRow(it)); if (error) throw error;
  },
  async updateItem(it, patch) {
    if (MODE === 'demo') { Object.assign(it, patch); return; }
    const row = {}; const map = { name:'nazev', room:'mistnost', ks:'ks', price:'cena', owner:'vlastnik', state:'stav', photo:'foto', removed:'odstraneno' };
    for (const k in patch) if (map[k]) row[map[k]] = patch[k];
    const { error } = await SB.from('polozky').update(row).eq('id', it.key); if (error) throw error;
  },
  async ownerDecide(id, souhlas) {
    if (MODE === 'demo') {
      const e = EVENTS.find(x => x.id === id);
      e.stav = !souhlas ? 'namitka' : (e.stav === 'navrh' ? 'souhlas' : 'k_zapocteni');
      if (souhlas && e.typ === 'doplneni' && !e.polozkaId) { const it = newItemFromEvent(e); INV[e.unit].push(it); e.polozkaId = it.key; }
      return;
    }
    const { error } = await SB.rpc('vlastnik_rozhodnuti', { p_udalost: id, p_souhlas: souhlas }); if (error) throw error;
  },
  async confirmProtocol(unitId) {
    if (MODE === 'demo') { unitById(unitId).protocol = today(); return; }
    const { error } = await SB.rpc('potvrdit_protokol', { p_jednotka: unitId }); if (error) throw error;
  },
  async uploadItemPhoto(it, file) {
    if (MODE === 'demo') { it.photo = blobUrl(file); return; }
    const path = `j/${it.unit}/p-${it.key}/${uid()}.jpg`; await upload(path, file);
    await DB.updateItem(it, { photo: path });
  },
  async updateStd(s, patch) {
    if (MODE === 'demo') { Object.assign(s, patch); return; }
    const row = {}; const map = { name:'nazev', room:'mistnost', ks:'ks', price:'cena', owner:'vlastnik', photo:'foto' };
    for (const k in patch) if (map[k]) row[map[k]] = patch[k];
    const { error } = await SB.from('standard_polozky').update(row).eq('id', s.id); if (error) throw error;
  },
  async insertStd(s) {
    if (MODE === 'demo') { (STD[s.obj] ||= []).push(s); return; }
    const { error } = await SB.from('standard_polozky').insert({ id: s.id, objekt_id: s.obj, mistnost: s.room, nazev: s.name, ks: s.ks, cena: s.price, vlastnik: s.owner, poradi: s.order }); if (error) throw error;
  },
  async deleteStd(s) {
    if (MODE === 'demo') { STD[s.obj] = STD[s.obj].filter(x => x !== s); return; }
    const { error } = await SB.from('standard_polozky').delete().eq('id', s.id); if (error) throw error;
  },
  async uploadStdPhoto(s, file) {
    if (MODE === 'demo') { s.photo = blobUrl(file); return; }
    const path = `s/${s.obj}/${s.id}/${uid()}.jpg`; await upload(path, file);
    await DB.updateStd(s, { photo: path });
  },
  async createUnit(obj, label, owner, since) {
    if (MODE === 'demo') {
      const id = uid(); UNITS.push({ id, label, obj, owner, since, protocol: null });
      INV[id] = (STD[obj] || []).map(s => ({ key: uid(), unit: id, room: s.room, name: s.name, ks: s.ks, price: s.price, owner: s.owner, state: 'ok', added: since, photo: null, stdId: s.id, order: s.order }));
      return id;
    }
    const { data, error } = await SB.rpc('zalozit_jednotku', { p_objekt: obj, p_oznaceni: label, p_vlastnik: owner, p_od: since || null }); if (error) throw error;
    return data;
  },
  async updateUnit(u, patch) {
    if (MODE === 'demo') { Object.assign(u, patch); return; }
    const row = {}; if ('owner' in patch) row.vlastnik_jmeno = patch.owner; if ('since' in patch) row.v_provozu_od = patch.since || null;
    if ('uplata' in patch) row.uplata_mesicni = patch.uplata === '' || patch.uplata == null ? null : +patch.uplata;
    if ('kategorie' in patch) row.kategorie = patch.kategorie || null; if ('mine' in patch) row.provozovatel_vlastni = !!patch.mine;
    if ('budouci' in patch) row.budouci_vlastnik = patch.budouci || null; if ('dokonceni' in patch) row.dokonceni_dle_smlouvy = patch.dokonceni || null;
    if ('fotky' in patch) row.fotky = patch.fotky;
    const { error } = await SB.from('jednotky').update(row).eq('id', u.id); if (error) throw error;
  },
  async notify(ids) {
    if (MODE === 'demo') { ids.forEach(id => { const e = EVENTS.find(x => x.id === id); if (!e || e.upozorneno) return; const r = R(unitById(e.unit).obj); e.upozorneno = new Date().toISOString(); e.deadline = plusDays(e.stav === 'navrh' ? r.lhutaNamitka : r.lhutaVyzva); }); return { odeslano: ids.length, bez_uctu: [] }; }
    return fn('portal-upozorneni', { udalosti: ids });
  },
  async processDeadlines() {
    if (MODE === 'demo') { let n = 0; EVENTS.forEach(e => { if (['navrh','vyzva'].includes(e.stav) && e.upozorneno && e.deadline && e.deadline < today()) { DB.ownerDecide(e.id, true); n++; } }); return n; }
    const { data, error } = await SB.rpc('zpracovat_lhuty'); if (error) throw error; return data;
  },
  async invite(body) {
    if (MODE === 'demo') return { ok: true, novy: true };
    return fn('portal-pozvat', body);
  },
  async owners() {
    if (MODE === 'demo') return [];
    const { data, error } = await SB.from('vlastnici_jednotek').select('jednotka_id, uzivatele(email, jmeno)'); if (error) throw error; return data;
  }
};

/* ---------- LIVE: Supabase ---------- */
async function fn(name, body) {
  const { data: { session } } = await SB.auth.getSession();
  const r = await fetch('/.netlify/functions/' + name, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + session.access_token }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok && !('odeslano' in j)) throw new Error(j.chyba || ('HTTP ' + r.status));
  return j;
}
async function upload(path, file) {
  const img = /^image\//.test(file.type || 'image/jpeg');
  const blob = img ? await shrink(file) : file;
  const { error } = await SB.storage.from('vybaveni').upload(path, blob, { contentType: img ? 'image/jpeg' : (file.type || 'application/octet-stream'), upsert: false });
  if (error) throw error;
}
async function fetchAll(table, select, order) {
  const out = []; const step = 1000;
  for (let from = 0; ; from += step) {
    let qy = SB.from(table).select(select).range(from, from + step - 1);
    for (const o of order) qy = qy.order(o[0], { ascending: o[1] !== false });
    const { data, error } = await qy; if (error) throw error;
    out.push(...data); if (data.length < step) break;
  }
  return out;
}
function evRow(e) {
  return { id: e.id, jednotka_id: e.unit, datum: e.date, typ: e.typ, polozka_id: e.polozkaId || null, nazev: e.item, mistnost: e.room, ks: e.ks, cena: e.cena,
    duvod: e.duvod || null, poznamka: e.note || null, doklad: e.doklad || null, stav: e.stav, lhuta: e.deadline || null, mesic: e.mesic || null, nad_limit: !!e.nadLimit, davka: e.batch || null };
}
function itemRow(it) {
  return { id: it.key, jednotka_id: it.unit, mistnost: it.room, nazev: it.name, ks: it.ks, cena: it.price, vlastnik: it.owner, stav: it.state, foto: it.photo || null, standard_id: it.stdId || null, pridano: it.added || today(), poradi: it.order || 0 };
}
async function liveLoad() {
  const [obj, units, items, std, evs] = await Promise.all([
    fetchAll('objekty', '*', [['id']]),
    fetchAll('jednotky', 'id, objekt_id, oznaceni, vlastnik_jmeno, v_provozu_od, protokol_potvrzen, kategorie, dispozice, plocha, podlazi, stav_jednotky, noci_hlavni, noci_mimo, noci_celkem, provozovatel_vlastni, kuchyn_v_cene, klimatizace, fotky', [['objekt_id'], ['oznaceni']]),
    fetchAll('polozky', '*', [['jednotka_id'], ['poradi'], ['id']]),
    fetchAll('standard_polozky', '*', [['objekt_id'], ['poradi'], ['id']]),
    fetchAll('udalosti', '*, udalost_fotky(cesta)', [['datum', false], ['vytvoreno', false]])
  ]);
  OBJECTS = {};
  obj.forEach(o => OBJECTS[o.id] = { id: o.id, name: o.nazev, place: o.misto || '', img: o.foto || '', model: o.model, modelLabel: o.model_popis || '', payoutLabel: o.vyplata_popis || 'úplaty', theme: o.theme, nociH: o.noci_hlavni, nociM: o.noci_mimo, nociC: o.noci_celkem, uklid: o.uklid_cena,
    rules: { rocniLimit: o.rocni_limit, limitPolozka: o.limit_polozka, lhutaNamitka: o.lhuta_namitka, lhutaVyzva: o.lhuta_vyzva, drobneOpravy: o.drobne_opravy } });
  UNITS = units.map(u => ({ id: u.id, label: u.oznaceni, obj: u.objekt_id, owner: u.vlastnik_jmeno || '', since: u.v_provozu_od, protocol: u.protokol_potvrzen,
    kategorie: u.kategorie, dispozice: u.dispozice, plocha: u.plocha, podlazi: u.podlazi, fotky: u.fotky || [], stavJ: u.stav_jednotky, uplata: null, nociH: u.noci_hlavni, nociM: u.noci_mimo, nociC: u.noci_celkem, mine: u.provozovatel_vlastni,
    budouci: '', dokonceni: null, kuchyn: u.kuchyn_v_cene, klima: u.klimatizace, poznProdej: '' }));
  // citlivé údaje (úplata, budoucí vlastník) jen pro vedení a vlastníka – přes RPC, recepce je nedostane
  try { const { data } = await SB.rpc('jednotky_citlive'); (data || []).forEach(c => { const u = UNITS.find(x => x.id === c.id); if (u) Object.assign(u, { uplata: c.uplata_mesicni, budouci: c.budouci_vlastnik || '', poznProdej: c.poznamka_prodej || '', dokonceni: c.dokonceni_dle_smlouvy }); }); } catch (e) { console.warn(e); }
  INV = {}; UNITS.forEach(u => INV[u.id] = []);
  items.filter(p => !p.odstraneno).forEach(p => (INV[p.jednotka_id] ||= []).push({ key: p.id, unit: p.jednotka_id, room: p.mistnost, name: p.nazev, ks: p.ks, price: p.cena, owner: p.vlastnik, state: p.stav, added: p.pridano, photo: p.foto, stdId: p.standard_id, order: p.poradi }));
  STD = {}; std.forEach(s => (STD[s.objekt_id] ||= []).push({ id: s.id, obj: s.objekt_id, room: s.mistnost, name: s.nazev, ks: s.ks, price: s.cena, owner: s.vlastnik, photo: s.foto, order: s.poradi }));
  EVENTS = evs.map(e => ({ id: e.id, unit: e.jednotka_id, date: e.datum, typ: e.typ, polozkaId: e.polozka_id, item: e.nazev, room: e.mistnost, ks: e.ks, cena: e.cena, duvod: e.duvod || '', note: e.poznamka || '',
    doklad: e.doklad || '', stav: e.stav, deadline: e.lhuta, mesic: e.mesic, nadLimit: e.nad_limit, batch: e.davka, upozorneno: e.upozorneno, photos: (e.udalost_fotky || []).map(f => f.cesta) }));
  // podepsané odkazy na fotky (soukromý bucket)
  const paths = [...new Set([...items.map(p => p.foto), ...std.map(s => s.foto), ...UNITS.flatMap(u => u.fotky.filter(f => !/^https?:/.test(f))), ...EVENTS.flatMap(e => e.photos)].filter(Boolean))].filter(p => !URLS[p]);
  for (let i = 0; i < paths.length; i += 200) {
    const { data } = await SB.storage.from('vybaveni').createSignedUrls(paths.slice(i, i + 200), 60 * 60 * 6);
    (data || []).forEach(x => { if (x.signedUrl) URLS[x.path] = x.signedUrl; });
  }
  await loadModules();
}

/* =====================================================================
   PRAVIDLA (čl. 7 smlouvy)
   ===================================================================== */
const COUNTED = ['k_zapocteni', 'zapocteno', 'souhlas'];
function usedLimit(unit, year) {
  return EVENTS.filter(e => e.unit === unit && e.typ === 'doplneni' && String(e.date).startsWith(String(year)) && COUNTED.includes(e.stav) && !e.nadLimit).reduce((s, e) => s + e.cena * e.ks, 0);
}
function usedOpravy(unit, year) {
  return EVENTS.filter(e => e.unit === unit && e.typ === 'oprava' && e.stav === 'provozovatel' && String(e.date).startsWith(String(year))).reduce((s, e) => s + e.cena * e.ks, 0);
}
const ownerPays = e => COUNTED.includes(e.stav) ? e.cena * e.ks : 0;

function decide(unit, cause, total, perItem, itemOwner) {
  const o = objOf(unit), r = R(o.id), year = new Date().getFullYear(), pay = o.payoutLabel;
  if (itemOwner === 'provozovatel') return { stav: 'provozovatel', typ: 'vymena', cls: 'info', text: 'Položka je majetek provozovatele – hradí ji provozovatel, vlastníkovi se nic neúčtuje.' };
  if (cause === 'host') return { stav: 'vymahani', typ: 'skoda_host', cls: 'info', text: `<b>Vymáháme po hostovi</b> (kauce / nárok přes rezervační platformu do 7 dnů, čl. 6 odst. 6). Vlastníkovi se zatím nic neúčtuje. Když se škodu nepodaří vymoci, jde na pojistku vlastníka, případně se naúčtuje podle pravidel pro výměnu.` };
  if (cause === 'oprava') {
    const rest = Math.max(0, r.drobneOpravy - usedOpravy(unit, year));
    if (total <= rest) return { stav: 'provozovatel', typ: 'oprava', cls: 'ok', text: `<b>Hradí provozovatel</b> – drobné opravy do ${fmt(r.drobneOpravy)} ročně (čl. 6 odst. 4). Letos zbývá ${fmt(rest)}.` };
    return { stav: 'k_zapocteni', typ: 'oprava', cls: 'warn', text: `Částka na drobné opravy hrazená provozovatelem je letos vyčerpaná (zbývá ${fmt(rest)}). <b>Hradí vlastník</b>, strhne se z příští ${pay}.` };
  }
  if (cause === 'chybi') {
    const rest = r.rocniLimit - usedLimit(unit, year);
    if (total <= rest) return { stav: 'k_zapocteni', typ: 'doplneni', cls: 'ok', text: `<b>Doplníme hned</b> – vejde se do ročního limitu (letos zbývá ${fmt(rest)} z ${fmt(r.rocniLimit)}, čl. 7 odst. 2 písm. a). Vlastník to uvidí v portálu, cena se strhne z příští ${pay}.` };
    return { stav: 'navrh', typ: 'doplneni', cls: 'warn', nadLimit: true, text: `Nad roční limit (zbývá ${fmt(Math.max(0, rest))}). <b>Vlastník dostane návrh</b> do portálu a e-mailem. Když do ${r.lhutaNamitka} dní od e-mailu nevznese námitku, platí souhlas (čl. 7 odst. 2 písm. b).` };
  }
  if (perItem <= r.limitPolozka) return { stav: 'k_zapocteni', typ: 'vymena', cls: 'ok', text: `<b>Vyměňte hned</b> – cena za položku je do ${fmt(r.limitPolozka)}, výměna bez výzvy (čl. 7 odst. 3). Vlastník to uvidí v portálu, strhne se z příští ${pay}.` };
  return { stav: 'vyzva', typ: 'vymena', cls: 'warn', text: `Cena položky je nad ${fmt(r.limitPolozka)} → <b>výzva vlastníkovi</b> (čl. 6 odst. 9). Má ${r.lhutaVyzva} dní od e-mailu, aby výměnu zajistil sám nebo odsouhlasil; jinak ji zajistíme my a strhneme z ${pay}.` };
}

const STAV = {
  k_zapocteni: ['warn', 'Strhne se z příští '], zapocteno: ['ok', 'Strženo'], navrh: ['warn', 'Čeká na vyjádření vlastníka'],
  souhlas: ['ok', 'Odsouhlaseno'], namitka: ['bad', 'Námitka vlastníka – nepořizuje se'], vymahani: ['info', 'Vymáháme po hostovi'],
  uhrazeno_hostem: ['ok', 'Uhradil host – vlastník neplatí'], vyzva: ['warn', 'Výzva vlastníkovi (čl. 6 odst. 9)'], provozovatel: ['mut', 'Hradí provozovatel']
};
function stavPill(e) {
  const o = objOf(e.unit); const [c, t] = STAV[e.stav] || ['mut', e.stav]; let txt = t;
  if (e.stav === 'k_zapocteni') txt = t + o.payoutLabel;
  if (e.stav === 'zapocteno') txt = 'Strženo z ' + o.payoutLabel + (e.mesic ? ' ' + e.mesic : '');
  if (['navrh', 'vyzva'].includes(e.stav)) txt += e.upozorneno && e.deadline ? (daysLeft(e.deadline) >= 0 ? ' · zbývá ' + daysLeft(e.deadline) + ' dní' : ' · lhůta uplynula') : ' · e-mail zatím neodešel';
  return `<span class="pill ${c}"><span class="dot"></span>${esc(txt)}</span>`;
}
const TYP = { doplneni: 'Doplnění vybavení', vymena: 'Výměna', oprava: 'Oprava', skoda_host: 'Škoda způsobená hostem' };
function newItemFromEvent(e) {
  return { key: uid(), unit: e.unit, room: e.room, name: e.item, ks: e.ks, price: e.cena, owner: 'vlastnik', state: 'nove', added: e.date, photo: null, stdId: null, order: 9999 };
}
function applyTheme(objId) {
  document.body.classList.remove('theme-cd');
  const t = OBJECTS[objId] && OBJECTS[objId].theme; if (t) document.body.classList.add(t);
  document.querySelector('.brand .badge').textContent = t === 'theme-cd' ? 'Portál Červený dvůr' : 'Portál NMR';
}

/* =====================================================================
   START + PŘIHLÁŠENÍ
   ===================================================================== */
async function boot() {
  const forceDemo = new URLSearchParams(location.search).has('demo');
  let cfg = {};
  if (!forceDemo) { try { const r = await fetch('/.netlify/functions/portal-config', { cache: 'no-store' }); if (r.ok) cfg = await r.json(); } catch {} }
  if (cfg.url && cfg.anonKey) {
    MODE = 'live'; document.body.classList.add('live');
    await new Promise((ok, err) => { const s = document.createElement('script'); s.src = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/dist/umd/supabase.js'; s.onload = ok; s.onerror = err; document.head.appendChild(s); });
    SB = window.supabase.createClient(cfg.url, cfg.anonKey, { auth: { persistSession: true, detectSessionInUrl: true } });
    SB.auth.onAuthStateChange((ev) => { if (ev === 'SIGNED_OUT') showLogin(); });
    const { data: { session } } = await SB.auth.getSession();
    if (session) return afterLogin(session.user);
    showLogin();
  } else {
    MODE = 'demo'; buildDemo(); showLogin();
  }
}
function showLogin() {
  VIEW = 'login'; DEMO_ROLE = 'owner'; applyTheme(null);
  ['view-owner', 'view-admin'].forEach(id => $(id).style.display = 'none');
  $('view-login').style.display = '';
  const c = $('login-card');
  if (MODE === 'live') {
    c.innerHTML = `<h1 class="display">Portál vlastníků</h1>
      <p class="lede">Vybavení apartmánů Nord Moravia Resorts. Zadejte e-mail, který máte u nás evidovaný – pošleme vám odkaz pro přihlášení, žádné heslo není potřeba.</p>
      <div class="field"><label for="login-email">E-mail</label><input id="login-email" type="email" autocomplete="email" inputmode="email" placeholder="vas@email.cz" onkeydown="if(event.key==='Enter')sendLink()"></div>
      <button class="btn full" id="login-btn" onclick="sendLink()">Poslat přihlašovací odkaz</button>
      <p class="note" id="login-msg" style="margin-top:16px">Přístup nemáte? Napište na <a href="mailto:finance@nordmoraviaresorts.cz">finance@nordmoraviaresorts.cz</a>.</p>`;
  } else {
    c.innerHTML = `<h1 class="display">Vybavení apartmánů</h1>
      <p class="lede">Ukázka s fiktivními daty: soupis vybavení, změny a výměny rozbitých věcí pro všechny objekty sítě.</p>
      <div class="seg" role="tablist"><button id="role-owner" class="on" onclick="setRole('owner')">Vlastník</button><button id="role-staff" onclick="setRole('staff')">Tým hotelu</button></div>
      <div class="field" id="login-role-field" style="display:none"><label>Role</label><select id="login-role"><option value="spravce">Správce (majitel) – vše vč. financí</option><option value="provozni">Provozní</option><option value="recepce" selected>Recepční (nováček v zácviku)</option><option value="restaurace">Vedoucí restaurace</option><option value="udrzba">Údržba</option><option value="uklid">Úklid</option><option value="asistentka">Asistentka (kontrola dokladů)</option><option value="ucetni">Účetní (jen čtení dokladů)</option></select></div>
      <div class="field" id="login-unit-field"><label for="login-unit">Jednotka</label><select id="login-unit">${Object.values(OBJECTS).map(o => `<optgroup label="${esc(o.name)}">` + UNITS.filter(u => u.obj === o.id).map(u => `<option value="${esc(u.id)}">${esc(u.label)} · ${esc(u.owner)}</option>`).join('') + '</optgroup>').join('')}</select></div>
      <div class="field" id="login-obj-field" style="display:none"><label for="login-obj">Objekt</label><select id="login-obj"><option value="all">Všechny objekty</option>${Object.values(OBJECTS).map(o => `<option value="${o.id}">${esc(o.name)}</option>`).join('')}</select></div>
      <button class="btn full" onclick="enterDemo()">Vstoupit do ukázky</button>
      <p class="note" style="margin-top:16px">Změny se drží jen do obnovení stránky.</p>`;
  }
}
let DEMO_ROLE = 'owner';
const RIZENI_TABS = ['dnes', 'prirucka', 'zacvik', 'checklisty', 'reporty', 'finance', 'systemy', 'odkazy'];
function setRole(r) { DEMO_ROLE = r; ['owner', 'staff'].forEach(k => $('role-' + k).classList.toggle('on', r === k)); $('login-unit-field').style.display = r === 'owner' ? '' : 'none'; $('login-obj-field').style.display = $('login-role-field').style.display = r !== 'owner' ? '' : 'none'; }
function enterDemo() {
  if (DEMO_ROLE === 'owner') { const sel = $('login-unit').value; ME = { id: 'demo-vlastnik', role: 'vlastnik', units: sel === 'u-267/1' ? [sel, 'u-267/19'] : [sel], email: 'vlastnik@ukazka.cz' }; openOwner(sel); return; }
  const role = $('login-role').value, p = (TEAM.rapotin || []).find(x => x.id === 'demo-' + role);
  ME = { id: 'demo-' + role, role, jmeno: p ? p.jmeno.replace(/ \(.*\)$/, '') : '', objekty: ['spravce', 'asistentka', 'ucetni'].includes(role) ? Object.keys(OBJECTS) : role === 'provozni' ? ['rapotin', 'vila'] : ['rapotin'], units: [], email: role + '@ukazka.cz' };
  CUR_OBJ = ME.objekty.length === 1 ? ME.objekty[0] : $('login-obj').value; ADMIN_TAB = defaultTab(); openAdmin();
}
async function sendLink() {
  const email = $('login-email').value.trim(); if (!email) return;
  $('login-btn').classList.add('busy');
  const { error } = await SB.auth.signInWithOtp({ email, options: { shouldCreateUser: false, emailRedirectTo: location.origin + location.pathname } });
  $('login-btn').classList.remove('busy');
  $('login-msg').innerHTML = error
    ? (/not allowed|signups|not found/i.test(error.message) ? 'Tento e-mail v portálu nemáme. Napište prosím na <a href="mailto:finance@nordmoraviaresorts.cz">finance@nordmoraviaresorts.cz</a>.' : 'Odkaz se nepodařilo odeslat: ' + esc(error.message))
    : `Hotovo – na <b>${esc(email)}</b> jsme poslali odkaz. Otevřete ho na tomto zařízení.`;
}
async function afterLogin(user) {
  await run(async () => {
    const [{ data: prof }, { data: po }, { data: vj }] = await Promise.all([
      SB.from('uzivatele').select('*').eq('id', user.id).single(),
      SB.from('provozni_objekty').select('objekt_id').eq('uzivatel_id', user.id),
      SB.from('vlastnici_jednotek').select('jednotka_id').eq('uzivatel_id', user.id)
    ]);
    await DB.load();
    ME = { id: user.id, email: user.email, jmeno: (prof?.jmeno || '').split(' ')[0], role: prof?.role || 'vlastnik', objekty: ['spravce', 'asistentka', 'ucetni'].includes(prof?.role) ? Object.keys(OBJECTS) : (po || []).map(x => x.objekt_id), units: (vj || []).map(x => x.jednotka_id) };
    await loadTeam();
    history.replaceState(null, '', location.pathname);
    if (ME.role === 'vlastnik') {
      if (!ME.units.length) { $('login-card').innerHTML = '<h1 class="display">Zatím tu nic není</h1><p class="lede">K vašemu účtu ještě není přiřazený žádný apartmán. Ozvěte se prosím na finance@nordmoraviaresorts.cz.</p><button class="btn ghost" onclick="logout()">Odhlásit</button>'; return; }
      openOwner(ME.units[0]);
    } else { CUR_OBJ = ME.objekty.length === 1 ? ME.objekty[0] : 'all'; ADMIN_TAB = defaultTab(); openAdmin(); }
  });
}
async function logout() { if (MODE === 'live') await SB.auth.signOut(); showLogin(); }
async function refresh() { await DB.load(); VIEW === 'owner' ? renderOwner() : VIEW === 'admin' ? renderAdmin() : null; }

/* =====================================================================
   VLASTNÍK
   ===================================================================== */
function openOwner(unitId) {
  VIEW = 'owner'; CUR_UNIT = unitId; ROOM_FILTER = 'Vše'; OWNER_TAB = 'soupis';
  applyTheme(unitById(unitId).obj);
  $('view-login').style.display = 'none'; $('view-admin').style.display = 'none'; $('view-owner').style.display = '';
  renderOwner(); scrollTo(0, 0);
}
function renderOwner() {
  const u = unitById(CUR_UNIT), o = OBJECTS[u.obj], r = R(u.obj), inv = INV[u.id] || [], year = new Date().getFullYear();
  const evs = EVENTS.filter(e => e.unit === u.id).sort((a, b) => String(b.date).localeCompare(String(a.date)));
  const pending = evs.filter(e => e.stav === 'navrh' || e.stav === 'vyzva');
  const used = usedLimit(u.id, year);
  const nextDeduct = evs.filter(e => e.stav === 'k_zapocteni' || e.stav === 'souhlas').reduce((s, e) => s + e.cena * e.ks, 0);
  const own = inv.filter(i => i.owner === 'vlastnik');
  const rooms = ['Vše', ...new Set(inv.map(i => i.room))];
  const myUnits = (ME.units || []).map(unitById).filter(Boolean);
  const staff = ME.role !== 'vlastnik';

  let h = `<div class="unit-header">
    <div><h1 class="display">${esc(o.name)} · ${esc(u.label)}</h1>
      <div class="meta">${esc(u.owner)}${u.owner ? ' · ' : ''}${esc(o.place)}<br>Model: <b>${esc(o.modelLabel)}</b></div></div>
    <div class="no-print" style="display:flex;gap:12px;align-items:center;flex-wrap:wrap">
      ${myUnits.length > 1 && !staff ? `<div class="field" style="margin:0"><select onchange="openOwner(this.value)">${myUnits.map(x => `<option value="${esc(x.id)}" ${x.id === u.id ? 'selected' : ''}>${esc(OBJECTS[x.obj].name)} · ${esc(x.label)}</option>`).join('')}</select></div>` : ''}
      ${staff ? `<button class="btn ghost small" onclick="openAdmin()">← Zpět do správy</button>` : ''}
      <button class="btn ghost small" onclick="window.print()">Stáhnout výpis (PDF)</button>
      <button class="link-btn" onclick="logout()">Odhlásit</button>
    </div></div>
  ${(u.fotky || []).length || o.img ? `<div class="hero no-print" style="background-image:url('${esc(((u.fotky || [])[0] && fotoVel(u.fotky[0], 1600, 500)) || o.img)}')"><div class="cap"><b>Soupis vybavení vašeho apartmánu</b>Vede se tady v portálu, ne v papírové smlouvě (čl. 7 smlouvy).</div></div>` : ''}
  <div class="tiles">
    <div class="tile"><div class="k">Položek ve vybavení</div><div class="v tabular">${own.length}<small> · ${own.reduce((s, i) => s + i.ks, 0)} ks</small></div></div>
    <div class="tile"><div class="k">Roční limit doplnění ${year}</div><div class="v tabular">${fmt(used)}<small> z ${fmt(r.rocniLimit)}</small></div><div class="meter"><i style="width:${Math.min(100, used / r.rocniLimit * 100)}%"></i></div></div>
    <div class="tile"><div class="k">Strhne se z příští ${esc(o.payoutLabel)}</div><div class="v tabular">${fmt(nextDeduct)}</div></div>
    ${nightsTile(u)}
  </div>`;

  if (pending.length) {
    h += `<div class="section highlight"><h2>Čeká na vaše vyjádření</h2>
    <p class="sub">Návrhy nad roční limit a výzvy k výměně. Když se do konce lhůty nevyjádříte, platí, že souhlasíte (čl. 7 odst. 2 písm. b smlouvy). Upozornění jsme vám poslali i e-mailem.</p>
    ${pending.map(e => `<div class="proposal">
      <h3>${esc(e.item)}${e.ks > 1 ? ' · ' + e.ks + ' ks' : ''} · ${fmt(e.cena * e.ks)}</h3>
      <p class="p"><b>Proč:</b> ${esc(e.duvod)}${e.doklad ? `<br><b>Cena dle:</b> ${esc(e.doklad)}` : ''}</p>
      ${e.photos.length ? `<div class="photo-prev" style="margin:0 0 10px">${e.photos.map(p => `<img src="${esc(photoUrl(p) || '')}" alt="" onclick="lightbox(this.src)">`).join('')}</div>` : ''}
      <div class="foot">${stavPill(e)}
        ${staff ? '' : `<span class="acts" style="margin-top:0"><button class="btn ok small" onclick="ownerDecide('${q(e.id)}',true)">Souhlasím</button><button class="btn danger small" onclick="ownerDecide('${q(e.id)}',false)">Nesouhlasím</button></span>`}</div>
    </div>`).join('')}</div>`;
  }
  h += `<div class="tabs no-print">
    <button class="${OWNER_TAB === 'soupis' ? 'on' : ''}" onclick="OWNER_TAB='soupis';renderOwner()">Soupis vybavení</button>
    <button class="${OWNER_TAB === 'pobyty' ? 'on' : ''}" onclick="OWNER_TAB='pobyty';renderOwner()">Moje pobyty</button>
    <button class="${OWNER_TAB === 'zavady' ? 'on' : ''}" onclick="OWNER_TAB='zavady';renderOwner()">Nahlásit závadu</button>
    <button class="${OWNER_TAB === 'dokumenty' ? 'on' : ''}" onclick="OWNER_TAB='dokumenty';renderOwner()">Dokumenty</button>
    <button class="${OWNER_TAB === 'zmeny' ? 'on' : ''}" onclick="OWNER_TAB='zmeny';renderOwner()">Změny a výměny</button>
    <button class="${OWNER_TAB === 'vyuctovani' ? 'on' : ''}" onclick="OWNER_TAB='vyuctovani';renderOwner()">Vyúčtování</button></div>`;
  if (OWNER_TAB === 'pobyty') h += ownerPobyty(u);
  if (OWNER_TAB === 'zavady') h += ownerZavady(u);
  if (OWNER_TAB === 'dokumenty') h += ownerDokumenty(u);
  if (OWNER_TAB === 'soupis') {
    h += `<div class="section"><h2>Soupis vybavení</h2>
      <p class="sub">Aktuální vybavení apartmánu. Položky označené „provozovatel“ jsou majetek správce a nejsou součástí vybavení bytu.</p>
      ${u.protocol ? `<div class="banner ok"><span>Výchozí soupis byl potvrzen při předání <b>${d(u.protocol)}</b>. Od té doby se mění jen postupem dle čl. 7 smlouvy – historie je v záložce „Změny a výměny“.</span></div>`
        : `<div class="banner warn"><span><b>Předávací protokol zatím není potvrzený.</b> Zkontrolujte prosím soupis a fotky. Potvrzením souhlasíte, že takto byl apartmán předán (čl. 6 odst. 2 smlouvy).</span>${staff ? '' : `<button class="btn small" onclick="confirmProtocol()">Potvrdit soupis</button>`}</div>`}
      <div class="filters no-print">${rooms.map(rm => `<button class="chip ${ROOM_FILTER === rm ? 'on' : ''}" onclick="ROOM_FILTER='${q(rm)}';renderOwner()">${esc(rm)}</button>`).join('')}</div>
      <div class="grid">${inv.filter(i => ROOM_FILTER === 'Vše' || i.room === ROOM_FILTER).map(itemCard).join('') || '<div class="empty">Soupis se připravuje.</div>'}</div></div>`;
  }
  if (OWNER_TAB === 'zmeny') h += `<div class="section"><h2>Změny a výměny</h2><p class="sub">Vše, co se ve vybavení změnilo – s důvodem, cenou a dokladem. Škody, které uhradí host, se vám neúčtují.</p>${eventsTable(evs, false)}</div>`;
  if (OWNER_TAB === 'vyuctovani') {
    const charged = evs.filter(e => ownerPays(e) > 0), tot = charged.reduce((s, e) => s + ownerPays(e), 0);
    h += `<div class="section"><h2>Vyúčtování vybavení</h2>
      <p class="sub">Částky se započítávají proti ${esc(o.payoutLabel)} v nejbližším výplatním termínu, za pořizovací cenu bez přirážky (čl. 7 odst. 4 smlouvy).</p>
      ${charged.length ? `<div class="tscroll"><table class="t"><thead><tr><th>Datum</th><th>Položka</th><th>Doklad</th><th>Započteno</th><th class="num">Částka</th></tr></thead><tbody>
      ${charged.map(e => `<tr><td>${d(e.date)}</td><td>${esc(e.item)}<div class="sm">${TYP[e.typ]}</div></td><td>${esc(e.doklad || '–')}</td><td>${e.stav === 'zapocteno' ? esc(e.mesic) : 'příští výplata'}</td><td class="num tabular">${fmt(ownerPays(e))}</td></tr>`).join('')}
      </tbody><tfoot><tr><td colspan="4">Celkem</td><td class="num tabular">${fmt(tot)}</td></tr></tfoot></table></div>` : '<div class="empty">Zatím nic.</div>'}</div>`;
  }
  $('view-owner').innerHTML = h;
  if (OWNER_TAB === 'pobyty') updatePobytPreview();
}
function itemCard(i) {
  const st = { ok: '', vymeneno: '<span class="pill ok">Vyměněno</span>', poskozeno: '<span class="pill bad">Poškozeno – řeší se</span>', chybi: '<span class="pill bad">Chybí</span>', nove: '<span class="pill warn">Nově doplněno</span>' }[i.state] || '';
  const ph = itemPhoto(i);
  return `<div class="item ${i.state === 'nove' ? 'new' : ''}">
    <div class="ph">${ph && ph.url ? `<img src="${esc(ph.url)}" alt="" loading="lazy" onclick="lightbox(this.src)" style="cursor:zoom-in">${ph.std ? '<span class="stdtag">ilustrační</span>' : ''}` : (ICONS[i.room] || ICONS['Celý byt']) + '<span class="nophoto">foto doplníme</span>'}</div>
    <div class="body"><div class="name">${esc(i.name)}</div><div class="sm">${esc(i.room)} · ${i.ks} ks</div>
      <div class="tags">${i.owner === 'provozovatel' ? '<span class="pill mut">Provozovatel</span>' : ''}${st}</div></div></div>`;
}
function eventsTable(evs, admin) {
  if (!evs.length) return '<div class="empty">Zatím žádné změny.</div>';
  return `<div class="tscroll"><table class="t"><thead><tr><th>Datum</th>${admin ? '<th>Jednotka</th>' : ''}<th>Co</th><th>Důvod</th><th class="num">Cena</th><th>Stav</th></tr></thead><tbody>
  ${evs.map(e => `<tr><td>${d(e.date)}</td>
    ${admin ? `<td>${esc(lbl(e.unit))}<div class="sm">${esc(objOf(e.unit).name)}</div></td>` : ''}
    <td>${e.photos.map(p => `<img class="thumb" src="${esc(photoUrl(p) || '')}" alt="" onclick="lightbox(this.src)" style="cursor:zoom-in">`).join('')}<b>${esc(e.item)}</b>${e.ks > 1 ? ' · ' + e.ks + ' ks' : ''}<div class="sm">${TYP[e.typ]} · ${esc(e.room)}</div></td>
    <td>${esc(e.duvod)}${e.note ? `<div class="sm">${esc(e.note)}</div>` : ''}<div class="sm">Doklad: ${esc(e.doklad || '–')}</div></td>
    <td class="num tabular">${fmt(e.cena * e.ks)}</td>
    <td>${stavPill(e)}${admin ? adminActions(e) : ''}</td></tr>`).join('')}</tbody></table></div>`;
}
async function ownerDecide(id, souhlas) {
  if (!souhlas && !confirm('Opravdu nesouhlasíte? Položka se pak do apartmánu nepořídí.')) return;
  await run(async () => { await DB.ownerDecide(id, souhlas); await refresh(); }, souhlas ? 'Děkujeme, souhlas uložen.' : 'Námitka uložena, položka se nepořídí.');
}
async function confirmProtocol() {
  if (!confirm('Potvrzujete, že soupis odpovídá stavu apartmánu při předání?')) return;
  await run(async () => { await DB.confirmProtocol(CUR_UNIT); await refresh(); }, 'Soupis potvrzen. Děkujeme.');
}
function lightbox(src) { $('lb-img').src = src; $('lightbox').classList.add('on'); }

/* =====================================================================
   PROVOZNÍ / SPRÁVCE
   ===================================================================== */
function adminObjects() { return Object.values(OBJECTS).filter(o => ME.role === 'spravce' || (ME.objekty || []).includes(o.id)); }
function adminUnits() { const ok = adminObjects().map(o => o.id); return UNITS.filter(u => ok.includes(u.obj) && (CUR_OBJ === 'all' || u.obj === CUR_OBJ)); }
function openAdmin() {
  VIEW = 'admin'; applyTheme(CUR_OBJ);
  $('view-login').style.display = 'none'; $('view-owner').style.display = 'none'; $('view-admin').style.display = '';
  renderAdmin(); scrollTo(0, 0);
}
function renderAdmin() {
  const units = adminUnits(), ids = units.map(u => u.id);
  const evs = EVENTS.filter(e => ids.includes(e.unit)).sort((a, b) => String(b.date).localeCompare(String(a.date)));
  const open = evs.filter(e => ['vymahani', 'vyzva', 'navrh'].includes(e.stav));
  const unsent = evs.filter(e => ['vyzva', 'navrh'].includes(e.stav) && !e.upozorneno);
  const toDeduct = evs.filter(e => ['k_zapocteni', 'souhlas'].includes(e.stav));
  const objs = adminObjects();
  const objName = CUR_OBJ === 'all' ? 'Všechny objekty' : OBJECTS[CUR_OBJ].name;
  const tabs = adminTabs();

  let h = `<div class="unit-header">
    <div><h1 class="display">${esc(objName)}</h1><div class="meta">${ROLE_LABEL[ME.role] || ME.role}${ME.email ? ' · ' + esc(ME.email) : ''} · ${units.length} jednotek</div></div>
    <div style="display:flex;gap:12px;align-items:center;flex-wrap:wrap">
      ${objs.length > 1 ? `<div class="field" style="margin:0;min-width:200px"><select onchange="CUR_OBJ=this.value;EDIT_UNIT=null;applyTheme(CUR_OBJ);renderAdmin()"><option value="all" ${CUR_OBJ === 'all' ? 'selected' : ''}>Všechny objekty</option>${objs.map(o => `<option value="${o.id}" ${CUR_OBJ === o.id ? 'selected' : ''}>${esc(o.name)}</option>`).join('')}</select></div>` : ''}
      <button class="link-btn" onclick="logout()">Odhlásit</button></div></div>
  ${RIZENI_TABS.includes(ADMIN_TAB) ? '' : canBill() ? `<div class="tiles">
    <div class="tile"><div class="k">Otevřené případy</div><div class="v tabular">${open.length}</div></div>
    <div class="tile"><div class="k">Vymáháme po hostech</div><div class="v tabular">${fmt(evs.filter(e => e.stav === 'vymahani').reduce((s, e) => s + e.cena * e.ks, 0))}</div></div>
    <div class="tile"><div class="k">Čeká na vlastníky</div><div class="v tabular">${evs.filter(e => e.stav === 'navrh' || e.stav === 'vyzva').length}</div></div>
    <div class="tile"><div class="k">K započtení</div><div class="v tabular">${fmt(toDeduct.reduce((s, e) => s + e.cena * e.ks, 0))}</div></div></div>` : ['uklid', 'udrzba', 'provozni', 'spravce'].includes(ME.role) ? opsTiles(units) : ''}
  ${unsent.length && canBill() && !RIZENI_TABS.includes(ADMIN_TAB) ? `<div class="banner warn"><span><b>${unsent.length} návrhů / výzev ještě neodešlo vlastníkům e-mailem.</b> Dokud e-mail neodejde, lhůta pro tichý souhlas neběží.</span><button class="btn small" onclick="sendNotify()">Odeslat upozornění</button></div>` : ''}
  <div class="tabs">${tabs.map(([k, t]) => k.startsWith('|') ? `<span class="tabgrp">${t}</span>` : `<button class="${ADMIN_TAB === k ? 'on' : ''}" onclick="setAdminTab('${k}')">${t}${tabCount(k, open)}</button>`).join('')}</div>`;
  if (ADMIN_TAB === 'hlaseni') h += hlaseniForm(units.filter(u => !u.since || u.since <= today()));
  if (ADMIN_TAB === 'standard') h += standardForm();
  if (ADMIN_TAB === 'pripady') h += `<div class="section"><h2>Případy</h2><p class="sub">Všechna hlášení a změny. Otevřené případy posuňte tlačítky – vlastník stav vidí hned v portálu.</p>
    <div class="acts" style="margin:0 0 12px"><button class="btn ghost small" onclick="processDeadlines()">Zpracovat uplynulé lhůty</button></div>${eventsTable(evs, true)}</div>`;
  if (ADMIN_TAB === 'zapocteni' || ADMIN_TAB === 'vyplaty') h += vyplatyView(units);
  if (ADMIN_TAB === 'zavady') h += zavadyView(units);
  if (ADMIN_TAB === 'uklid') h += uklidView(units);
  if (ADMIN_TAB === 'pobyty') h += pobytyAdmin(units);
  if (ADMIN_TAB === 'sklad') h += skladView();
  if (ADMIN_TAB === 'objednavky') h += objednavkyView();
  if (ADMIN_TAB === 'dokumenty') h += dokumentyAdmin(units);
  if (ADMIN_TAB === 'soupisy') h += EDIT_UNIT && unitById(EDIT_UNIT) ? soupisEditor(unitById(EDIT_UNIT)) : soupisyView(units);
  if (ADMIN_TAB === 'vzor') h += stdEditor();
  if (ADMIN_TAB === 'lide') h += lideView(units) + objektyBox();
  h += rizeniTab(ADMIN_TAB, units);
  if (['hlaseni', 'standard', 'pripady'].includes(ADMIN_TAB)) h += rulesBox();
  $('view-admin').innerHTML = h;
  afterAdminRender();
  if (ADMIN_TAB === 'hlaseni') { fillItems(); updateOutcome(); }
  if (ADMIN_TAB === 'standard') updateStdPreview();
}
function setAdminTab(t) { ADMIN_TAB = t; FORM_FILES = []; EDIT_UNIT = null; renderAdmin(); }

/* ---------- hlášení ---------- */
function hlaseniForm(units) {
  if (!units.length) return '<div class="section"><div class="empty">Žádné jednotky v provozu.</div></div>';
  return `<div class="section"><h2>Nahlásit rozbité nebo chybějící vybavení</h2>
  <p class="sub">Vyplníte na mobilu přímo v apartmánu. Portál podle pravidel ve smlouvě určí, kdo to platí a co se stane dál.</p>
  <div class="row2">
    <div class="field"><label>Jednotka</label><select id="f-unit" onchange="fillItems();updateOutcome()">${units.map(u => `<option value="${esc(u.id)}">${esc(OBJECTS[u.obj].name)} · ${esc(u.label)}</option>`).join('')}</select></div>
    <div class="field"><label>Položka ze soupisu</label><select id="f-item" onchange="itemChanged()"></select></div></div>
  <div class="field" id="f-newname-wrap" style="display:none"><div class="row2"><div><label class="note">Název nové položky</label><input id="f-newname" placeholder="např. Odkapávač na nádobí" oninput="updateOutcome()"></div>
    <div><label class="note">Místnost</label><select id="f-newroom">${ROOMS.map(r => `<option>${r}</option>`).join('')}</select></div></div></div>
  <div class="field"><label>Co se stalo</label><select id="f-cause" onchange="updateOutcome()">
    <option value="host">Rozbil / poškodil host</option><option value="opotrebeni">Běžné opotřebení – nefunkční, nutná výměna</option>
    <option value="ztraceno">Ztraceno / zmizelo (host neznámý)</option><option value="oprava">Stačí oprava (ne výměna)</option>
    <option value="chybi">Chybí / je potřeba doplnit</option></select></div>
  <div class="row2"><div class="field"><label>Počet kusů</label><input id="f-ks" type="number" min="1" value="1" inputmode="numeric" oninput="updateOutcome()"></div>
    <div class="field"><label>Cena náhrady / opravy za kus (Kč vč. DPH)</label><input id="f-cena" type="number" min="0" step="1" inputmode="numeric" oninput="updateOutcome()"></div></div>
  <div class="row2"><div class="field"><label>Rezervace / host (u škody hostem)</label><input id="f-rez" placeholder="např. Booking #4519"></div>
    <div class="field"><label>Doklad / odkud koupíme</label><input id="f-doklad" placeholder="např. Alza – odkaz nebo č. faktury"></div></div>
  <div class="field"><label>Popis</label><textarea id="f-popis" placeholder="Co přesně je rozbité, kdy se zjistilo…"></textarea></div>
  <div class="field"><label>Fotky (doporučeno – vidí je vlastník)</label><input id="f-photo" type="file" accept="image/*" multiple onchange="addPhotos(this)"><div class="photo-prev" id="f-prev"></div></div>
  <div id="f-outcome" class="outcome"></div>
  <button class="btn" id="f-submit" onclick="submitHlaseni()">Uložit hlášení</button></div>`;
}
function fillItems() {
  const u = $('f-unit').value, s = $('f-item'), inv = INV[u] || [];
  const rooms = [...new Set(inv.map(i => i.room))];
  s.innerHTML = rooms.map(r => `<optgroup label="${esc(r)}">` + inv.filter(i => i.room === r).map(i => `<option value="${esc(i.key)}">${esc(i.name)}${i.owner === 'provozovatel' ? ' (provozovatel)' : ''}</option>`).join('') + '</optgroup>').join('') + '<option value="__new">+ Položka, která v soupisu není…</option>';
  itemChanged();
}
function curItem() { const u = $('f-unit').value, k = $('f-item').value; return (INV[u] || []).find(i => i.key === k); }
function itemChanged() {
  const it = curItem(), isNew = $('f-item').value === '__new';
  $('f-newname-wrap').style.display = isNew ? '' : 'none';
  if (it) $('f-cena').value = it.price || ''; if (isNew) { $('f-cause').value = 'chybi'; $('f-cena').value = ''; }
  updateOutcome();
}
function addPhotos(inp) { FORM_FILES = FORM_FILES.concat([...inp.files]).slice(0, 6); $('f-prev').innerHTML = FORM_FILES.map(f => `<img src="${blobUrl(f)}">`).join(''); }
function updateOutcome() {
  const el = $('f-outcome'); if (!el) return;
  const it = curItem(), ks = Math.max(1, +$('f-ks').value || 1), cena = +$('f-cena').value || 0, cause = $('f-cause').value;
  if (!cena && cause !== 'host') { el.className = 'outcome'; el.innerHTML = 'Doplňte cenu – podle ní portál určí, co se stane.'; return; }
  const r = decide($('f-unit').value, cause, cena * ks, cena, it ? it.owner : 'vlastnik');
  el.className = 'outcome ' + r.cls; el.innerHTML = `Celkem ${fmt(cena * ks)}. ` + r.text;
}
async function submitHlaseni() {
  const unit = $('f-unit').value, it = curItem();
  const name = it ? it.name : $('f-newname').value.trim();
  if (!name) return toast('Vyplňte název položky.');
  const ks = Math.max(1, +$('f-ks').value || 1), cena = +$('f-cena').value || 0, cause = $('f-cause').value;
  if (!cena && cause !== 'host') return toast('Doplňte cenu.');
  const r = decide(unit, cause, cena * ks, cena, it ? it.owner : 'vlastnik');
  const popis = $('f-popis').value.trim(), rez = $('f-rez').value.trim();
  const e = { id: uid(), unit, date: today(), typ: r.typ, item: name, room: it ? it.room : $('f-newroom').value, ks, cena, polozkaId: it ? it.key : null, nadLimit: !!r.nadLimit,
    duvod: [{ host: 'Poškozeno hostem.', opotrebeni: 'Běžné opotřebení.', ztraceno: 'Ztraceno.', oprava: 'Oprava.', chybi: 'Doplnění.' }[cause], popis, rez ? 'Rezervace: ' + rez : ''].filter(Boolean).join(' '),
    stav: r.stav, doklad: $('f-doklad').value.trim(), _files: FORM_FILES.slice() };
  if (MODE === 'demo') e.photos = FORM_FILES.map(blobUrl);
  $('f-submit').classList.add('busy');
  try {
    await run(async () => {
      if (!it && r.stav === 'k_zapocteni') { const ni = newItemFromEvent(e); await DB.insertItem(ni); e.polozkaId = ni.key; }
      await DB.insertEvents([e]);
      if (it && it.owner === 'vlastnik') {
        const st = cause === 'oprava' ? it.state : (r.stav === 'k_zapocteni' ? 'vymeneno' : 'poskozeno');
        if (st !== it.state) await DB.updateItem(it, { state: st });
      }
      let msg = 'Uloženo. Vlastník to uvidí v portálu.';
      if (['navrh', 'vyzva'].includes(r.stav)) { const n = await notifySafe([e.id]); msg = n; }
      FORM_FILES = []; ADMIN_TAB = 'pripady'; await refresh(); toast(msg, 4500);
    });
  } finally { const b = $('f-submit'); if (b) b.classList.remove('busy'); }
}
async function notifySafe(ids) {
  try {
    const res = await DB.notify(ids);
    if (res.chyba) return 'Uloženo, ale e-mail neodešel: ' + res.chyba;
    return `Uloženo. E-mail odešel (${res.odeslano})` + (res.bez_uctu && res.bez_uctu.length ? `. Bez účtu v portálu: ${res.bez_uctu.join(', ')} – kontaktujte je jinak.` : '.');
  } catch (err) { return 'Uloženo, ale e-mail neodešel: ' + err.message; }
}
async function sendNotify() {
  const ids = EVENTS.filter(e => adminUnits().some(u => u.id === e.unit) && ['navrh', 'vyzva'].includes(e.stav) && !e.upozorneno).map(e => e.id);
  await run(async () => { const m = await notifySafe(ids); await refresh(); toast(m.replace('Uloženo. ', ''), 5000); });
}
function adminActions(e) {
  const b = [], expired = e.deadline && e.upozorneno && e.deadline < today();
  if (e.stav === 'vymahani') { b.push(`<button class="btn ok small" onclick="adm('${q(e.id)}','uhrazeno_hostem')">Host uhradil</button>`); b.push(`<button class="btn ghost small" onclick="adm('${q(e.id)}','nevymozeno')">Nevymoženo</button>`); }
  if (['navrh', 'vyzva'].includes(e.stav) && !e.upozorneno) b.push(`<button class="btn ghost small" onclick="notifyOne('${q(e.id)}')">Odeslat e-mail</button>`);
  if (e.stav === 'navrh' && expired) b.push(`<button class="btn ghost small" onclick="adm('${q(e.id)}','souhlas')">Lhůta uplynula → tichý souhlas</button>`);
  if (e.stav === 'vyzva' && expired) b.push(`<button class="btn ghost small" onclick="adm('${q(e.id)}','k_zapocteni')">Lhůta uplynula → vyměníme sami</button>`);
  if (e.stav === 'k_zapocteni' || e.stav === 'souhlas') b.push(`<button class="btn ghost small" onclick="adm('${q(e.id)}','zapocteno')">Označit jako strženo</button>`);
  return b.length ? `<div class="acts">${b.join('')}</div>` : '';
}
async function notifyOne(id) { await run(async () => { const m = await notifySafe([id]); await refresh(); toast(m.replace('Uloženo. ', ''), 5000); }); }
async function adm(id, s) {
  const e = EVENTS.find(x => x.id === id);
  await run(async () => {
    if (s === 'nevymozeno') {
      const r = decide(e.unit, 'opotrebeni', e.cena * e.ks, e.cena, 'vlastnik');
      await DB.updateEvent(id, { stav: r.stav, typ: 'vymena', note: 'Škodu se nepodařilo vymoci po hostovi ani z pojistky.' });
      if (r.stav === 'vyzva') await notifySafe([id]);
    } else if (s === 'zapocteno') await DB.updateEvent(id, { stav: 'zapocteno', mesic: curMonth() });
    else if (s === 'souhlas') {
      if (MODE === 'live') await DB.processDeadlines(); else await DB.ownerDecide(id, true);
    } else {
      await DB.updateEvent(id, { stav: s });
      if (s === 'uhrazeno_hostem') { const it = (INV[e.unit] || []).find(i => i.key === e.polozkaId); if (it) await DB.updateItem(it, { state: 'vymeneno' }); }
    }
    await refresh();
  }, 'Stav změněn.');
}
async function processDeadlines() { await run(async () => { const n = await DB.processDeadlines(); await refresh(); toast(n ? `Zpracováno ${n} uplynulých lhůt.` : 'Žádná lhůta zatím neuplynula.'); }); }

/* ---------- hromadné doplnění ---------- */
function standardForm() {
  return `<div class="section"><h2>Doplnit vybavení do všech apartmánů</h2>
  <p class="sub">Když se z provozu ukáže, že hosté něco postrádají (sušák, žehlička…). U každé jednotky se zkontroluje roční limit: kde se cena vejde, doplní se hned; kde ne, dostane vlastník návrh e-mailem.</p>
  <div class="field"><label>Objekty</label><div class="checks">${adminObjects().map(o => `<label><input type="checkbox" class="s-obj" value="${o.id}" ${CUR_OBJ === 'all' || CUR_OBJ === o.id ? 'checked' : ''} onchange="updateStdPreview()"> ${esc(o.name)}</label>`).join('')}</div></div>
  <div class="row2"><div class="field"><label>Položka</label><input id="s-item" placeholder="např. Žehlička + žehlicí prkno" oninput="updateStdPreview()"></div>
    <div class="field"><label>Místnost</label><select id="s-room">${ROOMS.map(r => `<option>${r}</option>`).join('')}</select></div></div>
  <div class="row2"><div class="field"><label>Cena za apartmán (Kč vč. DPH)</label><input id="s-cena" type="number" min="0" inputmode="numeric" oninput="updateStdPreview()"></div>
    <div class="field"><label>Doklad / dodavatel</label><input id="s-doklad" placeholder="např. Alza – objednávka"></div></div>
  <div class="field"><label>Důvod (vidí vlastník)</label><textarea id="s-duvod" placeholder="např. Za 2 měsíce 12 hostů žádalo na recepci sušák na prádlo."></textarea></div>
  <div class="field"><label class="checks"><label><input type="checkbox" id="s-tostd" checked> Přidat i do standardu objektu (pro nové apartmány)</label></label></div>
  <div id="s-preview"></div>
  <button class="btn" id="s-submit" onclick="submitStandard()">Doplnit a informovat vlastníky</button></div>`;
}
const stdObjs = () => [...document.querySelectorAll('.s-obj:checked')].map(x => x.value);
const stdTargets = () => UNITS.filter(u => stdObjs().includes(u.obj) && u.since && u.since <= today());
const stdNotYet = () => UNITS.filter(u => stdObjs().includes(u.obj) && !(u.since && u.since <= today()));
const hasItem = (u, name) => (INV[u.id] || []).some(i => i.name.toLowerCase() === name.toLowerCase());
function updateStdPreview() {
  const el = $('s-preview'); if (!el) return;
  const cena = +$('s-cena').value || 0, item = $('s-item').value.trim(), t = stdTargets(), year = new Date().getFullYear();
  if (!cena || !t.length) { el.innerHTML = '<div class="outcome">Vyberte objekty a zadejte cenu – uvidíte, jak to dopadne u každého apartmánu.</div>'; return; }
  let inL = 0, over = 0;
  const rows = t.map(u => { const rest = R(u.obj).rocniLimit - usedLimit(u.id, year), has = item && hasItem(u, item), ok = cena <= rest; if (!has) ok ? inL++ : over++;
    return `<tr><td>${esc(OBJECTS[u.obj].name)} · ${esc(u.label)}</td><td class="num tabular">${fmt(Math.max(0, rest))}</td><td>${has ? '<span class="pill mut">Už má</span>' : ok ? '<span class="pill ok">Doplní se hned</span>' : '<span class="pill warn">Návrh vlastníkovi</span>'}</td></tr>`; }).join('');
  el.innerHTML = `<div class="outcome ${over ? 'warn' : 'ok'}">${inL} apartmánů doplníme hned, ${over} dostane návrh ke schválení. Celkem ${fmt(cena * (inL + over))}.</div>
  <div class="tscroll" style="margin-bottom:14px"><table class="t"><thead><tr><th>Jednotka</th><th class="num">Zbývá z limitu ${year}</th><th>Výsledek</th></tr></thead><tbody>${rows}
  ${stdNotYet().map(u => `<tr><td>${esc(OBJECTS[u.obj].name)} · ${esc(u.label)}</td><td class="num">–</td><td><span class="pill mut">Ještě není v provozu – jen standard</span></td></tr>`).join('')}</tbody></table></div>`;
}
async function submitStandard() {
  const cena = +$('s-cena').value || 0, item = $('s-item').value.trim(), duvod = $('s-duvod').value.trim(), room = $('s-room').value;
  const t = stdTargets(), year = new Date().getFullYear();
  if (!item || !cena || !stdObjs().length) return toast('Vyplňte položku, cenu a objekty.');
  if (!duvod) return toast('Napište důvod – vlastník ho uvidí.');
  const batch = 'D-' + today() + '-' + uid().slice(0, 6), evs = [], items = [];
  for (const u of t) {
    if (hasItem(u, item)) continue;
    const ok = cena <= R(u.obj).rocniLimit - usedLimit(u.id, year);
    const e = { id: uid(), unit: u.id, date: today(), typ: 'doplneni', item, room, ks: 1, cena, duvod, stav: ok ? 'k_zapocteni' : 'navrh', nadLimit: !ok, doklad: $('s-doklad').value.trim(), batch };
    if (ok) { const ni = newItemFromEvent(e); items.push(ni); e.polozkaId = ni.key; }
    evs.push(e);
  }
  $('s-submit').classList.add('busy');
  try {
    await run(async () => {
      for (const ni of items) await DB.insertItem(ni);
      if (evs.length) await DB.insertEvents(evs);
      if ($('s-tostd').checked) for (const o of stdObjs()) if (!(STD[o] || []).some(s => s.name.toLowerCase() === item.toLowerCase()))
        await DB.insertStd({ id: uid(), obj: o, room, name: item, ks: 1, price: cena, owner: 'vlastnik', photo: null, order: 9000 });
      if (evs.length) await createBatchOrder(item, cena, evs.length, batch, $('s-doklad').value.trim());
      let msg = `Hotovo – ${evs.length} apartmánů, návrh objednávky je v záložce Objednávky.`;
      const nav = evs.filter(e => e.stav === 'navrh').map(e => e.id);
      if (nav.length) msg += ' ' + (await notifySafe(nav)).replace('Uloženo. ', '');
      ADMIN_TAB = 'pripady'; await refresh(); toast(msg, 5000);
    });
  } finally { const b = $('s-submit'); if (b) b.classList.remove('busy'); }
}

/* ---------- započtení ---------- */
function zapocteniView(units) {
  const rows = units.map(u => { const list = EVENTS.filter(e => e.unit === u.id && ['k_zapocteni', 'souhlas'].includes(e.stav)); return { u, list, sum: list.reduce((s, e) => s + e.cena * e.ks, 0) }; }).filter(r => r.sum > 0);
  const tot = rows.reduce((s, r) => s + r.sum, 0);
  return `<div class="section"><h2>Započtení proti výplatám</h2>
  <p class="sub">Podklad pro účetní: o kolik ponížit výplatu jednotlivým vlastníkům. Po odeslání výplat označte jako strženo (${curMonth()}).</p>
  ${rows.length ? `<div class="tscroll"><table class="t"><thead><tr><th>Jednotka</th><th>Vlastník</th><th>Položky</th><th class="num">Strhnout</th></tr></thead><tbody>
  ${rows.map(r => `<tr><td>${esc(OBJECTS[r.u.obj].name)} · ${esc(r.u.label)}<div class="sm">${esc(OBJECTS[r.u.obj].modelLabel)}</div></td><td>${esc(r.u.owner)}</td><td>${r.list.map(e => esc(e.item) + ' (' + fmt(e.cena * e.ks) + ')').join('<br>')}</td><td class="num tabular">${fmt(r.sum)}</td></tr>`).join('')}
  </tbody><tfoot><tr><td colspan="3">Celkem</td><td class="num tabular">${fmt(tot)}</td></tr></tfoot></table></div>
  <div class="acts" style="margin-top:14px"><button class="btn ghost small" onclick="exportCsv()">Stáhnout CSV pro účetní</button><button class="btn small" onclick="markAllDeducted()">Vše označit jako strženo</button></div>` : '<div class="empty">Teď není co strhávat.</div>'}</div>`;
}
async function markAllDeducted() {
  if (!confirm('Označit všechny položky jako stržené z výplaty ' + curMonth() + '?')) return;
  const list = EVENTS.filter(e => adminUnits().some(u => u.id === e.unit) && ['k_zapocteni', 'souhlas'].includes(e.stav));
  await run(async () => { for (const e of list) await DB.updateEvent(e.id, { stav: 'zapocteno', mesic: curMonth() }); await refresh(); }, 'Označeno jako strženo.');
}
function exportCsv() {
  const ids = adminUnits().map(u => u.id), lines = [['objekt', 'jednotka', 'vlastnik', 'datum', 'polozka', 'typ', 'castka', 'doklad'].join(';')];
  EVENTS.filter(e => ids.includes(e.unit) && ['k_zapocteni', 'souhlas'].includes(e.stav)).forEach(e => { const u = unitById(e.unit);
    lines.push([OBJECTS[u.obj].name, u.label, u.owner, e.date, e.item, TYP[e.typ], e.cena * e.ks, e.doklad].map(x => '"' + String(x ?? '').replace(/"/g, '""') + '"').join(';')); });
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['﻿' + lines.join('\n')], { type: 'text/csv;charset=utf-8' }));
  a.download = 'zapocteni-vybaveni-' + today() + '.csv'; a.click();
}

/* ---------- soupisy jednotek + editor ---------- */
function soupisyView(units) {
  return `<div class="section"><h2>Soupisy jednotek</h2><p class="sub">Vyberte apartmán a nahrajte vybavení a fotky. Po potvrzení předávacího protokolu vlastníkem se soupis mění už jen přes hlášení a doplnění (čl. 7).</p>
  <div class="unitlist">${units.map(u => { const inv = INV[u.id] || [], foto = inv.filter(i => i.photo).length, dev = inv.filter(i => i.state !== 'ok').length;
    return `<button class="unitbtn" onclick="EDIT_UNIT='${q(u.id)}';renderAdmin()"><b>${esc(OBJECTS[u.obj].name)} · ${esc(u.label)}</b>
      <span>${esc(u.owner || 'bez vlastníka')}</span>${u.budouci ? `<br><span class="pill info" style="margin-top:4px">Budoucí: ${esc(u.budouci)}${u.dokonceni ? ' · do ' + d(u.dokonceni) : ''}</span>` : ''}<br><span>${inv.filter(i => i.owner === 'vlastnik').length} položek · ${foto} vlastních fotek${dev ? ' · ' + dev + ' změn' : ''}</span><br>
      ${u.protocol ? `<span class="pill ok" style="margin-top:6px">Protokol ${d(u.protocol)}</span>` : '<span class="pill warn" style="margin-top:6px">Protokol nepotvrzen</span>'}</button>`; }).join('')}</div></div>`;
}
function soupisEditor(u) {
  const inv = (INV[u.id] || []).slice().sort((a, b) => ROOMS.indexOf(a.room) - ROOMS.indexOf(b.room) || (a.order || 0) - (b.order || 0));
  const locked = !!u.protocol, rooms = [...new Set(inv.map(i => i.room))];
  return `<div class="section"><div class="bar"><button class="btn ghost small" onclick="EDIT_UNIT=null;renderAdmin()">← Všechny jednotky</button>
      <button class="btn ghost small" onclick="openOwner('${q(u.id)}')">Zobrazit jako vlastník</button></div>
    <h2>Soupis · ${esc(OBJECTS[u.obj].name)} ${esc(u.label)}</h2>
    ${u.budouci || u.kuchyn != null || u.klima ? `<div class="banner ${u.budouci ? 'warn' : 'ok'}"><span>${u.budouci ? `<b>Budoucí vlastník: ${esc(u.budouci)}</b>${u.dokonceni ? ' · předání podle smlouvy do ' + d(u.dokonceni) : ''}<br>` : ''}
      ${u.kuchyn != null ? `Kuchyň v ceně: <b>${u.kuchyn ? 'ano – linka a spotřebiče patří do soupisu vlastníka' : 'ne – linku hradí / dodává vlastník zvlášť'}</b>` : ''}${u.klima ? ` · Klimatizace: <b>${{ ano: 'ano', ne: 'ne', nejasne: 'nejasné – ověřit'}[u.klima]}</b>` : ''}${u.poznProdej ? `<br><span class="note">${esc(u.poznProdej)}</span>` : ''}</span></div>` : ''}
    <p class="sub">${locked ? `Protokol potvrzen ${d(u.protocol)} – měnit jde fotky a orientační ceny. Přidání nebo výměnu řešte přes „Nahlásit“ / „Doplnit do všech“, aby to vlastník viděl s důvodem.` : 'Před potvrzením protokolu můžete soupis volně upravovat: přidávat, mazat, měnit počty a nahrávat fotky. Fotka ze standardu se zobrazí jako ilustrační, dokud nenahrajete vlastní.'}</p>
    <div class="tscroll"><table class="ed"><thead><tr><th>Foto</th><th>Položka</th><th>Ks</th><th>Cena/ks</th><th>Patří</th><th></th></tr></thead><tbody>
    ${rooms.map(r => `<tr class="room"><td colspan="6">${esc(r)}</td></tr>` + inv.filter(i => i.room === r).map(i => { const ph = itemPhoto(i);
      return `<tr><td><label class="phbtn ${ph && ph.url ? 'has' : ''}" style="${ph && ph.url ? `background-image:url('${esc(ph.url)}')` : ''}" title="Nahrát fotku">${ph && ph.url ? (ph.std ? '<span class="std">standard</span>' : '') : '+'}<input type="file" accept="image/*" onchange="itemPhotoUp('${q(i.key)}',this)"></label></td>
        <td><input value="${esc(i.name)}" ${locked ? 'disabled' : ''} onchange="itemEdit('${q(i.key)}','name',this.value)">${i.state !== 'ok' ? `<div class="sm" style="margin-top:4px">${{ vymeneno: 'vyměněno', poskozeno: 'poškozeno', chybi: 'chybí', nove: 'nově doplněno' }[i.state]}</div>` : ''}</td>
        <td><input type="number" min="1" value="${i.ks}" ${locked ? 'disabled' : ''} onchange="itemEdit('${q(i.key)}','ks',Math.max(1,+this.value||1))"></td>
        <td><input type="number" min="0" value="${i.price}" onchange="itemEdit('${q(i.key)}','price',Math.max(0,+this.value||0))"></td>
        <td><select ${locked ? 'disabled' : ''} onchange="itemEdit('${q(i.key)}','owner',this.value)"><option value="vlastnik" ${i.owner === 'vlastnik' ? 'selected' : ''}>Vlastník</option><option value="provozovatel" ${i.owner === 'provozovatel' ? 'selected' : ''}>Provozovatel</option></select></td>
        <td>${locked ? '' : `<button class="btn danger small" onclick="itemRemove('${q(i.key)}')">Odebrat</button>`}</td></tr>`; }).join('')).join('')}
    </tbody></table></div>
    ${locked ? '' : `<h2 style="margin-top:20px">Přidat položku</h2><div class="row2"><div class="field"><label>Název</label><input id="n-name"></div><div class="field"><label>Místnost</label><select id="n-room">${ROOMS.map(r => `<option>${r}</option>`).join('')}</select></div></div>
    <div class="row2"><div class="field"><label>Počet kusů</label><input id="n-ks" type="number" min="1" value="1"></div><div class="field"><label>Cena za kus (Kč)</label><input id="n-cena" type="number" min="0" value="0"></div></div>
    <button class="btn" onclick="itemAdd('${q(u.id)}')">Přidat do soupisu</button>`}</div>`;
}
const findItem = key => Object.values(INV).flat().find(i => i.key === key);
async function itemEdit(key, field, val) { const it = findItem(key); await run(async () => { await DB.updateItem(it, { [field]: val }); it[field] = val; }, 'Uloženo.'); }
async function itemRemove(key) { const it = findItem(key); if (!confirm(`Odebrat „${it.name}“ ze soupisu?`)) return;
  await run(async () => { if (MODE === 'demo') INV[it.unit] = INV[it.unit].filter(x => x !== it); else await DB.updateItem(it, { removed: today() }); await refresh(); }, 'Odebráno.'); }
async function itemAdd(unitId) {
  const name = $('n-name').value.trim(); if (!name) return toast('Vyplňte název.');
  const it = { key: uid(), unit: unitId, room: $('n-room').value, name, ks: Math.max(1, +$('n-ks').value || 1), price: Math.max(0, +$('n-cena').value || 0), owner: 'vlastnik', state: 'ok', added: today(), photo: null, stdId: null, order: 9999 };
  await run(async () => { await DB.insertItem(it); await refresh(); }, 'Přidáno.');
}
async function itemPhotoUp(key, inp) { const f = inp.files[0]; if (!f) return; const it = findItem(key); await run(async () => { await DB.uploadItemPhoto(it, f); await refresh(); }, 'Fotka nahrána.'); }

/* ---------- standard objektu ---------- */
function stdEditor() {
  const objs = adminObjects(); if (!STD_OBJ || !objs.some(o => o.id === STD_OBJ)) STD_OBJ = CUR_OBJ !== 'all' ? CUR_OBJ : objs[0]?.id;
  const list = (STD[STD_OBJ] || []).slice().sort((a, b) => ROOMS.indexOf(a.room) - ROOMS.indexOf(b.room) || a.order - b.order), rooms = [...new Set(list.map(s => s.room))];
  return `<div class="section"><h2>Standard vybavení objektu</h2>
  <p class="sub">Výchozí soupis pro nové apartmány. Fotka nahraná tady se ukáže jako ilustrační ve všech apartmánech objektu, dokud tam nenahrajete vlastní – nejrychlejší cesta, jak mít fotky všude.</p>
  <div class="bar"><div class="field"><select onchange="STD_OBJ=this.value;renderAdmin()">${objs.map(o => `<option value="${o.id}" ${o.id === STD_OBJ ? 'selected' : ''}>${esc(o.name)}</option>`).join('')}</select></div>
    <span class="note">${list.length} položek · ${list.filter(s => s.photo).length} s fotkou</span></div>
  <div class="tscroll"><table class="ed"><thead><tr><th>Foto</th><th>Položka</th><th>Ks</th><th>Cena/ks</th><th>Patří</th><th></th></tr></thead><tbody>
  ${rooms.map(r => `<tr class="room"><td colspan="6">${esc(r)}</td></tr>` + list.filter(s => s.room === r).map(s => { const url = photoUrl(s.photo);
    return `<tr><td><label class="phbtn ${url ? 'has' : ''}" style="${url ? `background-image:url('${esc(url)}')` : ''}">${url ? '' : '+'}<input type="file" accept="image/*" onchange="stdPhotoUp('${q(s.id)}',this)"></label></td>
      <td><input value="${esc(s.name)}" onchange="stdEdit('${q(s.id)}','name',this.value)"></td>
      <td><input type="number" min="1" value="${s.ks}" onchange="stdEdit('${q(s.id)}','ks',Math.max(1,+this.value||1))"></td>
      <td><input type="number" min="0" value="${s.price}" onchange="stdEdit('${q(s.id)}','price',Math.max(0,+this.value||0))"></td>
      <td><select onchange="stdEdit('${q(s.id)}','owner',this.value)"><option value="vlastnik" ${s.owner === 'vlastnik' ? 'selected' : ''}>Vlastník</option><option value="provozovatel" ${s.owner === 'provozovatel' ? 'selected' : ''}>Provozovatel</option></select></td>
      <td><button class="btn danger small" onclick="stdRemove('${q(s.id)}')">Odebrat</button></td></tr>`; }).join('')).join('')}
  </tbody></table></div>
  <h2 style="margin-top:20px">Přidat do standardu</h2>
  <div class="row2"><div class="field"><label>Název</label><input id="sn-name"></div><div class="field"><label>Místnost</label><select id="sn-room">${ROOMS.map(r => `<option>${r}</option>`).join('')}</select></div></div>
  <div class="row2"><div class="field"><label>Počet kusů</label><input id="sn-ks" type="number" min="1" value="1"></div><div class="field"><label>Cena za kus (Kč)</label><input id="sn-cena" type="number" min="0" value="0"></div></div>
  <button class="btn" onclick="stdAdd()">Přidat</button>
  <p class="note" style="margin-top:12px">Změna standardu nemění soupisy existujících apartmánů. Pro doplnění do apartmánů v provozu použijte „Doplnit do všech“.</p></div>`;
}
const findStd = id => Object.values(STD).flat().find(s => s.id === id);
async function stdEdit(id, f, v) { const s = findStd(id); await run(async () => { await DB.updateStd(s, { [f]: v }); s[f] = v; }, 'Uloženo.'); }
async function stdRemove(id) { const s = findStd(id); if (!confirm(`Odebrat „${s.name}“ ze standardu?`)) return; await run(async () => { await DB.deleteStd(s); await refresh(); }, 'Odebráno.'); }
async function stdAdd() { const name = $('sn-name').value.trim(); if (!name) return toast('Vyplňte název.');
  await run(async () => { await DB.insertStd({ id: uid(), obj: STD_OBJ, room: $('sn-room').value, name, ks: Math.max(1, +$('sn-ks').value || 1), price: Math.max(0, +$('sn-cena').value || 0), owner: 'vlastnik', photo: null, order: 9000 }); await refresh(); }, 'Přidáno.'); }
async function stdPhotoUp(id, inp) { const f = inp.files[0]; if (!f) return; await run(async () => { await DB.uploadStdPhoto(findStd(id), f); await refresh(); }, 'Fotka nahrána – ukáže se ve všech apartmánech objektu.'); }

/* ---------- jednotky a lidé (správce) ---------- */
let OWNERS_CACHE = null;
function lideView(units) {
  if (OWNERS_CACHE === null) { DB.owners().then(x => { OWNERS_CACHE = x; if (ADMIN_TAB === 'lide') renderAdmin(); }).catch(() => { OWNERS_CACHE = []; }); }
  const acc = id => (OWNERS_CACHE || []).filter(v => v.jednotka_id === id).map(v => v.uzivatele?.email).filter(Boolean);
  return `<div class="section"><h2>Jednotky a vlastníci</h2>
  <p class="sub">Nová jednotka dostane soupis podle standardu objektu. Vlastníka pozvete e-mailem – přijde mu odkaz do portálu.</p>
  <div class="tscroll"><table class="ed"><thead><tr><th>Jednotka</th><th>Vlastník (jak se zobrazuje)</th><th>Budoucí vlastník</th><th>Předání do</th><th>V provozu od</th><th>Kategorie</th><th>Úplata / měs.</th><th>Můj</th><th>Přístup do portálu</th><th>Pozvat e-mail</th></tr></thead><tbody>
  ${units.map(u => `<tr><td><b>${esc(OBJECTS[u.obj].name)} · ${esc(u.label)}</b></td>
    <td><input value="${esc(u.owner)}" onchange="unitEdit('${q(u.id)}','owner',this.value)"></td>
    <td><input value="${esc(u.budouci || '')}" placeholder="–" title="${esc(u.poznProdej || '')}" onchange="unitEdit('${q(u.id)}','budouci',this.value)"></td>
    <td><input type="date" value="${esc(u.dokonceni || '')}" onchange="unitEdit('${q(u.id)}','dokonceni',this.value)"></td>
    <td><input type="date" value="${esc(u.since || '')}" onchange="unitEdit('${q(u.id)}','since',this.value)"></td>
    <td><select onchange="unitEdit('${q(u.id)}','kategorie',this.value)"><option value="">–</option>${(KATEGORIE[u.obj] || []).map(k => `<option ${k.nazev === u.kategorie ? 'selected' : ''}>${esc(k.nazev)}</option>`).join('')}</select></td>
    <td><input type="number" min="0" style="width:100px" value="${u.uplata ?? ''}" placeholder="–" onchange="unitEdit('${q(u.id)}','uplata',this.value===''?null:+this.value)"></td>
    <td style="text-align:center"><input type="checkbox" style="width:auto" ${u.mine ? 'checked' : ''} onchange="unitEdit('${q(u.id)}','mine',this.checked)" title="Můj apartmán (provozovatel / rodina)"></td>
    <td>${acc(u.id).map(esc).join('<br>') || (MODE === 'live' ? '<span class="pill warn">nikdo</span>' : '<span class="note">ukázka</span>')}</td>
    <td style="min-width:260px"><div style="display:flex;gap:6px"><input type="email" placeholder="email@vlastnika.cz" id="inv-${esc(u.id)}"><button class="btn small" onclick="inviteOwner('${q(u.id)}')">Pozvat</button></div></td></tr>`).join('')}
  </tbody></table></div>
  <h2 style="margin-top:22px">Nová jednotka</h2>
  <div class="row2"><div class="field"><label>Objekt</label><select id="nu-obj">${adminObjects().map(o => `<option value="${o.id}" ${CUR_OBJ === o.id ? 'selected' : ''}>${esc(o.name)}</option>`).join('')}</select></div>
    <div class="field"><label>Označení</label><input id="nu-label" placeholder="např. 267/5"></div></div>
  <div class="row2"><div class="field"><label>Vlastník (jméno pro zobrazení)</label><input id="nu-owner" placeholder="např. Manželé Novákovi"></div>
    <div class="field"><label>V provozu od</label><input id="nu-since" type="date" value="${today()}"></div></div>
  <button class="btn" onclick="createUnit()">Založit jednotku se standardním soupisem</button>
  <h2 style="margin-top:22px">Tým</h2>
  <p class="sub">Každý vidí jen objekty, ke kterým je přiřazen/a. Úklid: inventura a závady. Údržba: závady a sklad. Provozní: vše v objektu včetně vyúčtování vlastníkům.</p>
  <div class="row2"><div class="field"><label>E-mail</label><input id="np-email" type="email"></div><div class="field"><label>Objekt</label><select id="np-obj">${adminObjects().map(o => `<option value="${o.id}">${esc(o.name)}</option>`).join('')}</select></div></div>
  <div class="row2"><div class="field"><label>Jméno</label><input id="np-name"></div><div class="field"><label>Role</label><select id="np-role"><option value="recepce">Recepce</option><option value="uklid">Úklid</option><option value="udrzba">Údržba</option><option value="restaurace">Vedoucí restaurace</option><option value="provozni" selected>Provozní</option><option value="asistentka">Asistentka (kontrola dokladů, platby)</option><option value="ucetni">Účetní (jen čtení dokladů)</option><option value="spravce">Správce (vidí a mění vše)</option></select></div></div>
  <button class="btn" onclick="inviteStaff()">Pozvat</button></div>`;
}
async function unitEdit(id, f, v) { await run(async () => { await DB.updateUnit(unitById(id), { [f]: v }); unitById(id)[f] = v; }, 'Uloženo.'); }
async function inviteOwner(id) {
  const email = $('inv-' + id).value.trim(); if (!email) return toast('Zadejte e-mail.');
  await run(async () => { const r = await DB.invite({ email, role: 'vlastnik', jednotka_id: id, jmeno: unitById(id).owner }); OWNERS_CACHE = null; renderAdmin(); toast(r.novy ? 'Pozvánka odeslána.' : 'Účet už existoval – přiřazen k jednotce.'); });
}
async function inviteStaff() {
  const email = $('np-email').value.trim(); if (!email) return toast('Zadejte e-mail.');
  await run(async () => { const r = await DB.invite({ email, role: $('np-role').value, objekt_id: $('np-obj').value, jmeno: $('np-name').value.trim() }); toast(r.novy ? 'Pozvánka odeslána.' : 'Účet přiřazen.'); });
}
async function createUnit() {
  const label = $('nu-label').value.trim(); if (!label) return toast('Vyplňte označení.');
  await run(async () => { await DB.createUnit($('nu-obj').value, label, $('nu-owner').value.trim(), $('nu-since').value); await refresh(); }, 'Jednotka založena.');
}
function rulesBox() {
  const r = CUR_OBJ !== 'all' ? R(CUR_OBJ) : DEFAULT_RULES;
  return `<div class="section"><h2>Pravidla (čl. 7 smlouvy)${CUR_OBJ === 'all' ? '' : ' · ' + esc(OBJECTS[CUR_OBJ].name)}</h2><ul class="rules">
    <li>Doplnění vybavení bez souhlasu vlastníka do <b>${fmt(r.rocniLimit)}</b> za apartmán a rok. Nad limit návrh e-mailem, tichý souhlas po <b>${r.lhutaNamitka} dnech</b> od odeslání.</li>
    <li>Výměna rozbitého / opotřebeného do <b>${fmt(r.limitPolozka)}</b> za položku hned bez výzvy. Nad to výzva dle čl. 6 odst. 9 (${r.lhutaVyzva} dní).</li>
    <li>Škoda způsobená hostem se vymáhá po hostovi (kauce, platforma). Vlastník platí jen to, co se nevymůže a nepokryje pojistka.</li>
    <li>Drobné opravy hradí provozovatel do <b>${fmt(r.drobneOpravy)}</b> ročně (čl. 6 odst. 4).</li>
    <li>Vše za pořizovací cenu bez přirážky, s dokladem v portálu. Strhává se z nejbližší úplaty / výplaty z poolu.</li></ul></div>`;
}

/* =====================================================================
   DEMO DATA
   ===================================================================== */
function buildDemo() {
  const STD_RAPOTIN = [
 ['Kuchyňský kout','Kuchyňská linka',1,45000],['Kuchyňský kout','Lednice',1,7990],['Kuchyňský kout','Mikrovlnná trouba',1,2490],
 ['Kuchyňský kout','Kávovar',1,3490],['Kuchyňský kout','Varná konvice',1,690],['Kuchyňský kout','Toastovač',1,590],
 ['Kuchyňský kout','Hrnek na kávu',4,89],['Kuchyňský kout','Hrnek na čaj',4,89],['Kuchyňský kout','Sklenice na nealko',4,59],
 ['Kuchyňský kout','Sklenice na sekt',4,79],['Kuchyňský kout','Sklenice na bílé víno',4,79],['Kuchyňský kout','Sklenice na červené víno',4,79],
 ['Kuchyňský kout','Sklenice na whisky',4,79],['Kuchyňský kout','Talíř hluboký',4,99],['Kuchyňský kout','Talíř mělký',4,99],
 ['Kuchyňský kout','Talíř dezertní',4,79],['Kuchyňský kout','Miska',4,69],['Kuchyňský kout','Příbory (sada)',4,149],
 ['Kuchyňský kout','Pánev',2,490],['Kuchyňský kout','Kastrol s poklicí',3,390],['Kuchyňský kout','Vařečka',2,49],
 ['Kuchyňský kout','Naběračka',1,79],['Kuchyňský kout','Sada nožů',1,690],['Kuchyňský kout','Otvírák na konzervy',1,99],
 ['Kuchyňský kout','Otvírák na víno',1,149],['Kuchyňský kout','Struhadlo',1,129],['Kuchyňský kout','Prkénko',2,149],
 ['Kuchyňský kout','Utěrka',4,59],['Kuchyňský kout','Dávkovač na prostředek na nádobí',1,149],['Kuchyňský kout','Solnička a pepřenka',1,149],
 ['Kuchyňský kout','Odpadkový koš',1,349],
 ['Obývací pokoj','Sedačka',1,14990],['Obývací pokoj','Deka na sedačku',1,490],['Obývací pokoj','Dekorativní polštář',4,249],
 ['Obývací pokoj','Konferenční stolek',1,1990],['Obývací pokoj','Televize',1,6990],['Obývací pokoj','Ovladač k TV',1,390],
 ['Obývací pokoj','Jídelní stůl',1,3490],['Obývací pokoj','Židle',4,1290],['Obývací pokoj','Prostírání na stůl',4,79],
 ['Obývací pokoj','Komoda',1,3990],
 ['Ložnice','Postel',1,8990],['Ložnice','Matrace',1,6990],['Ložnice','Chránič matrace',1,590],['Ložnice','Přehoz přes postel',1,990],
 ['Ložnice','Polštář',4,349],['Ložnice','Malý polštář',2,249],['Ložnice','Peřina',4,890],['Ložnice','Povlečení (set)',4,690],
 ['Ložnice','Prostěradlo',4,299],['Ložnice','Noční stolek',2,1290],['Ložnice','Sedací stolička před postelí',1,1490],
 ['Předsíň','Věšák na bundy',1,790],['Předsíň','Sedací lavice',1,1990],['Předsíň','Lžíce na boty',1,59],
 ['Předsíň','Předložka před vchodem do bytu',1,290],['Předsíň','Smetáček a lopatka',1,99],['Předsíň','Sušák na prádlo',1,690],
 ['Koupelna / WC','Umyvadlo se skříňkou',1,6990],['Koupelna / WC','Zrcadlo',1,1490],['Koupelna / WC','Sprchová baterie',1,2990],
 ['Koupelna / WC','WC',1,4990],['Koupelna / WC','WC štětka',1,199],['Koupelna / WC','Držák na toaletní papír',1,199],
 ['Koupelna / WC','Dávkovač na mýdlo',1,199],['Koupelna / WC','Dávkovač na mýdlo a šampon',1,349],['Koupelna / WC','Fén',1,690],
 ['Koupelna / WC','Odpadkový koš',1,249],['Koupelna / WC','Předložka ke sprchovému koutu',4,199],['Koupelna / WC','Ručník na ruce',4,149],
 ['Celý byt','Stropní světlo',3,1290],['Celý byt','Garnýž dvojitá',3,690],['Celý byt','Závěs',6,490],['Celý byt','Záclona',6,290],
 ['Celý byt','Koberec',2,1490],['Celý byt','Lapička',2,149],['Celý byt','Drobné dekorace',1,500]
];
  const STD_VILA = STD_RAPOTIN.filter(r => !['Sklenice na whisky', 'Sedací stolička před postelí', 'Drobné dekorace'].includes(r[1])).concat([['Kuchyňský kout', 'Myčka nádobí', 1, 8990], ['Obývací pokoj', 'Rozkládací křeslo', 1, 5990]]);
  const STD_KOUTY = [
 ['Kuchyňský kout','Kuchyňský kout s lednicí',1,38000],['Kuchyňský kout','Varná konvice',1,690],['Kuchyňský kout','Kávovar na kapsle',1,2490],
 ['Kuchyňský kout','Hrnek',4,89],['Kuchyňský kout','Sklenice',4,59],['Kuchyňský kout','Sklenice na víno',4,79],['Kuchyňský kout','Talíř',4,99],
 ['Kuchyňský kout','Příbory (sada)',4,149],
 ['Pokoj','Postel s matrací',1,15990],['Pokoj','Peřina a polštář (set)',2,1190],['Pokoj','Povlečení (set)',4,690],['Pokoj','Noční stolek',2,1290],
 ['Pokoj','Šatní skříň',1,6990],['Pokoj','Televize',1,6990],['Pokoj','Křeslo',1,4990],['Pokoj','Stolek',1,1990],
 ['Koupelna / WC','Fén',1,690],['Koupelna / WC','Zrcadlo s osvětlením',1,2990],['Koupelna / WC','Dávkovač mýdla a šamponu',1,349],
 ['Koupelna / WC','Osuška',4,299],['Koupelna / WC','Ručník',4,149],['Koupelna / WC','Předložka',2,199],
 ['Celý byt','Zatemňovací závěs',2,1490],['Celý byt','Svítidla',3,1290]
];
  OBJECTS = {
    rapotin: { id: 'rapotin', name: 'Resort Červený dvůr', place: 'Rapotín, Výzkumníků 267', img: '../../images/cd-apartman.webp', model: 'najem', modelLabel: 'Garantovaná úplata (smlouva o zajištění využití)', payoutLabel: 'úplaty', theme: 'theme-cd', rules: DEFAULT_RULES },
    vila: { id: 'vila', name: 'Vila Republika', place: 'Velké Losiny', img: '../../images/vr-apartman.webp', model: 'najem', modelLabel: 'Smlouva o zajištění využití', payoutLabel: 'úplaty', theme: null, rules: DEFAULT_RULES },
    kouty: { id: 'kouty', name: 'Wellness Hotel Soutok Kouty', place: 'Kouty nad Desnou', img: '', model: 'pool', modelLabel: 'Pool – podíl na výsledku', payoutLabel: 'výplaty z poolu', theme: null, rules: DEFAULT_RULES }
  };
  const mk = (obj, arr, extra) => (STD[obj] = arr.map((r, i) => ({ id: obj + '-s' + i, obj, room: r[0], name: r[1], ks: r[2], price: r[3], owner: 'vlastnik', photo: null, order: i * 10 }))
    .concat(extra.map((n, j) => ({ id: obj + '-p' + j, obj, room: 'Celý byt', name: n, ks: 1, price: 0, owner: 'provozovatel', photo: null, order: 5000 + j }))));
  STD = {}; mk('rapotin', STD_RAPOTIN, ['Informační kniha pro hosty', 'Přímotop']); mk('vila', STD_VILA, ['Informační kniha pro hosty']); mk('kouty', STD_KOUTY, ['Informační kniha pro hosty']);
  const y = new Date().getFullYear(), dd = n => plusDays(n);
  UNITS = RAPOTIN_PV.map(([n, plocha, od, kat, disp]) => ['267/' + n, 'rapotin', 'Vlastník (ukázka)', od ? dd(-40) : null, od && n !== 1 && n !== 4 ? dd(-38) : null, { plocha, kategorie: kat, dispozice: disp, stavJ: od ? 'dokoncena' : 'rozestavena', uplata: od ? 13000 : null }])
    .filter(x => x[0] !== '267/8').concat([
    ['Apartmán 1', 'vila', 'Petra Demo', dd(-500), dd(-500)], ['Apartmán 2', 'vila', 'Karel Ukázka', dd(-500), dd(-499)], ['Apartmán 5', 'vila', 'Manželé Testovi', dd(-470), dd(-470)],
    ['131/9', 'kouty', 'Budoucí vlastník (rezervace)', (y + 2) + '-06-01', null], ['131/12', 'kouty', 'Budoucí vlastník (rezervace)', (y + 2) + '-06-01', null]
  ]).map(([label, obj, owner, since, protocol, x]) => Object.assign({ id: 'u-' + label, label, obj, owner, since, protocol, kategorie: obj === 'vila' ? 'Apartmán' : null, uplata: obj === 'vila' ? 11000 : null, stavJ: 'dokoncena' }, x || {}));
  UNITS.find(u => u.label === '267/1').owner = 'Manželé Ukázkovi'; UNITS.find(u => u.label === '267/2').owner = 'Ing. Jana Vzorová'; UNITS.find(u => u.label === '267/3').owner = 'Investice Příklad s.r.o.';
  UNITS.find(u => u.label === '267/19').owner = 'Manželé Ukázkovi';
  [['267/4', 'Ukázka s.r.o.', 31, true, 'ne'], ['267/6', 'Jana Příkladová', 53, false, 'ne'], ['267/29', 'Jan Testovací', 52, true, 'ano'], ['267/32', 'Manželé Vzoroví', 36, false, 'nejasne']]
    .forEach(([l, n, dn, k, kl]) => Object.assign(UNITS.find(u => u.label === l), { budouci: n, dokonceni: dd(dn), kuchyn: k, klima: kl }));
  INV = {}; UNITS.forEach(u => INV[u.id] = STD[u.obj].map(s => ({ key: u.id + '#' + s.id, unit: u.id, room: s.room, name: s.name, ks: s.ks, price: s.price, owner: s.owner, state: 'ok', added: u.since, photo: null, stdId: s.id, order: s.order })));
  const it = (u, n) => INV['u-' + u].find(i => i.name === n);
  it('267/1', 'Varná konvice').state = 'vymeneno'; it('267/2', 'Sedačka').state = 'poskozeno'; it('Apartmán 2', 'Kávovar').state = 'vymeneno';
  EVENTS = []; const ev = o => EVENTS.push(Object.assign({ id: uid(), photos: [], upozorneno: null, deadline: null, note: '', nadLimit: false }, o, { unit: 'u-' + o.unit }));
  ['267/1', '267/2', '267/3'].forEach(u => ev({ unit: u, date: dd(-12), typ: 'doplneni', item: 'Žehlička + žehlicí prkno', room: 'Předsíň', ks: 1, cena: 1290, duvod: 'Za první 2 týdny provozu 7 požadavků hostů na recepci.', stav: 'zapocteno', mesic: curMonth(), doklad: 'FV-1182 (Alza.cz)', batch: 'D1' }));
  ['267/1', '267/2', '267/3'].forEach(u => ev({ unit: u, date: dd(-5), typ: 'doplneni', item: 'Chytrá TV 43" (náhrada stávající TV)', room: 'Obývací pokoj', ks: 1, cena: 7990, nadLimit: true,
    duvod: 'Hosté opakovaně chtějí Netflix/YouTube; stávající TV aplikace nemá. 4 zmínky v recenzích na Booking.com.', stav: u === '267/3' ? 'souhlas' : 'navrh', upozorneno: dd(-5), deadline: dd(9), doklad: 'odhad – nabídka Datart', batch: 'D2' }));
  ev({ unit: '267/1', date: dd(-8), typ: 'vymena', item: 'Varná konvice', room: 'Kuchyňský kout', ks: 1, cena: 690, duvod: 'Netěsní, přestala vypínat. Běžné opotřebení.', stav: 'k_zapocteni', doklad: 'FV-1240 (Alza.cz)' });
  ev({ unit: '267/1', date: dd(-10), typ: 'skoda_host', item: 'Sklenice na červené víno', room: 'Kuchyňský kout', ks: 2, cena: 79, duvod: 'Rozbito hostem, rezervace #8841.', stav: 'uhrazeno_hostem', doklad: 'stržen z kauce' });
  ev({ unit: '267/2', date: dd(-3), typ: 'skoda_host', item: 'Sedačka', room: 'Obývací pokoj', ks: 1, cena: 3500, duvod: 'Propálený potah (cigareta), Booking.com #4519. Uplatněn nárok na náhradu škody.', stav: 'vymahani', doklad: 'odhad čištění/výměny potahu', polozkaId: it('267/2', 'Sedačka').key });
  ev({ unit: '267/3', date: dd(-7), typ: 'oprava', item: 'Sprchová baterie', room: 'Koupelna / WC', ks: 1, cena: 450, duvod: 'Výměna těsnění, kapala.', stav: 'provozovatel', doklad: 'interní práce údržby' });
  ev({ unit: 'Apartmán 2', date: dd(-57), typ: 'vymena', item: 'Kávovar', room: 'Kuchyňský kout', ks: 1, cena: 3490, duvod: 'Po 16 měsících provozu nefunkční čerpadlo, oprava nerentabilní.', stav: 'zapocteno', mesic: curMonth(), doklad: 'FV-1033 (Datart)', note: 'Nad limit položky → výzva dle čl. 6 odst. 9, vlastník odsouhlasil.' });
  ['Apartmán 1', 'Apartmán 2', 'Apartmán 5'].forEach(u => ev({ unit: u, date: dd(-80), typ: 'doplneni', item: 'Sušák na lyžáky a boty', room: 'Předsíň', ks: 1, cena: 890, duvod: 'Zimní sezóna – hosté nemají kde sušit vybavení.', stav: 'zapocteno', mesic: curMonth(), doklad: 'FV-0911 (Hornbach)', batch: 'D0' }));
  Object.assign(OBJECTS.rapotin, { nociH: 5, nociM: 5, nociC: null, uklid: 600 }); Object.assign(OBJECTS.vila, { nociH: null, nociM: null, nociC: 14, uklid: 600 }); Object.assign(OBJECTS.kouty, { nociH: null, nociM: null, nociC: 14, uklid: 600 });
  demoModules();
}

/* Rapotín č.p. 267 dle změny prohlášení vlastníka (2026): [číslo, m², dokončeno, kategorie, dispozice] – bez 267/15 wellness a 267/41 sklepa */
const RAPOTIN_PV = [[1,41.47,1,'Komfort','1kk'],[2,29.41,1,'Komfort','1kk'],[3,38.32,1,'Komfort','1kk'],[4,58.04,1,'Suite','2kk'],[5,40.38,0,'Suite','2kk'],[6,32.55,0,'Komfort','1kk'],[7,28.23,0,'Suite','1kk'],
  [8,118.64,1,'Rodinný Superior','4kk'],[9,32.33,0,'Komfort','1kk'],[10,38.62,0,'Suite','2kk'],[11,50.63,0,'Suite','2kk'],[12,26.87,0,'Komfort','1kk'],[13,52.27,0,'Suite','2kk'],[14,35.08,0,'Komfort','1kk'],
  [16,85.63,1,'Rodinný Superior','3kk'],[17,39.51,1,'Suite','2kk'],[18,27.27,1,'Komfort','1kk'],[19,36.94,1,'Komfort','1kk'],[20,33.64,1,'Komfort','1kk'],[21,68.27,0,'Premium Suite','3kk'],[22,53.6,0,'Suite','2kk'],
  [23,46.22,0,'Suite','2kk'],[24,32.32,0,'Suite','2kk'],[25,116.44,1,'Rodinný Superior','4kk'],[26,32.62,0,'Modern Studio','1kk'],[27,39.26,0,'Modern Studio','1kk'],[28,33.48,0,'Modern Studio','1kk'],[29,23.87,0,'Modern Studio','1kk'],
  [30,59.24,0,'Modern Suite','2kk'],[31,42.08,0,'Modern Suite','2kk'],[32,45.94,0,'Modern Suite','2kk'],[33,46.56,0,'Modern Suite','2kk'],[34,47.35,0,'Modern Residence','2kk'],[35,59.28,0,'Suite','3kk'],[36,66.05,0,'Suite','2kk'],
  [37,50.98,0,'Komfort','2kk'],[38,144.1,1,'Rodinný Superior','3kk'],[39,85.42,1,'Rodinný Superior','3kk'],[40,50.54,1,'Suite','2kk']];

