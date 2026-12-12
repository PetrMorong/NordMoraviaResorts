set portal.tenant = 'nmr';   -- provozovatel, kterému data patří (migrace 014)
-- Obecné vzory postupů a checklistů z praxe hotelů a apartmánových resortů.
-- Jsou označené jako „vzor“ – upravte je na míru (kontakty, limity, místa) a pak zrušte označení.
-- Spustit po migracích 005 a 006. Neobsahuje žádné firemní ani osobní údaje.

insert into public.postupy (kategorie, nazev, obsah, role, odpovida, vzor, revize_do) values ($q$recepce$q$, $q$Příjezd hosta (check-in)$q$, $q$Cíl: host je do 5 minut ubytovaný, ví vše podstatné a cítí se vítaný.

## Před příjezdem (den předem)
1. V Previu zkontroluj příjezdy na zítřek – počet osob, čas příjezdu, platba, poznámky (dětská postýlka, pes, alergie).
2. Hostům bez uhrazené platby pošli platební odkaz.
3. Pošli zprávu s instrukcemi k příjezdu (adresa, parkování, kód / recepce, Wi-Fi).
4. Ověř, že je apartmán zkontrolovaný (checklist *Kontrola apartmánu před příjezdem*).

## Při příjezdu
1. Pozdrav, představ se, nabídni pomoc se zavazadly.
2. Ověř rezervaci a totožnost – **doklad totožnosti všech dospělých** (evidence ubytovaných / cizinecká policie u cizinců).
3. Vyber **místní poplatek z pobytu**, pokud není v ceně, a doplatek za pobyt.
4. Vysvětli: Wi-Fi, snídaně (čas, místo), wellness (rezervace, pravidla), parkování, check-out do 10:00, kontakt na recepci.
5. Nabídni doplňkové služby (privátní wellness, večeře v restauraci, balíčky) – jedna věta, nevnucovat.
6. Předej klíč / kód a doprovoď nebo ukaž cestu.

## Po příjezdu
- Do 1 hodiny se zeptej (zprávou), jestli je vše v pořádku – problém vyřešený hned = dobrá recenze.
- Cokoliv nefunkčního nahlas v portálu → **Závady** (s fotkou).$q$, array['recepce']::text[], 'Provozní', true, current_date + 180);
insert into public.postupy (kategorie, nazev, obsah, role, odpovida, vzor, revize_do) values ($q$recepce$q$, $q$Odjezd hosta (check-out)$q$, $q$1. Den před odjezdem připomeň čas odjezdu (10:00) a nabídni pozdní odjezd za příplatek, pokud to obsazenost dovolí.
2. Zkontroluj, že je pobyt **zaplacený celý** (minibar, wellness, restaurace na pokoj).
3. Převezmi klíč, poděkuj, zeptej se na spokojenost. Spokojeného hosta požádej o recenzi.
4. Předej informaci úklidu (Previo / portál) – pokoj je volný.
5. Úklid při úklidu provede **inventuru v portálu** (Úklid → apartmán). Chybějící nebo poškozené věci se samy založí jako závada.
6. Škodu způsobenou hostem nahlas **do 7 dnů** (kauce / Booking nárok) – fotky jsou nutné.$q$, array['recepce', 'uklid']::text[], 'Provozní', true, current_date + 180);
insert into public.postupy (kategorie, nazev, obsah, role, odpovida, vzor, revize_do) values ($q$uklid$q$, $q$Úklid apartmánu po odjezdu – standard$q$, $q$Orientační čas: 1+kk 40 min, 2+kk 55 min, rodinný 75 min. Pořadí je důležité – shora dolů, od čistého ke špinavému.

1. **Vyvětrej**, rozsviť, zkontroluj zapomenuté věci (→ *Ztráty a nálezy*).
2. **Odpadky** vynést, koše vymýt, nové sáčky.
3. **Prádlo** – stáhnout povlečení a ručníky, zkontrolovat skvrny / poškození (poškozené dát stranou a nahlásit).
4. **Kuchyň** – nádobí umýt a uložit, lednice a mikrovlnka uvnitř, linka, varná deska, dřez, kávovar (vylít, vyčistit).
5. **Koupelna** – WC, umyvadlo, sprcha (vodní kámen), zrcadlo, baterie do lesku, vlasy z odpadů.
6. **Prach** – všechny vodorovné plochy, vypínače, kliky, ovladač TV (dezinfekce).
7. **Postel** – čisté prádlo, napnuté, polštáře dle standardu.
8. **Podlahy** – vysát, vytřít (od okna ke dveřím).
9. **Doplnit** – toaletní papír, mýdlo, šampon, káva/čaj, utěrky, ručníky dle počtu osob.
10. **Inventura v portálu** – označit jen to, co chybí / je poškozené. Hotovo.
11. Závěrečná kontrola očima hosta ze dveří: vůně, světlo, nic nepatří předchozímu hostovi.$q$, array['uklid']::text[], 'Provozní', true, current_date + 180);
insert into public.postupy (kategorie, nazev, obsah, role, odpovida, vzor, revize_do) values ($q$uklid$q$, $q$Kontrola apartmánu před příjezdem$q$, $q$Inspekci dělá jiný člověk než ten, kdo uklízel (nebo provozní namátkou 1 z 5 apartmánů).

- Teplota v apartmánu (zima 21–22 °C), vyvětráno, vůně.
- Postel bez vlasů a skvrn, ručníky podle počtu hostů.
- Koupelna bez vlasů a vodního kamene, toaletní papír 2 role.
- Kuchyň – lednice prázdná a čistá, nádobí kompletní.
- Funkční světla, TV + ovladač, Wi-Fi heslo na místě.
- Informační kniha pro hosty na místě a aktuální.
- Okna a podlaha bez šmouh, koše prázdné.
- Klíč / kód funguje.

Co nesedí, opravit hned; opakovaný problém nahlásit provozní.$q$, array['recepce', 'uklid']::text[], 'Provozní', true, current_date + 180);
insert into public.postupy (kategorie, nazev, obsah, role, odpovida, vzor, revize_do) values ($q$recepce$q$, $q$Stížnost hosta$q$, $q$Pravidlo: stížnost je šance udělat z naštvaného hosta stálého. Postup **N-O-V-É**:

1. **Naslouchej** – nech hosta domluvit, nepřerušuj, neobhajuj se.
2. **Omluv se** – „Mrzí mě to, že to tak bylo.“ (omluva za zážitek, ne přiznání viny)
3. **Vyřeš** – zeptej se, co by mu pomohlo. Navrhni řešení hned:
   - recepce / vedoucí směny smí bez schválení: výměna pokoje, dárek (nápoj, snídaně), sleva **do 10 % z pobytu**,
   - víc → zavolej provozní.
4. **Evidence** – zapiš do portálu (Závady nebo poznámka do reportu): co, kdy, jak vyřešeno.
5. **Ozvi se znovu** – před odjezdem se zeptej, jestli je vše v pořádku.

Nikdy: hádat se, slibovat co nejde splnit, řešit to přes hosta s kolegou.$q$, array['recepce', 'restaurace']::text[], 'Provozní', true, current_date + 180);
insert into public.postupy (kategorie, nazev, obsah, role, odpovida, vzor, revize_do) values ($q$recepce$q$, $q$Ztráty a nálezy$q$, $q$1. Nalezenou věc vyfoť, zapiš (apartmán, datum, kdo našel) a ulož do krabice Ztráty a nálezy na recepci.
2. Doklady, peníze, šperky, elektronika → hned provozní, uložit pod zámek.
3. Host se ozve → ověř popis, zašli na jeho náklady (dobírka / platba předem) nebo předej osobně.
4. Neozve-li se: jídlo a kosmetika ihned pryč, oblečení 3 měsíce, cennosti 1 rok (pak dle zákona – obec).$q$, array['recepce', 'uklid']::text[], 'Provozní', true, current_date + 180);
insert into public.postupy (kategorie, nazev, obsah, role, odpovida, vzor, revize_do) values ($q$finance$q$, $q$Uzávěrka dne – tržby a pokladna$q$, $q$1. Spočítej hotovost v pokladně a porovnej se stavem v pokladní knize / pokladním systému.
2. Každý příjem hotovosti musí být **nejdřív zapsaný jako příjem** – původ hotovosti musí být vždy dohledatelný.
3. Uzavři terminál (denní uzávěrka) a ulož výpis.
4. Rozdíl nad 100 Kč zapiš s vysvětlením a nahlas provozní.
5. Doklady za výdaje dne vyfoť a ulož do složky firmy (Přijaté faktury / Doklady).
6. V checklistu *Uzávěrka dne* vyplň hotovost a tržbu.$q$, array['recepce', 'restaurace']::text[], 'Provozní', true, current_date + 180);
insert into public.postupy (kategorie, nazev, obsah, role, odpovida, vzor, revize_do) values ($q$wellness$q$, $q$Wellness – denní provoz a kontrola vody$q$, $q$Vířivka a sauna podléhají **provoznímu řádu schválenému KHS** – limity a četnost měření ber z něj. Záznamy se musí uchovávat.

## Ráno před otevřením
1. Změř a zapiš (checklist *Wellness – ranní kontrola*): teplotu vody, pH, volný chlor, průhlednost.
2. Hodnota mimo limit provozního řádu → **neotevírat**, upravit chemii, znovu změřit, nahlásit provozní.
3. Sauna: zapnout s předstihem, zkontrolovat kameny, lavice, teploměr, kbelík s naběračkou.
4. Čisté ručníky a prostěradla, doplněná voda na pití.

## Během dne
- Po každé privátní rezervaci: vyčistit lavice, vynést ručníky, zkontrolovat vířivku (vlasy, nečistoty).

## Večer
- Sauna vypnout, vyvětrat, podlahy dezinfikovat, prádlo do praní.
- Zapsat počet návštěv / rezervací do reportu.$q$, array['recepce', 'udrzba']::text[], 'Provozní', true, current_date + 180);
insert into public.postupy (kategorie, nazev, obsah, role, odpovida, vzor, revize_do) values ($q$udrzba$q$, $q$Havárie a urgentní závady$q$, $q$Havárie = teče voda, nejde elektřina, nefunguje topení v zimě, host se nedostane do apartmánu, plyn.

1. **Zajisti bezpečí** – uzavři vodu (hlavní uzávěr: *doplnit místo*), vypni jistič, větrej při zápachu plynu a volej 150.
2. **Zavolej** údržbě (*doplnit telefon*), nedostupná-li → provozní → správce.
3. **Založ závadu v portálu jako Urgentní** s fotkou – všichni ví, že se řeší.
4. Hostovi nabídni náhradní apartmán / řešení; zapiš do závady.
5. Po opravě fotka „po“ a krátký popis, co se stalo a co tomu příště zabrání.

Kontakty (doplnit): instalatér, elektrikář, topenář, zámečník, dodavatel internetu, správce SVJ.$q$, array[]::text[], 'Provozní', true, current_date + 180);
insert into public.postupy (kategorie, nazev, obsah, role, odpovida, vzor, revize_do) values ($q$bezpecnost$q$, $q$Požár, úraz, evakuace$q$, $q$- **Požár:** zachraň osoby, volej **150 / 112**, uhas jen malý požár hasicím přístrojem, vypni elektřinu, evakuuj po únikových cestách na shromaždiště (*doplnit místo*), spočítej hosty podle Previa.
- **Úraz:** první pomoc, při vážném stavu **155**, lékárnička: *doplnit místo*. Zapiš do knihy úrazů.
- **Únikové cesty** musí být vždy volné, nouzové osvětlení funkční (měsíční checklist).
- Každý nový kolega musí znát umístění hasicích přístrojů, hlavních uzávěrů a lékárničky – je to součást nástupu.$q$, array[]::text[], 'Provozní', true, current_date + 180);
insert into public.postupy (kategorie, nazev, obsah, role, odpovida, vzor, revize_do) values ($q$restaurace$q$, $q$Restaurace – otevření a uzavření směny$q$, $q$## Otevření
1. Kontrola teplot chladicích zařízení (checklist HACCP).
2. Příprava mise en place, kontrola zásob na směnu, denní nabídka a alergeny na tabuli.
3. Kontrola sálu – stoly, ubrusy, toalety, hudba, světlo, teplota.
4. Brífink se směnou (5 min): rezervace, akce, co je dnes potřeba prodat, kdo co dělá.

## Uzavření
1. Uzávěrka pokladny a terminálu (postup *Uzávěrka dne*).
2. Zbytky označit datem, uložit; co nevydrží, zapsat do odpisů.
3. Úklid kuchyně podle sanitačního plánu, vynést odpad.
4. Objednávky na další den (dodavatelé: *doplnit*).
5. Krátká poznámka do týdenního reportu (co se povedlo / nepovedlo).$q$, array['restaurace']::text[], 'Provozní', true, current_date + 180);
insert into public.postupy (kategorie, nazev, obsah, role, odpovida, vzor, revize_do) values ($q$restaurace$q$, $q$Restaurace – HACCP a alergeny$q$, $q$- **Příjem zboží:** kontrola teploty chlazeného zboží, data spotřeby, neporušeného obalu; nevyhovující vrátit a zapsat.
- **Skladování:** FIFO (první dovnitř, první ven), vše označené datem otevření, syrové a hotové odděleně.
- **Teploty:** chlazení a mražení zapisovat denně (checklist *HACCP – teploty*), mimo limit → přesunout zboží, nahlásit.
- **Alergeny:** u každého jídla povinně uvádět **14 alergenů** (číselně v menu), personál musí umět odpovědět, na dotaz ukázat složení.
- **Hygiena:** čistý pracovní oděv, mytí rukou, zdravotní průkazy platné u všech v kuchyni a obsluze.
- Kritické body a limity jsou v HACCP dokumentaci provozovny – *doplnit odkaz*.$q$, array['restaurace']::text[], 'Provozní', true, current_date + 180);
insert into public.postupy (kategorie, nazev, obsah, role, odpovida, vzor, revize_do) values ($q$restaurace$q$, $q$Restaurace – inventura a food cost$q$, $q$Cíl: vědět každý měsíc, kolik nás stojí suroviny na 100 Kč tržby.

1. Inventura poslední den v měsíci po uzavření (sklad, lednice, bar) – množství × nákupní cena.
2. **Spotřeba surovin** = počáteční zásoba + nákupy v měsíci − konečná zásoba.
3. **Food cost %** = spotřeba surovin ÷ tržba jídla bez DPH × 100. Orientačně: kuchyně 28–35 %, nápoje 20–30 %.
4. Zapiš do **Reportu restaurace** (tržby, nákupy, inventura, odpisy, hodiny personálu) – portál spočítá food cost a mzdové náklady.
5. Odchylka > 3 procentní body od cíle → najít příčinu (ceny dodavatelů, porce, odpisy, krádeže, chybné účtování).$q$, array['restaurace', 'provozni']::text[], 'Provozní', true, current_date + 180);
insert into public.postupy (kategorie, nazev, obsah, role, odpovida, vzor, revize_do) values ($q$recepce$q$, $q$Odpovídání na recenze$q$, $q$- Odpověz na **každou** recenzi (Booking, Google, Airbnb) do **48 hodin**.
- Pozitivní: poděkuj jménem, zmiň konkrétní detail z recenze, pozvi znovu (2–3 věty).
- Negativní: poděkuj, omluv se za zážitek, věcně vysvětli / napiš co už jste změnili, nabídni kontakt (finance@ / recepce). Nikdy se nehádej – odpověď čtou budoucí hosté.
- Opakující se výtky zapiš do reportu – jsou podkladem pro změny (vybavení, úklid, snídaně).$q$, array['recepce']::text[], 'Provozní', true, current_date + 180);
insert into public.postupy (kategorie, nazev, obsah, role, odpovida, vzor, revize_do) values ($q$lide$q$, $q$Nástup nového kolegy$q$, $q$První den:
- Prohlídka objektu: únikové cesty, hasicí přístroje, hlavní uzávěry vody a elektřiny, lékárnička.
- Přístupy: portál (pozvánka v Lidé a přístupy), Previo / pokladna dle role, klíče.
- Přečíst postupy své role v **Příručce** a potvrdit „přečteno“.
- Představit tým a komu volat při problému.

První týden: práce ve dvojici, na konci krátké zhodnocení. Do 1 měsíce: samostatně, zpětná vazba od provozní.$q$, array['provozni']::text[], 'Provozní', true, current_date + 180);
insert into public.postupy (kategorie, nazev, obsah, role, odpovida, vzor, revize_do) values ($q$vlastnici$q$, $q$Komunikace s vlastníky apartmánů$q$, $q$- Oficiální kontakt pro vlastníky: **finance@nordmoraviaresorts.cz** – vše písemně.
- Vybavení, výměny a doplnění řeší portál (čl. 7 smlouvy) – vlastník vidí důvod, cenu a doklad.
- Návrhy nad limit a výzvy odcházejí e-mailem z portálu; **lhůta běží až od odeslání**.
- Žádosti o vlastní pobyty potvrzovat do 2 pracovních dnů (po kontrole v Previu).
- Vyúčtování / výplaty: uzavřít měsíc v portálu po odeslání plateb – vlastníci ho uvidí.
- Na dotazy odpovídat do 2 pracovních dnů, i když jen „řešíme, ozveme se do …“.$q$, array['provozni']::text[], 'Provozní', true, current_date + 180);
insert into public.postupy (kategorie, nazev, obsah, role, odpovida, vzor, revize_do) values ($q$finance$q$, $q$Nákupy a schvalování výdajů$q$, $q$- Ke **každému výdaji musí existovat doklad** (faktura, účtenka). Doklad hned vyfotit / uložit do složky firmy.
- Nákup nad limit své karty / nad 5 000 Kč → předem schválit u provozní.
- Platby se zadávají v bankovnictví **k autorizaci**; autorizuje oprávněná osoba.
- Opakované nákupy (prádlo, vybavení, spotřební materiál) jdou přes **Sklad → Objednávky** v portálu – vidíme, co se kupuje a kam to šlo.
- Převody mezi firmami skupiny vždy s poznámkou „Zápůjčka – název společnosti“.$q$, array['recepce', 'restaurace', 'udrzba']::text[], 'Provozní', true, current_date + 180);
insert into public.postupy (kategorie, nazev, obsah, role, odpovida, vzor, revize_do) values ($q$recepce$q$, $q$Recepce – telefon, e-mail a zprávy$q$, $q$- **Telefon:** zvednout do 3 zazvonění. „Resort Červený dvůr, recepce, u telefonu [jméno], dobrý den, jak vám mohu pomoci?“ (u jiného objektu jeho název).
- **E-mail a zprávy z portálů:** odpověď **do 2 hodin** v pracovní době. Rezervační dotaz = co nejrychleji, rozhoduje o prodeji.
- Vždy oslovit jménem, podepsat se, nabídnout konkrétní další krok („Mohu vám termín rovnou zarezervovat?“).
- Nevíš → „Ověřím to a do hodiny se ozvu“ – a ozvi se. Zapiš do předávky.
- Hromadné dotazy (akce, svatby, firmy) předat obchodu / provozní, nic neslibovat.
- **Nikdy** nesdělovat: kdo je ubytovaný, údaje vlastníků apartmánů, hesla, kódy od dveří po telefonu neověřeným osobám.$q$, array['recepce']::text[], 'Provozní', true, current_date + 180);
insert into public.postupy (kategorie, nazev, obsah, role, odpovida, vzor, revize_do) values ($q$recepce$q$, $q$Recepce – rezervace, platby a storno v Previu$q$, $q$- Rezervaci zakládej vždy v **Previu** (ne do sešitu, ne jen do e-mailu). Jedna rezervace = kompletní kontakt, počet osob, cena, způsob platby, poznámky.
- **Cena:** podle ceníku v Previu. Ceny nastavuje revenue management – recepce je **nemění**.
- **Platba:** záloha / platební odkaz hned při rezervaci; bez platby rezervace neplatí (lhůta dle podmínek).
- **Storno:** podle storno podmínek v Previu. Výjimku (vrácení peněz mimo podmínky) schvaluje **jen provozní**.
- **Přímá rezervace** = výhoda pro hosta (cena nižší než na portálech, sleva na privátní wellness) – vždy nabídnout.
- Změnu rezervace z Bookingu dělej v extranetu Bookingu (ne jen v Previu), jinak vznikne overbooking.$q$, array['recepce']::text[], 'Provozní', true, current_date + 180);
insert into public.postupy (kategorie, nazev, obsah, role, odpovida, vzor, revize_do) values ($q$recepce$q$, $q$Recepce – evidence ubytovaných a poplatky$q$, $q$- Každý ubytovaný **dospělý** musí být v evidenci (Previo) s údaji z dokladu.
- **Cizinci** – hlášení cizinecké policii (Ubyport) **do 3 pracovních dnů** od příjezdu.
- **Místní poplatek z pobytu** – vybrat a zapsat (osvobození jen dle vyhlášky obce, doložit).
- Měsíční statistiku ubytovaných pro ČSÚ vyplňuje provozní (podklady z Previa).
- Údaje hostů jsou osobní údaje – netisknout zbytečně, nefotit na soukromý telefon, nenechávat na pultu.$q$, array['recepce']::text[], 'Provozní', true, current_date + 180);
insert into public.postupy (kategorie, nazev, obsah, role, odpovida, vzor, revize_do) values ($q$recepce$q$, $q$Recepce – wellness a doplňkové služby$q$, $q$- Privátní wellness se rezervuje v rezervačním systému wellness (Reservio / Bookio podle objektu) – vždy s kontaktem a platbou.
- Mezi rezervacemi je čas na úklid (dle nastavení systému) – nepřeplňovat.
- Při předání hostovi: pravidla (bez skla, sprcha před vstupem, děti jen s dospělým, čas konce), kde jsou ručníky.
- Po skončení: kontrola, úklid nebo předání úklidu, závada → portál.
- Restaurace, snídaně, balíčky: nabídnout, předat objednávku dál (rezervace stolu, počet snídaní na další den).$q$, array['recepce']::text[], 'Provozní', true, current_date + 180);
insert into public.postupy (kategorie, nazev, obsah, role, odpovida, vzor, revize_do) values ($q$recepce$q$, $q$Recepce – předávka směny$q$, $q$Na konci každé směny napiš předávku (sdílený kanál / sešit recepce) v pořadí:
1. **Příjezdy a odjezdy**, které nejsou vyřízené (platba, pozdní příjezd, speciální přání).
2. **Otevřené požadavky hostů** a komu co bylo slíbeno a do kdy.
3. **Závady** – zda jsou zapsané v portálu.
4. **Pokladna** – stav, rozdíly.
5. **Co čeká na provozní** (schválení, stížnosti, výjimky).
Ranní směna si předávku přečte jako první bod checklistu *Otevření recepce*.$q$, array['recepce']::text[], 'Provozní', true, current_date + 180);
insert into public.postupy (kategorie, nazev, obsah, role, odpovida, vzor, revize_do) values ($q$recepce$q$, $q$Recepce – pobyty vlastníků apartmánů$q$, $q$- Žádosti vlastníků o vlastní pobyt chodí do portálu (**Pobyty vlastníků**).
- Postup: ověř volno v Previu → založ blokaci „vlastník“ → v portálu **Potvrdit** a zapiš číslo rezervace z Previa. Když termín nejde, **Nelze** a navrhni jiný.
- Vyřídit **do 2 pracovních dnů**.
- Vlastníkovi nesdělujeme obsazenost ani ceny jiných apartmánů, ani údaje jiných vlastníků. Dotazy na vyúčtování a peníze → finance@ / provozní.$q$, array['recepce']::text[], 'Provozní', true, current_date + 180);
insert into public.postupy (kategorie, nazev, obsah, role, odpovida, vzor, revize_do) values ($q$role$q$, $q$Role a kompetence: Recepční$q$, $q$## Poslání
Host se cítí vítaný od prvního kontaktu po odjezd; rezervace, platby a evidence jsou v pořádku; nic se neztratí mezi směnami.

## Odpovídá za
- příjezdy a odjezdy, evidenci ubytovaných, místní poplatek, hlášení cizinců
- telefon, e-mail, zprávy z portálů (odpověď do 2 h)
- rezervace v Previu, platby a zálohy, pokladnu a uzávěrku směny
- rezervace wellness, prodej doplňkových služeb
- předávku směny, zápis závad do portálu
- potvrzování pobytů vlastníků (po kontrole v Previu)

## Smí rozhodnout sama
- kompenzaci nespokojenému hostovi do **10 % ceny pobytu** (max. 1 000 Kč) nebo nápoj / snídani zdarma
- pozdní odjezd do 12:00 zdarma, pokud pokoj nikdo nečeká
- výměnu apartmánu za stejnou nebo nižší kategorii
- drobný nákup z pokladny do 500 Kč (s dokladem)

## Musí schválit provozní
- vyšší kompenzaci, vrácení peněz, storno mimo podmínky
- upgrade do vyšší kategorie zdarma, změny ceníku a výjimky z podmínek
- cokoliv kolem akcí, svateb, firem a skupin nad 10 osob

## Nesmí
- měnit ceny a podmínky v Previu / na portálech
- sdělovat údaje o hostech, vlastnících, hesla a kódy
- mazat rezervace (jen stornovat se zápisem důvodu)

## Eskalace
1. provozní objektu → 2. správce. Havárie: postup *Havárie a urgentní závady*.

## Jak poznáme, že to jde dobře
odpověď na dotazy do 2 h · hodnocení „personál“ na Bookingu ≥ 9,0 · rozdíl v pokladně 0 · splněné checklisty směny · žádný host bez evidence.$q$, array['recepce']::text[], 'Provozní', true, current_date + 180);
insert into public.postupy (kategorie, nazev, obsah, role, odpovida, vzor, revize_do) values ($q$role$q$, $q$Role a kompetence: Úklid (housekeeping)$q$, $q$## Poslání
Apartmán je pro každého hosta dokonale čistý, kompletní a včas připravený.
## Odpovídá za
úklid podle standardu, výměnu prádla, doplnění spotřebního materiálu, **inventuru v portálu** po každém odjezdu, nahlášení závad a ztrát.
## Smí rozhodnout sama
vyřadit poškozené prádlo, doplnit věc ze skladu (zapsat výdej), upravit pořadí úklidů podle příjezdů.
## Musí řešit s recepcí / provozní
pozdní odjezdy, nalezené cenné věci, větší poškození (fotka + závada).
## Nesmí
pouštět do apartmánu cizí osoby, brát si věci hostů ani nalezené věci.
## Jak poznáme, že to jde dobře
apartmán připravený do 15:00 · žádná stížnost na čistotu · inventura u 100 % odjezdů.$q$, array['uklid']::text[], 'Provozní', true, current_date + 180);
insert into public.postupy (kategorie, nazev, obsah, role, odpovida, vzor, revize_do) values ($q$role$q$, $q$Role a kompetence: Údržba$q$, $q$## Poslání
Všechno funguje; závady jsou opravené rychle a host je nevidí.
## Odpovídá za
závady v portálu (převzít, opravit, fotka po opravě), pravidelné obchůzky, technologie (topení, voda, wellness, zámky), drobné opravy, sklad údržbového materiálu.
## Smí rozhodnout sám
opravu do 2 000 Kč materiálu, objednání servisu při havárii.
## Musí schválit provozní
opravu nad 2 000 Kč, výměnu spotřebiče, zásah dodavatele mimo havárii.
## Jak poznáme, že to jde dobře
urgentní závady do 4 h · běžné do 3 dnů · splněné týdenní obchůzky.$q$, array['udrzba']::text[], 'Provozní', true, current_date + 180);
insert into public.postupy (kategorie, nazev, obsah, role, odpovida, vzor, revize_do) values ($q$role$q$, $q$Role a kompetence: Vedoucí restaurace$q$, $q$## Poslání
Restaurace je zisková, hosté se vracejí, kuchyně splňuje hygienu.
## Odpovídá za
provoz restaurace a snídaní, směny personálu, nákupy a inventuru, HACCP, alergeny, ceny jídel (v rámci food cost cílů), **týdenní report** v portálu.
## Smí rozhodnout sama
nákupy surovin v rámci rozpočtu, denní nabídku, kompenzaci hostovi do 500 Kč, rozpis směn.
## Musí schválit provozní / vedení
změny cen a menu, nové dodavatele, investice do vybavení, přesčasy nad plán.
## Jak poznáme, že to jde dobře
food cost v cíli (kuchyně 28–35 %) · mzdy do 30 % tržeb · hodnocení restaurace ≥ 4,5 · report odevzdaný každé pondělí.$q$, array['restaurace']::text[], 'Provozní', true, current_date + 180);
insert into public.postupy (kategorie, nazev, obsah, role, odpovida, vzor, revize_do) values ($q$role$q$, $q$Role a kompetence: Provozní$q$, $q$## Poslání
Objekt běží bez chaosu: lidé ví co dělat, hosté i vlastníci jsou spokojení, čísla jsou vidět.
## Odpovídá za
tým objektu (směny, zácvik, kontrola checklistů), příručku a postupy, závady a dodavatele, vlastníky apartmánů (vybavení, pobyty, vyúčtování), sklad a objednávky, **měsíční report** a uzavření výplat.
## Smí rozhodnout
kompenzace a výjimky z podmínek, výdaje dle schváleného rozpočtu, výběr dodavatelů do 20 000 Kč.
## Musí schválit správce
investice, nábor a mzdy, změny smluv s vlastníky, výdaje nad rozpočet.
## Jak poznáme, že to jde dobře
splněné checklisty ≥ 90 % · zaškolení noví lidé do 2 týdnů · report do 3. dne v měsíci · žádné neřešené závady starší 7 dnů.$q$, array['provozni']::text[], 'Provozní', true, current_date + 180);

