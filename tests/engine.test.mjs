// Testy silnika: każda liczba sprawdzona z arkuszem „WunderWaffe” albo policzona ręcznie w komentarzu.
// Uruchomienie: node --test tests/
import test from "node:test";
import assert from "node:assert/strict";
import { gilotyna, wymiarFormatki, ileWRzedzie, cyfraPrzyjmie, planuj, wariantFormatki, podzialyKanapki, listaWzorow, rozkladWzorow } from "../engine/cut.js";
import { wycena, cenaPrzelotu, porownaj } from "../engine/pricing.js";
import { tekstWyceny, numerZlecenia, tytul, zamienTytul } from "../engine/tekst.js";
import { MASZYNY, CENNIK } from "../engine/config.js";

const zl = (over = {}) => ({
  arkusz: { a: 700, b: 1000, wlokno: "dlugie" },
  papier: { gram: 350, mikrony: 405, cenaDostawcy: 0, cenaLicze: 0 },
  papier2: { cenaDostawcy: 0, cenaLicze: 0 },
  uzytek: { w: 90, h: 50, wlokno: "dowolne" },
  naklad: 1, wzory: 1, zwyzkaArkuszy: 0,
  technologie: { ciecie: { on: true } },
  ...over,
});
const scen = (over) => ({ arkuszy: 1, wydrukowane: 1, formatek: { zArkuszy: 1 }, ...over });

test("formatka sito 90×50, montaż 1 → 104 × 64 (Papier!H17)", () => {
  assert.deepEqual(wymiarFormatki(1, 1, 90, 50, 3, 7), { w: 104, h: 64 });
});

test("formatki 104×64 na B1 w siatce: 6×15 = 90 i 9×10 = 90 (Papier!H24, H27)", () => {
  assert.equal(ileWRzedzie(690, 104) * ileWRzedzie(990, 64), 90);
  assert.equal(ileWRzedzie(990, 104) * ileWRzedzie(690, 64), 90);
});

test("gilotyna łączy orientacje, gdy włókno pozwala: 104×64 na B1 → 100", () => {
  const g = gilotyna(690, 990, [{ w: 104, h: 64, rot: false }, { w: 64, h: 104, rot: true }]);
  assert.equal(g.count, 100);
  assert.equal(g.placements.length, 100);
  for (const p of g.placements) assert.ok(p.x + p.w <= 690 + 1e-6 && p.y + p.h <= 990 + 1e-6);
});

test("SRA3+ z B1 długie włókno: lekki papier 4 szt., karton 350 g tylko 3 szt.", () => {
  const z = (gram) => zl({ papier: { gram }, uzytek: { w: 316, h: 474, wlokno: "dowolne" }, technologie: { cyfra: { on: true, kolor: "4+0" } } });
  const std = (gram) => planuj(z(gram), MASZYNY).scenariusze.find((s) => s.formatka.w === 330 && s.formatka.h === 488);
  assert.equal(std(120).formatek.naArkusz, 4);
  assert.equal(std(350).formatek.naArkusz, 3);
});

test("PX300: karton 350 g wymaga włókna wzdłuż krawędzi wiodącej", () => {
  assert.equal(cyfraPrzyjmie(330, 488, "y", 350, MASZYNY.cyfra).ok, false);
  assert.equal(cyfraPrzyjmie(330, 488, "x", 350, MASZYNY.cyfra).ok, true);
  assert.equal(cyfraPrzyjmie(330, 488, "y", 120, MASZYNY.cyfra).ok, true);
  assert.equal(cyfraPrzyjmie(340, 488, "x", 120, MASZYNY.cyfra).ok, false);
});

test("wizytówki z włóknem wzdłuż długiego boku: każdy użytek ma włókno ∥ boku 90 mm", () => {
  const p = planuj(zl({ uzytek: { w: 90, h: 50, wlokno: "dlugi" }, technologie: { sito: { on: true } }, montaz: 1 }), MASZYNY);
  assert.ok(p.scenariusze.length > 0);
  assert.equal(Math.max(...p.scenariusze.map((s) => s.formatek.naArkusz)), 90);
});

