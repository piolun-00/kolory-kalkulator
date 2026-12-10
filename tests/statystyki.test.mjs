import test from "node:test";
import assert from "node:assert/strict";
import { wielkanoc, swieta, swieto, dodajNieobecnosc, nieobecniWDniu, dniRobocze, dodajWydarzenie, wydarzeniaWDniu, usunWydarzenie } from "../engine/swieta.js";
import { nastepnyKrok, czasyEtapow, opisCzasu, zleceniaDoPrzychodu, seriaNarastajaca, miesiaceRoku, zmiana } from "../engine/statystyki.js";

test("Wielkanoc i święta ruchome (2026: 5.04, Boże Ciało 4.06; 2027: 28.03)", () => {
  assert.deepEqual(wielkanoc(2026), { m: 4, d: 5 });
  assert.deepEqual(wielkanoc(2027), { m: 3, d: 28 });
  assert.equal(swieto("2026-04-06"), "Poniedziałek Wielkanocny");
  assert.equal(swieto("2026-06-04"), "Boże Ciało");
  assert.equal(swieto("2026-05-24"), "Zielone Świątki");
});

test("14 dni ustawowo wolnych, Wigilia od 2025", () => {
  assert.equal(Object.keys(swieta(2027)).length, 14);
  assert.equal(swieto("2027-12-24"), "Wigilia");
  assert.equal(swieto("2024-12-24"), null);
  assert.equal(swieto("2026-11-11"), "Święto Niepodległości");
});

test("Dni robocze bez weekendów i świąt; nieobecności w dniu", () => {
  assert.equal(dniRobocze("2026-12-21", "2026-12-31"), 7);    // 11 dni − Wigilia, Boże Narodzenie (24–25) − weekend 26–27
  let L = dodajNieobecnosc([], { kto: "asia", typ: "urlop", od: "2026-12-28", do: "2026-12-31", dodal: "asia" });
  L = dodajNieobecnosc(L, { kto: "mateusz", typ: "chorobowe", od: "2026-12-29" });
  assert.equal(nieobecniWDniu(L, "2026-12-29").length, 2);
  assert.equal(nieobecniWDniu(L, "2026-12-31").map((x) => x.kto).join(), "asia");
});

const ET = (gotowe) => ["papier", "ciecie-arkusza", "cyfra", "pakowanie"].map((id, i) => ({ id, nazwa: { papier: "Papier skompletowany", "ciecie-arkusza": "Cięcie arkuszy", cyfra: "Druk cyfrowy 4+4", pakowanie: "Pakowanie" }[id], gotowe: gotowe[i] ? { kto: "produkcja", data: gotowe[i] } : null }));

test("Następny krok i „czeka na” papier", () => {
  const zl = { status: "w realizacji", utworzone: "2026-12-10T08:00:00Z", etapy: ET(["2026-12-10T09:00:00Z"]), pozycje: [] };
  assert.equal(nastepnyKrok(zl).opis, "Następny krok: Cięcie arkuszy");
  const czeka = { ...zl, etapy: ET([]), pozycje: [{ papierId: "x", domowic: 20, przyjeto: 0, status: "zamówiony", dostawca: "Antalis" }] };
  assert.equal(nastepnyKrok(czeka).opis, "Czeka na: dostawę papieru (Antalis)");
  const zam = { ...zl, etapy: ET([]), pozycje: [{ papierId: "x", domowic: 20, przyjeto: 0 }] };
  assert.equal(nastepnyKrok(zam).opis, "Czeka na: zamówienie papieru (20 ark.)");
  assert.equal(nastepnyKrok({ ...zl, status: "zakończone" }), null);
});

test("Czas etapu = od końca poprzedniego do końca obecnego; mediana i najdłuższy", () => {
  const z1 = { numer: "001", status: "w realizacji", utworzone: "2026-12-10T08:00:00Z", etapy: ET(["2026-12-10T10:00:00Z", "2026-12-10T12:00:00Z", "2026-12-11T12:00:00Z"]) };
  const z2 = { numer: "002", status: "zakończone", utworzone: "2026-12-10T08:00:00Z", etapy: ET(["2026-12-10T09:00:00Z", "2026-12-10T13:00:00Z", "2026-12-10T15:00:00Z", "2026-12-10T16:00:00Z"]) };
  const c = czasyEtapow([z1, z2]);
  const druk = c.find((x) => x.id === "cyfra");
  assert.equal(druk.nazwa, "Druk cyfrowy");
  assert.equal(druk.n, 2);
  assert.equal(druk.mediana, 13);          // 24 h i 2 h
  assert.equal(druk.max, 24);
  assert.equal(druk.maxZlecenie, "001");
  assert.equal(c[0].id, "cyfra");           // najdłużej czekamy na druk
  assert.equal(opisCzasu(0.5), "30 min");
  assert.equal(opisCzasu(6), "6 h");
  assert.equal(opisCzasu(48), "2 dni");
});

test("Przychód: netto z wyceny, data przyjęcia lub zakończenia, bez anulowanych", () => {
  const Z = [
    { opiekun: "MP", status: "w realizacji", utworzone: "2026-12-02T10:00:00", wycena: { netto: 100 } },
    { opiekun: "MP", status: "zakończone", utworzone: "2026-11-20T10:00:00", zakonczone: "2026-12-05T10:00:00", wycena: { netto: 300 } },
    { opiekun: "AKK", status: "zakończone", utworzone: "2026-12-03T10:00:00", zakonczone: "2026-12-09T10:00:00", wycena: { netto: 50 } },
    { opiekun: "MP", status: "anulowane", utworzone: "2026-12-04T10:00:00", wycena: { netto: 999 } },
  ];
  const mp = zleceniaDoPrzychodu(Z, { opiekun: "MP" });
  assert.equal(mp.length, 2);
  const s = seriaNarastajaca(mp, new Date(2026, 11, 1), 31);
  assert.equal(s[0], 0); assert.equal(s[1], 100); assert.equal(s[30], 100);   // listopadowe zlecenie liczy się w listopadzie
  const wgZak = zleceniaDoPrzychodu(Z, { wg: "zakonczenia" });
  assert.deepEqual(miesiaceRoku(wgZak, 2026)[11], 350);
  assert.equal(zmiana(150, 100), 0.5);
  assert.equal(zmiana(10, 0), null);
});

test("Wydarzenia firmowe: dzień wolny odejmuje dzień roboczy, spotkanie nie", () => {
  let W = dodajWydarzenie([], { typ: "dzień wolny", tytul: "Inwentaryzacja", od: "2026-12-28", dodal: "asia" });
  W = dodajWydarzenie(W, { typ: "spotkanie", tytul: "Spotkanie z Antalis", od: "2026-12-29", do: "2026-12-29" });
  assert.equal(dniRobocze("2026-12-28", "2026-12-31", W), 3);
  assert.equal(wydarzeniaWDniu(W, "2026-12-29")[0].tytul, "Spotkanie z Antalis");
  assert.equal(usunWydarzenie(W, W[0].id).length, 1);
});
