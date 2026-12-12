// Pozvání vlastníka nebo provozní do portálu (jen správce).
//
// POST /.netlify/functions/portal-pozvat   (hlavička Authorization: Bearer <token přihlášeného správce>)
//   { email, jmeno?, role: 'vlastnik'|'recepce'|'uklid'|'udrzba'|'restaurace'|'provozni'|'asistentka'|'ucetni'|'spravce', jednotka_id?, objekt_id? | objekty?: [] }
// → { ok, novy: true|false, uzivatel_id }
//
// Nový e-mail dostane pozvánku od Supabase (šablona „Invite user“ v Supabase → Authentication → Emails).
// Existující účet se jen přiřadí k jednotce / objektu a přihlásí se jako obvykle odkazem v e-mailu.
import { serviceZapnuto, volajici, rest, authAdmin, json } from '../lib/supabase.mjs';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default async (req) => {
  if (req.method !== 'POST') return json({ chyba: 'Použijte POST' }, 405);
  if (!serviceZapnuto()) return json({ chyba: 'Na Netlify chybí SUPABASE_SERVICE_ROLE_KEY.' }, 503);
  const kdo = await volajici(req);
  if (!kdo || kdo.role !== 'spravce') return json({ chyba: 'Zvát může jen správce.' }, 403);

  let b; try { b = await req.json(); } catch { return json({ chyba: 'Neplatná data' }, 400); }
  const email = String(b.email || '').trim().toLowerCase();
  const role = ['vlastnik', 'recepce', 'uklid', 'udrzba', 'restaurace', 'provozni', 'asistentka', 'ucetni', 'spravce'].includes(b.role) ? b.role : 'vlastnik';
  const objekty = [...new Set((Array.isArray(b.objekty) ? b.objekty : [b.objekt_id]).filter(x => typeof x === 'string' && /^[a-z0-9-]+$/.test(x)))];
  if (!EMAIL.test(email)) return json({ chyba: 'Neplatný e-mail' }, 400);
  if (role === 'vlastnik' && !b.jednotka_id) return json({ chyba: 'Vyberte jednotku' }, 400);
  if (['recepce', 'uklid', 'udrzba', 'restaurace', 'provozni'].includes(role) && !objekty.length) return json({ chyba: 'Vyberte objekt' }, 400);

  // jen vlastní resorty a byty – service klíč by jinak pustil i cizí
  if (objekty.some(o => !kdo.objekty.includes(o))) return json({ chyba: 'Neznámý resort' }, 403);
  if (b.jednotka_id && (!/^[0-9a-f-]{36}$/i.test(b.jednotka_id) || !(await rest(`jednotky?id=eq.${b.jednotka_id}&tenant_id=eq.${kdo.tenant_id}&select=id`)).length)) return json({ chyba: 'Neznámý apartmán' }, 403);

  try {
    let [profil] = await rest(`uzivatele?email=eq.${encodeURIComponent(email)}&select=id,jmeno`);
    let novy = false;
    if (!profil) {
      const zpet = new URL(role === 'vlastnik' ? '/portal-vlastnika' : '/backoffice', req.url).toString();
      const r = await authAdmin(`invite?redirect_to=${encodeURIComponent(zpet)}`, { body: { email, data: { jmeno: b.jmeno || '' } } });
      if (!r.ok) return json({ chyba: `Pozvánku se nepodařilo odeslat: ${r.data?.msg || r.data?.message || r.status}` }, 502);
      novy = true;
      // profil zakládá trigger po vytvoření účtu
      [profil] = await rest(`uzivatele?id=eq.${r.data.id}&select=id,jmeno`);
      if (!profil) [profil] = await rest('uzivatele', { method: 'POST', body: { id: r.data.id, email }, prefer: 'return=representation' });
    }
    // role se jen zvyšuje (vlastník → recepce/úklid/údržba/restaurace → provozní → správce; mezi pracovními rolemi lze přepnout), pozvánka vlastníka nikoho nedegraduje
    const poradi = { vlastnik: 0, recepce: 1, uklid: 1, udrzba: 1, restaurace: 1, asistentka: 1, ucetni: 1, provozni: 2, spravce: 3 };
    const [clen] = await rest(`clenstvi?uzivatel_id=eq.${profil.id}&tenant_id=eq.${kdo.tenant_id}&select=role`), dosud = clen?.role || 'vlastnik';
    const novaRole = poradi[role] > poradi[dosud] || (poradi[role] === 1 && poradi[dosud] === 1) ? role : dosud;
    await rest('clenstvi?on_conflict=tenant_id,uzivatel_id', { method: 'POST', prefer: 'resolution=merge-duplicates', body: { tenant_id: kdo.tenant_id, uzivatel_id: profil.id, role: novaRole } });
    if (b.jmeno && !profil.jmeno) await rest(`uzivatele?id=eq.${profil.id}`, { method: 'PATCH', body: { jmeno: b.jmeno } });

    if (b.jednotka_id) await rest('vlastnici_jednotek', { method: 'POST', body: { uzivatel_id: profil.id, jednotka_id: b.jednotka_id }, prefer: 'resolution=ignore-duplicates' });
    if (['recepce', 'uklid', 'udrzba', 'restaurace', 'provozni'].includes(role) && objekty.length) await rest('provozni_objekty', { method: 'POST', body: objekty.map(o => ({ uzivatel_id: profil.id, objekt_id: o })), prefer: 'resolution=ignore-duplicates' });

    return json({ ok: true, novy, uzivatel_id: profil.id });
  } catch (e) {
    console.error(e);
    return json({ chyba: e.message }, 500);
  }
};