test("kaszerowanie z cyfrą: kaszerujemy formatkę drukową, maks. B3 353 × 500 (SRA3+ się mieści)", () => {
  const p = planuj(zl({ technologie: { cyfra: { on: true, kolor: "4+0" }, kaszerowanie: { on: true } } }), MASZYNY);
  assert.ok(p.scenariusze.some((s) => s.formatka.standard));                 // SRA3+ 330 × 488 ≤ B3
  for (const s of p.scenariusze) { assert.ok(Math.min(s.formatka.w, s.formatka.h) <= 353 && Math.max(s.formatka.w, s.formatka.h) <= 500); assert.equal(s.kanapki, null); }
});

test("B1 po obcięciu (690 × 990) dzieli się na 4 arkusze do kaszerowania ≤ B3", () => {
  const o = podzialyKanapki(690, 990, MASZYNY.kaszerowanie);
  assert.ok(o.length > 0);
  assert.ok(o.every((x) => x.n * x.m === 4));
  assert.ok(o.some((x) => x.n === 2 && x.m === 2 && x.w === 345 && x.h === 495));
});

// Notatka „KASZEROWANIE – BŁĄD” (Radek, 26.11.2026): dwa te same kaszerowane papiery, bez cyfry, letterpress,
// tłoczenie jedynkami — kalkulator kaszerował każdą jedynkę osobno. Teraz: B1 → 4 kanapki 345 × 495 → formatki → użytki.
test("Kaszerowanie bez cyfry: najpierw kanapki B3 z arkusza, dopiero na nich jedynki", () => {
  const z = zl({ papier: { gram: 300, mikrony: 435, cenaDostawcy: 9.8, cenaLicze: 0 }, papier2: { cenaDostawcy: 9.8, cenaLicze: 0 },
    uzytek: { w: 90, h: 50, wlokno: "dlugi" }, naklad: 500, montaz: 1, rozcinka: 3, margines: 7,
    technologie: { ciecie: { on: true }, kaszerowanie: { on: true }, letterpress: { on: true, matryc: 3, ustawien: 1, klisz: 1 }, tloczenie: { on: true, a: 9, b: 5, matryc: 1, montaz: 1, strony: 1, ustawien: 1 } } });
  const b = porownaj(z, planuj(z, MASZYNY), CENNIK).best;
  assert.deepEqual([b.formatka.w, b.formatka.h], [104, 64]);              // jedynka: 90 + 14 × 50 + 14
  assert.deepEqual([b.kanapki.n, b.kanapki.m, b.kanapki.w, b.kanapki.h], [2, 2, 345, 495]);
  assert.equal(b.kanapki.formatekNaKanapce, 20);                          // włókno ∥ 90 → 5 × 4 jedynek na kanapce
  assert.equal(b.formatek.naArkusz, 80);
  assert.equal(b.arkuszy, 7);                                             // 500 jedynek / 80 → 7 ark.
  assert.equal(b.kanapki.zArkuszy, 28);                                   // 7 × 4
  // Kaszerowanie od kanapek: 45 zł + (28 − 20) × 1,80 = 59,40 zł (wcześniej 560 „kanapek” = 1 017 zł)
  assert.equal(b.wycena.pozycje.find((l) => l.id === "kaszerowanie").kwota, 59.4);
  // Cięcie: B1 → 4 kanapki = 2 linie + 4 obcięcia, osobno dla każdego papieru (2 stosy); kanapka → jedynki, stos podwójny
  assert.equal(b.ciecia.arkusz, 6);
  assert.equal(b.ciecia.stosyArkusz, 2);
  assert.ok(b.ciecia.kanapka > 0);
});

test("Kalkulator, wartości domyślne: 1 szt., tylko cięcie + wycena = 40 zł netto, 49,20 brutto", () => {
  const w = wycena(zl(), scen(), CENNIK);
  assert.equal(w.netto, 40);
  assert.equal(w.brutto, 49.2);
});

