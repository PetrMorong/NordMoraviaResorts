# Nord Moravia Resorts – web

Statický web (HTML/CSS/JS) + Decap CMS + Netlify. Obsah je v JSON souborech a upravuje se na `/admin`.

```
/                        úvod sítě (index.html, assets/nmr.*, data/nmr/*.json)
/soutok-kouty/           web hotelu Soutok Kouty + rezervace (soutok-kouty/data/*.json)
/cerveny-dvur/           web Resortu Červený dvůr (cerveny-dvur/data/*.json) + restaurace.html, akce.html; rezervace = Previo (hotId 769376)
/vila-republika/         web Vily Republika (vila-republika/data/*.json), rezervace = Previo (hotId 758539), wellness = Reservio
/portal-vlastniku/       ukázka portálu vlastníků (prototyp, fiktivní data)
/portal-vlastnika        portál vlastníka (Supabase; bez nastavení běží jako ukázka)
/backoffice                     backoffice pro tým resortů – stejná aplikace, soubory v portal-vlastniku/vybaveni/
/supabase/               schéma databáze portálu (migrations/) a výchozí data (seed.sql)
/admin/                  Decap CMS pro celý web
/netlify/functions/      dostupnost pro rezervace (místo pro napojení na Previo)
/images/                 fotky úvodu; /images/uploads = nahrávání z CMS
```

## Nasazení na Netlify
1. Repozitář připojit na Netlify – Publish directory `.`, bez build příkazu.
2. Formuláře (`rezervace`, `predregistrace`) se zapnou samy. E-mailové upozornění: Site configuration → Notifications →
   Form submission notifications → Email → info@resortcervenydvur.cz (pro oba formuláře).
3. Netlify Identity ani Git Gateway se **nezapínají** – přihlášení do CMS řeší Decap Turbo (níže).

## CMS – Decap Turbo (přihlášení a role)
1. Registrace na https://turbo.decapcms.org/signup (organizace Nord Moravia Resorts).
2. Připojit GitHub – nainstalovat Decap Turbo GitHub App na repozitář `PetrMorong/NordMoraviaResorts`.
3. Vytvořit web: repozitář, větev (`main`), admin URL `https://nordmoraviaresorts.cz/admin/`. Zkopírovat **Site ID**.
4. Site ID vložit do `admin/config.yml` místo `DOPLNIT-SITE-ID`, commit + push.
5. V dashboardu pozvat editory e-mailem. Editor nepotřebuje účet na GitHubu ani Netlify.

Kolekce v CMS (na ně se navazují role):

| Kolekce (`name`) | Co obsahuje |
|---|---|
| `nmr` | úvod NMR – texty, kontakt, resorty, tým |
| `investice` | sekce investice (právní formulace výnosu) |
| `web` | Soutok Kouty – nastavení, režim poptávka/rezervace, wellness, bistro, okolí, FAQ, galerie |
| `ubytovani` | Soutok Kouty – apartmány, ceny, cenové plány, doplňky |
| `vr_web` | Vila Republika – úvod, wellness, společenská místnost, okolí, kontakt, poukazy |
| `vr_apartmany` | Vila Republika – apartmány (přepínač „Zobrazit na webu“) |

Návrh rolí (vlastní role = placený doplněk Turbo Pro, nebo Enterprise):

| Role | nmr | investice | web | ubytovani |
|---|---|---|---|---|
| Admin (Petr) | upravuje | upravuje | upravuje | upravuje |
| Provozní Kouty | vidí | skryto | upravuje | upravuje |
| Recepce | skryto | skryto | upravuje | vidí |
| Marketing | upravuje | vidí | upravuje | vidí |

Lokálně: `npx serve .` – stránky čtou JSON přes fetch, dvojklikem z disku nefungují.

## Další kroky
- Doména resortcervenydvur.cz: po spuštění přesměrovat (301) na nordmoraviaresorts.cz/cerveny-dvur/ (podstránky: /cs/kavarna/ → /cerveny-dvur/restaurace.html, /cs/svatby/ a /cs/pro-firmy/ → /cerveny-dvur/akce.html).
- restaurace.resortcervenydvur.cz (Choice) zůstává jen jako digitální menu, rezervace stolu a rozvoz.
- Doména vila-republika.cz: po spuštění přesměrovat (301) na nordmoraviaresorts.cz/vila-republika/.
- Fotky na úvodu jsou z Cloudinary (`data/nmr/resorty.json`).
- Rezervace Soutok Kouty: napojit `netlify/functions/dostupnost.js` na Previo (přístupy do proměnných prostředí na Netlify).

## Měření a konverze (listopad 2026)

Všechny weby sítě (NMR, Červený dvůr, Vila Republika, Soutok Kouty) načítají `assets/nmr-common.js`:

- **Jedno měření pro celou síť** – ID Google Tag Manageru a Meta Pixelu se zadává v CMS: *Nord Moravia – úvodní stránka → Texty a kontakt → Měření*. Dokud je prázdné, nic se nenačítá a lišta cookies se nezobrazí.
- **Souhlas s cookies** – Google Consent Mode v2, výchozí stav „zamítnuto“, Meta Pixel se spustí až po „Přijmout vše“. Odkaz „Nastavení cookies“ je v patičce NMR.
- **Události v dataLayer** (v GTM z nich udělat konverze GA4 / Google Ads / Meta):
  `zacatek_rezervace`, `zobrazeni_rezervace`, `hledani_terminu`, `klik_telefon`, `klik_email`, `klik_wellness_rezervace`, `klik_rezervace_stolu`, `klik_menu_restaurace`, `odeslani_formulare` (poptávky). Každá nese `resort`.
- **Dokončená rezervace** proběhne uvnitř Previo okna (jiná doména), web ji nevidí. V Previo nastavit měření rezervačního modulu (GA4 / GTM), případně děkovnou stránku – jinak GA uvidí jen začátek rezervace.
- **Výhody přímé rezervace** (−5 % + sleva na wellness) – texty v CMS *Výhody přímé rezervace*. **Slevu je nutné mít skutečně nastavenou v Previo** (cena pro přímý kanál o 5 % nižší, sleva na wellness v Reservio / na recepci).
- **Lepicí lišta na mobilu** – nastavuje se atributy `data-nmr-cta*` na `<body>` každé stránky.
- **Recenze** – CMS *Recenze hostů*, jen skutečné recenze; prázdný seznam = sekce se nezobrazí.

