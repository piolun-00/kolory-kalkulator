/* KALKULATOR POLIGRAFICZNY KHOREI — Copyright © 2026 Radosław Prośniak (KHOREI).
   Wszelkie prawa zastrzeżone. Licencja użytkowa: patrz LICENSE.
   Zastrzeżenie TDM (art. 4 dyrektywy 2019/790): eksploracja tekstów i danych zabroniona bez zgody autora. */

// ETAPY PRODUKCJI
// Z wyceny (technologie + wariant cięcia) powstaje lista etapów w kolejności pracy drukarni — ta sama logika co
// karta cięcia. Produkcja odhacza etapy w zleceniu („Gotowe”), obsługa i menadżer widzą postęp.
// Lista jest ROBOCZA: do potwierdzenia z produkcją Kolorów (nazwy, kolejność, czy coś łączyć).

const WYKONCZENIE = [
  ["foliowanie", "Foliowanie"], ["sztancowanie", "Sztancowanie"], ["bigowanie", "Bigowanie"], ["laser", "Cięcie laserem"],
  ["ploter", "Nacinanie ploterem"], ["barwienie", "Barwienie krawędzi"], ["rozkowanie", "Rożkowanie"], ["oczkowanie", "Oczkowanie"],
  ["wiercenie", "Wiercenie"], ["blona", "Podklejanie błony"], ["szycie", "Szycie drutem"], ["nfc", "Tag NFC"],
];

// z — wycena (formularz), s — wybrany wariant (metryki silnika; może być null, gdy zlecenie bez wyceny)
export function etapyProdukcji(z, s = null) {
  const T = z.technologie || {};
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
  if (T.cyfra?.on) dodaj("cyfra", `Druk cyfrowy ${T.cyfra.kolor || ""}`.trim());
  if (T.sito?.on) dodaj("sito", "Sitodruk");
  if (T.letterpress?.on) dodaj("letterpress", "Letterpress");
  if (T.tloczenie?.on) dodaj("tloczenie", "Tłoczenie");
  if (T.kaszerowanie?.on && !kanapki) dodaj("kaszerowanie", "Kaszerowanie");
  for (const [k, nazwa] of WYKONCZENIE) if (T[k]?.on) dodaj(k, nazwa);
  if (!s?.formatka?.netto) dodaj("ciecie-uzytkow", "Cięcie na użytki");
  dodaj("pakowanie", z.wysylka ? "Pakowanie i wysyłka" : "Pakowanie — gotowe do odbioru");
  return e;
}

export const postep = (etapy = []) => ({ gotowe: etapy.filter((x) => x.gotowe).length, wszystkie: etapy.length });
