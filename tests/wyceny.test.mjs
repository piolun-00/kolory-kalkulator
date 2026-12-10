/* KALKULATOR POLIGRAFICZNY KHOREI — Copyright © 2026 Radosław Prośniak (KHOREI).
   Wszelkie prawa zastrzeżone. Licencja użytkowa: patrz LICENSE.
   Zastrzeżenie TDM (art. 4 dyrektywy 2019/790): eksploracja tekstów i danych zabroniona bez zgody autora. */
import test from "node:test";
import assert from "node:assert/strict";
import { bazaWycen, nowaWycena, zapiszWariant, dodajWariant, usunWariant, zaakceptuj, odrzuc, przywroc, usunWycene, kopiujWycene, filtrujWyceny, zapiszCene, zakresCen, nazwijWariant } from "../engine/wyceny.js";
import { tekstWariantow } from "../engine/tekst.js";

const Z = (o = {}) => ({ nazwa: "Wizytówki", klient: "Khorei", produkt: "Wizytówki", opiekun: "MP", termin: "", materialy: "",
  uzytek: { w: 90, h: 50 }, naklad: 500, wzory: 1, papier: { nazwa: "Keaykolour Jet Black", gram: 300 }, papier2: {},
  technologie: { cyfra: { on: true, kolor: "4+4" } }, ...o });

test("nowa wycena: numer W-001, Wariant 1, status robocza", () => {
  const { baza, id } = nowaWycena(bazaWycen(), Z(), { kto: "mateusz" });
  const w = baza.wyceny[0];
  assert.equal(w.id, id); assert.equal(w.numer, "W-001"); assert.equal(w.status, "robocza");
  assert.equal(w.warianty[0].nazwa, "Wariant 1"); assert.equal(w.klient, "Khorei");
});

test("wariant 2 = kopia; pola wspólne przechodzą do wszystkich wariantów, technologia zostaje osobna", () => {
  let { baza, id, wariantId: v1 } = nowaWycena(bazaWycen(), Z());
  const r = dodajWariant(baza, id, v1); baza = r.baza;
  const w0 = baza.wyceny[0];
  assert.equal(w0.warianty.length, 2); assert.equal(w0.warianty[1].nazwa, "Wariant 2");
  const z2 = { ...w0.warianty[1].z, klient: "Kolory", technologie: { letterpress: { on: true, ustawien: 1 } } };
  baza = zapiszWariant(baza, id, r.wariantId, z2);
  const w = baza.wyceny[0];
  assert.equal(w.klient, "Kolory"); assert.equal(w.warianty[0].z.klient, "Kolory");
  assert.equal(w.warianty[0].z.technologie.cyfra.on, true);
  assert.equal(w.warianty[1].z.technologie.cyfra, undefined);
});

test("akceptacja: wybrany wariant → zlecenie; zaakceptowanego wariantu ani wyceny nie usuniemy", () => {
  let { baza, id, wariantId: v1 } = nowaWycena(bazaWycen(), Z());
  const r = dodajWariant(baza, id, v1); baza = r.baza;
  baza = zaakceptuj(baza, id, r.wariantId, { zlecenieId: "z1", numer: "001/MP/Wizytówki", kto: "mateusz" });
  const w = baza.wyceny[0];
  assert.equal(w.status, "zaakceptowana"); assert.equal(w.akceptacja.wariant, "Wariant 2"); assert.equal(w.akceptacja.numer, "001/MP/Wizytówki");
  assert.equal(usunWariant(baza, id, r.wariantId).wyceny[0].warianty.length, 2);
  assert.equal(usunWycene(baza, id).wyceny.length, 1);
  assert.equal(odrzuc(baza, id).wyceny[0].status, "zaakceptowana");
});

test("odrzucenie i przywrócenie; ostatniego wariantu nie usuwamy", () => {
  let { baza, id, wariantId } = nowaWycena(bazaWycen(), Z());
  assert.equal(usunWariant(baza, id, wariantId).wyceny[0].warianty.length, 1);
  baza = odrzuc(baza, id, { powod: "za drogo" });
  assert.equal(baza.wyceny[0].status, "odrzucona");
  assert.equal(przywroc(baza, id).wyceny[0].status, "robocza");
  assert.equal(usunWycene(baza, id).wyceny.length, 0);
});

test("kopia wyceny: nowy numer, robocza, te same warianty", () => {
  let { baza, id, wariantId } = nowaWycena(bazaWycen(), Z());
  baza = dodajWariant(baza, id, wariantId).baza;
  baza = zaakceptuj(baza, id, wariantId, { zlecenieId: "z1", numer: "001/MP/Wizytówki" });
  const k = kopiujWycene(baza, id);
  const w = k.baza.wyceny[1];
  assert.equal(w.numer, "W-002"); assert.equal(w.status, "robocza"); assert.equal(w.warianty.length, 2); assert.equal(w.akceptacja, null);
  assert.equal(k.wariantId, w.warianty[0].id);   // zaakceptowany był wariant 1
});

test("lista: filtr statusu, opiekuna i fraza bez ogonków; zakres cen", () => {
  let b = nowaWycena(bazaWycen(), Z({ nazwa: "Zaproszenia ślubne", opiekun: "AKK" })).baza;
  const r = nowaWycena(b, Z()); b = r.baza;
  b = zapiszCene(b, r.id, r.wariantId, 450);
  b = dodajWariant(b, r.id, r.wariantId).baza;
  b = zapiszCene(b, r.id, b.wyceny[1].warianty[1].id, 890);
  b = nazwijWariant(b, r.id, b.wyceny[1].warianty[1].id, "Wariant 2 — letterpress");
  assert.equal(filtrujWyceny(b.wyceny, { opiekun: "AKK" }).length, 1);
  assert.equal(filtrujWyceny(b.wyceny, { szukaj: "slubne" })[0].nazwa, "Zaproszenia ślubne");
  assert.equal(filtrujWyceny(b.wyceny, { szukaj: "letterpress" }).length, 1);
  assert.deepEqual(zakresCen(b.wyceny[1]), { od: 450, do: 890 });
});

test("tekst dla klienta z wariantami: wspólne linie raz, różnice i ceny pod wariantami", () => {
  const t = tekstWariantow([
    { nazwa: "Wariant 1 — cyfra", z: Z(), cena: { netto: 450, sztNetto: 0.9 } },
    { nazwa: "Wariant 2 — letterpress", z: Z({ technologie: { letterpress: { on: true, ustawien: 1 } } }), cena: { netto: 890, sztNetto: 1.78 } },
  ]);
  const l = t.split("\n");
  assert.equal(l[0], "Wycena: Wizytówki");
  assert.ok(l.includes("Format: 90x50 mm"));
  assert.ok(l.includes("Wariant 1 — cyfra:")); assert.ok(l.includes("    Druk: cyfrowy 4+4"));
  assert.ok(l.includes("    Druk: letterpress")); assert.ok(l.includes("    Cena: 890,00 zł netto (1,78 zł/szt.)"));
  assert.equal(l.filter((x) => x.startsWith("Format:")).length, 1);
});