test("Cyfra: progi przelotu i minimalka (Cyfra Ceny, Kalkulator!C33)", () => {
  assert.equal(cenaPrzelotu("4+4", 20, CENNIK), 6);
  assert.equal(cenaPrzelotu("4+4", 21, CENNIK), 4.8);
  assert.equal(cenaPrzelotu("4+1", 101, CENNIK), 2.3);
  const w = (n) => wycena(zl({ technologie: { ciecie: { on: false }, cyfra: { on: true, kolor: "4+0" } } }), scen({ formatek: { zArkuszy: n } }), CENNIK).pozycje.find((l) => l.id === "cyfra").kwota;
  assert.equal(w(5), 30);       // 5 × 3,00 = 15 → minimalka 30
  assert.equal(w(60), 114);     // 60 × 1,90
});

test("Sito: minimalka 325 zł; 200 zł stałych + 150 przelotów × 1,50 = 425 zł (Sito!C11)", () => {
  const z = zl({ technologie: { ciecie: { on: false }, sito: { on: true, rodzaj: "Jeden przelot", ustawien: 1 } } });
  assert.equal(wycena(z, scen({ formatek: { zArkuszy: 10 } }), CENNIK).pozycje.find((l) => l.id === "sito").kwota, 325);
  assert.equal(wycena(z, scen({ formatek: { zArkuszy: 150 } }), CENNIK).pozycje.find((l) => l.id === "sito").kwota, 425);
});

test("Tłoczenie: matryca 9×5 cm = 178,50 zł, minimalka 380 zł (Tłoczenie!B22, B9)", () => {
  const z = zl({ technologie: { ciecie: { on: false }, tloczenie: { on: true, a: 9, b: 5, matryc: 1, montaz: 1 } } });
  const l = wycena(z, scen({ wydrukowane: 1 }), CENNIK).pozycje.find((x) => x.id === "tloczenie");
  assert.match(l.opis, /matryca 178.5 zł/);
  assert.equal(l.kwota, 380);
  // 1000 szt.: 178,50 + 50 + 1000 × 0,70 = 928,50
  assert.equal(wycena(z, scen({ wydrukowane: 1000 }), CENNIK).pozycje.find((x) => x.id === "tloczenie").kwota, 928.5);
});

test("Letterpress 90×50, 3 matryce, 1 szt.: 180 + 50,00 + 75 + 2,50 = 307,50 zł (Letterpress!B14)", () => {
  const z = zl({ technologie: { ciecie: { on: false }, letterpress: { on: true, matryc: 3, ustawien: 1 } } });
  assert.equal(wycena(z, scen({ wydrukowane: 1 }), CENNIK).pozycje.find((l) => l.id === "letterpress").kwota, 307.5);
});

test("Sztancowanie: progi jak w arkuszu, z zachowaną anomalią 1000 → 1001", () => {
  const k = (n) => wycena(zl({ technologie: { ciecie: { on: false }, sztancowanie: { on: true } } }), scen({ formatek: { zArkuszy: n } }), CENNIK).pozycje.find((l) => l.id === "sztancowanie").kwota;
  assert.equal(k(400), 200);
  assert.equal(k(1000), 440);
  assert.equal(k(1001), 380.3);
});

test("Kaszerowanie: stała cena kanapki — do 20 kanapek 45 zł, potem 1,80 zł/szt. (Kalkulator!C61)", () => {
  const k = (n) => wycena(zl({ technologie: { ciecie: { on: false }, kaszerowanie: { on: true } } }), scen({ formatek: { zArkuszy: n } }), CENNIK).pozycje.find((l) => l.id === "kaszerowanie").kwota;
  assert.equal(k(20), 45);
  assert.equal(k(30), 63);
});

test("Cięcie: linie × stosy × stawka, minimalka 30 zł", () => {
  const z = zl();
  const s = scen({ arkuszy: 100, formatek: { zArkuszy: 1000 }, ciecia: { arkusz: 20, formatka: 30, stosyArkusz: 1, stosyFormatka: 5 } });
  // 20 × 1 + 30 × 5 = 170 linii × 0,50 = 85 zł
  assert.equal(wycena(z, s, CENNIK).pozycje.find((l) => l.id === "ciecie").kwota, 85);
  const C2 = { ...CENNIK, ciecie: { ...CENNIK.ciecie, tryb: "arkusz" } };
  // 20 × 100 + 30 × 1000 = 32 000 linii × 0,50 — dlatego domyślnie liczymy na stos
  assert.equal(wycena(z, s, C2).pozycje.find((l) => l.id === "ciecie").kwota, 16000);
});

