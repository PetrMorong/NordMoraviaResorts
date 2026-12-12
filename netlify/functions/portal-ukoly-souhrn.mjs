// Ranní souhrn úkolů e-mailem (po–so 7:00): každému jeho otevřené úkoly (po termínu, dnes, tento týden)
// a zadavatelům to, co čeká na jejich kontrolu nebo je u ostatních po termínu.
// Vyžaduje SUPABASE_SERVICE_ROLE_KEY a RESEND_API_KEY. Vypnout: UKOLY_SOUHRN=0.
import { serviceZapnuto, rest, datumISO, plusDni } from '../lib/supabase.mjs';
import { emailZapnuto, poslatEmail, esc, datumCz, obal } from '../lib/email.mjs';

export const config = { schedule: '0 6 * * 1-6' };

const STAV = { novy: 'nový', resi_se: 'řeší se', ceka: 'čeká se', kontrola: 'ke kontrole' };

export default async () => {
  if (!serviceZapnuto() || !emailZapnuto() || process.env.UKOLY_SOUHRN === '0') return new Response('vypnuto');
  const dnes = datumISO(), tyden = plusDni(6);
  const vsechny = await rest('ukoly?stav=in.(novy,resi_se,ceka,kontrola)&soukromy=is.false&select=id,tenant_id,nazev,stav,termin,zadal,prirazeno,objekty(nazev)&order=termin.asc.nullslast&limit=2000');
  // souhrn jde za každého provozovatele zvlášť
  const lide = (await rest('clenstvi?role=in.(recepce,uklid,udrzba,restaurace,provozni,spravce)&select=tenant_id,role,uzivatele(id,email,jmeno),tenanti!inner(aktivni)&tenanti.aktivni=is.true'))
    .map(c => ({ ...c.uzivatele, role: c.role, tenant_id: c.tenant_id }));
  const jm = id => (lide.find(l => l.id === id) || {}).jmeno || '–';
  const portal = (process.env.URL || 'https://nordmoraviaresorts.cz') + '/backoffice';
  const radek = (u, s) => `<li>${u.termin && u.termin < dnes ? '<b style="color:#B3261E">po termínu</b> · ' : ''}<b>${esc(u.nazev)}</b>${u.termin ? ` · ${datumCz(u.termin)}` : ''}${s ? ` · ${esc(s)}` : ''}</li>`;
  let odeslano = 0;
  for (const l of lide) {
    if (!l.email) continue;
    const ukoly = vsechny.filter(u => u.tenant_id === l.tenant_id);
    const moje = ukoly.filter(u => u.prirazeno === l.id && u.stav !== 'kontrola' && (!u.termin || u.termin <= tyden));
    const kontrola = ukoly.filter(u => u.zadal === l.id && u.prirazeno !== l.id && u.stav === 'kontrola');
    const zpozdene = ukoly.filter(u => u.zadal === l.id && u.prirazeno && u.prirazeno !== l.id && u.stav !== 'kontrola' && u.termin && u.termin < dnes);
    if (!moje.length && !kontrola.length && !zpozdene.length) continue;
    const html = obal(`<p>Dobré ráno${l.jmeno ? ', ' + esc(l.jmeno.split(' ')[0]) : ''},</p>
      ${moje.length ? `<p><b>Tvoje úkoly</b></p><ul>${moje.map(u => radek(u, STAV[u.stav])).join('')}</ul>` : ''}
      ${kontrola.length ? `<p><b>Čeká na tvoji kontrolu</b></p><ul>${kontrola.map(u => radek(u, jm(u.prirazeno))).join('')}</ul>` : ''}
      ${zpozdene.length ? `<p><b>Zadal(a) jsi – po termínu</b></p><ul>${zpozdene.map(u => radek(u, jm(u.prirazeno) + ' · ' + STAV[u.stav])).join('')}</ul>` : ''}`, portal);
    try {
      await poslatEmail({ to: [l.email], subject: `Úkoly na dnes (${moje.length + kontrola.length + zpozdene.length})`, html,
        text: [...moje, ...kontrola, ...zpozdene].map(u => `- ${u.nazev}${u.termin ? ' (' + datumCz(u.termin) + ')' : ''}`).join('\n') + '\n\n' + portal });
      odeslano++;
    } catch (e) { console.error(l.email, e.message); }
  }
  return new Response(`odesláno ${odeslano}`);
};
