#!/usr/bin/env python3
"""
Import „Platební tabulky“ (Google Sheets → .xlsx) do tabulky doklady v portálu.

Použití:
  python3 scripts/doklady_import.py tabulka.xlsx --objekt rapotin --firma mori-reality > doklady_SOUKROME.sql
  (report s duplicitami a nejasnými řádky jde na stderr)

Výstup obsahuje jména dodavatelů a částky – NEDÁVAT DO GITU. Spustit v Supabase SQL Editoru po migraci 009.
Opakované spuštění nic nezdvojí: řádky z importu se poznají podle zdroj_list + čísla řádku (import_klic).

Co dělá:
- rozpozná oba tvary listů (duben–červenec: sloupec „firma“ a Středisko vpravo; srpen–prosinec: info = středisko)
- středisko z textu podle pevného číselníku (aliasy jako v migraci 009, „vybavení hotel“ = „vybavení hotelu“, ořez mezer),
  zbytek textu jde do poznámky, „ap 39“ / „byt 39“ = apartmán 267/39
- Platil: prázdné = firma, hotově, karta, personál / jméno = náhrada výdajů
- Zaplaceno ✓ = stav zaplaceno, jinak schváleno (historické doklady)
- vynechá součtové a prázdné řádky (bez data nebo částky) a vypíše je
- kontrola duplicit: stejný VS + částka + dodavatel (a bez VS: stejný den + částka + dodavatel)
- mzdy a odměny lidí (mzdy…, výplata…, brigáda…, příplatek, a jména z --duverne) → důvěrné středisko „mzdy“,
  aby je provozní neviděla (původní středisko zůstane v poznámce)
"""
import argparse, datetime as dt, re, sys, unicodedata, collections
import openpyxl

STREDISKA = {
    'kuchyne': ['kuchyň', 'kuchyne', 'kuchyň provoz', 'suroviny', 'potraviny'],
    'bar': ['bar', 'zboží', 'zbozi', 'zboží bar', 'piva', 'nápoje'],
    'kavarna': ['kavárna', 'kavarna'],
    'provoz': ['provoz', 'provozo', 'hotel', 'poplatky', 'doména', 'energie'],
    'ubytovani': ['ubytování', 'ubytovani'],
    'uklid': ['úklid', 'uklid', 'úklidové prostředky', 'prádlo', 'prádelna'],
    'udrzba': ['údržba', 'udrzba', 'údržba provoz', 'deratizace', 'oprava'],
    'reklama': ['reklama', 'marketing'],
    'akce': ['akce'],
    'svatba': ['svatba', 'svatby'],
    'wellness': ['wellness', 'masáže', 'masaze'],
    'vybaveni_hotelu': ['vybavení hotelu', 'vybavení hotel', 'vybaveni hotelu', 'vybaveni hotel', 'vybavení', 'vybavení koutek', 'vybavení masérna', 'vybaveni masérna', 'vybavení wellness', 'vybaveni'],
    'vybaveni_kuchyne': ['vybavení kuchyň', 'vybavení kuchyně', 'vybaveni kuchyne', 'vybavení kavárny', 'vybavení baru'],
    'najem': ['nájem', 'nájmy', 'najem'],
    'sluzby': ['účetní', 'ucetni', 'školení', 'poradce'],
    'mzdy': ['mzdy', 'mzda', 'dpp', 'odměny'],
}
ALIAS = sorted(((a, k) for k, v in STREDISKA.items() for a in v), key=lambda x: -len(x[0]))
MESICE = {'leden': 1, 'únor': 2, 'březen': 3, 'duben': 4, 'květen': 5, 'červen': 6, 'červenec': 7, 'srpen': 8, 'září': 9, 'říjen': 10, 'listopad': 11, 'prosinec': 12}


def norm(s):
    s = unicodedata.normalize('NFC', str(s or '')).replace('\xad', '').replace(' ', ' ')
    return re.sub(r'\s+', ' ', s).strip()


def stredisko(text):
    """→ (kód | None, zbytek textu, apartmán | None)"""
    t = norm(text).lower().rstrip('?!.').strip()
    if not t:
        return None, '', None
    ap = None
    m = re.search(r'\b(?:ap|apt|apartmán|byt)\.?\s*(\d{1,2})\b', t)
    if m:
        ap = m.group(1)
        t = (t[:m.start()] + t[m.end():]).strip(' ,-')
    for a, k in ALIAS:
        if t == a or t.startswith(a + ' ') or t.startswith(a + ',') or t.startswith(a + ' -'):
            return k, norm(text)[len(a):].strip(' ,-?') if t != a else '', ap
    return None, norm(text), ap