## Předgenerování obsahu (SEO a AI vyhledávače)

Stránky si obsah berou z `data/*.json` skriptem v prohlížeči. Aby obsah viděli i roboti, kteří JavaScript nespouští (ChatGPT, Perplexity, Claude, náhledy na Facebooku), Netlify při každém nasazení spustí `scripts/prerender.mjs` (nastaveno v `netlify.toml`):

- stránku „spustí“ v jsdomu nad aktuálními daty a výsledné HTML uloží do nasazené verze,
- v prohlížeči se obsah vykreslí znovu ze stejných dat – CMS funguje beze změny, úprava v CMS = nový build = nové HTML,
- lokální soubory v repozitáři se nemění (běží jen na Netlify),
- když se stránka nevykreslí, nechá se původní HTML a build nespadne.

Nové stránky je potřeba přidat do seznamu `PAGES` ve skriptu. Ruční test: `npm install` a `npm run build` (přepíše HTML – spouštět jen na kopii).

## SEO

- `sitemap.xml` a `robots.txt` v kořeni (admin a demo portálu se neindexují). Sitemap po spuštění odeslat v Google Search Console.
- Strukturovaná data (schema.org) v `<head>` každé stránky: Resort/LodgingBusiness/Hotel, Restaurant, DaySpa, EventVenue, FAQPage, BreadcrumbList.
- 301 přesměrování starých URL (resortcervenydvur.cz, vila-republika.cz) je v `netlify.toml`. Fungují, až budou obě domény (s www i bez) přidané v Netlify jako aliasy tohoto webu.

## Platba rezervace – ČSOB karta a převod (Červený dvůr)

Rezervační formulář `cerveny-dvur/rezervace.html` nabízí v kroku 4 stejné platby jako formulář Previo:

| Způsob | Co se stane |
|---|---|
| **Online platba kartou** | Okamžitá rezervace. Host zaplatí na platební stránce ČSOB, vrátí se na `rezervace.html?obj=…` a vidí potvrzení. V Previo se rezervace založí jako opce a po zaplacení se potvrdí. Zaplatil-li host celou cenu, zapíše se platba a Previo vystaví doklad (`invoice/addPayment`). Při **záloze** (u ČD 30 %) se do rezervace zapíše jen poznámka „ZÁLOHA ZAPLACENA … Kč“ a recepce zálohu zaúčtuje ručně – `invoice/addPayment` nebere částku a označil by zaplacenou celou rezervaci. |
| **Bankovní převod** | Předběžná rezervace (opce v Previo). Host vidí zálohu, splatnost a variabilní symbol (= číslo objednávky). Zálohový list posílá Previo / recepce, nebo ho vystaví API (`PREVIO_ZALOHOVY_LIST=1`). |

- Cenu vždy počítá server (`netlify/lib/cena.mjs`), cena z prohlížeče se ignoruje.
- Recepce dostává e-maily z Netlify formulářů `rezervace` (nová rezervace) a `platba` (zaplaceno / nezaplaceno / převod). Upozornění pro formulář `platba` je potřeba v Netlify zapnout stejně jako u `rezervace`.
- Objednávky a stav plateb jsou v Netlify Blobs (úložiště `objednavky`).
- Nastavení v CMS: *Rezervace – ceník, doplňky a podmínky → Platba* (zapnout/vypnout způsoby, záloha v %, splatnost, číslo účtu, texty).
- Bez zapnutého Previo (`PREVIO_LIVE`) je platba kartou povolená jen v testovacím režimu brány. Ostře se nebude platit za nepotvrzenou dostupnost.

**Proměnné prostředí na Netlify** (Site configuration → Environment variables). Do kódu ani do CMS je nedávejte:

| Proměnná | Hodnota |
|---|---|
| `CSOB_MERCHANT_ID` | ID obchodníka od ČSOB |
| `CSOB_PRIVATE_KEY` | celý obsah souboru s privátním klíčem (`-----BEGIN … KEY-----` …) |
| `CSOB_ENV` | `test` (integrační iBrána, žádné skutečné peníze), na ostrém provozu `prod` |
| `PREVIO_LIVE`, `PREVIO_API_KEY`, `PREVIO_HOTEL_ID` | napojení na Previo, viz `netlify/lib/previo.mjs` |
| `PREVIO_ZALOHOVY_LIST` | `1` = zálohový list k převodu vystaví API – jen když se platí celá cena, částečnou zálohu posílá recepce (nejdřív ověřit na testovacím hotelu Previo) |
| `PREVIO_JEN_CIST` | `1` = živé ceny a obsazenost z Previo, ale rezervace a platby se do Previo nezapisují (jen do logu). Na testování proti ostrému hotelu |
| `DOMENY_RESORTU` | `cerveny-dvur` / `cerveny-dvur,vila-republika` (`1` = všechny) – resorty, které běží na vlastních doménách (odkazy, canonical, sitemapy, přesměrování z NMR) – viz *Tři domény* níže |
| `GOOGLE_TAG_ID` | `GTM-…` (Tag Manager) nebo `G-…` (GA4) – při nasazení se zapíše do měření pro všechny weby sítě |
| `META_PIXEL_ID` | ID Meta Pixelu – stejně jako Google tag (načte se až po souhlasu s cookies) |

**Živé ceny z Previo** (`PREVIO_LIVE=1`, ověřeno na Červeném dvoře 11/2026)
- Z Previo se bere cena ubytování podle obsazenosti (`Hotel.getRates`, základní sazba), příplatky za stravu (snídaně je v ceně, bez snídaně −100 Kč, polopenze +350 Kč za osobu a noc), minimální délka pobytu a zákazy příjezdu/odjezdu, volné apartmány (`calendar/availability`).
- Z CMS zůstávají sazby (flexibilní/nevratná a jejich sleva), sleva za přímou rezervaci, doplňky a fotky. Typ apartmánu se páruje přes pole „Previo ID“ (obkId) v ceníku.
- Děti se počítají jako kategorie 3–17 let (formulář věk nezjišťuje).
- **Platba** (`Hotel.getPaymentMethods`, podle sezóny příjezdu): povolené způsoby (převod / online), výše zálohy a splatnost. U ČD je to 30 % kartou i převodem, splatnost 3 dny; zbytek se doplácí na místě. Nevratná sazba se platí vždy celá. V CMS zůstávají texty, číslo účtu a možnost způsob platby vypnout.
- **Doplňky** (`Hotel.getPackages`): doplněk s vyplněným „Previo ID služby“ bere cenu i jednotku z Previo (např. pes 290 Kč za noc). Pořadí: Previo → Reservio → CMS.
- **Hotel** (`Hotel.get`): čas příjezdu a odjezdu (zápis rezervace, časy wellness) a uzávěrka online rezervací s příjezdem na dnešek (u ČD 18:00).
- Přehled ID a nastavení z Previo: `node scripts/previo-info.mjs [resort] [od] [do]`.