test("Stosy: 1000 ark. × 0,405 mm = 405 mm → 6 stosów po 80 mm", () => {
  const z = zl({ naklad: 100000, uzytek: { w: 90, h: 50, wlokno: "dowolne" }, technologie: { cyfra: { on: true, kolor: "4+0" } } });
  const s = planuj(z, MASZYNY).scenariusze[0];
  assert.equal(s.ciecia.stosyArkusz, Math.ceil((s.arkuszy * 0.405) / 80));
});

test("Wybrana formatka SRA3+ z B1 LG: włókno długie → 4 szt., krótkie → 3 szt.", () => {
  const z = zl({ papier: { gram: 350, mikrony: 405 }, uzytek: { w: 90, h: 50, wlokno: "dowolne" }, technologie: { cyfra: { on: true, kolor: "4+0" } } });
  const plan = planuj(z, MASZYNY);
  const lg = wariantFormatki(z, MASZYNY, plan, { w: 330, h: 488, wlokno: "dlugie" });
  const sg = wariantFormatki(z, MASZYNY, plan, { w: 330, h: 488, wlokno: "krotkie" });
  assert.equal(lg.formatek.naArkusz, 4);
  assert.equal(sg.formatek.naArkusz, 3);
  assert.equal(lg.formatka.uzytkow, 30);                       // 6 × 5 użytków obróconych (50 wzdłuż 330: 6·50+5·3 = 315 ≤ 316)
  assert.ok(lg.ostrzezenia.some((o) => o.includes("PX300")));  // karton 350 g na LG — ostrzeżenie, nie blokada
  assert.equal(sg.ostrzezenia.length, 0);
});

test("Wybrana formatka: wizytówki z włóknem wzdłuż dłuższego boku obracają się na formatce", () => {
  const z = zl({ uzytek: { w: 90, h: 50, wlokno: "dlugi" }, technologie: { cyfra: { on: true, kolor: "4+0" } } });
  const plan = planuj(z, MASZYNY);
  const sg = wariantFormatki(z, MASZYNY, plan, { w: 330, h: 488, wlokno: "krotkie" }); // włókno ∥ 330 → 90 wzdłuż 330
  assert.equal(sg.formatka.uw, 90);
  const lg = wariantFormatki(z, MASZYNY, plan, { w: 330, h: 488, wlokno: "dlugie" });  // włókno ∥ 488 → 90 wzdłuż 488
  assert.equal(lg.formatka.uw, 50);
});

test("Arkusz bazowy = formatka (kupione SRA3+): 1 z arkusza, bez cięcia arkusza", () => {
  const z = zl({ arkusz: { a: 330, b: 488, wlokno: "krotkie" }, technologie: { cyfra: { on: true, kolor: "4+0" } } });
  const plan = planuj(z, MASZYNY);
  const w = wariantFormatki(z, MASZYNY, plan, { w: 330, h: 488, wlokno: "dlugie" });
  assert.equal(w.formatek.naArkusz, 1);
  assert.equal(w.ciecia.arkusz, 0);
  assert.equal(w.formatka.wlokno, "krotkie");                  // włókno dyktuje kupiony arkusz
});

test("Ręczna siatka większa niż formatka → ostrzeżenie", () => {
  const z = zl({ technologie: { cyfra: { on: true, kolor: "4+0" } } });
  const w = wariantFormatki(z, MASZYNY, planuj(z, MASZYNY), { w: 330, h: 488, wlokno: "krotkie", nx: 4, ny: 9 });
  assert.ok(w.ostrzezenia.some((o) => o.includes("nie mieści się w formatce")));
});