insert into public.checklisty (objekt_id, nazev, role, frekvence, den, cas, polozky, vzor) values ('rapotin', $q$Otevření recepce$q$, 'recepce', 'denne', null, $q$do 8:00$q$, $q$["Přečíst předávku / zprávy z noci", "Previo: dnešní příjezdy a odjezdy, nezaplacené pobyty", "Portál: urgentní závady, žádosti vlastníků", "Kontrola apartmánů na dnešní příjezdy (zkontrolováno?)", "Recepce uklizená, světla, hudba, teplota"]$q$::jsonb, true);
insert into public.checklisty (objekt_id, nazev, role, frekvence, den, cas, polozky, vzor) values ('rapotin', $q$Uzávěrka dne$q$, 'recepce', 'denne', null, $q$po 20:00$q$, $q$[{"text": "Hotovost v pokladně (Kč)", "hodnota": true}, {"text": "Tržba dne – terminál (Kč)", "hodnota": true}, "Doklady za výdaje uložené", "Zítřejší příjezdy připravené, instrukce odeslané", "Předávka pro ranní směnu"]$q$::jsonb, true);
insert into public.checklisty (objekt_id, nazev, role, frekvence, den, cas, polozky, vzor) values ('rapotin', $q$Wellness – ranní kontrola$q$, 'recepce', 'denne', null, $q$před otevřením$q$, $q$[{"text": "Teplota vody vířivky (°C)", "hodnota": true}, {"text": "pH", "hodnota": true}, {"text": "Volný chlor (mg/l)", "hodnota": true}, "Voda čirá, bez nečistot", "Sauna zapnutá a čistá", "Ručníky a prostěradla doplněné"]$q$::jsonb, true);
insert into public.checklisty (objekt_id, nazev, role, frekvence, den, cas, polozky, vzor) values ('rapotin', $q$HACCP – teploty$q$, 'restaurace', 'denne', null, $q$při otevření$q$, $q$[{"text": "Lednice 1 (°C)", "hodnota": true}, {"text": "Lednice 2 (°C)", "hodnota": true}, {"text": "Mrazák (°C)", "hodnota": true}, "Zboží označené datem, nic prošlého", "Alergeny na denní nabídce"]$q$::jsonb, true);
insert into public.checklisty (objekt_id, nazev, role, frekvence, den, cas, polozky, vzor) values ('rapotin', $q$Obchůzka společných prostor$q$, 'udrzba', 'tydne', 1, $q$pondělí$q$, $q$["Chodby a schodiště – světla, čistota", "Venkovní prostory a parkoviště", "Technická místnost – kotel/čerpadlo bez chybových hlášek, žádný únik", "Odpady – kontejnery vyvezené", "Zámky a vstupní dveře"]$q$::jsonb, true);
insert into public.checklisty (objekt_id, nazev, role, frekvence, den, cas, polozky, vzor) values ('rapotin', $q$Kontrola skladu prádla$q$, 'uklid', 'tydne', 5, $q$pátek$q$, $q$["Spočítat povlečení, prostěradla, osušky, ručníky (Sklad → Stav)", "Poškozené prádlo vyřadit", "Co je pod minimem, nahlásit provozní"]$q$::jsonb, true);
insert into public.checklisty (objekt_id, nazev, role, frekvence, den, cas, polozky, vzor) values ('rapotin', $q$Pokladní kniha a doklady účetní$q$, 'provozni', 'mesicne', 10, $q$do 10. dne$q$, $q$["Pokladní kniha za minulý měsíc uzavřená a sedí s doklady", "Odesláno účetní", "Doklady za minulý měsíc ve složkách firmy"]$q$::jsonb, true);
insert into public.checklisty (objekt_id, nazev, role, frekvence, den, cas, polozky, vzor) values ('rapotin', $q$Report provozu za minulý měsíc$q$, 'provozni', 'mesicne', 3, $q$do 3. dne$q$, $q$["Report ubytování vyplněný (Řízení → Reporty)", "Report wellness / akcí vyplněný", "Co potřebuji od vedení – sepsané"]$q$::jsonb, true);
insert into public.checklisty (objekt_id, nazev, role, frekvence, den, cas, polozky, vzor) values ('rapotin', $q$Týdenní report restaurace$q$, 'restaurace', 'tydne', 1, $q$pondělí$q$, $q$["Tržby a počet hostů za minulý týden", "Nákupy surovin a hodiny personálu", "Co se povedlo / nepovedlo – zapsané v portálu"]$q$::jsonb, true);
insert into public.checklisty (objekt_id, nazev, role, frekvence, den, cas, polozky, vzor) values ('rapotin', $q$Měsíční inventura restaurace$q$, 'restaurace', 'mesicne', 28, $q$konec měsíce$q$, $q$["Inventura skladu, lednic a baru", "Hodnota zásob zapsaná do reportu", "Odpisy za měsíc zapsané"]$q$::jsonb, true);
insert into public.checklisty (objekt_id, nazev, role, frekvence, den, cas, polozky, vzor) values ('rapotin', $q$Bezpečnost – měsíční kontrola$q$, 'udrzba', 'mesicne', 15, $q$15. v měsíci$q$, $q$["Hasicí přístroje na místě, plomba, tlak", "Nouzové osvětlení funguje", "Únikové cesty volné", "Lékárnička doplněná"]$q$::jsonb, true);
insert into public.checklisty (objekt_id, nazev, role, frekvence, den, cas, polozky, vzor) values ('rapotin', $q$Revize a pojistky – kontrola platnosti$q$, 'provozni', 'ctvrtletne', 1, $q$1. v kvartálu$q$, $q$["Portál → Dokumenty: co končí do 3 měsíců", "Objednat revize (elektro, plyn, komíny, hasicí přístroje, vířivka)", "Chybějící pojistky vlastníků – urgovat"]$q$::jsonb, true);
insert into public.checklisty (objekt_id, nazev, role, frekvence, den, cas, polozky, vzor) values ('rapotin', $q$Otevření restaurace$q$, 'restaurace', 'denne', null, $q$při otevření$q$, $q$["Teploty (checklist HACCP) zapsané", "Mise en place a zásoby na směnu", "Denní nabídka a alergeny vyvěšené", "Sál, toalety, hudba, světlo", "Brífink se směnou"]$q$::jsonb, true);
insert into public.checklisty (objekt_id, nazev, role, frekvence, den, cas, polozky, vzor) values ('rapotin', $q$Hlášení cizinců a evidence$q$, 'recepce', 'denne', null, $q$do konce směny$q$, $q$["Všichni dnešní hosté v evidenci s doklady", "Cizinci nahlášení (Ubyport)", "Místní poplatek vybraný a zapsaný"]$q$::jsonb, true);
insert into public.checklisty (objekt_id, nazev, role, frekvence, den, cas, polozky, vzor) values ('vila', $q$Otevření recepce$q$, 'recepce', 'denne', null, $q$do 8:00$q$, $q$["Přečíst předávku / zprávy z noci", "Previo: dnešní příjezdy a odjezdy, nezaplacené pobyty", "Portál: urgentní závady, žádosti vlastníků", "Kontrola apartmánů na dnešní příjezdy (zkontrolováno?)", "Recepce uklizená, světla, hudba, teplota"]$q$::jsonb, true);
insert into public.checklisty (objekt_id, nazev, role, frekvence, den, cas, polozky, vzor) values ('vila', $q$Uzávěrka dne$q$, 'recepce', 'denne', null, $q$po 20:00$q$, $q$[{"text": "Hotovost v pokladně (Kč)", "hodnota": true}, {"text": "Tržba dne – terminál (Kč)", "hodnota": true}, "Doklady za výdaje uložené", "Zítřejší příjezdy připravené, instrukce odeslané", "Předávka pro ranní směnu"]$q$::jsonb, true);
insert into public.checklisty (objekt_id, nazev, role, frekvence, den, cas, polozky, vzor) values ('vila', $q$Wellness – ranní kontrola$q$, 'recepce', 'denne', null, $q$před otevřením$q$, $q$[{"text": "Teplota vody vířivky (°C)", "hodnota": true}, {"text": "pH", "hodnota": true}, {"text": "Volný chlor (mg/l)", "hodnota": true}, "Voda čirá, bez nečistot", "Sauna zapnutá a čistá", "Ručníky a prostěradla doplněné"]$q$::jsonb, true);
insert into public.checklisty (objekt_id, nazev, role, frekvence, den, cas, polozky, vzor) values ('vila', $q$HACCP – teploty$q$, 'restaurace', 'denne', null, $q$při otevření$q$, $q$[{"text": "Lednice 1 (°C)", "hodnota": true}, {"text": "Lednice 2 (°C)", "hodnota": true}, {"text": "Mrazák (°C)", "hodnota": true}, "Zboží označené datem, nic prošlého", "Alergeny na denní nabídce"]$q$::jsonb, true);
insert into public.checklisty (objekt_id, nazev, role, frekvence, den, cas, polozky, vzor) values ('vila', $q$Obchůzka společných prostor$q$, 'udrzba', 'tydne', 1, $q$pondělí$q$, $q$["Chodby a schodiště – světla, čistota", "Venkovní prostory a parkoviště", "Technická místnost – kotel/čerpadlo bez chybových hlášek, žádný únik", "Odpady – kontejnery vyvezené", "Zámky a vstupní dveře"]$q$::jsonb, true);
insert into public.checklisty (objekt_id, nazev, role, frekvence, den, cas, polozky, vzor) values ('vila', $q$Kontrola skladu prádla$q$, 'uklid', 'tydne', 5, $q$pátek$q$, $q$["Spočítat povlečení, prostěradla, osušky, ručníky (Sklad → Stav)", "Poškozené prádlo vyřadit", "Co je pod minimem, nahlásit provozní"]$q$::jsonb, true);
insert into public.checklisty (objekt_id, nazev, role, frekvence, den, cas, polozky, vzor) values ('vila', $q$Pokladní kniha a doklady účetní$q$, 'provozni', 'mesicne', 10, $q$do 10. dne$q$, $q$["Pokladní kniha za minulý měsíc uzavřená a sedí s doklady", "Odesláno účetní", "Doklady za minulý měsíc ve složkách firmy"]$q$::jsonb, true);
insert into public.checklisty (objekt_id, nazev, role, frekvence, den, cas, polozky, vzor) values ('vila', $q$Report provozu za minulý měsíc$q$, 'provozni', 'mesicne', 3, $q$do 3. dne$q$, $q$["Report ubytování vyplněný (Řízení → Reporty)", "Report wellness / akcí vyplněný", "Co potřebuji od vedení – sepsané"]$q$::jsonb, true);
insert into public.checklisty (objekt_id, nazev, role, frekvence, den, cas, polozky, vzor) values ('vila', $q$Týdenní report restaurace$q$, 'restaurace', 'tydne', 1, $q$pondělí$q$, $q$["Tržby a počet hostů za minulý týden", "Nákupy surovin a hodiny personálu", "Co se povedlo / nepovedlo – zapsané v portálu"]$q$::jsonb, true);
insert into public.checklisty (objekt_id, nazev, role, frekvence, den, cas, polozky, vzor) values ('vila', $q$Měsíční inventura restaurace$q$, 'restaurace', 'mesicne', 28, $q$konec měsíce$q$, $q$["Inventura skladu, lednic a baru", "Hodnota zásob zapsaná do reportu", "Odpisy za měsíc zapsané"]$q$::jsonb, true);
insert into public.checklisty (objekt_id, nazev, role, frekvence, den, cas, polozky, vzor) values ('vila', $q$Bezpečnost – měsíční kontrola$q$, 'udrzba', 'mesicne', 15, $q$15. v měsíci$q$, $q$["Hasicí přístroje na místě, plomba, tlak", "Nouzové osvětlení funguje", "Únikové cesty volné", "Lékárnička doplněná"]$q$::jsonb, true);
insert into public.checklisty (objekt_id, nazev, role, frekvence, den, cas, polozky, vzor) values ('vila', $q$Revize a pojistky – kontrola platnosti$q$, 'provozni', 'ctvrtletne', 1, $q$1. v kvartálu$q$, $q$["Portál → Dokumenty: co končí do 3 měsíců", "Objednat revize (elektro, plyn, komíny, hasicí přístroje, vířivka)", "Chybějící pojistky vlastníků – urgovat"]$q$::jsonb, true);
insert into public.checklisty (objekt_id, nazev, role, frekvence, den, cas, polozky, vzor) values ('vila', $q$Otevření restaurace$q$, 'restaurace', 'denne', null, $q$při otevření$q$, $q$["Teploty (checklist HACCP) zapsané", "Mise en place a zásoby na směnu", "Denní nabídka a alergeny vyvěšené", "Sál, toalety, hudba, světlo", "Brífink se směnou"]$q$::jsonb, true);
insert into public.checklisty (objekt_id, nazev, role, frekvence, den, cas, polozky, vzor) values ('vila', $q$Hlášení cizinců a evidence$q$, 'recepce', 'denne', null, $q$do konce směny$q$, $q$["Všichni dnešní hosté v evidenci s doklady", "Cizinci nahlášení (Ubyport)", "Místní poplatek vybraný a zapsaný"]$q$::jsonb, true);

