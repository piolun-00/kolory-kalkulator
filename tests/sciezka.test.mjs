/* KALKULATOR POLIGRAFICZNY KHOREI — Copyright © 2026 Radosław Prośniak (KHOREI).
   Wszelkie prawa zastrzeżone. Licencja użytkowa: patrz LICENSE.
   Zastrzeżenie TDM (art. 4 dyrektywy 2019/790): eksploracja tekstów i danych zabroniona bez zgody autora. */
// Ścieżka produkcji i impozycja zagnieżdżona (ustalone z Radkiem 17.12.2026)
import test from "node:test";
import assert from "node:assert/strict";
import { planuj, wariantFormatki } from "../engine/cut.js";
import { wycena, porownaj } from "../engine/pricing.js";
import { tekstWyceny } from "../engine/tekst.js";
import { etapyProdukcji } from "../engine/produkcja.js";
import { MASZYNY, CENNIK } from "../engine/config.js";
import { sciezkaZ, mapaTech, bloki, nowyKrok, dodajKrok, przesunKrok, ustawKaszerowanie, walidujIlosci, kolorTechnologii } from "../engine/sciezka.js";

// Wizytówki 90 × 50, 500 szt., cyfra 4+0, B1 → SRA3 330 × 488 LG (przykład Radka)
const baza = (over = {}) => ({
  nazwa: "Wizytówki", uzytek: { w: 90, h: 50, wlokno: "dlugi" }, naklad: 500, wzory: 1, zwyzkaArkuszy: 0, montaz: 0,
  arkusz: { format: "b1", a: 700, b: 1000, wlokno: "dlugie" }, rozcinka: 3, margines: 7,
  papier: { nazwa: "Keaykolour Jet Black", gram: 300, mikrony: 435, cenaDostawcy: 9.8, cenaLicze: 0 }, papier2: {},
  technologie: { cyfra: { on: true, kolor: "4+0" }, tloczenie: { on: true, a: 9, b: 5, matryc: 1, montaz: 1, strony: 1, ustawien: 1 }, ciecie: { on: true } },
  ...over,
});
const SRA3 = { w: 330, h: 488, wlokno: "dlugie" };
const policz = (z) => { const p = planuj(z, MASZYNY); const s = wariantFormatki(z, MASZYNY, p, SRA3); return { s, w: wycena(z, s, CENNIK) }; };

test("Stara wycena → ścieżka w kolejności domyślnej; ta sama cena co z technologii", () => {
  const z = baza();
  assert.deepEqual(sciezkaZ(z).map((k) => k.typ), ["cyfra", "tloczenie", "ciecie"]);
  const stara = policz(z).w.netto;
  const nowa = policz({ ...z, sciezka: sciezkaZ(z) }).w.netto;
  assert.equal(nowa, stara);
});

test("Hot stamping z własną formatką 2 uż.: blok 183 × 50 jest „użytkiem” SRA3, montaż tłoczenia = 2", () => {
  const z = baza();
  z.sciezka = sciezkaZ(z).map((k) => (k.typ === "tloczenie" ? { ...k, blok: { on: true, nx: 2, ny: 1, orient: "poziom", rozcinka: 6 } } : k));
  const B = bloki(z);
  // 2 × 90 + 3 mm spadu między użytkami = 183 × 50; wokół bloku rozcinka 6 mm
  assert.deepEqual([B.top.w, B.top.h, B.top.n, B.top.gap], [183, 50, 2, 6]);
  assert.equal(mapaTech(z).tloczenie.montaz, 2);
  const { s, w } = policz(z);
  // SRA3 LG (włókno ∥ 488): blok obrócony 50 × 183 → 5 × 2 bloków = 10 bloków po 2 uż. = 20 uż. (włókno wzdłuż 90 mm)
  assert.equal(s.formatka.jednostek, 10);
  assert.equal(s.formatka.naJednostke, 2);
  assert.equal(s.formatka.uzytkow, 20);
  // cięcie bloku na 2 użytki: jedna przerwa ze spadem = 2 linie na blok
  assert.equal(s.ciecia.bloki[0].linii, 2);
  assert.equal(s.ciecia.bloki[0].sztuk, s.formatek.zArkuszy * 10);
  assert.match(w.pozycje.find((l) => l.id === "tloczenie").opis, /montaż 2, własna formatka/);
  // etapy: przed tłoczeniem cięcie na jego formatki
  const e = etapyProdukcji(z, s).map((x) => x.id);
  assert.ok(e.indexOf(`bloki-${z.sciezka[1].id}`) === e.indexOf(z.sciezka[1].id) - 1);
});