**Testování**
- `npm run test:platba`: celý tok proti simulované bráně (bez internetu a bez klíčů).
- `npm run dev`: lokální web s funkcemi na http://localhost:8888/cerveny-dvur/rezervace.html. Klíče se berou z `.env` (vzor v `.env.example`).
- Testovací karta iBrány: `4000 0070 0001 0006` (bez 3DS hesla), libovolná budoucí platnost. CVC 200 = zamítnuto, 300 = nedostatek prostředků, jiné CVC = úspěch. Karta `4000 0070 0003 0004` chce 3DS heslo `1234`.
- Klíče ČSOB: pár klíčů se generuje na https://iplatebnibrana.csob.cz/keygen (test) / https://platebnibrana.csob.cz/keygen (ostrý provoz). Veřejné klíče brány jsou v `netlify/lib/csob-keys.mjs`.

**Před ostrým provozem ověřit na testovacím hotelu Previo:** tvar odpovědi `Hotel.getRates` (ceny), zápis platby `invoice/addPayment` (typ dokladu `PREVIO_DOKLAD_KARTA`, výchozí 4 = zálohový doklad) a vystavení zálohového listu.

## Wellness k pobytu – Reservio

Privátní wellness koupené v rezervaci pobytu (doplněk) se rezervuje v Reservio přímo z našeho webu:

- Host si v kroku *Doplňky* zvolí **počet vstupů** (max. podle CMS, pole *Max. počet kusů*) a rovnou může vybrat čas z volných termínů Reservio. Nabízí se jen časy v době pobytu: v den příjezdu od 14:00, v den odjezdu do 10:00 (s pozdním check-outem do 12:00). Když je v době pobytu wellness plné, doplněk nejde přidat.
- Rezervace v Reservio se založí **zdarma** (wellness je zaplacené v pobytu). V poznámce je „Uhrazeno v rámci pobytu“, číslo rezervace z Previo a číslo objednávky webu. Při platbě kartou se rezervace založí po zaplacení, u převodu hned (s poznámkou „Hradí se v rámci zálohy na pobyt“).
- Časy, které host nevybral, si vybere později na stránce s potvrzením rezervace. Jde to jen do počtu zaplacených vstupů (2 vstupy = 2 rezervace).
- Samostatné wellness bez pobytu se dál prodává přes Reservio (platba kartou přes jejich bránu).
- Reservio neumí zrušit rezervaci přes API. Při zrušení pobytu je potřeba zrušit wellness ručně v Reservio.

**Ukázkový režim (bez klíče):** `npm run dev` ho zapne sám, když v `.env` není `RESERVIO_TOKEN`. Wellness pak ukáže vymyšlené volné časy (pá a so odpoledne „obsazeno“) a do Reservio se nic nezapisuje. Na náhledu Netlify ho zapne proměnná `RESERVIO_DEMO=1`. Na produkci ji nenastavujte.

**Testování s ostrým tokenem:** `RESERVIO_JEN_CIST=1` (v `.env` je zapnuté) načítá živé volné časy, ale rezervace se do Reservio nezapisují, jen se vypíšou do konzole. Na produkci tuhle proměnnou nenastavujte.

**Nastavení**
1. Na Netlify: `RESERVIO_TOKEN` (token od podpory Reservio, tarif Pro) a `RESERVIO_BUSINESS_ID`.
2. Lokálně s tokenem v `.env` vypíše `node scripts/reservio-sluzby.mjs` ID podniku a ID služeb.
3. V CMS u doplňku (např. *Privátní wellness 90 min*) vyplnit **Reservio ID služby**. *Privátní wellness 90 min* je napojené na službu „Pro ubytované - Privátní wellness 90 minut“. Bez něj doplněk funguje jako dřív (čas domluví recepce).

**Ověřit s ostrým tokenem:** že Reservio přijme cenu 0 (`cost`), a formát filtru data u `availability/booking-slots`.

## Dárkové poukazy – prodej online přes Comgate (Červený dvůr)

- **Stránka** `cerveny-dvur/poukazy.html` (skript `assets/poukazy.js`): zákazník vybere variantu (Restaurace, Wellness, Wellness + restaurace, Wellness + restaurace + ubytování, Jen hodnota), počet, jméno obdarovaného a doručení (e-mail / vyzvednutí na recepci / dárkové balení poštou), zaplatí přes Comgate.
- **Pobytové balíčky jako poukaz**: varianta „Pobytový balíček“ (`zdroj: balicky`) nabízí aktivní balíčky z CMS s cenou z Previo (`data/balicky-ceny.json`, generuje build). Obdarovaný vybírá 2–5 nocí; cena = příplatek balíčku + (cena z Previo − příplatek) / min. nocí × noci, zaokrouhleno na desítky nahoru. Termín podle volné kapacity, v dražších termínech doplatek (na poukazu i v podmínkách). Sezónní balíček platí nejdéle do konce nabídky; balíček bez ceny z Previo se nenabízí.
- **Katalog, ceny, doručení a FAQ** v CMS: *Červený dvůr – resort → Dárkové poukazy* (`cerveny-dvur/data/poukazy.json`). Položka bez ceny se nenabízí. Cenu vždy počítá server z katalogu.
- **PDF poukaz** se skládá z grafických šablon `cerveny-dvur/poukazy/sablony/*.pdf` (titulní strana + strana s poukazem) a vepíše se do nich jméno, platnost a číslo poukazu (`netlify/lib/poukazy.mjs`). Varianty bez vlastní grafiky (`prepis: true`) používají univerzální stranu 4 z `wellness.pdf` – zakryje se „– Standard (privátní wellness)“ a vepíše se název varianty a co obsahuje.
- **Po zaplacení**: číslo poukazu `CD-XXXX-XXXX`, platnost 12 měsíců, PDF e-mailem kupujícímu (Resend – `RESEND_API_KEY`, odesílatel `POUKAZY_EMAIL_FROM`, doména musí být v Resend ověřená) a upozornění recepci přes Netlify formulář **poukaz** (příjemce nastavit v Netlify → Forms → Notifications). PDF jde stáhnout i na děkovné stránce.
- **Evidence**: zatím v úložišti objednávek (Netlify Blobs, `typ: "poukaz"`) + e-mail recepci. Previo ani Reservio neumí poukaz založit přes API – recepce poukaz při uplatnění zaúčtuje ručně. Později se poukazy propíšou do portálu (branch `portal-vybaveni`).
- **Comgate** (`netlify/lib/comgate.mjs`, REST API v2): `COMGATE_MERCHANT_ID`, `COMGATE_SECRET`, `COMGATE_ENV=test|prod`. V klientském portálu Comgate nastavit *URL pro předání výsledku platby* na `https://nordmoraviaresorts.cz/.netlify/functions/comgate` – jedna adresa pro celý obchod, podle objednávky předá poukazům (`poukaz-comgate`), později i rezervacím (push – ověří se secret a stav se vždy vyžádá z API). Návratovou URL posíláme u každé platby. Lokálně bez přístupů běží ukázkový režim (platba se jen předstírá).
- **Testy**: `npm run test:poukazy`.

