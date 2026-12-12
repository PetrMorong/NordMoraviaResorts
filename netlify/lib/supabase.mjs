// Přístup k Supabase z Netlify funkcí (portál vlastníků – vybavení).
// Proměnné prostředí (Netlify → Site configuration → Environment variables):
//   SUPABASE_URL               https://xxxx.supabase.co
//   SUPABASE_ANON_KEY          veřejný klíč (anon / publishable) – smí do prohlížeče, data chrání RLS
//   SUPABASE_SERVICE_ROLE_KEY  tajný klíč (service_role / secret) – NIKDY do prohlížeče ani do gitu
const env = k => (process.env[k] || '').trim();
export const SUPA_URL = () => env('SUPABASE_URL').replace(/\/+$/, '');
export const SUPA_ANON = () => env('SUPABASE_ANON_KEY');
const SERVICE = () => env('SUPABASE_SERVICE_ROLE_KEY');

/** Provozovatel, kterému patří přístupy v proměnných prostředí (Previo, Reservio, Dotykačka, pošta s úkoly). Další klienti budou mít přístupy v databázi. */
export const PORTAL_TENANT = () => env('PORTAL_TENANT') || 'nmr';

export const supabaseZapnuto = () => !!(SUPA_URL() && SUPA_ANON());
export const serviceZapnuto = () => supabaseZapnuto() && !!SERVICE();

export const json = (body, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }
});

/** Volání REST API (PostgREST) se service klíčem – obchází RLS, proto vždy nejdřív ověřit volajícího. */
export async function rest(path, { method = 'GET', body, prefer } = {}) {
  const r = await fetch(`${SUPA_URL()}/rest/v1/${path}`, {
    method,
    headers: {
      apikey: SERVICE(), Authorization: `Bearer ${SERVICE()}`, 'Content-Type': 'application/json',
      ...(prefer ? { Prefer: prefer } : {})
    },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  const text = await r.text();
  const data = text ? JSON.parse(text) : null;
  if (!r.ok) throw new Error(`Supabase ${method} ${path.split('?')[0]}: ${r.status} ${data?.message || text}`);
  return data;
}

/** Auth admin API (pozvánky). */
export async function authAdmin(path, { method = 'POST', body } = {}) {
  const r = await fetch(`${SUPA_URL()}/auth/v1/${path}`, {
    method,
    headers: { apikey: SERVICE(), Authorization: `Bearer ${SERVICE()}`, 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  const text = await r.text();
  let data = null; try { data = text ? JSON.parse(text) : null; } catch { data = { message: text }; }
  return { ok: r.ok, status: r.status, data };
}

/** Kdo volá: ověří přístupový token z prohlížeče a vrátí { id, email, tenant_id, role, objekty[] } nebo null.
 *  Platí jen pro provozovatele, ve kterém člověk právě pracuje – funkce nesmí sáhnout na nic mimo tenant_id a objekty. */
export async function volajici(req) {
  const auth = req.headers.get('authorization') || '';
  if (!auth.startsWith('Bearer ')) return null;
  const r = await fetch(`${SUPA_URL()}/auth/v1/user`, { headers: { apikey: SUPA_ANON(), Authorization: auth } });
  if (!r.ok) return null;
  const user = await r.json();
  const [u] = await rest(`uzivatele?id=eq.${user.id}&select=id,email,tenant_id`);
  if (!u?.tenant_id) return null;
  const [c] = await rest(`clenstvi?uzivatel_id=eq.${u.id}&tenant_id=eq.${u.tenant_id}&select=role,tenanti!inner(aktivni)&tenanti.aktivni=is.true`);
  if (!c) return null;
  const profil = { ...u, role: c.role };
  const objekty = profil.role === 'spravce'
    ? (await rest(`objekty?tenant_id=eq.${u.tenant_id}&select=id`)).map(o => o.id)
    : (await rest(`provozni_objekty?uzivatel_id=eq.${user.id}&tenant_id=eq.${u.tenant_id}&select=objekt_id`)).map(o => o.objekt_id);
  return { ...profil, objekty };
}

export const datumISO = (d = new Date()) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
export const plusDni = (n, od = new Date()) => { const d = new Date(od); d.setDate(d.getDate() + n); return datumISO(d); };