def cislo(v):
    if v is None or v == '':
        return None
    if isinstance(v, (int, float)):
        return float(v)
    s = norm(v).replace(' ', '').replace('Kč', '').replace(',', '.')
    try:
        return float(s)
    except ValueError:
        return None


def text_id(v):
    """VS / účet / banka: čísla z tabulky bývají float (742406407.0)."""
    if v is None or v == '':
        return None
    if isinstance(v, float) and v.is_integer():
        v = int(v)
    s = norm(v).replace(' ', '')
    return s or None


def datum(v):
    if isinstance(v, dt.datetime):
        return v.date()
    if isinstance(v, dt.date):
        return v
    if isinstance(v, (int, float)) and 40000 < v < 60000:          # sériové číslo data z Excelu / Sheets
        return dt.date(1899, 12, 30) + dt.timedelta(days=int(v))
    m = re.match(r'^\s*(\d{1,2})[.:]\s*(\d{1,2})[.:]\s*(\d{4})', str(v or ''))
    try:
        return dt.date(int(m.group(3)), int(m.group(2)), int(m.group(1))) if m else None
    except ValueError:
        return None

KONEC = re.compile(r'^(sum z cena|celkový součet|výdaje celkem|příjmy?|středisko|info|tržba)\b', re.I)


def platil(v, extra):
    t = norm(v).lower()
    if not t:
        m = re.match(r'^platil[a]?\s+(.+)$', norm(extra).lower())
        return ('personal', m.group(1).strip().capitalize()) if m else ('firma', None)
    if t.startswith('hotov') or t.startswith('hoto'):
        return 'hotove', None
    if t.startswith('karta'):
        return 'karta', None
    if t in ('personál', 'personal', 'zaměstnanec'):
        return 'personal', None
    if re.match(r'^[a-zá-ž]+\s*$', t) or re.match(r'^[A-ZÁ-Ž]{1,3}\b', norm(v)):
        return 'personal', norm(v).split(' ')[0].capitalize() if len(norm(v).split(' ')[0]) > 2 else norm(v).split(' ')[0]
    return 'firma', None


