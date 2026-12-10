// Testy magazynu: przepływ magazyn wewnętrzny → bufor zlecenia → zwrot resztek.
import test from "node:test";
import assert from "node:assert/strict";
import { cofnijDostawe, edytujPapier, oznaczZamowione, cofnijZamowienie, ustawDostawce, listaBufora, statusPozycji, bazaStartowa, sprawdz, stanMagazynu, stanBufora, utworzZlecenie, przyjmijDostawe, zakonczZlecenie, anulujZlecenie, korekta, filtruj, pozycjeBufora } from "../engine/magazyn.js";
import { PAPIERY_PRZYKLADOWE, STANY_STARTOWE } from "../engine/papiery.js";

const start = () => bazaStartowa(PAPIERY_PRZYKLADOWE, STANY_STARTOWE);
const JB = "kk-jetblack-300"; // 42 ark. na starcie

test("Sprawdzenie dostępności: 42 w magazynie, potrzeba 50 → 42 z magazynu, 8 domówić", () => {
  assert.deepEqual(sprawdz(start(), JB, 50), { dostepne: 42, potrzeba: 50, zMagazynu: 42, domowic: 8 });
  assert.deepEqual(sprawdz(start(), JB, 7), { dostepne: 42, potrzeba: 7, zMagazynu: 7, domowic: 0 });
});

test("Zlecenie przenosi papier z magazynu wewnętrznego do bufora", () => {
  const { db, id, numer } = utworzZlecenie(start(), { nazwa: "Wizytówki", produkt: "Wizytówki", opiekun: "MP", pozycje: [{ papierId: JB, potrzeba: 10 }], tekst: "Wycena: Wizytówki\nFormat: 90x50 mm" });
  assert.equal(numer, "001/MP/Wizytówki");
  assert.equal(db.zlecenia[0].tekst, "Zlecenie 001/MP/Wizytówki - Wizytówki\nFormat: 90x50 mm"); // treść zamrożona z nowym tytułem
  assert.equal(stanMagazynu(db, JB), 32);
  assert.equal(stanBufora(db, id, JB), 10);
});

test("Dostawa domówionego papieru trafia do bufora zlecenia", () => {
  let { db, id } = utworzZlecenie(start(), { pozycje: [{ papierId: JB, potrzeba: 50 }] });
  assert.equal(db.zlecenia[0].pozycje[0].domowic, 8);
  db = przyjmijDostawe(db, id, JB, 8);
  assert.equal(stanBufora(db, id, JB), 50);
  assert.equal(stanMagazynu(db, JB), 0);
});

test("Zakończenie: „zostało +6” wraca do magazynu wewnętrznego, bufor pusty", () => {
  let { db, id } = utworzZlecenie(start(), { pozycje: [{ papierId: JB, potrzeba: 10 }] });
  db = zakonczZlecenie(db, id, { [JB]: 6 });
  assert.equal(stanBufora(db, id, JB), 0);
  assert.equal(stanMagazynu(db, JB), 32 + 6);
  const p = db.zlecenia[0].pozycje[0];
  assert.equal(p.zuzyto, 4);
  assert.equal(p.zwrot, 6);
  assert.equal(db.zlecenia[0].status, "zakończone");
  assert.equal(pozycjeBufora(db).length, 0);
});

test("Anulowanie: cały bufor wraca do magazynu", () => {
  let { db, id } = utworzZlecenie(start(), { pozycje: [{ papierId: JB, potrzeba: 10 }] });
  db = anulujZlecenie(db, id);
  assert.equal(stanMagazynu(db, JB), 42);
  assert.equal(stanBufora(db, id, JB), 0);
});

test("Korekta po inwentaryzacji i historia ruchów", () => {
  const db = korekta(start(), JB, -2, "Inwentaryzacja");
  assert.equal(stanMagazynu(db, JB), 40);
  assert.equal(db.ruchy.filter((r) => r.papierId === JB).length, 2);
});

