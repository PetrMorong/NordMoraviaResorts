/* Stránka „Obchodní podmínky a ochrana osobních údajů“ (<resort>/podminky.html).
   Texty jsou v CMS (<resort>/data/rezervace.json → provozovatel, podminky_text, reklamace,
   platebni_podminky, dodaci_podminky, ochrana_udaju), kontakty v nastaveni.json.
   Storno pravidla jdou stejně jako v okně u rezervace z Previo (funkce podminky), jinak z CMS. */
(async () => {
  const root = document.getElementById('pravni');
  if (!root) return;
  const resort = root.dataset.resort;
  const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]));
  // cesta k datům relativně ke stránce: na resortcervenydvur.cz složka /cerveny-dvur/ v adrese není; rozcestník má data-zdroj="cerveny-dvur/data/"
  const zdroj = root.dataset.zdroj || 'data/';
  const get = n => fetch(`${zdroj}${n}.json`, {cache: 'no-cache'}).then(r => { if (!r.ok) throw new Error(`${n}: ${r.status}`); return r.json(); });
  const [R, N] = await Promise.all([get('rezervace'), get('nastaveni')]);
  const F = await fetch(`/.netlify/functions/podminky?resort=${resort}`).then(r => r.ok ? r.json() : null).catch(() => null);
  const K = N.kontakt, P = R.provozovatel || {};
  const p = list => (list || []).map(t => `<p>${esc(t)}</p>`).join('');
  const obchodni = F && F.html
    ? `${F.storno && F.storno.length ? `<h3>Storno podmínky</h3><ul>${F.storno.map(t => `<li>${esc(t)}</li>`).join('')}</ul>` : ''}${F.html}`
    : p(R.podminky_text || [R.podminky]);

  root.innerHTML = `
    ${root.dataset.nadpis === 'ne' ? '' : '<p class="kicker">Právní informace</p><h1>Obchodní podmínky a ochrana osobních údajů</h1>'}
    <nav class="legal-toc" aria-label="Obsah">
      <a href="#provozovatel">Provozovatel</a><a href="#obchodni-podminky">Obchodní a storno podmínky</a><a href="#reklamace">Reklamace</a><a href="#platby">Dodací a platební podmínky</a><a href="#osobni-udaje">Ochrana osobních údajů</a>
    </nav>
    <section id="provozovatel">
      <h2>Provozovatel</h2>
      <dl class="legal-id">
        <div><dt>Společnost</dt><dd>${esc(P.firma)}</dd></div>
        <div><dt>Sídlo</dt><dd>${esc(P.sidlo)}</dd></div>
        <div><dt>IČO</dt><dd>${esc(P.ico)}</dd></div>
        ${P.dic ? `<div><dt>DIČ</dt><dd>${esc(P.dic)}</dd></div>` : ''}
        ${P.rejstrik ? `<div><dt>Zápis</dt><dd>${esc(P.rejstrik)}</dd></div>` : ''}
        <div><dt>Provozovna</dt><dd>${esc(K.adresa)}</dd></div>
        <div><dt>E-mail</dt><dd><a href="mailto:${esc(K.email)}">${esc(K.email)}</a></dd></div>
        ${K.telefon ? `<div><dt>Telefon</dt><dd><a href="tel:${esc(K.telefon.replace(/\s/g, ''))}">${esc(K.telefon)}</a></dd></div>` : ''}
      </dl>
    </section>
    <section id="obchodni-podminky"><h2>Obchodní a storno podmínky</h2>${obchodni}</section>
    <section id="reklamace"><h2>Reklamace a vrácení peněz</h2>${p(R.reklamace)}</section>
    <section id="platby">
      <h2>Dodací a platební podmínky</h2>
      <h3>Dodání služby</h3>${p(R.dodaci_podminky)}
      <h3>Platba</h3>${p(R.platebni_podminky)}
    </section>
    <section id="osobni-udaje">
      <h2>Ochrana osobních údajů</h2>${p(R.ochrana_udaju)}
      <p><a href="#" id="legal-cookies">Nastavení cookies</a></p>
    </section>`;
  document.getElementById('legal-cookies').onclick = e => { e.preventDefault(); if (window.NMR && NMR.cookies) NMR.cookies(); };
  if (location.hash) document.querySelector(location.hash)?.scrollIntoView();
})();