test("Zagnieżdżenie: sito na blokach 2 × 1 z bloków tłoczenia 2 uż. = 4 uż. w bloku sita", () => {
  const z = baza({ technologie: { cyfra: { on: true, kolor: "4+0" }, sito: { on: true, rodzaj: "Jeden przelot", ustawien: 1, klisz: 1, swiecen: 1 }, tloczenie: { on: true, a: 9, b: 5, matryc: 1, montaz: 1, strony: 1, ustawien: 1 }, ciecie: { on: true } } });
  z.sciezka = sciezkaZ(z).map((k) => (k.typ === "sito" ? { ...k, blok: { on: true, nx: 1, ny: 2, orient: "poziom", rozcinka: 8 } }
    : k.typ === "tloczenie" ? { ...k, blok: { on: true, nx: 2, ny: 1, orient: "poziom", rozcinka: 6 } } : k));
  const B = bloki(z);
  assert.equal(B.poziomy.length, 2);
  assert.equal(B.top.krok.typ, "sito");
  assert.deepEqual([B.top.w, B.top.h, B.top.n], [183, 106, 4]);   // 2 bloki 183 × 50 jeden nad drugim, 6 mm między nimi
  const { s } = policz(z);
  assert.equal(s.formatka.naJednostke, 4);
  assert.equal(s.ciecia.bloki.length, 2);
});

test("Ten sam typ na awersie i rewersie = dwa kroki, każdy z własną matrycą", () => {
  const z = baza({ technologie: { kaszerowanie: { on: true }, cyfra: { on: true, kolor: "4+0", strona: "A" }, ciecie: { on: true } }, papier2: { cenaDostawcy: 6, cenaLicze: 0 } });
  let S = sciezkaZ(z);
  S = dodajKrok(S, nowyKrok("tloczenie", { strona: "A" }));
  S = dodajKrok(S, nowyKrok("tloczenie", { strona: "B", param: { a: 5, b: 5 } }));
  z.sciezka = S;
  const { w } = policz(z);
  const tl = w.pozycje.filter((l) => l.id === "tloczenie");
  assert.equal(tl.length, 2);
  assert.deepEqual(tl.map((l) => l.label), ["Tłoczenie — strona A", "Tłoczenie — strona B"]);
  assert.ok(tekstWyceny(z).includes("tłoczenie 9x5 cm (strona A) + tłoczenie 5x5 cm (strona B)"));
  assert.equal(mapaTech(z).tloczenie.strona, "AB");
});

test("Wariant „inny niż wszystkie”: własne formatki i dodatkowe tłoczenie liczone od jego ilości", () => {
  const z = baza({ technologie: { cyfra: { on: true, kolor: "4+0" }, ciecie: { on: true } }, wzoryRozne: true,
    wzoryLista: [{ id: "w1", nazwa: "Jan Kowalski", naklad: 300 }, { id: "w2", nazwa: "Anna Nowak", naklad: 200, inny: true }] });
  z.sciezka = dodajKrok(sciezkaZ(z), nowyKrok("tloczenie", { wariant: "w2" }));
  const { s, w } = policz(z);
  const v2 = s.wzory.pozycje.find((p) => p.id === "w2");
  assert.ok(v2.formatek > 0 && v2.wydrukowane >= 200);   // własne formatki (nie mieszany z w1)
  const tl = w.pozycje.find((l) => l.id === "tloczenie");
  assert.equal(tl.label, "Tłoczenie — Anna Nowak");
  assert.match(tl.opis, new RegExp(`${Math.ceil(v2.wydrukowane)} uderz`));
  assert.ok(tekstWyceny(z).includes("    Anna Nowak: 200 szt. (dodatkowo: tłoczenie 9x5 cm)"));
});