## Obchodní a storno podmínky

V patičce všech stránek Červeného dvora je odkaz **Obchodní a storno podmínky**. Otevře se z něj okno, stejně jako odkaz u souhlasu v rezervaci.

- Se zapnutým Previo (`PREVIO_LIVE=1`) se storno pravidla i doplňující text berou z Previo (`Hotel.getConditions`, funkce `netlify/functions/podminky.mjs`). Web pak říká totéž co voucher a storno věta jde i do souhrnu rezervace.
- Bez Previo, nebo když neodpoví, se použije text z CMS: *Rezervace → Obchodní a storno podmínky*.
- **Zpracování osobních údajů**: text se vyplňuje v CMS (*Rezervace → Zpracování osobních údajů*). Dokud je prázdný, odkaz se nezobrazí.

## Rezervační komponenta (všechny resorty)

Rezervace s platbou a wellness je jedna sdílená komponenta: `assets/booking/booking.js` a `assets/booking/booking.css`. Používá ji **Červený dvůr** i **Vila Republika** (místo okna Previa) a stejně ji později dostane **Soutok Kouty**.

**Co komponenta dělá:** termín (kalendář) → apartmány a sazby → doplňky (wellness s počtem vstupů a výběrem času z Reservia) → údaje a platba (karta ČSOB / převod) → výsledek. Ceny a volné apartmány počítá vždy server (`/.netlify/functions/rezervace?resort=…`): živě z Previa, jinak z ceníku v CMS.

**Vzhled** bere z webu, na kterém je: CSS proměnné `--navy --navy-2 --paper --red --red-2 --ink --muted --line --disp --body` a tlačítka `.btn` / `.btn.red`. Oba weby je mají, takže komponenta vypadá v každém resortu „jeho“ barvami a písmem.

**Data resortu (CMS):**
- `<resort>/data/rezervace.json` obsahuje ceník (`typy`, volitelně `ceny_osoby` = cena podle počtu osob), `sazby` (Se snídaní / Bez snídaně, Flexibilní / Nevratná −10 %), doplňky (wellness s `reservio_sluzba` a `max_ks`), platbu a podmínky.
- `<resort>/data/apartmany.json` obsahuje fotky, popisy a počet osob. Ceník páruje apartmány podle **názvu**.
- `nastaveni.json` obsahuje kontakt a odkaz na Reservio. Volitelně `balicky.json`.

**Proměnné prostředí** podle resortu. Bez přípony = Červený dvůr, přípona `_VR` = Vila Republika:
`PREVIO_LIVE_VR`, `PREVIO_API_KEY_VR` (jinak společný), `PREVIO_HOTEL_ID_VR` (výchozí 758539), `RESERVIO_TOKEN_VR`, `RESERVIO_BUSINESS_ID_VR`. ČSOB je společná (oba resorty provozuje Mori Reality s.r.o.).

**Netlify formuláře** (e-maily recepci): Červený dvůr `rezervace` a `platba`, Vila `rezervace-vila-republika` a `platba-vila-republika`. Upozornění zapněte v Netlify pro každý zvlášť, aby šla na správnou recepci.

**Nový resort (např. Soutok Kouty):**
1. Do `netlify/lib/resorty.mjs` přidat záznam (id, název, přípona proměnných, Previo hotel, check-in/out, stránka rezervace) a import jeho dat.
2. Vytvořit `<resort>/data/rezervace.json` (vzor: Vila) a sekci v CMS.
3. Na stránku rezervace dát `<link … booking.css>`, `<div id="nmr-booking" data-resort="<id>"></div>`, skripty `datepicker.js` + `booking.js` a skryté Netlify formuláře `rezervace-<id>` a `platba-<id>` (vzor: `vila-republika/rezervace.html`).
4. Ověřit: `npm run test:platba`.

**Vila Republika – co doplnit:**
- Cenu apartmánu **Prvorepublikový** (v den převzetí z Previa byl obsazený, dokud nemá cenu, rezervace ho nenabízí).
- Telefon recepce v CMS (bez něj komponenta ukazuje e-mail).
- Ověřit `sleva_primo` (5 %): ceník je převzatý z Previa jako cena „na portálech“.

## Větší skupiny a křížový prodej

