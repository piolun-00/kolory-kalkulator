import test from "node:test";
import assert from "node:assert/strict";
import { stanTerminu, dniDoTerminu, opisDni, alarmy, grupyTerminow } from "../engine/terminy.js";
import { utworzZlecenie, ustawTermin, bazaStartowa } from "../engine/magazyn.js";
import { PAPIERY_PRZYKLADOWE, STANY_STARTOWE } from "../engine/papiery.js";

const DZIS = new Date(2026, 11, 10, 15, 0);           // czwartek 10.12.2026, 15:00
const zl = (termin, status = "w realizacji") => ({ termin, status });

test("Dni do terminu liczone po datach, nie po godzinach", () => {
  assert.equal(dniDoTerminu("2026-12-10", DZIS), 0);
  assert.equal(dniDoTerminu("2026-12-11", DZIS), 1);
  assert.equal(dniDoTerminu("2026-12-08", DZIS), -2);
  assert.equal(dniDoTerminu("2027-01-10", DZIS), 31);
});

test("Stan terminu: po terminie / pilne (≤ 3 dni) / wkrótce / w planie; zakończone nie alarmują", () => {
  assert.equal(stanTerminu(zl("2026-12-09"), DZIS).stan, "po terminie");
  assert.equal(stanTerminu(zl("2026-12-13"), DZIS).stan, "pilne");
  assert.equal(stanTerminu(zl("2026-12-16"), DZIS).stan, "wkrótce");
  assert.equal(stanTerminu(zl("2026-12-30"), DZIS).stan, "w planie");
  assert.equal(stanTerminu(zl(""), DZIS).stan, "bez terminu");
  assert.equal(stanTerminu(zl("2026-12-01", "zakończone"), DZIS).stan, "zamkniete");
  assert.equal(stanTerminu(zl("2026-12-17"), DZIS, 7).stan, "pilne");     // próg z ustawień
});

test("Opis dni i alarmy (najpilniejsze pierwsze)", () => {
  assert.equal(opisDni(0), "dziś");
  assert.equal(opisDni(1), "jutro");
  assert.equal(opisDni(5), "za 5 dni");
  assert.equal(opisDni(-3), "3 dni po terminie");
  const a = alarmy([zl("2026-12-12"), zl("2026-12-30"), zl("2026-12-08"), zl("2026-12-11", "anulowane")], DZIS);
  assert.deepEqual(a.map((x) => x.z.termin), ["2026-12-08", "2026-12-12"]);
});

test("Grupy w kalendarzu: dziś, do końca tygodnia, następny tydzień, później", () => {
  const g = grupyTerminow([zl("2026-12-10"), zl("2026-12-13"), zl("2026-12-15"), zl("2027-01-05"), zl("")], DZIS);
  assert.equal(g["Dziś"].length, 1);
  assert.equal(g["Do końca tygodnia"].length, 1);    // niedziela 13.12
  assert.equal(g["Następny tydzień"].length, 1);
  assert.equal(g["Później"].length, 1);
  assert.equal(g["Bez terminu"].length, 1);
});

test("Termin w zleceniu: zapis przy utworzeniu i zmiana z historią", () => {
  let { db, id } = utworzZlecenie(bazaStartowa(PAPIERY_PRZYKLADOWE, STANY_STARTOWE), { nazwa: "X", pozycje: [], termin: "2026-12-18", kto: "asia" });
  db = ustawTermin(db, id, "2026-12-15", "marcin");
  const z = db.zlecenia.find((x) => x.id === id);
  assert.equal(z.termin, "2026-12-15");
  assert.equal(z.historia.at(-1).opis, "Termin realizacji: 2026-12-18 → 2026-12-15");
  assert.equal(z.historia.at(-1).kto, "marcin");
});