def sql(v):
    if v is None:
        return 'null'
    if isinstance(v, bool):
        return 'true' if v else 'false'
    if isinstance(v, (int, float)):
        return repr(round(v, 2))
    if isinstance(v, (dt.date, dt.datetime)):
        return f"'{v.isoformat()}'"
    return "'" + str(v).replace("'", "''") + "'"


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('xlsx'); ap.add_argument('--objekt', default='rapotin'); ap.add_argument('--firma', default='mori-reality')
    ap.add_argument('--prefix-jednotky', default='267/')
    ap.add_argument('--duverne', default='', help='čárkou oddělená jména (dodavatel začíná) → středisko mzdy, např. "novák,svobodová"')
    a = ap.parse_args()
    mzdy_re = re.compile(r'^(mzd|výplat|odměn|dpp\b|brig|svatba brig|.*\bpříplatek\b' + ''.join('|' + re.escape(j.strip().lower()) for j in a.duverne.split(',') if j.strip()) + ')', re.I)
    wb = openpyxl.load_workbook(a.xlsx, data_only=True)
    radky, vynechano, nejasne = [], [], []
    for ws in wb.worksheets:
        nazev = ws.title.strip()
        m = re.match(r'^([a-zá-ž]+)(\d{2})$', nazev.lower())
        if not m or m.group(1) not in MESICE:
            print(f'list „{nazev}“ přeskočen (není měsíční)', file=sys.stderr); continue
        rok, mes = 2000 + int(m.group(2)), MESICE[m.group(1)]
        hlav = [norm(h).lower() for h in next(ws.iter_rows(min_row=1, max_row=1, values_only=True))]
        tvar_b = 'firma' in hlav
        posledni = None
        for i, r in enumerate(ws.iter_rows(min_row=2, values_only=True), start=2):
            r = list(r) + [None] * 20
            if not any(x not in (None, '', False) for x in r[:13]):
                continue
            if KONEC.match(norm(r[1])) or KONEC.match(norm(r[0])):
                vynechano.append(f'{nazev} ř.{i}+: konec dokladů (součty / příjmy) – zbytek listu přeskočen'); break
            d, dod, cena = datum(r[0]), norm(r[1]), cislo(r[2])
            pozn_import = []
            if cena is None and isinstance(r[4], (int, float)):     # částka omylem ve sloupci Splatnost
                cena, r[4] = float(r[4]), None
                pozn_import.append('částka byla ve sloupci Splatnost')
            if not dod or cena is None:
                vynechano.append(f'{nazev} ř.{i}: {[x for x in r[:6] if x not in (None, False)]}'); continue
            if not d:
                d = posledni or dt.date(rok, mes, 1)
                pozn_import.append(f'datum v tabulce chybělo{" („" + norm(r[0]) + "“)" if norm(r[0]) else ""} – doplněno {d.strftime("%-d. %-m.")}')
                nejasne.append(f'{nazev} ř.{i} {dod} {cena:.2f}: chybí datum → {d}')
            else:
                if d.year != rok and abs((dt.date(rok, d.month, 1) - dt.date(rok, mes, 1)).days) < 70:   # překlep v roce
                    pozn_import.append(f'rok v tabulce {d.year} opraven na {rok}')
                    nejasne.append(f'{nazev} ř.{i} {dod} {cena:.2f}: datum {d} → rok {rok}')
                    d = d.replace(year=rok)
                elif abs((d - dt.date(rok, mes, 15)).days) > 75:
                    pozn_import.append(f'datum {d.strftime("%-d. %-m. %Y")} je daleko od měsíce listu')
                    nejasne.append(f'{nazev} ř.{i} {dod} {cena:.2f}: datum {d} mimo měsíc listu')
                posledni = d
            if tvar_b:
                info, firma_txt, ucet, vs, banka, zapl, s2 = r[5], r[6], r[7], r[9], r[10], r[11], r[12]
                nask, extra = None, [x for x in r[13:] if x not in (None, '', False)]
                kandidati = [s2, info] if norm(s2) else [info]       # červenec/duben: Středisko vpravo, červen/květen: info
                if mes in (5, 6):
                    kandidati = [info, s2]
            else:
                info, ucet, banka, vs, zapl, nask, s2 = r[5], r[6], r[7], r[8], r[9], r[10], None
                extra = [x for x in r[11:] if x not in (None, '', False)]
                kandidati = [info]
            kod, poznamky, aparts = None, [], []
            for k in kandidati:
                c, zbytek, apt = stredisko(k)
                if apt: aparts.append(apt)
                if c and not kod:
                    kod = c
                    if zbytek: poznamky.append(zbytek)
                elif norm(k) and (c or zbytek) and not (c and not zbytek):
                    poznamky.append(norm(k))
            if not kod:
                kod = 'vybaveni_hotelu' if aparts else 'provoz'
                nejasne.append(f'{nazev} ř.{i} {d} {dod} {cena:.2f}: středisko z „{" / ".join(norm(x) for x in kandidati if norm(x))}“ → {kod}')
            if kod != 'mzdy' and mzdy_re.match(dod.lower()):
                poznamky.insert(0, f'středisko v tabulce: {kod}')
                kod = 'mzdy'
            extra_txt = ' · '.join(norm(x) for x in extra if not isinstance(x, (int, float)))
            pl, pl_jm = platil(r[3], extra_txt)
            if pl == 'firma' and norm(r[3]):
                poznamky.append('Platil: ' + norm(r[3]))
            if extra_txt and not re.match(r'^platil', extra_txt.lower()):
                poznamky.append(extra_txt)
            banka_s = text_id(banka)
            if banka_s and banka_s.isdigit():
                banka_s = banka_s.zfill(4)
            radky.append(dict(
                list=nazev, radek=i, datum=d, splatnost=datum(r[4]), dodavatel=dod[:200], celkem=round(cena, 2), stredisko=kod,
                apartman=('ap ' + aparts[0]) if aparts else None, jednotka=(a.prefix_jednotky + aparts[0]) if aparts else None,
                platil=pl, platil_jmeno=pl_jm, ucet=text_id(ucet), banka=banka_s, vs=text_id(vs), zaplaceno=bool(zapl),
                naskenovano=bool(nask) if nask is not None else False, poznamka=' · '.join(dict.fromkeys(p for p in poznamky if p)) or None,
                upozorneni=('Import: ' + '; '.join(pozn_import)) if pozn_import else None,
                firma_txt=norm(firma_txt) if tvar_b else None))

    # ---------- kontrola duplicit ----------
    dodkl = lambda s: re.sub(r'[^a-z0-9]', '', unicodedata.normalize('NFD', s.lower()).encode('ascii', 'ignore').decode())
    skup = collections.defaultdict(list)
    for x in radky:
        k = ('vs', x['vs'], x['celkem'], dodkl(x['dodavatel'])) if x['vs'] else ('den', x['datum'], x['celkem'], dodkl(x['dodavatel']))
        skup[k].append(x)
    duplicity = []
    for k, xs in skup.items():
        if len(xs) > 1:
            popis = ', '.join(f"{y['list']} ř.{y['radek']} ({y['datum'].strftime('%-d. %-m.')}, {'zaplaceno' if y['zaplaceno'] else 'nezaplaceno'})" for y in xs)
            duplicity.append(f"{xs[0]['dodavatel']} {xs[0]['celkem']:.2f} Kč{' VS ' + xs[0]['vs'] if xs[0]['vs'] else ' bez VS, stejný den'}: {popis}")
            for y in xs[1:]:
                y['upozorneni'] = ((y['upozorneni'] + ' · ') if y.get('upozorneni') else '') + f"Možná duplicita ({'stejný VS, ' if xs[0]['vs'] else 'stejný den, '}částka a dodavatel) s {xs[0]['list']} ř.{xs[0]['radek']}"

    # ---------- SQL ----------
    out = sys.stdout
    out.write(f"-- SOUKROMÉ – NEDÁVAT DO GITU. Import platební tabulky: {len(radky)} dokladů, objekt {a.objekt}, firma {a.firma}.\n")
    out.write(f"-- Vygenerováno {dt.datetime.now():%Y-%m-%d %H:%M} skriptem scripts/doklady_import.py. Spustit po migraci 009.\n")
    out.write("insert into public.doklady (firma_id, objekt_id, stredisko, jednotka_id, apartman, datum, datum_splatnosti, dodavatel, celkem, platil, platil_jmeno,\n"
              "  cislo_uctu, kod_banky, vs, stav, zaplaceno_dne, naskenovano, poznamka, upozorneni, zdroj, zdroj_list, import_klic, vlozil) values\n")
    hodnoty = []
    for x in radky:
        jed = f"(select id from public.jednotky where objekt_id = {sql(a.objekt)} and oznaceni = {sql(x['jednotka'])})" if x['jednotka'] else 'null'
        hodnoty.append('(' + ', '.join([
            sql(a.firma), sql(a.objekt), sql(x['stredisko']), jed, sql(x['apartman']), sql(x['datum']), sql(x['splatnost']), sql(x['dodavatel']), sql(x['celkem']),
            sql(x['platil']), sql(x['platil_jmeno']), sql(x['ucet']), sql(x['banka']), sql(x['vs']),
            sql('zaplaceno' if x['zaplaceno'] else 'schvaleno'), sql(x['datum'] if x['zaplaceno'] else None), sql(x['naskenovano']),
            sql(x['poznamka']), sql(x.get('upozorneni')), "'import'", sql(x['list']), sql(f"{x['list']}#{x['radek']}"),
            "(select id from public.uzivatele where role = 'spravce' order by email limit 1)"]) + ')')
    out.write(',\n'.join(hodnoty) + '\non conflict (import_klic) do nothing;\n')

    # ---------- report ----------
    e = sys.stderr
    pocty = collections.Counter(x['list'] for x in radky)
    e.write(f"\nNAČTENO {len(radky)} dokladů: " + ', '.join(f'{k} {v}' for k, v in pocty.items()) + '\n')
    e.write(f"Zaplaceno {sum(x['zaplaceno'] for x in radky)}, nezaplaceno {sum(not x['zaplaceno'] for x in radky)}; "
            f"dobropisy (záporné) {sum(x['celkem'] < 0 for x in radky)}; s apartmánem {sum(bool(x['apartman']) for x in radky)}\n")
    e.write('Střediska: ' + ', '.join(f'{k} {v}' for k, v in collections.Counter(x['stredisko'] for x in radky).most_common()) + '\n')
    e.write('Platil: ' + ', '.join(f'{k}{"/" + str(j) if j else ""} {v}' for (k, j), v in collections.Counter((x['platil'], x['platil_jmeno']) for x in radky).most_common()) + '\n')
    e.write(f"\nMOŽNÉ DUPLICITY ({len(duplicity)}):\n" + '\n'.join('  - ' + d for d in duplicity) + '\n')
    e.write(f"\nNEJASNÉ ŘÁDKY ({len(nejasne)}) – doplněno odhadem, v portálu je mají v poli Upozornění:\n" + '\n'.join('  - ' + d for d in nejasne) + '\n')
    e.write(f"\nVYNECHÁNO ({len(vynechano)}) – bez data, dodavatele nebo částky (součty, poznámky):\n" + '\n'.join('  - ' + v for v in vynechano) + '\n')


if __name__ == '__main__':
    main()
