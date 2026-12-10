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

// Strona kanapki przy kaszerowaniu (A = papier 1, B = papier 2)
const strona = (T, t) => (T.kaszerowanie?.on ? ` (${t?.strona === "B" ? "strona B" : t?.strona === "AB" ? "obie strony" : "strona A"})` : "");
function drukOpis(T) {
  const d = [];
  if (T.cyfra?.on) d.push(`cyfrowy ${T.cyfra.kolor}${strona(T, T.cyfra)}`);
  if (T.sito?.on) d.push(`sitodruk — ${(T.sito.rodzaj || "").toLowerCase()}${strona(T, T.sito)}`);
  if (T.letterpress?.on) d.push(`letterpress${T.letterpress.ustawien > 1 ? `, ${T.letterpress.ustawien} kolory` : ""}${strona(T, T.letterpress)}`);
  if (T.tloczenie?.on) d.push(`tłoczenie ${liczba(T.tloczenie.a)}x${liczba(T.tloczenie.b)} cm${T.kaszerowanie?.on ? strona(T, T.tloczenie) : T.tloczenie.strony > 1 ? `, ${T.tloczenie.strony} strony` : ""}`);
  return d.join(" + ") || "bez druku";
}

const WYKONCZENIE = [
  ["kaszerowanie", "kaszerowanie"], ["foliowanie", (t, T) => (T.kaszerowanie?.on ? `foliowanie${strona(T, t)}` : `foliowanie ${t.strony === 2 ? "dwustronne" : "jednostronne"}`)],
  ["sztancowanie", "sztancowanie"], ["bigowanie", (t) => `bigowanie (${t.big} ${t.big === 1 ? "biga" : "bigi"})`],
  ["barwienie", "barwienie krawędzi"], ["rozkowanie", "rożkowanie"], ["laser", "cięcie laserem"], ["ploter", "nacinanie ploterem"],
  ["oczkowanie", "oczkowanie"], ["blona", "podklejanie błony"], ["szycie", "szycie drutem"], ["nfc", "tag NFC"],
  ["wiercenie", (t) => `wiercenie (${t.otworow} otw.)`], ["ciecie", "cięcie"],
];

// Nakład: „300 szt.”, „500 szt. (5 wzorów po 100 szt.)” albo lista wzorów z różnymi nakładami
const wzorow = (n) => `${n} ${n === 1 ? "wzór" : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 10 || n % 100 >= 20) ? "wzory" : "wzorów"}`;
function nakladOpis(z) {
  const L = (z.wzoryRozne && Array.isArray(z.wzoryLista) ? z.wzoryLista : []).filter((w) => w.naklad > 0);
  if (L.length > 1) {
    const suma = L.reduce((a, w) => a + w.naklad, 0);
    return [`Nakład: ${suma} szt. (${wzorow(L.length)})`, ...L.map((w, i) => `    ${(w.nazwa || "").trim() || `Wzór ${i + 1}`}: ${w.naklad} szt.`)];
  }
  const n = Math.max(1, z.wzory || 1);
  return [`Nakład: ${z.naklad} szt.${n > 1 ? ` (${wzorow(n)} po ${Math.ceil(z.naklad / n)} szt.)` : ""}`];
}

// Pełny tekst. opcje: { numer, cena: { netto, sztNetto } | null }
export function tekstWyceny(z, opcje = {}) {
  const T = z.technologie || {};
  const linie = [tytul(z, opcje.numer)];
  linie.push(`Format: ${liczba(z.uzytek.w)}x${liczba(z.uzytek.h)} mm`);
  linie.push(...nakladOpis(z));
  const p1 = papierOpis(z.papier), p2 = T.kaszerowanie?.on ? papierOpis(z.papier2) : "";
  linie.push(`Papier: ${p1}${T.kaszerowanie?.on ? ` + ${p2 || "papier 2"} (kaszerowane)` : ""}`);
  linie.push(`Druk: ${drukOpis(T)}`);
  const intro = WYKONCZENIE.filter(([k]) => T[k]?.on).map(([k, l]) => (typeof l === "function" ? l(T[k], T) : l));
  if (intro.length) { const t = intro.join(", "); linie.push(`Introligatorka: ${t[0].toUpperCase()}${t.slice(1)}`); }
  if (z.uwagiKlient?.trim()) linie.push(`Uwagi: ${z.uwagiKlient.trim()}`);
  if (opcje.cena) linie.push(`Cena: ${kwota(opcje.cena.netto)} zł netto (${kwota(opcje.cena.sztNetto)} zł/szt.)`);
  return linie.join("\n");
}

// ===== Warianty wyceny =====
// Linie tekstu jako pary [etykieta, wartość] — do tabeli porównania wariantów (bez tytułu i ceny)
export function opisWyceny(z) {
  return tekstWyceny(z).split("\n").slice(1).reduce((acc, l) => {
    const m = l.match(/^(\S[^:]*):\s*(.*)$/);
    if (m) acc.push([m[1], m[2]]); else if (acc.length) acc[acc.length - 1][1] += `; ${l.trim()}`;
    return acc;
  }, []);
}

// Jeden tekst do klienta ze wszystkimi wariantami: wspólne linie raz, potem to, czym warianty się różnią.
// warianty: [{ nazwa, z, cena: { netto, sztNetto } | null }]
export function tekstWariantow(warianty, { ceny = true } = {}) {
  if (!warianty.length) return "";
  if (warianty.length === 1) return tekstWyceny(warianty[0].z, { cena: ceny ? warianty[0].cena : null });
  const opisy = warianty.map((v) => opisWyceny(v.z));
  const etykiety = [...new Set(opisy.flat().map(([k]) => k))];
  const wartosc = (o, k) => o.find(([e]) => e === k)?.[1] ?? "—";
  const wspolne = etykiety.filter((k) => opisy.every((o) => wartosc(o, k) === wartosc(opisy[0], k)));
  const rozne = etykiety.filter((k) => !wspolne.includes(k));
  const linie = [tytul(warianty[0].z), ...wspolne.map((k) => `${k}: ${wartosc(opisy[0], k)}`)];
  warianty.forEach((v, i) => {
    linie.push("", `${v.nazwa}:`);
    for (const k of rozne) linie.push(`    ${k}: ${wartosc(opisy[i], k)}`);
    if (ceny && v.cena) linie.push(`    Cena: ${kwota(v.cena.netto)} zł netto (${kwota(v.cena.sztNetto)} zł/szt.)`);
  });
  return linie.join("\n");
}