test("Rozcinka i margines ze zlecenia: SRA3+ SG, 90×50 wzdłuż dłuższego", () => {
  const base = { uzytek: { w: 90, h: 50, wlokno: "dlugi" }, technologie: { cyfra: { on: true, kolor: "4+0" } } };
  const f = { w: 330, h: 488, wlokno: "krotkie" };
  const run = (over) => { const z = zl({ ...base, ...over }); return wariantFormatki(z, MASZYNY, planuj(z, MASZYNY), f); };
  // domyślnie 3 / 7: 330−14 = 316 → 3 × 90; 488−14 = 474 → 9 × 50 (9·50 + 8·3 = 474)
  assert.equal(run({ rozcinka: 3, margines: 7 }).formatka.uzytkow, 27);
  // margines 10: 468 → 8 rzędów
  assert.equal(run({ rozcinka: 3, margines: 10 }).formatka.uzytkow, 24);
  // rozcinka 0, margines 7: 474 / 50 = 9 rzędów; cięcia: 1 na przerwę → (3−1) + (9−1) + 4 = 14
  const r0 = run({ rozcinka: 0, margines: 7 });
  assert.equal(r0.formatka.uzytkow, 27);
  assert.equal(r0.ciecia.formatka, 14);
  assert.equal(run({ rozcinka: 3, margines: 7 }).ciecia.formatka, 24); // 2·2 + 2·8 + 4
});

test("Rozcinka zmienia wymiar formatki w sugestiach (sito, montaż 1: 104 × 64 → 100 × 60 przy marginesie 5)", () => {
  const z = zl({ uzytek: { w: 90, h: 50, wlokno: "dlugi" }, technologie: { sito: { on: true } }, montaz: 1, rozcinka: 3, margines: 5 });
  const s = planuj(z, MASZYNY).scenariusze[0];
  assert.deepEqual([Math.max(s.formatka.w, s.formatka.h), Math.min(s.formatka.w, s.formatka.h)], [100, 60]);
});

test("Wskazana formatka liczy cięcia arkusza tak samo jak ta sama sugestia", () => {
  const z = zl({ uzytek: { w: 90, h: 50, wlokno: "dlugi" }, technologie: { cyfra: { on: true, kolor: "4+0" } }, rozcinka: 3, margines: 7 });
  const plan = planuj(z, MASZYNY);
  const w = wariantFormatki(z, MASZYNY, plan, { w: 330, h: 488, wlokno: "krotkie" });
  const s = plan.scenariusze.find((x) => x.formatka.standard);
  assert.equal(w.ciecia.arkusz, s.ciecia.arkusz);
});

test("Tekst wyceny wg formatki Kolorów: tytuł, format, nakład, papier, druk, introligatorka", () => {
  const z = zl({ nazwa: "Wizytówki kaszerowane z HS", klient: "Khorei", produkt: "Wizytówki", naklad: 300,
    papier: { nazwa: "Keaykolour Jet Black 300 g", gram: 300 }, papier2: { nazwa: "Keaykolour China White 300 g" },
    uwagiKlient: "Termin 7 dni roboczych",
    technologie: { ciecie: { on: true }, kaszerowanie: { on: true }, tloczenie: { on: true, a: 9, b: 5, strony: 1 } } });
  const t = tekstWyceny(z).split("\n");
  assert.equal(t[0], "Wycena: Wizytówki kaszerowane z HS");
  assert.equal(t[1], "Format: 90x50 mm");
  assert.equal(t[2], "Nakład: 300 szt.");
  assert.equal(t[3], "Papier: Keaykolour Jet Black 300 g + Keaykolour China White 300 g (kaszerowane)");
  assert.equal(t[4], "Druk: tłoczenie 9x5 cm (strona A)");   // kaszerowane: strona kanapki (10.12.2026)
  assert.equal(t[5], "Introligatorka: Kaszerowanie, cięcie");
  assert.equal(t[6], "Uwagi: Termin 7 dni roboczych");
});

