/* KALKULATOR POLIGRAFICZNY KHOREI — Copyright © 2026 Radosław Prośniak (KHOREI).
   Wszelkie prawa zastrzeżone. Licencja użytkowa: patrz LICENSE.
   Zastrzeżenie TDM (art. 4 dyrektywy 2019/790): eksploracja tekstów i danych zabroniona bez zgody autora. */

// TEKST WYCENY I ZLECENIA
// Formatka tekstu, którą obsługa klienta Kolorów wysyła klientowi, a po akceptacji — bez zmian — na produkcję:
//   Wycena: Notesy A4 - zwykłe        →   Zlecenie 007/MP/Notesy - Khorei Notesy A4 - zwykłe
//   Format: 210x297 mm
//   Nakład: 300 szt.
//   Papier: …
//   Druk: …
//   Introligatorka: …
// Zmienia się tylko pierwsza linia (tytuł). Funkcje są czyste — tak samo wywoła je CRM i agent.

const liczba = (v) => String(Math.round(v * 10) / 10).replace(".", ",");
const kwota = (v) => new Intl.NumberFormat("pl-PL", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(v || 0);

// Numer zlecenia: kolejny numer (3 cyfry) / inicjały opiekuna / produkt, np. „007/MP/Wizytówki”
export function numerZlecenia(licznik, inicjaly, produkt) {
  return [String(licznik).padStart(3, "0"), (inicjaly || "").trim().toUpperCase(), (produkt || "").trim()].filter(Boolean).join("/");
}

// Tytuł: „Wycena: Wizytówki kaszerowane” albo „Zlecenie 007/MP/Wizytówki - Khorei Wizytówki kaszerowane”
export function tytul(z, numer = null) {
  const opis = (z.nazwa || z.produkt || "").trim();
  if (!numer) return `Wycena: ${opis}`.trimEnd();
  return `Zlecenie ${numer}${z.klient || opis ? " -" : ""}${z.klient ? ` ${z.klient.trim()}` : ""}${opis ? ` ${opis}` : ""}`;
}

// Zamiana pierwszej linii — działa także na tekście poprawionym ręcznie
export const zamienTytul = (tekst, nowy) => {
  const linie = String(tekst || "").split("\n");
  if (/^\s*(wycena|zlecenie)\b/i.test(linie[0] || "")) linie[0] = nowy; else linie.unshift(nowy);
  return linie.join("\n");
};

function papierOpis(p) {
  const n = (p?.nazwa || "").trim();
  if (!n) return p?.gram ? `${p.gram} g` : "";
  return !p.gram || /\d\s*g\b/.test(n) ? n : `${n} ${p.gram} g`;
}

function drukOpis(T) {
  const d = [];
  if (T.cyfra?.on) d.push(`cyfrowy ${T.cyfra.kolor}`);
  if (T.sito?.on) d.push(`sitodruk — ${(T.sito.rodzaj || "").toLowerCase()}`);
  if (T.letterpress?.on) d.push(`letterpress${T.letterpress.ustawien > 1 ? `, ${T.letterpress.ustawien} kolory` : ""}`);
  if (T.tloczenie?.on) d.push(`tłoczenie ${liczba(T.tloczenie.a)}x${liczba(T.tloczenie.b)} cm${T.tloczenie.strony > 1 ? `, ${T.tloczenie.strony} strony` : ""}`);
  return d.join(" + ") || "bez druku";
}

const WYKONCZENIE = [
  ["kaszerowanie", "kaszerowanie"], ["foliowanie", (t) => `foliowanie ${t.strony === 2 ? "dwustronne" : "jednostronne"}`],
  ["sztancowanie", "sztancowanie"], ["bigowanie", (t) => `bigowanie (${t.big} ${t.big === 1 ? "biga" : "bigi"})`],
  ["barwienie", "barwienie krawędzi"], ["rozkowanie", "rożkowanie"], ["laser", "cięcie laserem"], ["ploter", "nacinanie ploterem"],
  ["oczkowanie", "oczkowanie"], ["blona", "podklejanie błony"], ["szycie", "szycie drutem"], ["nfc", "tag NFC"],
  ["wiercenie", (t) => `wiercenie (${t.otworow} otw.)`], ["ciecie", "cięcie"],
];

// Pełny tekst. opcje: { numer, cena: { netto, sztNetto } | null }
export function tekstWyceny(z, opcje = {}) {
  const T = z.technologie || {};
  const linie = [tytul(z, opcje.numer)];
  linie.push(`Format: ${liczba(z.uzytek.w)}x${liczba(z.uzytek.h)} mm`);
  linie.push(`Nakład: ${z.naklad} szt.${z.wzory > 1 ? ` (${z.wzory} wzory)` : ""}`);
  const p1 = papierOpis(z.papier), p2 = T.kaszerowanie?.on ? papierOpis(z.papier2) : "";
  linie.push(`Papier: ${p1}${T.kaszerowanie?.on ? ` + ${p2 || "papier 2"} (kaszerowane)` : ""}`);
  linie.push(`Druk: ${drukOpis(T)}`);
  const intro = WYKONCZENIE.filter(([k]) => T[k]?.on).map(([k, l]) => (typeof l === "function" ? l(T[k]) : l));
  if (intro.length) { const t = intro.join(", "); linie.push(`Introligatorka: ${t[0].toUpperCase()}${t.slice(1)}`); }
  if (z.uwagiKlient?.trim()) linie.push(`Uwagi: ${z.uwagiKlient.trim()}`);
  if (opcje.cena) linie.push(`Cena: ${kwota(opcje.cena.netto)} zł netto (${kwota(opcje.cena.sztNetto)} zł/szt.)`);
  return linie.join("\n");
}
