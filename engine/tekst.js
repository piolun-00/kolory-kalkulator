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

import { sciezkaLiczona as sciezkaZ, mapaTech } from "./sciezka.js";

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
const strona = (kasz, t) => (kasz ? ` (${t?.strona === "B" ? "strona B" : t?.strona === "AB" ? "obie strony" : "strona A"})` : "");
// Opis kroku ścieżki do tekstu: [linia, opis] — „Druk” (druk i uszlachetnienia) albo „Introligatorka”
function opisKroku(t, kasz) {
  switch (t.typ) {
    case "cyfra": return ["druk", `cyfrowy ${t.kolor}${strona(kasz, t)}`];
    case "sito": return ["druk", `sitodruk — ${(t.rodzaj || "").toLowerCase()}${strona(kasz, t)}`];
    case "letterpress": return ["druk", `letterpress${t.ustawien > 1 ? `, ${t.ustawien} kolory` : ""}${strona(kasz, t)}`];
    case "tloczenie": return ["druk", `tłoczenie ${liczba(t.a)}x${liczba(t.b)} cm${kasz ? strona(kasz, t) : t.strony > 1 ? `, ${t.strony} strony` : ""}`];
    case "foliowanie": return ["intro", kasz ? `foliowanie${strona(kasz, t)}` : `foliowanie ${t.strony === 2 ? "dwustronne" : "jednostronne"}`];
    case "bigowanie": return ["intro", `bigowanie (${t.big} ${t.big === 1 ? "biga" : "bigi"})`];
    case "wiercenie": return ["intro", `wiercenie (${t.otworow} otw.)`];
    case "edycja": return [null, ""];
    case "ciecie": return ["intro", "cięcie"];
    default: return ["intro", { kaszerowanie: "kaszerowanie", sztancowanie: "sztancowanie", barwienie: "barwienie krawędzi", rozkowanie: "rożkowanie",
      laser: "cięcie laserem", ploter: "nacinanie ploterem", oczkowanie: "oczkowanie", blona: "podklejanie błony", szycie: "szycie drutem", nfc: "tag NFC" }[t.typ] || t.typ];
  }
}

// Nakład: „300 szt.”, „500 szt. (5 wzorów po 100 szt.)” albo lista wzorów z różnymi nakładami
const wzorow = (n) => `${n} ${n === 1 ? "wzór" : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 10 || n % 100 >= 20) ? "wzory" : "wzorów"}`;
function nakladOpis(z, S, kasz) {
  const L = (z.wzoryRozne && Array.isArray(z.wzoryLista) ? z.wzoryLista : []).map((w, i) => ({ ...w, id: w.id || `w${i + 1}`, nr: i + 1 })).filter((w) => w.naklad > 0);
  if (L.length > 1) {
    const suma = L.reduce((a, w) => a + w.naklad, 0);
    // Wariant „inny niż wszystkie”: jego dodatkowe technologie w nawiasie
    // Wariant z własną specyfikacją (17.12.2026): papier i druk tego wariantu w nawiasie; stary „inny” — dodatkowe technologie
    const extra = (w) => {
      if (w.wlasna && w.spec) {
        const Sw = Array.isArray(w.spec.sciezka) ? w.spec.sciezka : [];
        const druk = Sw.map((k) => opisKroku(k, kasz)).filter(([g]) => g === "druk").map(([, o]) => o).join(" + ");
        return ` (${[`papier: ${papierOpis(w.spec.papier) || "—"}`, druk && `druk: ${druk}`].filter(Boolean).join("; ")})`;
      }
      const d = S.filter((k) => k.wariant === w.id).map((k) => opisKroku(k, kasz)[1]).filter(Boolean); return d.length ? ` (dodatkowo: ${d.join(", ")})` : "";
    };
    return [`Nakład: ${suma} szt. (${wzorow(L.length)})`, ...L.map((w) => `    ${(w.nazwa || "").trim() || `Wariant ${w.nr}`}: ${w.naklad} szt.${extra(w)}`)];
  }
  const n = Math.max(1, z.wzory || 1);
  return [`Nakład: ${z.naklad} szt.${n > 1 ? ` (${wzorow(n)} po ${Math.ceil(z.naklad / n)} szt.)` : ""}`];
}

// Pełny tekst. opcje: { numer, cena: { netto, sztNetto } | null }
// Kolejność w liniach „Druk” i „Introligatorka” = kolejność ścieżki produkcji (17.12.2026)
export function tekstWyceny(z, opcje = {}) {
  const T = mapaTech(z), S = sciezkaZ(z), kasz = !!T.kaszerowanie?.on;
  const wspolne = S.filter((k) => !k.wariant).map((k) => opisKroku(k, kasz));
  const linie = [tytul(z, opcje.numer)];
  linie.push(`Format: ${liczba(z.uzytek.w)}x${liczba(z.uzytek.h)} mm`);
  linie.push(...nakladOpis(z, S, kasz));
  const p1 = papierOpis(z.papier), p2 = kasz ? papierOpis(z.papier2) : "";
  linie.push(`Papier: ${p1}${kasz ? ` + ${p2 || "papier 2"} (kaszerowane)` : ""}`);
  linie.push(`Druk: ${wspolne.filter(([g]) => g === "druk").map(([, o]) => o).join(" + ") || "bez druku"}`);
  const intro = wspolne.filter(([g]) => g === "intro").map(([, o]) => o);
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
