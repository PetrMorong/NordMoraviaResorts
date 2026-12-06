/* Aktuality (blog) – sdílená komponenta pro všechny resorty sítě (Červený dvůr, Vila Republika, Soutok Kouty).
 *
 * Data: <resort>/data/aktuality.json (CMS: „<Resort> – aktuality“)
 *   { "aktuality": [ { nadpis, slug?, datum, perex, foto?, text (markdown), publikovat, na_uvod, tlacitko?, odkaz? } ] }
 *
 * Použití – prvek s atributem data-nmr-aktuality:
 *   <section data-nmr-aktuality="seznam"></section>          stránka aktuality.html – seznam, nebo detail článku (?clanek=slug)
 *   <section data-nmr-aktuality="uvod" hidden></section>     úvodní stránka – jen články se „Zobrazit na úvodní stránce“; bez nich zůstane skrytá
 * Volitelné atributy: data-src (výchozí data/aktuality.json), data-stranka (výchozí aktuality.html),
 *   data-limit (úvod, výchozí 3), data-kicker, data-nadpis (*slovo* = zvýraznění), data-resort (název resortu do titulku).
 *
 * Vzhled bere z webu: proměnné --navy --paper --red --ink --muted --line --disp --body (Kouty: --ink --stone --sand)
 * a třídy .wrap .kicker h2.title .btn. Styly: assets/aktuality/aktuality.css. */