test("Filtry: nazwa, format, kolor, gramatura, typ, tylko na stanie", () => {
  const db = start();
  const P = db.papiery;
  assert.equal(filtruj(P, { szukaj: "navy" }).length, 2);
  assert.equal(filtruj(P, { format: "700x1000" }).length, P.length);
  assert.equal(filtruj(P, { kolor: "Jet Black" }).length, 2);
  assert.equal(filtruj(P, { gramMin: 300, gramMax: 300 }).length, 9);
  assert.equal(filtruj(P, { typy: ["gładki"] }).length, 2);
  assert.equal(filtruj(P, { grubMin: 0.6 }).length, 1);            // tylko Navy Blue 450 g = 0,65 mm
  assert.equal(filtruj(P, { grubMax: 0.25 }).length, 3);           // 120 g (×2) i Parchment 170 g
  assert.equal(filtruj(P, { tylkoNaStanie: true }, (id) => stanMagazynu(db, id)).length, 6);
});

test("Statusy bufora: do zamówienia → zamówiony → gotowy; z magazynu od razu gotowy", () => {
  let { db, id } = utworzZlecenie(start(), { pozycje: [{ papierId: JB, potrzeba: 50 }, { papierId: "kk-navy-300", potrzeba: 5 }] });
  const [jb, navy] = db.zlecenia[0].pozycje;
  assert.equal(statusPozycji(jb), "do zamówienia");
  assert.equal(jb.dostawca, "Antalis");
  assert.equal(statusPozycji(navy), "gotowy");             // 8 w magazynie ≥ 5
  db = ustawDostawce(db, id, JB, "Europapier");
  db = oznaczZamowione(db, id, JB);
  assert.equal(statusPozycji(db.zlecenia[0].pozycje[0]), "zamówiony");
  db = cofnijZamowienie(db, id, JB);
  assert.equal(statusPozycji(db.zlecenia[0].pozycje[0]), "do zamówienia");
  db = oznaczZamowione(db, id, JB);
  db = przyjmijDostawe(db, id, JB, 5);                       // częściowa dostawa — dalej zamówiony
  assert.equal(statusPozycji(db.zlecenia[0].pozycje[0]), "zamówiony");
  db = przyjmijDostawe(db, id, JB, 3);                       // komplet (8) — gotowy
  const p = db.zlecenia[0].pozycje[0];
  assert.equal(statusPozycji(p), "gotowy");
  assert.equal(p.dostawca, "Europapier");
  const lb = listaBufora(db);
  assert.equal(lb.length, 2);
  assert.equal(lb[0].wBuforze, 50);
});

test("Edycja papieru w kartotece nie zmienia stanu ani historii", () => {
  const db0 = start();
  const db = edytujPapier(db0, JB, { cenaDostawcy: 11.2, mikrony: 440 });
  const p = db.papiery.find((x) => x.id === JB);
  assert.equal(p.cenaDostawcy, 11.2);
  assert.equal(p.mikrony, 440);
  assert.equal(p.nazwa, "Keaykolour Jet Black 300 g");
  assert.equal(stanMagazynu(db, JB), 42);
  assert.equal(db.ruchy.length, db0.ruchy.length);
});

test("Cofnięcie dostawy: gotowy → zamówiony, bufor pomniejszony, historia zostaje", () => {
  let { db, id } = utworzZlecenie(start(), { pozycje: [{ papierId: JB, potrzeba: 50 }] });
  db = oznaczZamowione(db, id, JB);
  db = przyjmijDostawe(db, id, JB, 5);
  db = przyjmijDostawe(db, id, JB, 3);
  assert.equal(statusPozycji(db.zlecenia[0].pozycje[0]), "gotowy");
  const ruchow = db.ruchy.length;
  db = cofnijDostawe(db, id, JB);                      // cofa tylko ostatnią (3)
  const p = db.zlecenia[0].pozycje[0];
  assert.equal(statusPozycji(p), "zamówiony");
  assert.equal(p.przyjeto, 5);
  assert.equal(stanBufora(db, id, JB), 47);
  assert.equal(db.ruchy.length, ruchow + 1);
  db = cofnijDostawe(db, id, JB);                      // i następną (5)
  assert.equal(db.zlecenia[0].pozycje[0].przyjeto, 0);
  assert.equal(stanBufora(db, id, JB), 42);
  db = cofnijZamowienie(db, id, JB);
  assert.equal(statusPozycji(db.zlecenia[0].pozycje[0]), "do zamówienia");
});

