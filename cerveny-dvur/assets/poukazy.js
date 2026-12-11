// Stránka Dárkové poukazy – výběr varianty, doručení, údaje a platba přes Comgate (netlify/functions/poukaz.mjs).
// Katalog, ceny a texty: data/poukazy.json (CMS → Červený dvůr → Dárkové poukazy).
(async () => {
  const $ = id => document.getElementById(id), e = CD.esc;
  const kc = n => Math.round(n).toLocaleString('cs-CZ') + ' Kč';
  const [N, K] = await CD.load('nastaveni', 'poukazy');
  CD.footer(N); CD.header(); CD.reveal();

  $('pz-nadpis').innerHTML = CD.em ? CD.em(K.nadpis) : e(K.nadpis).replace(/\*(.+?)\*/g, '<em>$1</em>');
  $('pz-perex').textContent = K.perex;
  $('pz-faq').innerHTML = (K.faq || []).map(f => `<details><summary>${e(f.q)}</summary><p>${e(f.a)}</p></details>`).join('');

  const API = '/.netlify/functions/poukaz';
  const q = new URLSearchParams(location.search);
  const info = await fetch(API).then(r => r.json()).catch(() => ({ karta: false }));
  if (info.test) $('pz-test').hidden = false;

  // ---------- děkovná stránka po návratu z brány ----------
  if (q.get('obj') && q.get('t')) return vysledek(q.get('obj'), q.get('t'));

  // jen druhy a položky s cenou
  // pobytové balíčky: položky (balíček × počet nocí) a ceny z Previo přes API
  const druhy = K.druhy.map(d => ({ ...d, polozky: d.zdroj === 'balicky' ? (info.balicky || []).flatMap(b => b.noci) : d.polozky.filter(p => p.cena > 0) })).filter(d => d.polozky.length);
  const BAL = info.balicky || [];
  const st = { druh: (druhy.find(d => d.id === q.get('druh')) || druhy.find(d => d.doporuceno) || druhy[0]).id, polozka: null, ks: 1, dor: K.doruceni[0].id };

  const druh = () => druhy.find(d => d.id === st.druh);
  const pol = () => druh().polozky.find(p => p.id === st.polozka) || druh().polozky[0];
  const dor = () => K.doruceni.find(d => d.id === st.dor);

  function kresli() {
    $('pz-druhy').innerHTML = druhy.map(d => {
      const od = Math.min(...d.polozky.map(p => p.cena));
      return `<button type="button" class="pz-druh${d.id === st.druh ? ' on' : ''}" role="radio" aria-checked="${d.id === st.druh}" data-druh="${e(d.id)}">
        <span class="pz-foto">${d.foto ? `<img src="${CD.img(d.foto, 640, 400)}" alt="" loading="lazy">` : ''}${d.doporuceno ? '<span class="stitek">Nejoblíbenější</span>' : ''}
          <span class="pz-cena">${d.polozky.length > 1 ? '<small>od</small> ' : ''}${kc(od)}${d.bezne > od ? `<s>${kc(d.bezne)}</s>` : ''}</span></span>
        <span class="pz-telo">${d.kicker ? `<small class="pz-kicker">${e(d.kicker)}</small>` : ''}<h3>${e(d.nazev)}</h3><p>${e(d.popis || '')}</p>
          ${(d.obsahuje || []).length ? `<ul class="pz-obs">${d.obsahuje.map(o => `<li>${e(o)}</li>`).join('')}</ul>` : ''}
          ${d.bezne > od ? `<span class="pz-uspora">Ušetříte ${kc(d.bezne - od)} oproti samostatnému nákupu</span>` : ''}</span></button>`;
    }).join('');
    const ps = druh().polozky, chip = p => `<button type="button" role="radio" aria-checked="${p.id === pol().id}" class="${p.id === pol().id ? 'on' : ''}" data-pol="${e(p.id)}">${e(p.nazev)}<small>${kc(p.cena)}</small></button>`;
    if (druh().zdroj === 'balicky') {
      // nejdřív balíček (karta s obsahem), pak počet nocí – cena se přepočítá
      const b = BAL.find(x => x.id === pol().balicek);
      $('pz-volby').hidden = false;
      $('pz-volby').innerHTML = `<p class="pz-volby-t">Vyberte balíček</p><div class="pz-baliky">${BAL.map(x => `<button type="button" role="radio" aria-checked="${x.id === b.id}" class="pz-bal${x.id === b.id ? ' on' : ''}" data-bal="${e(x.id)}">
          ${x.foto ? `<img src="${CD.img(x.foto, 320, 200)}" alt="" loading="lazy">` : ''}<span><b>${e(x.nazev)}</b><small>${e(x.podnadpis)}</small><em>od ${kc(x.noci[0].cena)}</em></span></button>`).join('')}</div>
        <ul class="pz-bal-obs">${b.obsahuje.map(o => `<li>${e(o)}</li>`).join('')}</ul>
        <p class="pz-volby-t">Počet nocí pro dva</p><div class="pz-noci">${b.noci.map(chip).join('')}</div>
        <p class="pz-bal-pozn">${e(pol().poznamka || '')}${b.platnost_max ? ` Poukaz platí do ${new Date(b.platnost_max + 'T12:00').toLocaleDateString('cs-CZ')}.` : ''}</p>`;
    } else {
      $('pz-volby').hidden = ps.length < 2;
      $('pz-volby').innerHTML = ps.map(chip).join('');
    }
    $('pz-dor').innerHTML = K.doruceni.map(d => `<label><input type="radio" name="dor" value="${e(d.id)}"${d.id === st.dor ? ' checked' : ''}><span>${e(d.nazev)}</span><em>${d.cena ? '+ ' + kc(d.cena) : 'zdarma'}</em><small>${e(d.popis || '')}</small></label>`).join('');
    $('pz-adresa').hidden = st.dor !== 'posta';
    $('pz-ks').textContent = st.ks;
    souhrn();
  }
  function souhrn() {
    const p = pol(), d = dor(), celkem = p.cena * st.ks + (d.cena || 0);
    $('pz-souhrn').innerHTML = `
      <div><dt>Poukaz</dt><dd>${e(p.druhNazev || druh().kratky || druh().nazev)}${p.nazev !== (p.druhNazev || druh().kratky || druh().nazev) ? " – " + e(p.nazev) : ""}</dd></div>
      ${p.obsah && !p.balicek ? `<div><dt>Obsahuje</dt><dd style="text-align:right">${e(p.obsah)}</dd></div>` : ''}
      <div><dt>Počet</dt><dd>${st.ks} × ${kc(p.cena)}</dd></div>
      <div><dt>${e(d.nazev)}</dt><dd>${d.cena ? kc(d.cena) : 'zdarma'}</dd></div>
      <div><dt>Platnost</dt><dd>${p.platnost_max && p.platnost_max < new Date(Date.now() + ((K.platnost_mesicu || 12) * 30.4 - 3) * 864e5).toISOString().slice(0, 10) ? 'do ' + new Date(p.platnost_max + 'T12:00').toLocaleDateString('cs-CZ') : (K.platnost_mesicu || 12) + ' měsíců'}</dd></div>
      <div class="celkem"><dt>Celkem</dt><dd>${kc(celkem)}</dd></div>`;
    $('pz-zaplatit').textContent = info.karta ? `Zaplatit ${kc(celkem)}` : 'Online nákup teď není dostupný';
    $('pz-zaplatit').disabled = !info.karta;
  }

  // po výběru varianty sjet k dalšímu kroku (volba délky / počtu nocí, jinak formulář)
  const dalsiKrok = () => { const cil = $('pz-volby').hidden ? $('pz-form') : $('pz-volby'); window.scrollTo({ top: cil.getBoundingClientRect().top + scrollY - 110, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); };
  $('pz-druhy').onclick = ev => { const b = ev.target.closest('[data-druh]'); if (b) { st.druh = b.dataset.druh; st.polozka = null; kresli(); dalsiKrok(); } };
  $('pz-volby').addEventListener('click', ev => { const b = ev.target.closest('[data-bal]'); if (b) { st.polozka = BAL.find(x => x.id === b.dataset.bal).noci[0].id; kresli(); } });
  $('pz-volby').onclick = ev => { const b = ev.target.closest('[data-pol]'); if (b) { st.polozka = b.dataset.pol; kresli(); window.scrollTo({ top: $('pz-form').getBoundingClientRect().top + scrollY - 110, behavior: 'smooth' }); } };
  document.querySelector('.pz-check input').addEventListener('change', ev => { if (ev.target.checked) { document.querySelector('.pz-check').classList.remove('chyba'); $('pz-chyba').textContent = ''; } });
  $('pz-dor').onchange = ev => { st.dor = ev.target.value; kresli(); };
  document.querySelectorAll('[data-ks]').forEach(b => b.onclick = () => { st.ks = Math.max(1, Math.min(10, st.ks + +b.dataset.ks)); kresli(); });
  kresli();
  if (!info.karta) $('pz-chyba').textContent = `Poukaz zatím objednáte e-mailem na ${N.kontakt.email} nebo telefonem ${N.kontakt.telefon}.`;

  $('pz-form').onsubmit = async ev => {
    ev.preventDefault();
    const f = new FormData(ev.target), v = k => (f.get(k) || '').toString().trim(), btn = $('pz-zaplatit');
    $('pz-chyba').textContent = '';
    const chybi = ['jmeno', 'prijmeni', 'email', 'telefon'].filter(k => !v(k));
    if (chybi.length) { $('pz-chyba').textContent = 'Vyplňte prosím jméno, příjmení, e-mail a telefon.'; ev.target.querySelector(`[name=${chybi[0]}]`).focus(); return; }
    if (st.dor === 'posta' && !(v('a_ulice') && v('a_mesto') && v('a_psc'))) { $('pz-chyba').textContent = 'Vyplňte prosím adresu pro doručení.'; return; }
    if (!f.get('souhlas')) { $('pz-chyba').textContent = 'Potvrďte prosím souhlas s obchodními podmínkami.'; const c = document.querySelector('.pz-check'); c.classList.add('chyba'); c.querySelector('input').focus(); return; }
    btn.disabled = true; btn.textContent = 'Přesměrováváme na platbu…';
    try {
      const r = await fetch(API, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({
        polozka: pol().id, ks: st.ks, doruceni: st.dor, obdarovany: v('obdarovany'), poznamka: v('poznamka'), souhlas: true,
        kupujici: { jmeno: v('jmeno'), prijmeni: v('prijmeni'), email: v('email'), telefon: v('telefon') },
        adresa: st.dor === 'posta' ? { jmeno: v('a_jmeno'), ulice: v('a_ulice'), mesto: v('a_mesto'), psc: v('a_psc') } : undefined,
      }) }).then(r => r.json());
      if (!r.ok) throw new Error(r.chyba || 'Objednávku se nepodařilo odeslat.');
      try { sessionStorage.setItem('pz-posledni', JSON.stringify({ obj: r.obj, t: r.t })); } catch {}
      if (window.dataLayer) dataLayer.push({ event: 'begin_checkout', value: pol().cena * st.ks, currency: 'CZK', items: [{ item_name: 'Poukaz ' + druh().nazev + ' – ' + pol().nazev }] });
      location.href = r.presmerovani;
    } catch (err) {
      $('pz-chyba').textContent = err.message; souhrn();
    }
  };

  // ---------- výsledek platby ----------
  async function vysledek(obj, t) {
    $('pz-nakup').hidden = true; $('pz-vysledek').hidden = false;
    const box = $('pz-vysledek');
    for (let i = 0; i < 8; i++) {
      const o = await fetch(`${API}?obj=${encodeURIComponent(obj)}&t=${encodeURIComponent(t)}`).then(r => r.json()).catch(() => null);
      if (!o || o.chyba) { box.innerHTML = `<div class="pz-vysledek"><h2>Objednávku jsme nenašli</h2><p>Ozvěte se nám prosím na ${e(N.kontakt.email)}.</p></div>`; return; }
      const pdf = `${API}?obj=${encodeURIComponent(obj)}&t=${encodeURIComponent(t)}&pdf=1`;
      if (o.stav === 'zaplaceno') {
        box.innerHTML = `<div class="pz-vysledek"><p class="kicker">Zaplaceno</p><h2>Děkujeme, ${e(o.jmeno)}!</h2>
          <p>${o.emailOdeslan ? `Poukaz jsme poslali na <b>${e(o.email)}</b>. Stáhnout si ho můžete i tady.` : 'Poukaz si stáhněte tady. Kopii vám pošleme i e-mailem.'}</p>
          <p class="kody">${o.kody.map(e).join('<br>')}</p>
          <p>${e(o.druh)}${o.polozka !== o.druh ? ' – ' + e(o.polozka) : ''}${o.ks > 1 ? ` × ${o.ks}` : ''} · platnost do ${new Date(o.platnost + 'T12:00').toLocaleDateString('cs-CZ')}</p>
          ${o.doruceni === 'posta' ? '<p>Poukaz dárkově zabalíme a do 2 pracovních dnů pošleme poštou.</p>' : o.doruceni === 'recepce' ? '<p>Vytištěný poukaz pro vás připravíme na recepci od zítřka.</p>' : ''}
          <div class="btns"><a class="btn red" href="${pdf}" target="_blank" rel="noopener">Stáhnout poukaz (PDF)</a><a class="btn line" href="poukazy.html">Koupit další poukaz</a></div></div>`;
        if (window.dataLayer && !sessionStorage.getItem('pz-koupeno-' + obj)) { sessionStorage.setItem('pz-koupeno-' + obj, '1'); dataLayer.push({ event: 'purchase', transaction_id: 'P' + obj, value: o.cena, currency: 'CZK' }); }
        return;
      }
      if (o.stav === 'zruseno' || i === 7) {
        box.innerHTML = `<div class="pz-vysledek"><h2>${o.stav === 'zruseno' ? 'Platba neproběhla' : 'Platbu ještě ověřujeme'}</h2>
          <p>${o.stav === 'zruseno' ? 'Platba byla zrušena nebo zamítnuta. Peníze se vám nestrhly.' : 'Brána zatím nepotvrdila výsledek. Jakmile platba dorazí, poukaz vám přijde e-mailem.'}</p>
          <div class="btns">${o.stav === 'zruseno' ? '<button class="btn red" id="pz-znovu">Zkusit zaplatit znovu</button>' : ''}<a class="btn line" href="poukazy.html">Zpět na poukazy</a></div><p class="pz-chyba" id="pz-chyba2"></p></div>`;
        if ($('pz-znovu')) $('pz-znovu').onclick = async () => {
          const r = await fetch(API, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ obj, t, znovu: true }) }).then(r => r.json()).catch(() => ({}));
          if (r.presmerovani) location.href = r.presmerovani; else $('pz-chyba2').textContent = r.chyba || 'Nepodařilo se. Zkuste to prosím později.';
        };
        return;
      }
      box.innerHTML = '<div class="pz-vysledek"><h2>Ověřujeme platbu…</h2><p>Chvilku strpení.</p></div>';
      await new Promise(r => setTimeout(r, 2500));
    }
  }
})();