- **Dva apartmány:** od 5 hostů (nebo když se skupina nevejde do jednoho apartmánu) nabídne rezervace i kombinace dvou apartmánů, třeba 2× Komfort pro 4 + 4 osoby. Cena je součet obou, v Previu se založí jedna skupinová rezervace se dvěma pokoji. Dva stejné apartmány se nabídnou jen tehdy, když jsou volné dvakrát (v ceníku pole *Počet apartmánů*).
- **Křížový prodej pobytu:** když v resortu nic nevyjde (ani dva apartmány), ukáže se nabídka ostatních resortů na stejný termín s odkazem na jejich rezervaci. Opravdové „plno“ pozná web až s napojeným Previem. Do té doby se křížový prodej ukáže hlavně u velkých skupin.
- **Křížový prodej wellness:** doplněk wellness má v CMS pole *Alternativa v jiném resortu* a *Mimo provoz*. Když je wellness v době pobytu plné nebo mimo provoz (např. nejde vířivka), nabídne se wellness ve druhém resortu. Host si ho přidá k pobytu (cena podle Reservia toho resortu) a čas se zarezervuje v Reserviu druhého resortu s poznámkou, kde host bydlí.
- Měření v dataLayer: `cross_sell_zobrazeno`, `cross_sell_klik`, `cross_sell_wellness_zobrazeno`, `cross_sell_wellness_klik`.

## Rezervace: formulář Previo, nebo vlastní