test("Numer i tytuł zlecenia: 007/MP/Wizytówki - Khorei Wizytówki Kaszerowane z HS", () => {
  const nr = numerZlecenia(7, "mp", "Wizytówki");
  assert.equal(nr, "007/MP/Wizytówki");
  assert.equal(tytul({ nazwa: "Wizytówki Kaszerowane z HS", klient: "Khorei" }, nr), "Zlecenie 007/MP/Wizytówki - Khorei Wizytówki Kaszerowane z HS");
  // tekst poprawiony ręcznie: zmienia się tylko pierwsza linia
  assert.equal(zamienTytul("Wycena: X\nFormat: 1x1 mm", "Zlecenie 001/AKK"), "Zlecenie 001/AKK\nFormat: 1x1 mm");
});

// Notatka „Jeden wzór – różne nakłady” (Radek, 24.11.2026): naklejki w jednym formacie, 5 wzorów po 100 szt. + 1 wzór × 50.
const NAKLEJKI = [100, 100, 100, 100, 100, 50].map((naklad, i) => ({ nazwa: `N${i + 1}`, naklad }));

test("Wzory na cyfrze: jeden układ formatki powtarzany N razy — najmniej formatek, nadwyżki na wzór", () => {
  const r = rozkladWzorow(NAKLEJKI, 24, true);              // 24 naklejki na formatce
  assert.equal(r.formatek, 25);                             // przy 23 formatkach: 5 × 5 + 3 = 28 miejsc > 24
  assert.deepEqual(r.pozycje.map((w) => w.miejsc), [4, 4, 4, 4, 4, 2]);
  assert.deepEqual(r.pozycje.map((w) => w.nadwyzka), [0, 0, 0, 0, 0, 0]);
  assert.equal(r.wolne, 2 * 25);                            // 2 wolne miejsca na każdej formatce
});

test("Wzory bez mieszania (sito / tłoczenie): każdy wzór na własnych formatkach", () => {
  const r = rozkladWzorow(NAKLEJKI, 4, false);              // montaż 4 na formatce
  assert.equal(r.formatek, 5 * 25 + 13);                    // 100/4 = 25, 50/4 → 13
  assert.equal(r.pozycje[5].nadwyzka, 2);
});

test("Więcej wzorów niż miejsc na formatce: kilka układów, ⌈Σ / miejsc⌉", () => {
  const L = Array.from({ length: 30 }, (_, i) => ({ nazwa: `Osoba ${i + 1}`, naklad: 100 }));  // wizytówki 30 osób
  const r = rozkladWzorow(L, 24, true);
  assert.equal(r.formatek, 125);
  assert.equal(r.ukladow, 2);
});

test("Lista wzorów: różne nakłady z formularza albo równy podział (arkusz: C6, C9)", () => {
  assert.deepEqual(listaWzorow({ naklad: 500, wzory: 2 }).map((w) => w.naklad), [250, 250]);
  assert.deepEqual(listaWzorow({ naklad: 0, wzory: 1, wzoryRozne: true, wzoryLista: [{ nazwa: "A", naklad: 100 }, { nazwa: "", naklad: 50 }, { nazwa: "C", naklad: 0 }] }),
    [{ id: "w1", nazwa: "A", naklad: 100, inny: false }, { id: "w2", nazwa: "Wariant 2", naklad: 50, inny: false }]);   // 17.12: warianty z id
});

test("Przygotowanie × wzory: każda matryca i ustawienie osobno; wspólne — gdy przełącznik wyłączony", () => {
  const baza = { uzytek: { w: 90, h: 50, wlokno: "dlugi" }, naklad: 300, montaz: 1, rozcinka: 3, margines: 7,
    papier: { gram: 300, mikrony: 435, cenaDostawcy: 9.8, cenaLicze: 0 } };
  const wyc = (wzory, naWzor) => {
    const z = zl({ ...baza, wzory, technologie: { ciecie: { on: true }, tloczenie: { on: true, a: 9, b: 5, matryc: 1, montaz: 1, strony: 1, ustawien: 1, naWzor } } });
    return porownaj(z, planuj(z, MASZYNY), CENNIK).best.wycena.pozycje.find((l) => l.id === "tloczenie").kwota;
  };
  const K = CENNIK.tloczenie, pole = (9 + K.zapasMatrycyCm) * (5 + K.zapasMatrycyCm);
  const roznica = (pole * K.matrycaCm2 * 2) * K.marzaMatryca + K.ustawienie * 2;   // 3 wzory zamiast 1: +2 matryce, +2 ustawienia
  assert.ok(Math.abs(wyc(3, true) - wyc(1, true) - roznica) < 0.02);
  assert.equal(wyc(3, false), wyc(1, false));
});

