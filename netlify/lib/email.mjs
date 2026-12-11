// Odesílání e-mailů přes Resend (resend.com) – stejný modul jako v portálu (branch portal-vybaveni).
//   RESEND_API_KEY, PORTAL_EMAIL_FROM (výchozí „Nord Moravia Resorts <portal@nordmoraviaresorts.cz>“), PORTAL_EMAIL_REPLY_TO
// Poukazy navíc posílají vlastní from a přílohy (PDF).
export const emailZapnuto = () => !!process.env.RESEND_API_KEY;
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const datumCz = s => s ? new Date(String(s).slice(0, 10) + 'T12:00').toLocaleDateString('cs-CZ') : '';

/** attachments: [{ filename, content: Buffer | base64 }] */
export async function poslatEmail({ to, subject, html, text, replyTo, from, attachments }) {
  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from: from || process.env.PORTAL_EMAIL_FROM || 'Nord Moravia Resorts <portal@nordmoraviaresorts.cz>',
      reply_to: replyTo || process.env.PORTAL_EMAIL_REPLY_TO || undefined,
      to, subject, html, text,
      attachments: attachments && attachments.map(a => ({ filename: a.filename, content: Buffer.isBuffer(a.content) ? a.content.toString('base64') : a.content })),
    })
  });
  if (!r.ok) throw new Error(`Resend ${r.status}: ${await r.text()}`);
}

export const obal = (obsah, portal) => `<div style="font-family:Arial,sans-serif;font-size:15px;line-height:1.55;color:#231204;max-width:620px">${obsah}
  ${portal ? `<p><a href="${portal}" style="display:inline-block;background:#8E2429;color:#fff;padding:10px 18px;border-radius:999px;text-decoration:none;font-weight:bold">Otevřít portál</a></p>` : ''}
  <p style="color:#6E6157;font-size:12px">Portál Nord Moravia Resorts</p></div>`;
