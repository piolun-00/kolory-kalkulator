/* KALKULATOR POLIGRAFICZNY KHOREI — Copyright © 2026 Radosław Prośniak (KHOREI).
   Wszelkie prawa zastrzeżone. Licencja użytkowa: patrz LICENSE.
   Zastrzeżenie TDM (art. 4 dyrektywy 2019/790): eksploracja tekstów i danych zabroniona bez zgody autora. */

// ETAPY PRODUKCJI
// Z wyceny (technologie + wariant cięcia) powstaje lista etapów w kolejności pracy drukarni — ta sama logika co
// karta cięcia. Produkcja odhacza etapy w zleceniu („Gotowe”), obsługa i menadżer widzą postęp.
// Lista jest ROBOCZA: do potwierdzenia z produkcją Kolorów (nazwy, kolejność, czy coś łączyć).

import { sciezkaLiczona as sciezkaZ, mapaTech, TYPY, bloki as blokiSciezki } from "./sciezka.js";

const WYKONCZENIE = [
  ["foliowanie", "Foliowanie"], ["sztancowanie", "Sztancowanie"], ["bigowanie", "Bigowanie"], ["laser", "Cięcie laserem"],
  ["ploter", "Nacinanie ploterem"], ["barwienie", "Barwienie krawędzi"], ["rozkowanie", "Rożkowanie"], ["oczkowanie", "Oczkowanie"],
  ["wiercenie", "Wiercenie"], ["blona", "Podklejanie błony"], ["szycie", "Szycie drutem"], ["nfc", "Tag NFC"],
];

// z — wycena (formularz), s — wybrany wariant (metryki silnika; może być null, gdy zlecenie bez wyceny)
// Etapy w kolejności ŚCIEŻKI produkcji (17.12.2026). Przed krokiem z własną formatką — cięcie na jego bloki.
export function etapyProdukcji(z, s = null) {
  const T = mapaTech(z), S = sciezkaZ(z);
  const e = [];
  const dodaj = (id, nazwa) => e.push({ id, nazwa, gotowe: null });
  dodaj("papier", "Papier skompletowany");
  const kanapki = !!s?.kanapki;
  const ciecieArkusza = !s || s.ciecia?.arkusz > 0;
  if (kanapki) {
    dodaj("ciecie-arkusza", "Cięcie arkuszy do kaszerowania");
    dodaj("kaszerowanie", "Kaszerowanie");
    dodaj("ciecie-kanapek", "Cięcie kanapek na formatki");
  } else if (ciecieArkusza) dodaj("ciecie-arkusza", "Cięcie arkuszy na formatki");
  // Kaszerowanie (ustalone 10.12.2026): druk cyfrowy przed nim (każdy papier osobno), uszlachetnienia po nim.
  const kasz = !!T.kaszerowanie?.on;
  const str = (t) => (kasz && TYPY[t.typ]?.strona ? ` — ${t.strona === "B" ? "strona B" : t.strona === "AB" ? "obie strony" : "strona A"}` : "");
  const wariant = (t) => { if (!t.wariant) return ""; const L = z.wzoryLista || []; const i = L.findIndex((w, j) => (w.id || `w${j + 1}`) === t.wariant); return i < 0 ? "" : ` — ${(L[i].nazwa || "").trim() || `Wariant ${i + 1}`}`; };
  const B = blokiSciezki(z);
  for (const t of S) {
    if (t.typ === "edycja") continue;
    const poz = B.poziomy.find((p) => p.krok.id === t.id);
    if (poz) dodaj(`bloki-${t.id}`, `Cięcie na formatki ${TYPY[t.typ].nazwa.toLowerCase()} (${poz.n} uż., ${Math.round(poz.w)} × ${Math.round(poz.h)} mm)`);
    if (t.typ === "cyfra" && kasz) {
      const st = t.strona || "A";
      if (st !== "B") dodaj(`${t.id}-a`, `Druk cyfrowy ${t.kolor || ""} — papier 1 (strona A)${wariant(t)}`);
      if (st !== "A") dodaj(`${t.id}-b`, `Druk cyfrowy ${t.kolor || ""} — papier 2 (strona B)${wariant(t)}`);
    } else if (t.typ === "cyfra") dodaj(t.id, `Druk cyfrowy ${t.kolor || ""}`.trim() + wariant(t));
    else if (t.typ === "kaszerowanie") { if (!kanapki) dodaj(t.id, "Kaszerowanie"); }
    else if (t.typ === "ciecie") { if (!s?.formatka?.netto) dodaj("ciecie-uzytkow", "Cięcie na użytki"); }
    else dodaj(t.id, `${NAZWY[t.typ] || TYPY[t.typ]?.nazwa || t.typ}${str(t)}${wariant(t)}`);
  }
  dodaj("pakowanie", z.wysylka ? "Pakowanie i wysyłka" : "Pakowanie — gotowe do odbioru");
  return e;
}
const NAZWY = Object.fromEntries([...WYKONCZENIE, ["sito", "Sitodruk"], ["letterpress", "Letterpress"], ["tloczenie", "Tłoczenie"]]);

export const postep = (etapy = []) => ({ gotowe: etapy.filter((x) => x.gotowe).length, wszystkie: etapy.length });
