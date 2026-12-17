# CLAUDE.md — kalkulator poligraficzny KHOREI

Właściciel: Radek, studio KHOREI. Narzędzie dla drukarni Kolory na licencji Radka (LICENSE).
Pisze po polsku, ekspert od designu, nie programuje — Claude dobiera technikę i tłumaczy „dlaczego”.
UI i komentarze po polsku. Styl i tokeny 1:1 z edytora brandmanuala (piolun-00/brand-manual, editor/editor.css).

## Architektura
- Statyczna strona bez builda: ES modules, Preact + htm (import map w index.html), jak edytor brandmanuala.
- `engine/` — logika bez interfejsu (do wywołania później przez agenta / CRM):
  - `config.js` — maszyny (PX300 wg producenta), formaty arkuszy, cenniki z arkusza „WunderWaffe”.
  - `cut.js` — cięcie gilotynowe (DP po pozycjach normalnych), reguły włókna (produkt + PX300), stacje
    (kaszerowanie B3 353×500, sztanca B2, sito/tłoczenie montaż 1–4), `planuj()` → sugestie kalkulatora, `wariantFormatki()` → formatka wskazana w wycenie.
    Kaszerowanie BEZ cyfry (notatka Radka „KASZEROWANIE – BŁĄD”): B1 → arkusze do kaszerowania („kanapki”, równy podział
    pola użytecznego na najmniej części ≤ B3, np. 2×2 po 345×495) → kaszerowanie → kanapka → formatki → użytki
    (`naKanapkach()`, `s.kanapki`). Z cyfrą kanapką jest formatka drukowa. Cena kaszerowania stała za kanapkę;
    cięcie arkusza każdego papieru osobno (papier 2 we własnym układzie, gdy inny arkusz), kanapka i formatka w grubości obu papierów.
    Tak pracuje drukarnia: wycenia się wskazaną formatkę (np. SRA3+) z wybranym włóknem LG/SG; z tego wynika ułożenie
    na arkuszu bazowym i siatka użytków. Reguły maszyn (PX300) i stacji przy wskazanej formatce tylko ostrzegają.
    Sugestie (z regułami jako filtrem) są obok do porównania, z przyciskiem „Przyjmij jako formatkę do druku”.
  - `pricing.js` — wycena 1:1 z arkusza (komórki źródłowe w komentarzach); miejsca „DO DECYZJI” liczone jak w arkuszu.
    Wyjątki od arkusza: użytki/arkusze z silnika (nie ręcznie, nie „B1 = 4 SRA3”); cięcie = linie × stosy × stawka (min. 30 zł).
  - `tekst.js` — tekst wyceny wg formatki Kolorów (Format / Nakład / Papier / Druk / Introligatorka / Uwagi, opcjonalnie cena)
    i numer zlecenia „NNN/INICJAŁY/Produkt” (np. 007/MP/Wizytówki). Tytuł „Wycena: …” → „Zlecenie 007/MP/Wizytówki - Klient nazwa”;
    po akceptacji tekst zamrożony w zleceniu (ta sama treść do klienta i na produkcję).
  - Wzory (`listaWzorow`, `rozkladWzorow` w cut.js): równy podział (z.wzory) albo różne nakłady (`z.wzoryRozne`, `z.wzoryLista`).
    Bez cyfry każdy wzór na własnych formatkach; na cyfrze wzory mieszane — ROBOCZO jeden układ formatki × N
    (najmniejsze N, przy którym ⌈nakład/N⌉ miejsc każdego wzoru mieści się na formatce), nadwyżki na wzór.
    Klisze / matryce / ustawienia sita, tłoczenia i letterpressu × liczba wzorów; przełącznik `naWzor: false` = wspólne.