Dokud v CMS (*Nord Moravia Resorts → Nastavení → Rezervace*) není zapnutý **Vlastní rezervační formulář s platbou**, ukazují stránky `rezervace.html` původní formulář Previo (iframe `booking.previo.app`, parametry podle https://help.previo.app/cs/doc/novy-reservation/):
- barva = šablona Previo z nastavení resortu (*Barva formuláře Previo*, např. `bordo`, `dark`) – vlastní HEX barvu Previo nepovoluje;
- termín z vyhledávání na webu (`?od=&do=`) se předá jako `arrival`/`departure`, počet dospělých jako `numberOfAdults`;
- balíček z webu (`?balicek=`) otevře přímo balíček v Previo podle pole „Previo ID balíčku (stayId)“;
- měření: Previo volá `reservationPlusStepEvent` → do dataLayer jdou `previo_krok` a po vytvoření rezervace `rezervace_odeslana`.

Vlastní formulář jde vyzkoušet i při vypnutém přepínači: `rezervace.html?formular=vlastni`.

## Tři domény

Jeden web na Netlify, tři domény: `nordmoraviaresorts.cz` (NMR + Kouty), `resortcervenydvur.cz` (složka `cerveny-dvur/`), `vila-republika.cz` (složka `vila-republika/`).
1. V Netlify přidat `resortcervenydvur.cz`, `www.resortcervenydvur.cz`, `vila-republika.cz`, `www.vila-republika.cz` jako domain aliases.
2. Nastavit `DOMENY_RESORTU` a znovu nasadit: `cerveny-dvur` = jen Červený dvůr, `cerveny-dvur,vila-republika` (nebo `1`) = oba. Resort, který v proměnné není, zůstává na nordmoraviaresorts.cz/<složka>/ s noindex.
3. Přepnout DNS domén resortů na Netlify.

Přepisy domén a staré adresy (301) jsou v `netlify.toml`. `scripts/domeny.mjs` při nasazení převede odkazy mezi weby, canonical, JSON-LD a sitemapy a vygeneruje `_redirects` (stránky resortů na NMR → 301 na doménu resortu). `assets/nmr-common.js` totéž dělá v prohlížeči pro odkazy vykreslené skripty. Na náhledech (deploy preview) a lokálně zůstává vše relativní.

**Soft release (bez `DOMENY_RESORTU`):** stránky `/cerveny-dvur/` a `/vila-republika/` na nordmoraviaresorts.cz dostanou při nasazení hlavičku `X-Robots-Tag: noindex` (soubor `_headers`) a vypadnou ze sitemapy, aby Google nebral kopie jako duplicitu starých webů. Po zapnutí domén se to samo zruší.

## Aktuality (blog) – všechny resorty

Sdílená komponenta `assets/aktuality/aktuality.js` + `aktuality.css`. Běží na **Červeném dvoře**, na Vile a v Koutech se zapne stejně.

- **Obsah:** `<resort>/data/aktuality.json`, v CMS *Červený dvůr – aktuality*. Článek = nadpis, datum, perex, fotka, text (markdown), volitelně tlačítko s odkazem.
- **Publikovat** vypnuto = koncept. Článek s datem v budoucnu se ukáže až ten den (po dalším nasazení / načtení stránky).
- **Zobrazit na úvodní stránce:** na úvodu resortu se ukážou max. 3 nejnovější zaškrtnuté. Žádný zaškrtnutý = sekce se na úvodu vůbec nezobrazí.
- **Adresy:** seznam `aktuality.html`, článek `aktuality.html?clanek=<slug>` (slug z nadpisu, nebo vlastní v CMS). Článek si sám nastaví titulek, popis, og:image a JSON-LD `BlogPosting` (sdílení na Facebooku z prohlížeče funguje; roboti bez JavaScriptu vidí předgenerovaný seznam s perexy).
- Měření: `cteni_aktuality` (s `clanek`).

**Zapnutí na dalším resortu (Vila, Kouty):**
1. `<resort>/data/aktuality.json` s `{"aktuality": []}`.
2. V `admin/config.yml` zkopírovat blok `cd_aktuality` (jiné `name`, `label`, `file`).
3. Stránka `<resort>/aktuality.html` (vzor `cerveny-dvur/aktuality.html` – hlavička s třídou `always`, v `<main>` jen `<section data-nmr-aktuality="seznam" data-resort="…">`).
4. Na úvod `<section data-nmr-aktuality="uvod" hidden></section>` a skript `../assets/aktuality/aktuality.js`.
5. Stránku přidat do `PAGES` v `scripts/prerender.mjs` a do `sitemap.xml`, odkaz do patičky.

Vzhled bere z proměnných webu (`--navy --paper --red --ink --muted --line --disp --body`, Kouty `--ink --stone --sand`) a tříd `.wrap .kicker h2.title .btn`. Volitelné atributy: `data-limit`, `data-kicker`, `data-nadpis` (`*slovo*` = zvýraznění), `data-perex`, `data-src`, `data-stranka`.


## Portál vlastníka (`/portal-vlastnika`) a backoffice týmu (`/backoffice`)

Soupis vybavení každého apartmánu (s fotkami), doplňování a výměny podle čl. 7 Smlouvy o zajištění využití,
odsouhlasení vlastníkem, podklad pro započtení proti úplatě. Data jsou v **Supabase** (Postgres + přihlášení + fotky).
Dokud Supabase není nastavené, stránka běží jako **ukázka s fiktivními daty** (vynutit lze i adresou `?demo=1` – na předvádění týmu).

**Role** (oprávnění hlídá databáze – RLS a práva na sloupce, ne stránka):

| Role | Vidí |
|---|---|
| vlastník | své jednotky: soupis, pobyty, hlášení závad, dokumenty, souhlasy |
| recepce | Dnes, pobyty vlastníků (potvrzení), závady, příručka pro recepci, zácvik, systémy, ke kterým má přístup. **Nevidí** úplaty, budoucí vlastníky, vyúčtování, výplaty, dokumenty, finance, reporty ani postupy jen pro provozní |
| úklid | Dnes, úklid a inventura, závady, příručka, zácvik |
| údržba | Dnes, závady a úkoly, sklad, příručka, zácvik |
| vedoucí restaurace | Dnes, report restaurace, závady, sklad, příručka, zácvik |
| provozní | vše v přiřazených objektech vč. vyúčtování, checklistů, reportů a zácviku |
| správce | vše + finance (zisk/ztráta), jednotky, pozvánky, objekty |

**Moduly:**
- *Pobyty vlastníků* – čerpání vlastních nocí (Rapotín 5 v hlavní sezóně + 5 mimo, čl. 5 odst. 2; Vila/Kouty 14 ročně – nastavitelné u objektu i jednotky),
  jiný / větší pokoj nebo jiný objekt za příplatek (rozdíl referenčních cen kategorií v tabulce `kategorie`), úklid po pobytu, snížení úplaty za noci nad limit.
  Výpočet dělá databáze (`spocitat_pobyt`), recepce potvrzuje po kontrole v Previo.
- *Závady a údržba* – náhrada WhatsApp skupiny: fotka → přiřazení → termín → hotovo s fotkou po opravě; komentáře a historie; vlastník hlásí ze svého apartmánu.
- *Úklid a inventura* – uklízečka na mobilu označí jen to, co chybí / je poškozené; vznikne závada, případně výdej ze skladu.
- *Sklad* – prádlo, náhradní vybavení, spotřební a údržbový materiál, minima, pohyby (kdo, kam).
- *Objednávky* – návrh vzniká z „Doplnit do všech“ a z docházejících zásob; po doručení se faktura rozpočítá na apartmány (cena vlastníkovi se nikdy nezvýší nad oznámenou) a naskladní.
- *Výplaty* – podklad pro účetní: úplata − vybavení − pobyty − snížení ± opravy = k výplatě, export CSV, uzavření měsíce, označení vyplacených.
- *Budoucí vlastníci* – kupující se SoSBK, termín předání, kuchyň v ceně a klimatizace u jednotky (Apartmány → Upravit, Soupisy).
- *Dokumenty* – smlouvy, protokoly, pojistky (vlastník nahrává sám), revize; hlídání konce platnosti.

**Řízení provozu** (`provoz.js`, migrace `005_rizeni.sql`, `006_role_zacvik.sql`):
- *Dnes* – první obrazovka každé role: checklisty na dnešek, upozornění (urgentní a přiřazené závady, příjezdy vlastníků, docházející sklad, nepřečtené postupy, zácvik). Vedení vidí plnění checklistů týmu za 7 dní.
- *Příručka* – postupy, procesy a manuály na jednom místě, zápis jako jednoduchý text (nadpisy, odrážky, kroky). Každý postup má roli, verzi a termín revize; zaměstnanec potvrdí „Přečetl/a jsem“, po změně textu znovu. „Návrh“ vidí jen vedení. Kategorie *Role a kompetence* = co kdo dělá a co smí rozhodnout sám (recepce: kompenzace do 10 % / 1 000 Kč, pozdní odjezd do 12:00, …).
- *Checklisty* – opakované úkoly (denně / týdně / měsíčně…) pro jednotlivé role, s body vyžadujícími hodnotu (teplota, chlor). Nesplněné vidí provozní.
- *Zácvik* – plán prvního týdne pro každou roli (přečíst postupy, přístupy, stínování, samostatná směna). Postupy se odškrtnou samy, dokončení potvrzuje provozní/mentor (nováček sám ne).
- *Reporty* – týdenní report restaurace (vedoucí restaurace) a ubytování / wellness / akcí (provozní): čísla bez DPH → food cost %, mzdy %, průměrná útrata, obsazenost, ADR, RevPAR; co se povedlo, nepovedlo, co potřebují od vedení.
- *Finance* (jen správce) – zisk/ztráta po měsících, objektech a střediscích. Zdroj: ruční zadání nebo CSV z účetnictví; dokud nejsou, odhad z reportů a úplat vlastníkům. Měsíce bez tržeb se do výsledku nepočítají.
- *Zisk a ztráta* (Finance, `sprava.js`, migrace `013`) – výsledovka měsíce bez DPH: tržby, náklady z dokladů po střediscích, pravidelné platby, úplaty vlastníkům. Co v měsíci chybí, vypíše nad tabulkou a výsledek označí za předběžný. Náklad patří do měsíce podle plnění (u dokladu pole *Náklad patří do měsíce*).
- *Pravidelné platby* – nájem a jiné stálé náklady se zadají jednou a počítají každý měsíc; když přijde doklad od stejného dodavatele, použije se doklad. U splátek jde do nákladů jen úrok, jistina je pod výsledkem.
- *Energie a voda* – odběrná místa (číslo měřidla, EAN, záloha) spravuje správce, odečty zapisuje i provozní.
- *Lidé a přístupy* – správce přidá uživatele, změní roli a resorty nebo přístup odebere. Vlastní účet si odebrat nemůže.
- *Systémy* – katalog systémů (Previo, Reservio, Dotykačka, Digitoo, Smartkey, …) a kdo má jaký přístup. **Bez hesel** – hesla patří do správce hesel (Bitwarden / 1Password Teams); při odchodu kolegy podle tabulky změnit hesla sdílených účtů.
- *Odkazy* – rozcestník tabulek a složek na Google Disku, dokud se nepřesunou do portálu.
- *Nový objekt (Kouty)* – Lidé a přístupy → Objekty → zkopírovat checklisty z Rapotína (`kopirovat_sablony`). Postupy bez objektu platí všude.

### Zprovoznění (jednorázově, ~20 min)
1. **Supabase** – https://supabase.com → New project, region **Frankfurt (eu-central-1)** (odkaz „Need a specific region?“), silné heslo k DB si uložit. Data access: „Enable Data API“ zapnout, „Grant API access to new tables automatically“ nechat vypnuté (práva dávají migrace), „Enable RLS on new tables automatically“ zapnout.
2. **SQL Editor** → postupně vložit a spustit: `supabase/migrations/001_vybaveni.sql`, `002_storage.sql`, `003_provoz.sql`, `004_budouci_vlastnici.sql`,
   `005_rizeni.sql`, `006_role_zacvik.sql`, `007_ukoly.sql`, `008_finance_import.sql`, `009_doklady.sql`, `010_prava_server.sql`, `011_fotky_jednotek.sql`, `012_uklidy.sql`, `013_uzivatele_vysledovka.sql`, `014_provozovatele.sql`, `015_smlouvy_vyuctovani.sql`, pak `supabase/seed.sql` (objekty + standardy), `supabase/seed_rapotin_jednotky.sql` (39 jednotek Rapotína dle prohlášení vlastníka, bez jmen), `supabase/seed_rapotin_fotky.sql` (fotky bytů 1, 3, 4, 19, 20)
   a `supabase/seed_vzory.sql` (obecné vzorové postupy, checklisty a plány zácviku – označené „vzor“, upravit na míru).
   Jména vlastníků a úplaty (`vlastnici_rapotin_SOUKROME.sql`) a firemní postupy, odkazy na Disk a katalog systémů (`prirucka_a_odkazy_SOUKROME.sql`)
   se nahrávají mimo git – repozitář je veřejný.
   ⚠️ `006` odebírá zaměstnancům čtení citlivých sloupců `jednotky` (úplata, budoucí vlastník). Pokud by pozdější migrace dělala `grant … on all tables`, musí blok práv na sloupce z `006` zopakovat.
3. **Authentication → URL Configuration:** Site URL `https://nordmoraviaresorts.cz`, Redirect URLs přidat
   `https://nordmoraviaresorts.cz/portal-vlastnika` a `https://nordmoraviaresorts.cz/backoffice` (a případně `https://*--nordmoraviaresorts.netlify.app/**` pro náhledy).
4. **Authentication → Sign In / Providers → Email:** vypnout „Allow new users to sign up“ (účty vznikají jen pozvánkou).
5. **E-maily:** výchozí odesílání Supabase má nízký hodinový limit – pro ostrý provoz v *Authentication → Emails → SMTP Settings*
   zadat SMTP (např. Resend: host `smtp.resend.com`, port 465, uživatel `resend`, heslo = Resend API klíč, odesílatel
   `finance@nordmoraviaresorts.cz`; doménu je potřeba v Resend ověřit přes DNS). Šablony „Magic Link“ a „Invite user“ přeložit do češtiny, např.:
   *Předmět:* `Přihlášení do portálu vlastníků` · *Text:* `Dobrý den, pro přihlášení do portálu vlastníků Nord Moravia Resorts klikněte: <a href="{{ .ConfirmationURL }}">Přihlásit se</a>`
6. **Netlify → Environment variables:** `SUPABASE_URL`, `SUPABASE_ANON_KEY` (Project Settings → API Keys: anon / publishable),
   `SUPABASE_SERVICE_ROLE_KEY` (service_role / secret – jen sem!), `RESEND_API_KEY`. Pak redeploy.
7. **První správce:** v Supabase *Authentication → Users → Invite user* (svůj e-mail), pak v SQL Editoru:
   `insert into public.clenstvi (tenant_id, uzivatel_id, role) select 'nmr', id, 'spravce' from public.uzivatele where email = '<váš e-mail>';`
8. Přihlásit se na `/backoffice` → **Apartmány**: přidat apartmány (dostanou soupis dle standardu) a v detailu bytu pozvat vlastníka;
   v **Lidé a přístupy** pozvat tým (recepce, úklid, údržba, restaurace, provozní). Novému člověku pak v záložce **Zácvik** zahájit zácvik. V **Standard vybavení** nahrát fotky – ukážou se jako ilustrační ve všech apartmánech objektu.
9. (Doporučeno) automatické lhůty – *Database → Extensions → pg_cron* zapnout a spustit:
   `select cron.schedule('vybaveni-lhuty', '15 6 * * *', $$select public.zpracovat_lhuty()$$);`

### Provozovatelé (více klientů v jedné databázi)
- Každá tabulka má `tenant_id`, doplňuje ho databáze sama. Restriktivní pravidlo `izolace_tenanta` pustí jen data provozovatele, ve kterém člověk právě pracuje; odkaz na cizí záznam zastaví složené cizí klíče.
- `clenstvi` = kdo, u koho a v jaké roli. Kdo patří k více provozovatelům, přepíná v menu u svého jména.
- Nový klient: `insert into tenanti (id, nazev)`, resorty v `objekty` s jeho `tenant_id`, správce přes `pripravene_role` nebo `clenstvi`.
- **Nová tabulka** musí mít `tenant_id`, trigger `a_tenant`, pravidlo `izolace_tenanta` a složené klíče. Po každé migraci spustit `supabase/testy/izolace_tenantu.sql` (skončí hláškou TEST OK a vše vrátí zpět).
- Netlify funkce se service klíčem pravidla obcházejí: filtrovat podle `kdo.tenant_id` a `kdo.objekty` z `volajici()`. Přístupy v proměnných prostředí patří provozovateli `PORTAL_TENANT` (výchozí `nmr`).

### Smlouvy a vyúčtování vlastníkům
- Model, úplata i počet nocí patří ke smlouvě bytu (`smlouvy`, platnost od–do, bez překryvů), ne k resortu. Dočasné výjimky jsou v `smlouvy_akce`. Bez vlastních nocí platí nastavení resortu.
- Částky počítá databáze (`vyuctovani_radky`), portál je zobrazuje. Začátek, konec nebo změna smlouvy uprostřed měsíce se počítá poměrně po dnech.
- `uzavrit_mesic` uloží pevný otisk do `vyuctovani`. Ten už nejde změnit ani smazat; chyba se napraví zápisem do `vyuctovani_opravy` v dalším měsíci. Záporný výsledek se převádí dál.
- Podíl z tržeb a pool jdou zatím jen zapsat, výplata se u nich nepočítá.
- Po změně výpočtu spustit `supabase/testy/vyuctovani.sql`.
- V portálu to obsluhuje `smlouvy.js` (ES modul).

### Pravidla a lhůty
- Limity jsou u každého objektu v tabulce `objekty` (`rocni_limit`, `limit_polozka`, `lhuta_namitka`, `lhuta_vyzva`, `drobne_opravy`) – po podpisu finální smlouvy je stačí přepsat.
- Návrh nad limit a výzva k výměně odcházejí vlastníkovi e-mailem (`/.netlify/functions/portal-upozorneni`). **Lhůta pro tichý souhlas začíná běžet až odesláním e-mailu**; bez něj se nic samo neschválí.
- Každá změna stavu se zapisuje do `udalosti_historie` (kdo, kdy) – pro případné spory.
- Fotky jsou v soukromém úložišti `vybaveni`, zobrazují se přes dočasné podepsané odkazy.

### Úkoly (náhrada Trella) a úkoly z e-mailů
- Záložka **Úkoly**: nástěnka podle stavu (Nové → Řeší se → Čeká se → Ke kontrole → Hotovo) nebo podle plánu (Dnes / Tento týden / Tento měsíc / Později).
  Pohledy Moje, Zadal(a) jsem, Ke kontrole, Vše (vedení), Soukromé (vidí jen autor). Když úkol dokončí někdo jiný než zadavatel, jde zadavateli ke kontrole – hlídá to databáze.
- **E-maily → úkoly**: `integrace/gmail-ukoly.gs` (Google Apps Script v Gmailu správce, návod v hlavičce souboru) + funkce `portal-ukoly`.
  První e-mail lidem z týmu (v poli Komu) = úkol, odpovědi ve vlákně = komentáře, odpověď „Hotovo“ od řešitele = ke kontrole. `[info]` nebo FYI v předmětu = bez úkolu.
  Netlify: `UKOLY_EMAIL_SECRET` (dlouhý náhodný řetězec, stejný jako ve skriptu).
- Ranní souhrn úkolů e-mailem (po–so 7:00, `portal-ukoly-souhrn`, vypnout `UKOLY_SOUHRN=0`), e-mail řešiteli o novém úkolu z portálu.
- Převod z Trella: soukromý `trello_import_SOUKROME.sql` (otevřené karty, hotové ne). Migrace `007_ukoly.sql`.

### Finance – tržby automaticky
Tržby wellness se berou z **Reservio** (`RESERVIO_TOKEN`, `RESERVIO_BUSINESS_ID`, Vila s příponou `_VR`; DPH `WELLNESS_DPH`, výchozí 21).
`portal-finance-sync` každou noc načte tržby za aktuální a minulý měsíc: **Previo** (ubytování podle nocí v měsíci, bez DPH – `PREVIO_DPH`, výchozí 12)

**Úklidy a Previo** (`netlify/lib/uklid-previo.mjs`, testy `npm run test:uklid`)

`portal-uklid-sync` každých 15 minut přes den načte z Previa pokoje a rezervace na 14 dní dopředu a z odjezdů založí úklidy (u delších pobytů i průběžné). Přidá i potvrzené pobyty vlastníků. Změněný odjezd úklid posune, zrušená rezervace zruší jen úklid, který ještě nezačal. Z rezervace se ukládá jen pokoj, časy a počet hostů, žádná jména.

Zapnutí:
1. `PREVIO_API_KEY` (Vila `PREVIO_API_KEY_VR`, jinak společný) s právem na `rooms` a `Hotel.searchReservations`.
2. V portálu Úklid → Nastavení → Pokoje v Previo: načíst pokoje, zkontrolovat návrh a uložit párování. Sám se spáruje jen pokoj s přesně stejným názvem.
3. Až plán sedí, `PREVIO_UKLID_ZAPIS=1` (Vila `PREVIO_UKLID_ZAPIS_VR=1`): „Uklizeno“ se propíše do Previa jako uklizeno, se zapnutou kontrolou vedoucí jako inspekce, vrácený úklid jako neuklizeno. Co se nepovede, zkusí další synchronizace. `PREVIO_JEN_CIST=1` zápis vypíná.

**Ověřit při prvním spuštění:** zápis stavu pokoje na jednom volném pokoji (proti ostrému Previu zatím nezkoušeno).
a **Dotykačka** (proměnné níže). Ve Financích je log a tlačítko „Zkusit nanečisto“ – při prvním spuštění zkontrolovat čísla proti Previu a Dotykačce.
Dotykačka: `DOTYKACKA_REFRESH_TOKEN` + `DOTYKACKA_CLOUD_ID` (Dotykačka → Doplňky → API, nebo podle https://docs.api.dotypos.com/authorization), volitelně `DOTYKACKA_OBJEKT`, `DOTYKACKA_STREDISKA`.
Migrace `008_finance_import.sql`. Náklady jdou do Financí z Dokladů.

### Doklady a náklady (náhrada Platební tabulky) – fáze 1
- Migrace `009_doklady.sql`: číselník firem, **pevný číselník středisek** (s aliasy pro import a vazbou na středisko ve Financích), tabulka `doklady`,
  přílohy (fotky účtenek v úložišti `d/<doklad>/…`), historie. Nové role **asistentka** (kontroluje, zapisuje platby) a **ucetni** (jen čte).
- Stav: ke kontrole → zkontrolováno (asistentka) → schváleno (správce) → zaplaceno → odesláno do Flexi. Kdo smí co, hlídá databáze.
  Středisko „Mzdy a odměny“ je důvěrné – provozní ho nevidí. Duplicita (stejný VS + částka + dodavatel) se při vložení označí upozorněním.
- Import historie: `python3 scripts/doklady_import.py tabulka.xlsx --objekt rapotin --firma mori-reality --duverne "jména" > doklady_SOUKROME.sql`
  (xlsx = Soubor → Stáhnout → Microsoft Excel). Normalizuje střediska, doplní chybějící data, vynechá součty a příjmy, vypíše duplicity. Výstup NEDÁVAT DO GITU.
- Další fáze: QR platby a hromadný příkaz (pole pro QR už jsou), odeslání do ABRA Flexi, Digitoo, náklady poolu Kouty a vybavení na apartmán, archiv PDF na Google Disk.

### Funkce
`portal-config` (veřejné URL + anon klíč), `portal-pozvat` (pozvánky, jen správce), `portal-upozorneni` (e-maily vlastníkům, provozní/správce).