test("Tekst wyceny z różnymi nakładami: lista wzorów pod nakładem", () => {
  const z = zl({ nazwa: "Naklejki", naklad: 550, wzory: 6, wzoryRozne: true, wzoryLista: NAKLEJKI, technologie: { cyfra: { on: true, kolor: "4+0" } } });
  const t = tekstWyceny(z).split("\n");
  assert.equal(t[2], "Nakład: 550 szt. (6 wzorów)");
  assert.equal(t[3], "    N1: 100 szt.");
  assert.equal(t[8], "    N6: 50 szt.");
  assert.equal(tekstWyceny(zl({ naklad: 500, wzory: 5 })).split("\n")[2], "Nakład: 500 szt. (5 wzorów po 100 szt.)");
  assert.equal(tekstWyceny(zl({ naklad: 300, wzory: 3 })).split("\n")[2], "Nakład: 300 szt. (3 wzory po 100 szt.)");
});

// Kaszerowanie dwóch różnych papierów (ustalone z Radkiem 10.12.2026): papier 2 z własnym formatem, włóknem i zwyżką.
// Wizytówki 90 × 50, 500 szt., bez cyfry: papier 1 B1 700 × 1000 LG → 4 kanapki 345 × 495 (włókno ∥ 495) → 28 kanapek z 7 ark.
const kasz2 = (papier2) => zl({ papier: { gram: 300, mikrony: 435, cenaDostawcy: 9.8, cenaLicze: 0 },
  papier2: { cenaDostawcy: 6, cenaLicze: 0, mikrony: 300, ...papier2 },
  uzytek: { w: 90, h: 50, wlokno: "dlugi" }, naklad: 500, montaz: 1, rozcinka: 3, margines: 7,
  technologie: { ciecie: { on: true }, kaszerowanie: { on: true }, letterpress: { on: true, matryc: 3, ustawien: 1, klisz: 1 } } });

test("Kaszerowanie: papier 2 jak papier 1 — tyle samo arkuszy, jak w arkuszu", () => {
  const b = porownaj(kasz2({}), planuj(kasz2({}), MASZYNY), CENNIK).best;
  assert.equal(b.papier2.jakPapier1, true);
  assert.equal(b.papier2.arkuszy, b.arkuszy);
  // papier: 7 × 9,8 × 1,3 + 7 × 6 × 1,3 = 89,18 + 54,60
  assert.equal(b.wycena.pozycje.find((l) => l.id === "papier").kwota, 143.78);
});

test("Kaszerowanie: papier 2 z B2 500 × 700 LG — 1 kanapka 345 × 495 z arkusza, 25 ark. (+ własna zwyżka)", () => {
  const z = kasz2({ arkusz: { jakPapier1: false, a: 500, b: 700, wlokno: "dlugie" }, zwyzka: 2 });
  const b = porownaj(z, planuj(z, MASZYNY), CENNIK).best;
  // potrzeba kanapek: 500 jedynek / 20 na kanapce = 25; B2 po obcięciu 490 × 690 → 1 kanapka ze zgodnym włóknem
  assert.equal(b.papier2.potrzeba, 25);
  assert.equal(b.papier2.naArkusz, 1);
  assert.equal(b.papier2.arkuszy, 27);
  assert.equal(b.papier2.wloknoZgodne, true);
  assert.equal(b.arkuszy, 7);   // papier 1 bez zmian
  // papier: 7 × 12,74 + 27 × 7,80 = 89,18 + 210,60
  assert.equal(b.wycena.pozycje.find((l) => l.id === "papier").kwota, 299.78);
  // stos kanapki = 435 + 300 µm
  assert.equal(b.ciecia.stosyKanapka, Math.ceil((28 * 0.735) / 80));
});