- `engine/sciezka.js` — ŚCIEŻKA PRODUKCJI (17.12.2026, nowe podejście Radka): wycena = rdzeń (format, nakład, kaszerowany,
  warianty, format druku) + `z.sciezka` — uporządkowane kroki `{ id, typ, strona A|B|AB|null, wariant, blok, …parametry }`.
  Kolejność kroków = kolejność produkcji (etapy, karta cięcia, tekst). Ten sam typ może wystąpić kilka razy (np. tłoczenie
  awers + rewers, każde z własną matrycą). Stare wyceny: `sciezkaZ(z)` z `z.technologie` w kolejności `KOLEJNOSC` — liczą się 1:1.
  `mapaTech(z)` = słownik typ → parametry dla części silnika pytającej „czy jest X”. Kolory technologii: `KOLORY_TECHNOLOGII`
  (config, paleta kategoryczna z walidatora, stały slot na typ). WŁASNA FORMATKA technologii (`blok`: nx × ny jednostek,
  orient poziom/pion — w formularzu jako „Układ a × b” + „Kierunek” (pionowo = cała formatka obrócona o 90°, bez
  dublujących się pól; Radek 17.12), mini-podgląd układu przy kroku; dwie rozcinki: `wewn` w środku między jednostkami — null = spady — i `rozcinka` między formatkami) = impozycja w impozycji; bloki zagnieżdżają się w kolejności ścieżki (`bloki(z)`), najwyższy
  jest jednostką na formatce druku (cut.js: `B.top`, `uzytekWlokno`, `ciecia.bloki`). Wycena kroku z blokiem: tłoczenie —
  montaż = użytki w bloku; sito, letterpress, sztanca — ⌈wydrukowane / użytki w bloku⌉ (ROBOCZO). Warianty produktu
  (`z.wzoryLista` z `id`, `inny`): suma ilości ≠ nakład → ostrzeżenie z „OK” (`z.iloscPotwierdzona = "nakład:suma"`) albo
  poprawą; wariant „inny niż wszystkie” idzie na własne formatki, jego kroki (`wariant: id`) liczone od jego ilości.
  Nowa wycena zaczyna się tylko z „Cięcie na użytki” na końcu (Radek 17.12: „na końcu zawsze cięcie, z opcją usunięcia”);
  nowe technologie wchodzą przed nie (kolejność KOLEJNOSC), po nim tylko wykończenia gotowych użytków (barwienie krawędzi itp.). Kolejność: przeciąganie w górę / w dół (HTML5 drag & drop,
  `przeniesWzgledem`, nagłówek karty = uchwyt) i strzałki ↑↓. Formularz: zakładki Konfiguracja (informacje, produkt,
  format druku + podsumowanie i podgląd impozycji, ścieżka,
  uwagi) · Specyfikacja | Awers + Rewers · Wariant N; „+ Dodaj technologię” (karty kroków z kolorem, parametrami, własną formatką).
- `engine/wyceny.js` — WYCENY ROBOCZE (10.12.2026, `kk.wyceny` + otwarta para `kk.wycenaAkt`): wycena W-NNN = sprawa klienta
  z OPCJAMI OFERTY (17.12 nazwa zmieniona z „wariantów”; pole `warianty` w kodzie; pełny formularz każda; „+ Opcja oferty” = kopia otwartej). Pola WSPOLNE (nazwa, klient, produkt, opiekun, termin,
  materiały) przechodzą do wszystkich wariantów. Statusy robocza → zaakceptowana (wariant + zlecenie + kto, kiedy) | odrzucona
  (przywracalna). Zaakceptowanej nie usuwamy (ślad). „Nowa wycena” niczego nie kasuje. Zakładka „Wyceny robocze”: lista
  (status, opiekun, szukaj), porównanie wariantów obok siebie, jeden tekst dla klienta z wariantami (`tekstWariantow` w tekst.js:
  wspólne linie raz, pod wariantem różnice i cena). Akceptacja w edytorze otwartego wariantu (widać stan papieru);
  zlecenie ma `zrodlo` {wycenaId, numer, wariant}. Pierwsze uruchomienie: dawna `kk.zlecenie` → W-001.
  „Warianty cięcia” w podglądzie nazywają się teraz „układy cięcia” (żeby nie mylić z wariantami wyceny).