test("Kolejność ścieżki: przesuwanie, kaszerowanie z rdzenia, kolory technologii", () => {
  let S = sciezkaZ(baza());
  S = przesunKrok(S, S[1].id, -1);
  assert.deepEqual(S.map((k) => k.typ), ["tloczenie", "cyfra", "ciecie"]);
  S = ustawKaszerowanie(S, true);
  assert.ok(S.some((k) => k.typ === "kaszerowanie"));
  assert.ok(S.filter((k) => k.typ === "cyfra" || k.typ === "tloczenie").every((k) => k.strona === "A"));
  assert.equal(ustawKaszerowanie(S, false).some((k) => k.typ === "kaszerowanie"), false);
  assert.equal(kolorTechnologii("cyfra"), "#257de0");
  assert.notEqual(kolorTechnologii("tloczenie"), kolorTechnologii("sito"));
});

test("Ilości wariantów: suma ≠ nakład → ostrzeżenie, OK zapisuje potwierdzenie", () => {
  const z = baza({ naklad: 500, wzoryRozne: true, wzoryLista: [{ naklad: 300 }, { naklad: 150 }] });
  const v = walidujIlosci(z);
  assert.deepEqual([v.ok, v.suma, v.roznica, v.potwierdzone], [false, 450, -50, false]);
  assert.equal(walidujIlosci({ ...z, iloscPotwierdzona: "500:450" }).potwierdzone, true);
  assert.equal(walidujIlosci({ ...z, naklad: 450 }).ok, true);
});

test("Przeciąganie: krok ląduje przed / po kroku, na który go upuszczono (także z listy przefiltrowanej)", async () => {
  const { przeniesWzgledem } = await import("../engine/sciezka.js");
  const S = ["cyfra", "kaszerowanie", "tloczenie", "ciecie"].map((typ) => nowyKrok(typ));
  const ids = (L) => L.map((k) => k.typ);
  assert.deepEqual(ids(przeniesWzgledem(S, S[3].id, S[0].id, false)), ["ciecie", "cyfra", "kaszerowanie", "tloczenie"]);
  assert.deepEqual(ids(przeniesWzgledem(S, S[0].id, S[2].id, true)), ["kaszerowanie", "tloczenie", "cyfra", "ciecie"]);
  assert.deepEqual(ids(przeniesWzgledem(S, S[1].id, S[1].id, true)), ids(S));
});

test("Nowa wycena bez technologii: pusta ścieżka liczy się (sam papier), bez błędów", () => {
  const z = baza({ sciezka: [] });
  const p = planuj(z, MASZYNY);
  const s = wariantFormatki(z, MASZYNY, p, SRA3);
  const w = wycena(z, s, CENNIK);
  assert.deepEqual(w.pozycje.map((l) => l.id), ["papier", "wycena"]);
  assert.equal(tekstWyceny(z).includes("Druk: bez druku"), true);
});

test("Formatka technologii: dwie rozcinki — w środku (między użytkami) i między formatkami", () => {
  const z = baza();
  z.sciezka = sciezkaZ(z).map((k) => (k.typ === "tloczenie" ? { ...k, blok: { on: true, nx: 4, ny: 2, orient: "poziom", rozcinka: 10, wewn: 6 } } : k));
  const B = bloki(z);
  // 4 × 90 + 3 × 6 = 378; 2 × 50 + 1 × 6 = 106 (bez ustawienia wewn byłoby 369 × 103 przy spadach 3 mm)
  assert.deepEqual([B.top.w, B.top.h, B.top.gap, B.top.gapWewn], [378, 106, 10, 6]);
  const { s } = policz(z);
  assert.equal(s.ciecia.bloki[0].linii, 2 * 3 + 2 * 1);   // przerwy z rozcinką: 2 cięcia na przerwę
  z.sciezka[1].blok.wewn = null;
  assert.deepEqual([bloki(z).top.w, bloki(z).top.h], [369, 103]);
});