test("Etapy produkcji: Gotowe zapisuje kto i kiedy, cofnięcie zostaje w historii", async () => {
  const { etapyProdukcji, postep } = await import("../engine/produkcja.js");
  const { oznaczEtap, cofnijEtap } = await import("../engine/magazyn.js");
  const etapy = etapyProdukcji({ technologie: { cyfra: { on: true, kolor: "4+4" }, foliowanie: { on: true } }, wysylka: false }, null);
  assert.deepEqual(etapy.map((e) => e.id), ["papier", "ciecie-arkusza", "cyfra", "foliowanie", "ciecie-uzytkow", "pakowanie"]);
  let { db, id } = utworzZlecenie(start(), { nazwa: "Wizytówki", pozycje: [], etapy, kto: "asia" });
  db = oznaczEtap(db, id, "cyfra", "produkcja");
  const z = db.zlecenia.find((x) => x.id === id);
  assert.equal(z.etapy.find((e) => e.id === "cyfra").gotowe.kto, "produkcja");
  assert.deepEqual(postep(z.etapy), { gotowe: 1, wszystkie: 6 });
  db = cofnijEtap(db, id, "cyfra", "produkcja");
  const z2 = db.zlecenia.find((x) => x.id === id);
  assert.equal(z2.etapy.find((e) => e.id === "cyfra").gotowe, null);
  assert.deepEqual(z2.historia.map((h) => h.opis), ["Utworzono zlecenie", "Gotowe: Druk cyfrowy 4+4", "Cofnięto: Druk cyfrowy 4+4"]);
});

test("Zużycie w trakcie: pocięto N arkuszy z bufora (nie więcej niż jest w buforze)", async () => {
  const { zuzyjZBufora } = await import("../engine/magazyn.js");
  let { db, id } = utworzZlecenie(start(), { nazwa: "X", pozycje: [{ papierId: JB, potrzeba: 10 }] });
  db = zuzyjZBufora(db, id, JB, 4, "Pocięto");
  assert.equal(stanBufora(db, id, JB), 6);
  db = zuzyjZBufora(db, id, JB, 99);
  assert.equal(stanBufora(db, id, JB), 0);
});

test("Przywrócenie zakończonego zlecenia: ruchy odwrotne, bufor i magazyn jak przed zamknięciem", async () => {
  const { przywrocZlecenie } = await import("../engine/magazyn.js");
  let { db, id } = utworzZlecenie(start(), { nazwa: "X", pozycje: [{ papierId: JB, potrzeba: 10 }] });
  const magPrzed = stanMagazynu(db, JB), bufPrzed = stanBufora(db, id, JB);
  db = zakonczZlecenie(db, id, { [JB]: 4 }, "asia");
  assert.equal(stanBufora(db, id, JB), 0);
  assert.equal(stanMagazynu(db, JB), magPrzed + 4);
  db = przywrocZlecenie(db, id, "asia");
  const z = db.zlecenia.find((x) => x.id === id);
  assert.equal(z.status, "w realizacji");
  assert.equal(stanBufora(db, id, JB), bufPrzed);
  assert.equal(stanMagazynu(db, JB), magPrzed);
  assert.deepEqual(z.historia.map((h) => h.opis).slice(-2), ["Zakończono zlecenie (zostało: 4 ark.)", "Przywrócono zlecenie (było: zakończone)"]);
  // i można zakończyć ponownie
  db = zakonczZlecenie(db, id, { [JB]: 2 });
  assert.equal(stanMagazynu(db, JB), magPrzed + 2);
});

test("Przywrócenie anulowanego zlecenia: papier wraca do bufora", async () => {
  const { przywrocZlecenie } = await import("../engine/magazyn.js");
  let { db, id } = utworzZlecenie(start(), { nazwa: "X", pozycje: [{ papierId: JB, potrzeba: 10 }] });
  const bufPrzed = stanBufora(db, id, JB);
  db = przywrocZlecenie(anulujZlecenie(db, id), id);
  assert.equal(stanBufora(db, id, JB), bufPrzed);
});
