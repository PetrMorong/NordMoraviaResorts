/**
 * Gmail → úkoly v portálu NMR (Google Apps Script, běží pod účtem petr@nordmoraviaresorts.cz)
 *
 * Co dělá: každých 5 minut najde e-maily, které jsi poslal lidem z týmu (Andrea, Katka…),
 * a pošle je do portálu. První e-mail ve vlákně = nový úkol (řešitel = první z týmu v poli Komu),
 * odpovědi ve vlákně (tvoje i jejich) = komentáře u úkolu. Odpověď řešitele začínající „Hotovo“
 * pošle úkol tobě ke kontrole.
 *
 * Nechceš z e-mailu úkol? Dej do předmětu [info] nebo FYI. Kolega jen v Kopii = úkol nevznikne.
 *
 * Nastavení (jednou, ~5 min):
 *  1. https://script.google.com → Nový projekt → vložit tento soubor → uložit (název „Portál – úkoly z Gmailu“).
 *  2. Nastavení projektu (ozubené kolo) → Vlastnosti skriptu → přidat:
 *       UKOLY_SECRET = stejná hodnota jako UKOLY_EMAIL_SECRET na Netlify (dlouhý náhodný řetězec)
 *       LIDE         = andrea.kuttlerova@nordmoraviaresorts.cz,katerina.fejlkova@nordmoraviaresorts.cz
 *  3. Spustit funkci `nastavit` (povolit přístup k Gmailu) – vytvoří spouštěč každých 5 minut.
 *  4. Volitelně spustit `importHistorie` – převede e-maily z posledních 14 dnů (otevřené úkoly pak v portálu uzavřeš).
 * Lidé v LIDE musí mít v portálu účet se stejným e-mailem (Jednotky a lidé → Tým).
 */
const PORTAL = 'https://nordmoraviaresorts.cz/.netlify/functions/portal-ukoly';
const MAX_PRILOHA = 3 * 1024 * 1024;   // větší přílohy zůstanou jen v e-mailu (odkaz je u úkolu)

function nastavit() {
  ScriptApp.getProjectTriggers().forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('synchronizovat').timeBased().everyMinutes(5).create();
  synchronizovat();
}

function importHistorie() { odeslat_(14, 0); }

function synchronizovat() {
  const props = PropertiesService.getScriptProperties();
  const posledni = Number(props.getProperty('POSLEDNI') || 0);
  const ted = Date.now();
  odeslat_(2, posledni ? posledni - 15 * 60 * 1000 : ted - 24 * 3600 * 1000);   // 15 min překryv, duplicity hlídá portál
  props.setProperty('POSLEDNI', String(ted));
}

function odeslat_(dni, odCasu) {
  const props = PropertiesService.getScriptProperties();
  const secret = props.getProperty('UKOLY_SECRET');
  const lide = String(props.getProperty('LIDE') || '').split(',').map(s => s.trim().toLowerCase()).filter(Boolean);
  if (!secret || !lide.length) throw new Error('Doplňte vlastnosti skriptu UKOLY_SECRET a LIDE.');
  const q = '{' + lide.map(e => `to:${e} cc:${e} from:${e}`).join(' ') + `} newer_than:${dni}d -in:spam -in:trash`;
  const vlakna = GmailApp.search(q, 0, 100);
  let davka = [], velikost = 0;
  const flush = () => { if (davka.length) poslat_(secret, davka); davka = []; velikost = 0; };

  vlakna.forEach(v => {
    const zpravy = v.getMessages();
    zpravy.forEach((m, i) => {
      if (m.getDate().getTime() < odCasu || m.isDraft()) return;
      const z = {
        vlakno: v.getId(), zprava: m.getId(), prvni: i === 0, odkaz: 'https://mail.google.com/mail/u/0/#all/' + v.getId(),
        od: adresa_(m.getFrom()), komu: adresy_(m.getTo()), kopie: adresy_(m.getCc()),
        predmet: m.getSubject(), text: m.getPlainBody().slice(0, 20000), datum: m.getDate().toISOString(), prilohy: []
      };
      if (i === 0) {
        m.getAttachments({ includeInlineImages: false }).forEach(a => {
          if (a.getSize() > MAX_PRILOHA || velikost + a.getSize() > 4 * 1024 * 1024) return;
          z.prilohy.push({ nazev: a.getName(), typ: a.getContentType(), data: Utilities.base64Encode(a.getBytes()) });
          velikost += a.getSize();
        });
      }
      davka.push(z);
      if (davka.length >= 20 || velikost > 3 * 1024 * 1024) flush();
    });
  });
  flush();
}

function poslat_(secret, zpravy) {
  const r = UrlFetchApp.fetch(PORTAL, {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    headers: { 'X-Portal-Secret': secret }, payload: JSON.stringify({ zpravy })
  });
  if (r.getResponseCode() !== 200) throw new Error('Portál: ' + r.getResponseCode() + ' ' + r.getContentText());
  console.log(r.getContentText());
}

function adresa_(s) { const m = String(s || '').match(/<([^>]+)>/); return (m ? m[1] : String(s || '')).trim().toLowerCase(); }
function adresy_(s) { return (String(s || '').match(/[^\s<>,;"']+@[^\s<>,;"']+/g) || []).map(e => e.toLowerCase()); }