- `app/konta.js` — logowanie ETAPU TESTOWEGO: bramka w przeglądarce, konta IMIENNE (nie mailowe — Kolory mają wspólne
  info@kolory.co): admin (Radek, rola admin), marcin (menadżer), mateusz (MP) i asia (AKK) (obsługa klienta), produkcja
  (jedno konto). Hasła testowe proste („login-1”, np. mateusz-1, decyzja Radka 10.12; admin — „admin1”, 17.12) — zmienić przed etapem 1. Skrót SHA-256, sesja w `kk.sesja`. Inicjały konta = opiekun nowej wyceny.
  ROLE i `moze(konto, prawo)` (ustalone 10.12.2026): admin — wszystko z konfiguracją (maszyny, opiekunowie);
  menadżer — ceny, cenniki, kartoteka, magazyn, statusy, etapy; obsługa — wyceny, zlecenia, statusy, magazyn, etapy (odhacza też etapy);
  produkcja — tylko zlecenia: etapy „Gotowe”, bez cen. Ilość papieru (dostawa, pocięto, zostało, korekta) — każda rola.
  Każdy ruch papieru i etap zapisuje login (`kto`). To nie zabezpieczenie — w etapie 1 logowanie sprawdza serwer
  (interfejs sesja() / zaloguj() / wyloguj() / moze() zostaje).
- Zlecenie zapisuje `snapshot` (formularz, maszyny, cennik, id wariantu) z chwili akceptacji — z niego produkcja widzi
  rzut cięcia, kartę cięcia i wzory (`RzutZlecenia`, `policzWariant`), niezależnie od późniejszych zmian ustawień.
  `materialy` = link do plików na Dysku Google (pole w wycenie, zmiana w zleceniu przez role ze „statusy”, ślad w historii).
- `engine/terminy.js` — termin realizacji zlecenia (RRRR-MM-DD): po terminie / pilne (≤ próg dni, ROBOCZO 3, dni
  kalendarzowe, `TERMINY.prog`, zmiana w Kalendarzu przez admina i menadżera → `kk.terminy`) / wkrótce / w planie.
  Kalendarz (wszystkie role): lista nadchodzących + 3 miesiące; kolor = opiekun (`OPIEKUNOWIE[].kolor`, edycja przy
  opiekunach). Powiadomienia: licznik przy „Kalendarz”, okienko w rogu (zamykane do następnej zmiany), opcjonalnie
  powiadomienia przeglądarki (tylko gdy aplikacja otwarta — prawdziwe przypomnienia mailem/push wymagają serwera).
- `engine/statystyki.js` — `nastepnyKrok()` („Następny krok: …” / „Czeka na: zamówienie / dostawę papieru”, pod paskiem
  postępu), `czasyEtapow()` (czas = koniec poprzedniego etapu → koniec obecnego; pierwszy od utworzenia; mediana,
  średnia, najdłużej; godziny zegarowe ROBOCZO), przychód: netto z wyceny zamrożonej, wg daty przyjęcia albo zakończenia,
  bez anulowanych. Widok „Raporty” (obsługa i wyżej): miesiąc / kwartał narastająco z nałożonym poprzednim okresem,
  rok — słupki miesięcy r/r; filtr opiekuna; tabela zamiast wykresu; „Na co najdłużej czekamy”.
- `engine/swieta.js` — 14 dni ustawowo wolnych (Wielkanoc liczona, Wigilia od 2025), `dniRobocze()`, nieobecności
  (urlop / wolne / chorobowe / inne, `kk.nieobecnosci`; każdy swoje, admin i menadżer też za innych) — w kalendarzu.
  Wydarzenia firmowe (`kk.wydarzenia`): dzień wolny (cała firma, jak święto, odejmuje dzień roboczy), spotkanie, dostawa,
  inne — dodaje obsługa klienta i wyżej (prawo „wydarzenia”), usuwa autor albo admin / menadżer.
