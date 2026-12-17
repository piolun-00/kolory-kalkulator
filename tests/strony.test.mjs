/* KALKULATOR POLIGRAFICZNY KHOREI — Copyright © 2026 Radosław Prośniak (KHOREI).
   Wszelkie prawa zastrzeżone. Licencja użytkowa: patrz LICENSE.
   Zastrzeżenie TDM (art. 4 dyrektywy 2019/790): eksploracja tekstów i danych zabroniona bez zgody autora. */
// Zakładka = strona w druku (Radek 17.12.2026): awers i rewers mają osobne kroki, druk cyfrowy ma tylko liczbę kolorów
// 1–4; silnik składa z tego kolorystykę „a+b” (bez kaszerowania) albo dwa przeloty jednostronne (z kaszerowaniem).
import test from "node:test";
import assert from "node:assert/strict";
import { planuj, wariantFormatki } from "../engine/cut.js";
import { wycena, kluczCyfry } from "../engine/pricing.js";
import { tekstWyceny } from "../engine/tekst.js";
import { MASZYNY, CENNIK } from "../engine/config.js";
import { sciezkaZ, sciezkaLiczona, nowyKrok, ustawKaszerowanie } from "../engine/sciezka.js";

// Wizytówki 90 × 50, 500 szt., SRA3+ 330 × 488 LG (przykład Radka)
const baza = (technologie) => ({
  nazwa: "Wizytówki", uzytek: { w: 90, h: 50, wlokno: "dlugi" }, naklad: 500, wzory: 1, zwyzkaArkuszy: 0, montaz: 0,
  arkusz: { format: "b1", a: 700, b: 1000, wlokno: "dlugie" }, rozcinka: 3, margines: 7,
  papier: { nazwa: "Keaykolour", gram: 300, mikrony: 435, cenaDostawcy: 9.8, cenaLicze: 0 }, papier2: { gram: 300, mikrony: 435 },
  technologie: technologie || { cyfra: { on: true, kolor: "4+4" }, ciecie: { on: true } },
});
const SRA3 = { w: 330, h: 488, wlokno: "dlugie" };
const policz = (z) => { const p = planuj(z, MASZYNY); const s = wariantFormatki(z, MASZYNY, p, SRA3); return wycena(z, s, CENNIK); };
const cyfra = (strona, kolory) => nowyKrok("cyfra", { strona, kolory, zakladka: strona });

test("Awers 4 + rewers 4 bez kaszerowania = jeden przelot 4+4, ta sama cena co stara „4+4”", () => {
  const stara = baza();
  const z = { ...baza(), sciezka: [cyfra("A", 4), cyfra("B", 4), nowyKrok("ciecie", { zakladka: "A" })] };
  const S = sciezkaLiczona(z).filter((k) => k.typ === "cyfra");
  assert.deepEqual(S.map((k) => [k.kolor, k.strona]), [["4+4", null]]);
  assert.equal(policz(z).netto, policz(stara).netto);
  assert.match(tekstWyceny(z, { wycena: policz(z) }), /cyfrowy 4\+4/);
});

test("Awers 4 + rewers 1 → 4+1; sam awers 4 → 4+0", () => {
  const z = { ...baza(), sciezka: [cyfra("A", 4), cyfra("B", 1)] };
  assert.equal(sciezkaLiczona(z).find((k) => k.typ === "cyfra").kolor, "4+1");
  const z2 = { ...baza(), sciezka: [cyfra("A", 4)] };
  assert.equal(sciezkaLiczona(z2).find((k) => k.typ === "cyfra").kolor, "4+0");
});

test("Z kaszerowaniem: awers 4 + rewers 4 = dwa przeloty jednostronne 4+0 (jak dotąd „obie strony”)", () => {
  const stara = baza({ cyfra: { on: true, kolor: "4+0", strona: "AB" }, kaszerowanie: { on: true }, ciecie: { on: true } });
  const z = { ...baza(), sciezka: ustawKaszerowanie([cyfra("A", 4), cyfra("B", 4), nowyKrok("ciecie", { zakladka: "A" })], true) };
  const S = sciezkaLiczona(z).filter((k) => k.typ === "cyfra");
  assert.deepEqual(S.map((k) => [k.kolor, k.strona]), [["4+0", "AB"]]);
  assert.equal(policz(z).netto, policz({ ...stara, sciezka: sciezkaZ(stara) }).netto);
  // różna liczba kolorów → dwa osobne kroki
  const z2 = { ...z, sciezka: z.sciezka.map((k) => (k.typ === "cyfra" && k.strona === "B" ? { ...k, kolory: 1 } : k)) };
  assert.deepEqual(sciezkaLiczona(z2).filter((k) => k.typ === "cyfra").map((k) => [k.kolor, k.strona]), [["4+0", "A"], ["1+0", "B"]]);
});

test("Wyłączenie kaszerowania zostawia rewers z zakładki (drukuje się dalej, bez sklejania)", () => {
  const S = ustawKaszerowanie(ustawKaszerowanie([cyfra("A", 4), cyfra("B", 4)], true), false);
  assert.deepEqual(S.map((k) => [k.typ, k.strona]), [["cyfra", "A"], ["cyfra", "B"]]);
});

test("Kolorystyka bez wiersza w cenniku (2, 3 kolory) — ROBOCZO wg pełnego koloru", () => {
  assert.equal(kluczCyfry("4+4", CENNIK), "4+4");
  assert.equal(kluczCyfry("2+0", CENNIK), "4+0");
  assert.equal(kluczCyfry("3+1", CENNIK), "4+1");
  assert.equal(kluczCyfry("1+3", CENNIK), "4+1");
  const z = { ...baza(), sciezka: [cyfra("A", 2)] };
  assert.match(policz(z).pozycje.find((p) => p.id === "cyfra").opis, /stawka 4\+0 — ROBOCZO/);
});

test("Foliowanie na awersie i rewersie (bez kaszerowania) = jedno foliowanie dwustronne", () => {
  const z = { ...baza(), sciezka: [cyfra("A", 4), nowyKrok("foliowanie", { strona: "A", zakladka: "A" }), nowyKrok("foliowanie", { strona: "B", zakladka: "B" })] };
  const F = sciezkaLiczona(z).filter((k) => k.typ === "foliowanie");
  assert.deepEqual(F.map((k) => k.strony), [2]);
  assert.match(policz(z).pozycje.find((p) => p.id === "foliowanie").label, /dwustronne/);
});

test("Formatka technologii ma własny spad naokoło (domyślnie 3 mm) — między formatkami 2 × spad", async () => {
  const { bloki } = await import("../engine/sciezka.js");
  const k = nowyKrok("tloczenie", { zakladka: "A" });
  const z = { ...baza(), sciezka: [{ ...k, blok: { ...k.blok, on: true } }] };
  const B = bloki(z);
  assert.deepEqual([B.top.w, B.top.h, B.top.spad, B.top.gap], [183, 50, 3, 6]);
  const z2 = { ...z, sciezka: [{ ...z.sciezka[0], blok: { ...z.sciezka[0].blok, spad: 5 } }] };
  assert.deepEqual([bloki(z2).top.spad, bloki(z2).top.gap], [5, 10]);
  // stara wycena bez pola spad: rozcinka 6 → spad 3
  const z3 = { ...z, sciezka: [{ ...z.sciezka[0], blok: { on: true, nx: 2, ny: 1, orient: "poziom", rozcinka: 6, wewn: null } }] };
  assert.equal(bloki(z3).top.spad, 3);
});
