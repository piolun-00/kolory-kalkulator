/* KALKULATOR POLIGRAFICZNY KHOREI — Copyright © 2026 Radosław Prośniak (KHOREI).
   Wszelkie prawa zastrzeżone. Licencja użytkowa: patrz LICENSE.
   Zastrzeżenie TDM (art. 4 dyrektywy 2019/790): eksploracja tekstów i danych zabroniona bez zgody autora. */
// Warianty ze wspólną i własną specyfikacją (ustalone z Radkiem 17.12.2026)
import test from "node:test";
import assert from "node:assert/strict";
import { planuj, wariantFormatki } from "../engine/cut.js";
import { wycena } from "../engine/pricing.js";
import { MASZYNY, CENNIK } from "../engine/config.js";
import { grupyProdukcji, grupaWariantu, polaczWyceny, ustawWlasna, ustawWspolna, powielWariant, specyfikacjaZ } from "../engine/warianty.js";
import { sciezkaZ } from "../engine/sciezka.js";

// Wizytówki 90 × 50, SRA3+ LG, cyfra 4+0, dwa warianty po 250 szt.
const baza = (over = {}) => {
  const z = { nazwa: "Wizytówki", uzytek: { w: 90, h: 50, wlokno: "dlugi" }, naklad: 500, wzory: 1, zwyzkaArkuszy: 0, montaz: 0,
    arkusz: { format: "b1", a: 700, b: 1000, wlokno: "dlugie" }, rozcinka: 3, margines: 7,
    papier: { nazwa: "Keaykolour Jet Black", gram: 300, mikrony: 435, cenaDostawcy: 9.8, cenaLicze: 0 }, papier2: {},
    formatka: { tryb: "wybrana", w: 330, h: 488, wlokno: "dlugie" },
    technologie: { cyfra: { on: true, kolor: "4+0" }, ciecie: { on: true } },
    wzoryRozne: true, wzoryLista: [{ id: "w1", nazwa: "Jan Kowalski", naklad: 250 }, { id: "w2", nazwa: "Anna Nowak", naklad: 250 }], ...over };
  z.sciezka = sciezkaZ(z);
  return z;
};
const licz = (z) => { const p = planuj(z, MASZYNY); const s = wariantFormatki(z, MASZYNY, p, { ...z.formatka }); return wycena(z, s, CENNIK); };

test("Wszystkie warianty dziedziczą wspólną specyfikację → jedna grupa (mieszane na formatce)", () => {
  const G = grupyProdukcji(baza());
  assert.equal(G.length, 1);
  assert.equal(G[0].z.naklad, 500);
  assert.deepEqual(G[0].warianty, ["w1", "w2"]);
});

test("Wariant z własną specyfikacją = osobna grupa z własnym papierem; zmiana wspólnej go nie rusza", () => {
  let z = ustawWlasna(baza(), "w2", true);
  z.wzoryLista[1].spec.papier = { nazwa: "Keaykolour China White", gram: 250, mikrony: 300, cenaDostawcy: 6, cenaLicze: 0 };
  z.papier.cenaDostawcy = 11;   // zmiana wspólnej
  const G = grupyProdukcji(z);
  assert.deepEqual(G.map((g) => g.id), ["wspolna", "w2"]);
  assert.equal(G[0].z.naklad, 250);
  assert.equal(G[1].z.naklad, 250);
  assert.equal(G[1].z.papier.nazwa, "Keaykolour China White");
  assert.equal(G[0].z.papier.cenaDostawcy, 11);
  assert.equal(G[1].z.wzoryRozne, false);
  assert.equal(grupaWariantu(z, "w2").id, "w2");
  assert.equal(grupaWariantu(z, "w1").id, "wspolna");
});

test("Łączna wycena: pozycje obu grup z dopiskiem wariantu, opłata „Wycena” raz", () => {
  const z = ustawWlasna(baza(), "w2", true);
  const G = grupyProdukcji(z);
  const wyniki = G.map((g) => ({ grupa: g, wycena: licz(g.z) }));
  const W = polaczWyceny(wyniki, CENNIK);
  assert.equal(W.pozycje.filter((l) => l.id === "wycena").length, 1);
  assert.ok(W.pozycje.some((l) => l.label.endsWith("— Anna Nowak")));
  const suma = wyniki.reduce((a, r) => a + r.wycena.netto, 0) - CENNIK.wykonczenie.wycena;
  assert.equal(W.netto, Math.round(suma * 100) / 100);
});

test("„Wspólna dla wszystkich” wyłączona → każdy kolejny wariant dostaje kopię; włączona → dziedziczą", () => {
  let z = ustawWspolna(baza(), false);
  assert.deepEqual(z.wzoryLista.map((w) => !!w.wlasna), [false, true]);
  assert.deepEqual(z.wzoryLista[1].spec.papier, z.papier);
  z = ustawWspolna(z, true);
  assert.deepEqual(z.wzoryLista.map((w) => !!w.wlasna), [false, false]);
});

test("Powiel wariant: kopia zaraz za oryginałem, ilość 0, własna specyfikacja kopiowana", () => {
  const z0 = ustawWlasna(baza(), "w2", true);
  const { z, id } = powielWariant(z0, "w2");
  assert.equal(z.wzoryLista.length, 3);
  assert.equal(z.wzoryLista[2].id, id);
  assert.equal(z.wzoryLista[2].nazwa, "Anna Nowak (kopia)");
  assert.equal(z.wzoryLista[2].naklad, 0);
  assert.equal(z.wzoryLista[2].wlasna, true);
  assert.deepEqual(Object.keys(specyfikacjaZ(z)).sort(), Object.keys(z.wzoryLista[2].spec).sort());
});