- Zlecenia: wyszukiwarka (numer, nazwa, klient, produkt, opiekun, treść; bez ogonków), zakończenie przez OKNO z pytaniem
  „ile zostało” per papier (must have Radka), `przywrocZlecenie()` — cofnięcie zakończenia / anulowania ruchami odwrotnymi
  (ruchy zamknięcia mają wspólny znacznik `akcja`).
- Kolory opiekunów: paleta sprawdzona walidatorem (CVD) `KOLORY_OPIEKUNOW`, bez czerwieni / pomarańczu (zarezerwowane
  dla „po terminie” / „pilne”).
- `engine/produkcja.js` — etapy produkcji z technologii (papier → cięcie → [kaszerowanie] → druk → wykończenie → cięcie
  na użytki → pakowanie/wysyłka), ROBOCZE; w zleceniu `etapy[]` z `gotowe: {kto, data}` i `historia[]`.
- `app/app.js` — widok startowy po zalogowaniu: „Wyceny robocze” z dużym przyciskiem „+ Dodaj wycenę” (produkcja: Zlecenia). 2 kolumny: formularz · podgląd; nawigacja = SZUFLADA wysuwana nad formularz (☰ w górnym pasku, domyślnie
  schowana, zamyka się po wyborze / kliknięciu obok / Esc; nazwa widoku w pasku). Opcje oferty — menu przy numerze wyceny
  w górnym pasku (`OpcjeMenu`: lista z cenami, nowa opcja = kopia, nazwa, usuń, porównaj), nie w formularzu. Podgląd: (rzut cięcia SVG, wycena, tekst, papier;
  układy cięcia i karta cięcia — zwijane karty `KartaZw`, domyślnie zwinięte, stan w `kk.karty`).
- RZUT CIĘCIA W KOLORACH (Radek 17.12.2026): na arkuszu i formatce formatka druku w kolorze druku (cyfra / sito /
  letterpress), arkusz do kaszerowania (kanapka) i wspólna formatka kaszerowania w kolorze kaszerowania (formatka druku =
  formatka kaszerowania → obrys na przemian zielony / niebieski), formatki technologii (bloki) w kolorach swoich technologii
  także na arkuszu (`wnetrzeFormatki`, `koloryImpozycji`, `LegendaRzutu`). Pod rzutem „Poziomy impozycji — co z czego
  powstaje” (`PoziomyImpozycji`): kanapka → formatka druku → formatki technologii → pojedynczy użytek (netto + spady),
  każdy osobno z wymiarem i liczbą użytków.
- IMPOZYCJA KROK PO KROKU (Radek 17.12.2026): każda formatka technologii ma WŁASNY SPAD naokoło (`blok.spad`, domyślnie
  3 mm, pole „Spad formatki naokoło”; między formatkami 2 × spad; stare wyceny: spad = rozcinka / 2). ZNACZNIKI
  INTROLIGATORSKIE (Radek 17.12: „linie cięcia introligatorskie, jak użytki się układają ze znacznikami”): na formatce
  druku, formatce technologii i użytku krótkie kreski poza obszarem użytków ze spadami, w przedłużeniu każdego cięcia
  (`znacznikiCiecia`); użytki ze spadem (szare tło = spad, połowa rozcinki). Formatka druku → formatki technologii
  (cięcie po zewnętrznej krawędzi spadu, styk = jeden znacznik) albo użytki (dwa znaczniki na rozcinkę); formatka
  technologii → obcięcie spadu + cięcie na jednostki. Spad formatki technologii zawsze widoczny jako pas naokoło w jej
  kolorze (przy ukrytej technologii szary); opis kroku z wymiarem ze spadem. Na arkuszu (cięcie papieru przed drukiem) zostają linie kreska-kropka.
  „Impozycja krok po kroku” (`PoziomyImpozycji`): numerowane kroki z rysunkiem, co się dzieje i ile cięć.
  Przełączniki nad rzutem (`PrzelacznikiRzutu`, stan w `kk.rzut`): linie cięcia + każda technologia pokaż / ukryj.
  Napisy na użytkach (`etykietyUzytkow`): Awers / Rewers (wg otwartej zakładki) albo nazwy wzorów na ich miejscach
  (cyfra: z rozkładu wzorów, wolne miejsca puste).