insert into public.zacvik_sablony (role, nazev, polozky) values ('recepce', $q$Zácvik – recepční$q$, $q$[{"den": 1, "typ": "ukol", "text": "Prohlídka objektu: recepce, apartmány, wellness, restaurace, technická místnost"}, {"den": 1, "typ": "ukol", "text": "Bezpečnost: únikové cesty, hasicí přístroje, hlavní uzávěry, lékárnička"}, {"den": 1, "typ": "pristup", "text": "Účty: portál, Previo (recepce), rezervace wellness, e-mail recepce, pokladna/terminál, zámky (PIN)"}, {"den": 1, "typ": "postup", "text": "Přečíst: Role a kompetence: Recepční", "postup": "Role a kompetence: Recepční"}, {"den": 1, "typ": "postup", "text": "Přečíst: Příjezd hosta (check-in)", "postup": "Příjezd hosta (check-in)"}, {"den": 1, "typ": "postup", "text": "Přečíst: Odjezd hosta (check-out)", "postup": "Odjezd hosta (check-out)"}, {"den": 2, "typ": "postup", "text": "Přečíst: Recepce – rezervace, platby a storno v Previu", "postup": "Recepce – rezervace, platby a storno v Previu"}, {"den": 2, "typ": "postup", "text": "Přečíst: Recepce – telefon, e-mail a zprávy", "postup": "Recepce – telefon, e-mail a zprávy"}, {"den": 2, "typ": "postup", "text": "Přečíst: Recepce – evidence ubytovaných a poplatky", "postup": "Recepce – evidence ubytovaných a poplatky"}, {"den": 2, "typ": "postup", "text": "Přečíst: Stížnost hosta", "postup": "Stížnost hosta"}, {"den": 3, "typ": "postup", "text": "Přečíst: Recepce – wellness a doplňkové služby", "postup": "Recepce – wellness a doplňkové služby"}, {"den": 3, "typ": "postup", "text": "Přečíst: Recepce – předávka směny", "postup": "Recepce – předávka směny"}, {"den": 3, "typ": "postup", "text": "Přečíst: Recepce – pobyty vlastníků apartmánů", "postup": "Recepce – pobyty vlastníků apartmánů"}, {"den": 3, "typ": "postup", "text": "Přečíst: Uzávěrka dne – tržby a pokladna", "postup": "Uzávěrka dne – tržby a pokladna"}, {"den": 3, "typ": "postup", "text": "Přečíst: Havárie a urgentní závady", "postup": "Havárie a urgentní závady"}, {"den": 3, "typ": "postup", "text": "Přečíst: Požár, úraz, evakuace", "postup": "Požár, úraz, evakuace"}, {"den": 2, "typ": "stin", "text": "Stínování: 3× check-in a 3× check-out s provozní"}, {"den": 3, "typ": "stin", "text": "Založení, změna a storno rezervace v Previu pod dohledem"}, {"den": 4, "typ": "stin", "text": "Samostatná směna pod dohledem včetně uzávěrky"}, {"den": 5, "typ": "ukol", "text": "Modelová situace: stížnost hosta (s provozní)"}, {"den": 5, "typ": "ukol", "text": "Zpětná vazba od provozní a podpis zácviku"}]$q$::jsonb);
insert into public.zacvik_sablony (role, nazev, polozky) values ('uklid', $q$Zácvik – úklid$q$, $q$[{"den": 1, "typ": "ukol", "text": "Prohlídka objektu, sklad prádla a úklidové komory"}, {"den": 1, "typ": "pristup", "text": "Účty: portál (úklid), Previo – náhled úklidů, PIN do apartmánů"}, {"den": 1, "typ": "postup", "text": "Přečíst: Role a kompetence: Úklid (housekeeping)", "postup": "Role a kompetence: Úklid (housekeeping)"}, {"den": 1, "typ": "postup", "text": "Přečíst: Úklid apartmánu po odjezdu – standard", "postup": "Úklid apartmánu po odjezdu – standard"}, {"den": 1, "typ": "postup", "text": "Přečíst: Kontrola apartmánu před příjezdem", "postup": "Kontrola apartmánu před příjezdem"}, {"den": 1, "typ": "postup", "text": "Přečíst: Ztráty a nálezy", "postup": "Ztráty a nálezy"}, {"den": 1, "typ": "postup", "text": "Přečíst: Požár, úraz, evakuace", "postup": "Požár, úraz, evakuace"}, {"den": 1, "typ": "stin", "text": "Úklid 2 apartmánů ve dvojici"}, {"den": 2, "typ": "ukol", "text": "Inventura v portálu – samostatně, kontrola provozní"}, {"den": 3, "typ": "ukol", "text": "Zpětná vazba a podpis zácviku"}]$q$::jsonb);
insert into public.zacvik_sablony (role, nazev, polozky) values ('udrzba', $q$Zácvik – údržba$q$, $q$[{"den": 1, "typ": "ukol", "text": "Prohlídka: technické místnosti, uzávěry, rozvaděče, wellness technologie"}, {"den": 1, "typ": "pristup", "text": "Účty: portál (údržba), ovládání technologií, zámky"}, {"den": 1, "typ": "postup", "text": "Přečíst: Role a kompetence: Údržba", "postup": "Role a kompetence: Údržba"}, {"den": 1, "typ": "postup", "text": "Přečíst: Havárie a urgentní závady", "postup": "Havárie a urgentní závady"}, {"den": 1, "typ": "postup", "text": "Přečíst: Wellness – denní provoz a kontrola vody", "postup": "Wellness – denní provoz a kontrola vody"}, {"den": 1, "typ": "postup", "text": "Přečíst: Požár, úraz, evakuace", "postup": "Požár, úraz, evakuace"}, {"den": 2, "typ": "ukol", "text": "Převzít a dokončit první závadu v portálu s fotkou po opravě"}, {"den": 5, "typ": "ukol", "text": "Podpis zácviku"}]$q$::jsonb);
insert into public.zacvik_sablony (role, nazev, polozky) values ('restaurace', $q$Zácvik – vedoucí restaurace$q$, $q$[{"den": 1, "typ": "ukol", "text": "Prohlídka kuchyně, skladů, baru"}, {"den": 1, "typ": "pristup", "text": "Účty: portál (restaurace), pokladna Dotykačka, objednávky dodavatelů"}, {"den": 1, "typ": "postup", "text": "Přečíst: Role a kompetence: Vedoucí restaurace", "postup": "Role a kompetence: Vedoucí restaurace"}, {"den": 1, "typ": "postup", "text": "Přečíst: Restaurace – otevření a uzavření směny", "postup": "Restaurace – otevření a uzavření směny"}, {"den": 1, "typ": "postup", "text": "Přečíst: Restaurace – HACCP a alergeny", "postup": "Restaurace – HACCP a alergeny"}, {"den": 2, "typ": "postup", "text": "Přečíst: Restaurace – inventura a food cost", "postup": "Restaurace – inventura a food cost"}, {"den": 2, "typ": "postup", "text": "Přečíst: Uzávěrka dne – tržby a pokladna", "postup": "Uzávěrka dne – tržby a pokladna"}, {"den": 3, "typ": "ukol", "text": "Vyplnit první týdenní report v portálu"}, {"den": 5, "typ": "ukol", "text": "Podpis zácviku"}]$q$::jsonb);
insert into public.zacvik_sablony (role, nazev, polozky) values ('provozni', $q$Zácvik – provozní$q$, $q$[{"den": 1, "typ": "postup", "text": "Přečíst: Role a kompetence: Provozní", "postup": "Role a kompetence: Provozní"}, {"den": 1, "typ": "pristup", "text": "Účty: portál (provozní), Previo admin objektu, bankovnictví k autorizaci, účetní doklady"}, {"den": 2, "typ": "postup", "text": "Přečíst: Komunikace s vlastníky apartmánů", "postup": "Komunikace s vlastníky apartmánů"}, {"den": 2, "typ": "postup", "text": "Přečíst: Nákupy a schvalování výdajů", "postup": "Nákupy a schvalování výdajů"}, {"den": 3, "typ": "ukol", "text": "Projít všechny postupy objektu a označit, co je potřeba aktualizovat"}, {"den": 5, "typ": "ukol", "text": "Podpis zácviku se správcem"}]$q$::jsonb);