(() => {
  const ROOT = new URL('../../', document.currentScript.src).href; // kořen webu (skript je v /assets/aktuality/)
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
  const em = s => esc(s).replace(/\*(.+?)\*/g, '<em>$1</em>');

  // Cloudinary public_id → URL s ořezem; cesty (/images/uploads/…, images/…) a plné URL nechá být
  const img = (src, w, h) => {
    if (!src) return '';
    if (/^(https?:|\/|images\/|\.\.\/)/.test(src)) return src;
    return `https://res.cloudinary.com/morireality/image/upload/f_auto,q_auto,c_fill,g_auto,w_${w}${h ? ',h_' + h : ''}/${src}`;
  };

  const slugify = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80);
  const den = d => String(d || '').slice(0, 10);
  const datum = d => { const x = den(d); return x ? new Date(x + 'T12:00').toLocaleDateString('cs-CZ', {day: 'numeric', month: 'long', year: 'numeric'}) : ''; };
  const dnes = () => { const t = new Date(); return new Date(t.getTime() - t.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };

  // jen publikované a ne naplánované do budoucna, nejnovější první
  const pripravit = D => (D && D.aktuality || [])
    .filter(a => a && a.nadpis && a.publikovat !== false && (!a.datum || den(a.datum) <= dnes()))
    .map(a => ({...a, slug: slugify(a.slug || a.nadpis)}))
    .sort((a, b) => den(b.datum).localeCompare(den(a.datum)));

  // ---------- jednoduchý markdown (výstup CMS) ----------
  const bezpecnyOdkaz = u => /^(https?:|mailto:|tel:|\/|#|[a-z0-9._-]+\.html)/i.test(u) ? u : '#';
  const inline = s => esc(s)
    .replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g, (m, alt, src) => `<img src="${esc(img(src.replace(/&amp;/g, '&'), 1400))}" alt="${alt}" loading="lazy">`)
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (m, t, u) => {
      const h = bezpecnyOdkaz(u.replace(/&amp;/g, '&'));
      return `<a href="${esc(h)}"${/^https?:/i.test(h) ? ' target="_blank" rel="noopener"' : ''}>${t}</a>`;
    })
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>').replace(/__(.+?)__/g, '<strong>$1</strong>')
    .replace(/(^|[^*])\*(?!\s)(.+?)\*/g, '$1<em>$2</em>').replace(/(^|\W)_(?!\s)(.+?)_(?=\W|$)/g, '$1<em>$2</em>');
  const markdown = src => String(src || '').replace(/\r/g, '').split(/\n{2,}/).map(b => b.trim()).filter(Boolean).map(b => {
    const radky = b.split('\n');
    let m;
    if ((m = b.match(/^(#{1,4})\s+(.*)$/)) && radky.length === 1) { const n = Math.min(4, m[1].length + 1); return `<h${n}>${inline(m[2])}</h${n}>`; }
    if (radky.every(r => /^\s*[-*+]\s+/.test(r))) return `<ul>${radky.map(r => `<li>${inline(r.replace(/^\s*[-*+]\s+/, ''))}</li>`).join('')}</ul>`;
    if (radky.every(r => /^\s*\d+[.)]\s+/.test(r))) return `<ol>${radky.map(r => `<li>${inline(r.replace(/^\s*\d+[.)]\s+/, ''))}</li>`).join('')}</ol>`;
    if (radky.every(r => /^>\s?/.test(r))) return `<blockquote>${radky.map(r => inline(r.replace(/^>\s?/, ''))).join('<br>')}</blockquote>`;
    if (/^!\[[^\]]*\]\([^)]+\)$/.test(b)) return `<figure>${inline(b)}</figure>`;
    if (/^(-{3,}|\*{3,})$/.test(b)) return '<hr>';
    return `<p>${radky.map(inline).join('<br>')}</p>`;
  }).join('\n');

  const nacti = el => fetch(el.dataset.src || 'data/aktuality.json', {cache: 'no-cache'}).then(r => r.ok ? r.json() : null).catch(() => null);
  const odkaz = (el, a) => `${el.dataset.stranka || 'aktuality.html'}?clanek=${encodeURIComponent(a.slug)}`;

  const karta = (el, a, velka) => `<article class="akt-card${velka ? ' big' : ''}">
      <a class="akt-img" href="${esc(odkaz(el, a))}" tabindex="-1" aria-hidden="true">${a.foto ? `<img src="${esc(img(a.foto, velka ? 1200 : 720, velka ? 760 : 480))}" alt="" loading="lazy">` : '<span class="akt-noimg"></span>'}</a>
      <div class="akt-body">
        ${a.datum ? `<time datetime="${esc(den(a.datum))}">${esc(datum(a.datum))}</time>` : ''}
        <h3><a href="${esc(odkaz(el, a))}">${esc(a.nadpis)}</a></h3>
        ${a.perex ? `<p>${esc(a.perex)}</p>` : ''}
        <a class="akt-more" href="${esc(odkaz(el, a))}">Číst dál <span aria-hidden="true">→</span></a>
      </div>
    </article>`;

  const meta = (sel, attr, val) => { const m = document.querySelector(sel); if (m) m.setAttribute(attr, val); };

  // ---------- úvodní stránka ----------
  function uvod(el, A) {
    const vyber = A.filter(a => a.na_uvod).slice(0, +el.dataset.limit || 3);
    if (!vyber.length) { el.hidden = true; el.innerHTML = ''; return; }
    el.classList.add('akt-uvod');
    el.innerHTML = `<div class="wrap">
      <div class="akt-head"><div><p class="kicker">${esc(el.dataset.kicker || 'Aktuality')}</p><h2 class="title">${em(el.dataset.nadpis || 'Co je *u nás nového*')}</h2></div>
        <a class="akt-all" href="${esc(el.dataset.stranka || 'aktuality.html')}">Všechny aktuality <span aria-hidden="true">→</span></a></div>
      <div class="akt-grid n${vyber.length}">${vyber.map((a, i) => karta(el, a, vyber.length > 1 && i === 0)).join('')}</div>
    </div>`;
    el.hidden = false;
  }

  // ---------- stránka aktualit: seznam / detail ----------
  function seznam(el, A) {
    el.classList.add('akt-page');
    const slug = new URLSearchParams(location.search).get('clanek');
    const a = slug && A.find(x => x.slug === slugify(slug));
    const resort = el.dataset.resort || '';
    if (a) return detail(el, a, A, resort);
    el.innerHTML = `<div class="wrap">
      <header class="akt-top"><p class="kicker">${esc(el.dataset.kicker || 'Aktuality')}</p><h1>${em(el.dataset.nadpis || 'Co je *u nás nového*')}</h1>
        ${el.dataset.perex ? `<p class="akt-lead">${esc(el.dataset.perex)}</p>` : ''}</header>
      ${A.length ? `<div class="akt-list">${A.map((x, i) => karta(el, x, i === 0)).join('')}</div>`
        : '<p class="akt-empty">Zatím tu nic není. Brzy se tu objeví novinky.</p>'}
    </div>`;
    if (slug && !a) el.querySelector('.akt-top').insertAdjacentHTML('beforeend', '<p class="akt-lead">Článek jsme nenašli, možná už není aktuální. Tady jsou všechny novinky.</p>');
  }

  function detail(el, a, A, resort) {
    const dalsi = A.filter(x => x !== a).slice(0, 3);
    const stranka = el.dataset.stranka || 'aktuality.html';
    el.innerHTML = `<div class="wrap">
      <article class="akt-detail">
        <a class="akt-back" href="${esc(stranka)}"><span aria-hidden="true">←</span> Všechny aktuality</a>
        ${a.datum ? `<time datetime="${esc(den(a.datum))}">${esc(datum(a.datum))}</time>` : ''}
        <h1>${esc(a.nadpis)}</h1>
        ${a.perex ? `<p class="akt-lead">${esc(a.perex)}</p>` : ''}
        ${a.foto ? `<figure class="akt-hero"><img src="${esc(img(a.foto, 1600, 900))}" alt="${esc(a.nadpis)}"></figure>` : ''}
        <div class="akt-text">${markdown(a.text)}</div>
        ${a.tlacitko && a.odkaz ? `<p class="akt-cta"><a class="btn red" href="${esc(bezpecnyOdkaz(a.odkaz))}"${/^https?:/i.test(a.odkaz) ? ' target="_blank" rel="noopener"' : ''}>${esc(a.tlacitko)} →</a></p>` : ''}
      </article>
      ${dalsi.length ? `<aside class="akt-dalsi"><h2 class="title">Další <em>aktuality</em></h2><div class="akt-grid n${dalsi.length}">${dalsi.map(x => karta(el, x)).join('')}</div></aside>` : ''}
    </div>`;
    // titulek, popis a kanonická adresa článku (sdílení na Facebooku, vyhledávače)
    const titul = a.nadpis + (resort ? ' – ' + resort : '');
    document.title = titul;
    const popis = a.perex || String(a.text || '').replace(/[#*_>\[\]()!-]/g, '').slice(0, 160);
    meta('meta[name="description"]', 'content', popis);
    meta('meta[property="og:title"]', 'content', titul);
    meta('meta[property="og:description"]', 'content', popis);
    meta('meta[property="og:type"]', 'content', 'article');
    if (a.foto) meta('meta[property="og:image"]', 'content', new URL(img(a.foto, 1200, 630), location.href).href);
    const url = new URL(odkaz(el, a), location.href).href;
    meta('link[rel="canonical"]', 'href', url);
    meta('meta[property="og:url"]', 'content', url);
    const ld = document.createElement('script'); ld.type = 'application/ld+json'; ld.id = 'akt-ld';
    ld.textContent = JSON.stringify({'@context': 'https://schema.org', '@type': 'BlogPosting', headline: a.nadpis, description: popis, datePublished: den(a.datum) || undefined,
      image: a.foto ? new URL(img(a.foto, 1200, 630), location.href).href : undefined, mainEntityOfPage: url, publisher: resort ? {'@type': 'Organization', name: resort} : undefined});
    document.getElementById('akt-ld')?.remove(); document.head.append(ld);
    if (window.NMR && NMR.track) NMR.track('cteni_aktuality', {clanek: a.slug});
  }

  async function init() {
    const els = [...document.querySelectorAll('[data-nmr-aktuality]')];
    if (!els.length) return;
    if (!document.querySelector('link[data-akt-css]')) {
      const css = document.createElement('link'); css.rel = 'stylesheet'; css.href = ROOT + 'assets/aktuality/aktuality.css'; css.dataset.aktCss = '';
      document.head.appendChild(css);
    }
    for (const el of els) {
      const A = pripravit(await nacti(el));
      (el.dataset.nmrAktuality === 'uvod' ? uvod : seznam)(el, A);
    }
    document.dispatchEvent(new CustomEvent('nmr:aktuality'));
  }
  window.NMRAktuality = {init, markdown, slugify};
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