- NAZEWNICTWO (Radek 17.12.2026): w interfejsie „WZÓR” (nie „wariant”) — „Czy produkt ma kilka wzorów?”, zakładki Wzór 1…N,
  „+ Wzór”, „Powiel wzór”. W kodzie pola zostają (`wzoryLista`, `k.wariant`, `warianty.js`). Alternatywy dla klienta to
  nadal „opcje oferty”. Stare pole „Wzory (równy podział)” widać tylko w starych wycenach (z.wzory > 1).
- PRZEBIEG WYCENY (Radek 17.12.2026, ZAKŁADKA = STRONA W DRUKU): zakładka INFORMACJE (zlecenie zawsze rozwinięte, produkt:
  format netto, nakład, pytania „Czy kaszerowany?” / „Czy ma warianty?” + lista wariantów z ilością, uwagi). Potem
  „+ Dodaj produkt” (`z.produktDodany`) → zakładki stron, bez podzakładek:
  • bez wariantów: AWERS (format druku + podsumowanie, papier, technologie awersu) · REWERS (`z.rewers`, „+ Rewers”;
    przy kaszerowaniu zawsze, z papierem 2; bez kaszerowania ten sam papier i formatka). Najzwyklejsza wizytówka:
    Awers = zakładka 1, Rewers = zakładka 2.
  • z wariantami: STRONA WSPÓLNA (pełna ilość, checkbox „Ta specyfikacja jest wspólna dla wszystkich wariantów”,
    format druku, papier, technologie, kaszerowanie) · WARIANT 1…N — każdy wariant to osobna strona w druku (strona B),
    warianty dzielą ilość zlecenia (ilość wpisuje się w Informacjach albo w zakładce wariantu, z podpowiedzią „brakuje N” i
    „Ustaw N szt.”; „+ Wariant” tylko gdy „Czy ma warianty?” = Tak). Technologie wariantu: wspólne dla wariantów (domyślnie, „Nowe technologie dodawaj
    we wszystkich wariantach”) albo tylko tego wariantu (`k.wariant`, liczone od jego ilości). Przy kaszerowaniu papier 2
    na zakładkach wariantów (wspólny). Nowy wariant przejmuje kroki pierwszego, Powiel — swojego źródła
    (`kopiujKrokiWariantu`). Checkbox odznaczony = brak strony wspólnej: każdy wariant to osobny produkt z pełną
    specyfikacją (awers + rewers w jego zakładce; `w.wlasna`, `w.spec`, grupy `grupyProdukcji`).
  Kroki z zakładek mają `zakladka` (A/B) i `strona`; selektor strony przy kroku znika (stronę wyznacza zakładka).
  KASZEROWANIE widać na liście technologii KAŻDEJ strony (i wariantu) w miejscu z kolejności produkcji, opis
  „awers + rewers · wspólna formatka” (Radek 17.12).
  DRUK CYFROWY na stronie = liczba kolorów 1–4 (`kolory`), nie „4+4”. `sciezkaLiczona(z)` (silnik, tekst, karta) składa:
  bez kaszerowania awers a + rewers b = jeden przelot „a+b”; z kaszerowaniem „a+0” i „b+0” (równe → jeden krok „obie”).
  Foliowanie awers + rewers bez kaszerowania = jedno dwustronne. Kolorystyka bez wiersza w cenniku (2, 3 kolory) —
  ROBOCZO wg pełnego koloru (`kluczCyfry`: 2–4 → 4), opis pozycji „stawka 4+0 — ROBOCZO”.
  Podgląd: grupa otwartej zakładki + „Razem — wszystkie warianty” (`polaczWyceny`, opłata „Wycena” raz).
  Kaszerowanie a format druku (Radek 17.12): wskazany format, który nie mieści się na arkuszu do kaszerowania, zmienia się
  SAM (podgląd): najpierw drugi kierunek włókna, potem najtańsza sugestia; nad rzutem notka, co zmieniono.
  Wybór technologii (Radek 17.12): przycisk i rozwijana lista NA GÓRZE pola technologii (kroki pod spodem); wszystkie
  technologie oprócz kaszerowania (to pytanie w Informacjach), alfabetycznie, wyszukiwarka bez ogonków, kilka naraz —
  „Dodaj (N)” obok wyszukiwarki.