test("Kaszerowanie: papier 2 z włóknem w poprzek — liczymy, ale z ostrzeżeniem", () => {
  const z = kasz2({ arkusz: { jakPapier1: false, a: 500, b: 700, wlokno: "krotkie" } });
  const p = planuj(z, MASZYNY);
  const b = porownaj(z, p, CENNIK).best;
  assert.equal(b.papier2.wloknoZgodne, false);
  assert.equal(b.papier2.naArkusz, 1);
  assert.match(b.papier2.ostrzezenie, /włókno w poprzek/);
});

test("Kaszerowanie: strona kanapki w tekście i etapach; druk cyfrowy na każdym papierze przed kaszerowaniem", async () => {
  const { etapyProdukcji } = await import("../engine/produkcja.js");
  const z = zl({ technologie: { kaszerowanie: { on: true }, cyfra: { on: true, kolor: "4+0", strona: "AB" }, tloczenie: { on: true, a: 9, b: 5, strony: 2, strona: "AB" }, foliowanie: { on: true, strony: 1, strona: "B" } } });
  const t = tekstWyceny(z).split("\n");
  assert.ok(t.includes("Druk: cyfrowy 4+0 (obie strony) + tłoczenie 9x5 cm (obie strony)"));
  assert.ok(t.some((l) => l.includes("foliowanie (strona B)")));
  const e = etapyProdukcji(z, null).map((x) => x.id);
  assert.ok(e.indexOf("cyfra-a") < e.indexOf("kaszerowanie") && e.indexOf("cyfra-b") < e.indexOf("kaszerowanie"));
  assert.ok(e.indexOf("kaszerowanie") < e.indexOf("tloczenie"));
  assert.equal(etapyProdukcji(z, null).find((x) => x.id === "tloczenie").nazwa, "Tłoczenie — obie strony");
});

// Druk cyfrowy przy kaszerowaniu (Radek, 10.12.2026): papier 1 i papier 2 drukowane osobno, jednostronnie.
// Wizytówki 90 × 50, 500 szt., SRA3+ z cyfrą: strona A + B = dwa przebiegi 4+0, każdy z ceną progu dla swojego nakładu.
test("Kaszerowanie + cyfra: obie strony = dwa jednostronne przebiegi (papier 1 i papier 2)", () => {
  const baza = { papier: { gram: 300, mikrony: 435, cenaDostawcy: 9.8, cenaLicze: 0 }, papier2: { cenaDostawcy: 6, cenaLicze: 0 },
    uzytek: { w: 90, h: 50, wlokno: "dlugi" }, naklad: 500, rozcinka: 3, margines: 7 };
  const zA = zl({ ...baza, technologie: { ciecie: { on: true }, kaszerowanie: { on: true }, cyfra: { on: true, kolor: "4+0", strona: "A" } } });
  const zAB = zl({ ...baza, technologie: { ciecie: { on: true }, kaszerowanie: { on: true }, cyfra: { on: true, kolor: "4+0", strona: "AB" } } });
  const a = porownaj(zA, planuj(zA, MASZYNY), CENNIK).best;
  const ab = porownaj(zAB, planuj(zAB, MASZYNY), CENNIK).lista.find((x) => x.id === a.id);
  const ca = a.wycena.pozycje.find((l) => l.id === "cyfra"), cab = ab.wycena.pozycje.find((l) => l.id === "cyfra");
  const p = cenaPrzelotu("4+0", a.formatek.zArkuszy, CENNIK);
  assert.equal(ca.kwota, Math.max(CENNIK.cyfra.minimalka, Math.round(a.formatek.zArkuszy * p * 100) / 100));
  assert.equal(cab.kwota, Math.max(CENNIK.cyfra.minimalka, Math.round(2 * a.formatek.zArkuszy * p * 100) / 100));   // papier 2 jak papier 1
  assert.match(cab.label, /strona A \+ B/);
});