- UPROSZCZENIE (Radek 17.12.2026: „upraszczamy ile się da, styl zostaje, nieistotne chowamy”). Dane zlecenia (nazwa, klient, produkt, opiekun, termin, materiały) ZAWSZE rozwinięte (Radek 17.12). Na wierzchu też: format, nakład,
  kaszerowany / warianty, format druku + krótkie podsumowanie, papier (arkusz, włókno, gramatura, cena), technologie.
  Reszta pod „Więcej” (`Wiecej`, stan w `kk.wiecej`): spady/włókno/wzory, dobór
  automatyczny/margines/siatka, grubość/zwyżka/liczę po, cała ścieżka (przy kaszerowaniu / wariantach), uwagi i wysyłka.
- Formularz = 5 zwijanych ETAPÓW (10.12.2026, stan w `kk.etapy`, „Zwiń / Rozwiń wszystkie”): Etap 1 Użytek (A informacje
  wstępne: nazwa, klient, produkt, opiekun, termin, materiały · B format i nakład) · Etap 2 Papier (A arkusz, z którego drukuję ·
  B arkusz, który kupuję i tnę · C kaszerowanie + papier 2) · Etap 3 Uszlachetnienia (cyfra, sito, tłoczenie, letterpress,
  montaż, foliowanie, barwienie) · Etap 4 Wykończenia (sztanca, bigowanie, … wysyłka) · Etap 5 Uwagi. Podbloki = `Podblok`.
- Dawny opis kolejności pól: 1 Użytek (netto + „Spady” = `z.rozcinka`, odstęp netto–netto 3 mm jak w arkuszu,
  NIE spad na stronę) → 2 Arkusz, z którego drukuję (formatka + włókno + `z.margines` 7 mm) → 3 Arkusz, który kupuję i tnę
  (format, włókno, papier, cena, zwyżka) → Technologia → Wykończenie → Uwagi (dla klienta → do tekstu; dla produkcji →
  karta cięcia i zlecenie). Spady 0 = jedno wspólne cięcie zamiast dwóch. Nad formularzem: nazwa, klient, produkt, opiekun.
- Opiekunowie zleceń (inicjały w numerze): MP Mateusz, AKK Asia — lista edytowalna w „Zlecenia” (`kk.opiekunowie`).
- Magazyn (`engine/magazyn.js`): dwa segmenty — magazyn wewnętrzny (resztki, zwyżki, zapas) i bufor (regał per zlecenie).
  Stan = suma ruchów (przyjęcie, rezerwacja, dostawa, zużycie, zwrot, korekta, anulowanie) — nigdy nie nadpisujemy liczb.
  Zlecenie z wyceny: papier z magazynu → bufor, brak → „domówić”; dostawa → bufor; zakończenie: „zostało +N” → magazyn,
  reszta bufora = zużycie. Każda pozycja bufora: z magazynu / domówić / u kogo (dostawca) / status
  do zamówienia → zamówiony → gotowy (z magazynu w całości = od razu gotowy). Magazyn wewnętrzny = kartoteka ze stanem
  (zera wyszarzone, filtr „ukryj bez stanu”). Grubość zawsze zapisywana w µm; pola mają przełącznik µm/mm,
  wyświetlanie od 1 mm w mm (tektury); filtr grubości w mm. Papier z kartoteki w wycenie = dane STAŁE (format, włókno,
  gramatura, grubość, cena — tylko do odczytu, zmiana w kartotece, wycena synchronizuje się sama); edytowalne zostają
  zwyżka i „liczę po”. Papier wpisany spoza kartoteki — pola edytowalne. Kartoteka przykładowa: Keaykolour (marka Antalis, nie Europapier) — ceny przykładowe.
- Dane: localStorage (`kk.wyceny`, `kk.wycenaAkt`, `kk.zlecenie` (tylko migracja), `kk.maszyny`, `kk.cennik`, `kk.magazyn`, `kk.opiekunowie`, `kk.sesja`, `kk.terminy`, `kk.nieobecnosci`, `kk.wydarzenia`). Magazyn MUSI trafić do wspólnej bazy
  (inaczej każdy pracownik ma swój stan) — to najbliższy etap.
- Pasek nowej wersji jak w brandmanualu (`version.json`, tylko gdy wersja na serwerze nowsza).

## Zasady
- Repo: piolun-00/kolory-kalkulator. Push na main → testy → GitHub Pages; `scripts/release.sh` tylko lokalnie.
- Testy: `node --test tests/*.test.mjs`. Nowa reguła / formuła = nowy przypadek z odwołaniem do komórki arkusza.
- Żadnych liczb na sztywno w silniku — wszystko przez config (edytowalne w „Maszyny” / „Cenniki”).
- Commity kończą się linią Co-Authored-By i linkiem sesji.
- Pomysły i zgłoszenia: dysk współdzielony Kolorów → „Kolory [System]” → „Notatki i pomysły [Tu wrzucać]” (Google Docs);
  wdrożone Radek przenosi do „Archiwum [Wrzucam jak wdrożone]”. Lista zadań: dokument „To Do” w tym samym folderze.

## Ustalone przez Radka (2.12.2026)
- Kaszerowanie: maks. format B3, cena kanapki stała (niezależna od formatu), kanapkę tniemy jako stos podwójnej grubości.
- Rożkowanie i szycie liczone od nakładu na wzór (jak w arkuszu — to nie anomalia).
- Wiele wzorów: każda klisza / matryca = osobne ustawienie; na cyfrze wzory można mieszać na arkuszu (zrobione 3.12).
- Numer zlecenia: inicjały opiekuna (MP, AKK, kolejne osoby dopisywane).

## Ustalone przez Radka (10.12.2026)
- Kaszerowanie dwóch różnych papierów: strona A = papier 1 (wierzch), strona B = papier 2 (spód); każdy papier uszlachetniany
  jednostronnie (strona zewnętrzna). Uszlachetnienia (też tłoczenie) PO kaszerowaniu, na kanapce — przy technice wybór strony
  A / B / obie (`t.strona`; tłoczenie i foliowanie: obie = strony 2). Druk cyfrowy (doprecyzowane 10.12): też wybór strony
  (papier 1 / papier 2 / obie), kolorystyka tylko jednostronna („+0”), każdy papier drukowany osobno PRZED kaszerowaniem
  (obie = dwa przebiegi, próg ceny na przebieg; „4+4” przy włączeniu kaszerowania → 4+0 na obu). Potem kaszerowanie formatek.
  Papier 2 ma pełną specyfikację (`z.papier2`: gram, mikrony, zwyżka, `arkusz` {jakPapier1, format, a, b, wlokno});
  `papierDrugi()` w cut.js liczy, ile kawałków (kanapek albo formatek) wyjdzie z arkusza papieru 2 ze zgodnym włóknem;
  niezgodne włókno = liczymy + OSTRZEŻENIE (nie blokada). Zwyżka osobno dla papieru 2. Więcej niż 2 warstwy — nie zdarza się.
- Wyceny robocze z wariantami (jeden zaakceptowany → zlecenie).

## Ustalone przez Radka (17.12.2026)
- Nowe podejście do specyfikacji: rdzeń + zakładki (Specyfikacja / Awers + Rewers / warianty), technologie dokładane
  przyciskiem, kolejność produkcji zmieniana i planowana z góry, własne formatki technologii zagnieżdżone w impozycji,
  każda technologia ze swoim kolorem na impozycji. Wariant może mieć inną technologię (checkbox „inny niż wszystkie”);
  ilości wariantów muszą się zgadzać z nakładem albo obsługa potwierdza „OK”. Prosty produkt — jedna zakładka.
  Format druku w konfiguracji wstępnej z podsumowaniem i podglądem impozycji. Alternatywy dla klienta = „opcje oferty”.

## Otwarte (do decyzji Radka / Kolorów)
- Druk cyfrowy 2 i 3 kolory (17.12): brak stawek w cenniku — ROBOCZO jak pełny kolor. Dopisać stawki 2+0, 3+0, 4+2…?
- Wariant z innym drukiem cyfrowym niż pozostałe (np. rewers 1 kolor tylko w jednym wariancie): liczony osobno od jego
  ilości (ROBOCZO) — czy na cyfrze to ten sam przelot z inną kolorystyką na części arkuszy?
- Warianty z własną specyfikacją (17.12): na produkcji rzut i karta cięcia tylko dla grupy wspólnej — do rozbudowy
  (osobna karta na grupę). Nadpisanie tylko jednej strony (np. wspólny awers, własny rewers) — później.
- Własne formatki technologii (17.12): sito / letterpress / sztanca liczone od liczby bloków (⌈wydrukowane / uż. w bloku⌉) —
  ok? Stosy przy cięciu bloków liczone z liczby sztuk na poziomie (ROBOCZO). Wariant „inny” zawsze na własnych formatkach.
  Wyłączenie kaszerowania usuwa kroki rewersu — czy pytać przed usunięciem?
- Druk cyfrowy przy kaszerowaniu, obie strony: minimalka 30 zł raz na zlecenie (roboczo) czy na każdy papier?
- Kaszerowanie, obie strony sita / letterpressu („Obie”): roboczo bez mnożenia — ustawienia, matryce i klisze wpisuje się
  łącznie. Czy liczyć ×2 przeloty i ustawienia? Kanapek do kaszerowania liczymy z papieru 1 (papier 2 z własną zwyżką może dać inną liczbę).
- Stawka za linię cięcia (robocza 0,50 zł), wysokość stosu gilotyny (robocza 80 mm), próg włókna PX300 (135 g).
- Licznik zleceń: roboczo jeden wspólny, numeracja ciągła — czy osobny na opiekuna, czy reset co rok?
- Przychód w raportach: wg daty przyjęcia (domyślnie) czy zakończenia? Czy obsługa widzi przychód kolegów? Czasy etapów w godzinach roboczych?
- Terminy: dni kalendarzowe czy robocze (weekendy)? Próg „pilne” 3 dni — ok? „Podgląd pracy” = lista zleceń z postępem etapów? Lista etapów produkcji do potwierdzenia z produkcją.
- Wzory na cyfrze: roboczo jeden układ formatki powtarzany N razy — czy drukarnia robi też różne układy na kolejnych arkuszach?
- Błędy/anomalie arkusza zachowane do decyzji: sztanca 1000→1001, letterpress „kolejny kolor” od ustawień,
  sito na formatce cyfrowej (przelot na formatkę), etykiety w Offset.
- Kolejne moduły: Broszury (środek + okładka
  jak w formatce notesów), Wielki format, Offset, karta produkcyjna, ręczne cięcie na rysunku.
