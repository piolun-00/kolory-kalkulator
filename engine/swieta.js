/* KALKULATOR POLIGRAFICZNY KHOREI — Copyright © 2026 Radosław Prośniak (KHOREI).
   Wszelkie prawa zastrzeżone. Licencja użytkowa: patrz LICENSE.
   Zastrzeżenie TDM (art. 4 dyrektywy 2019/790): eksploracja tekstów i danych zabroniona bez zgody autora. */

// ŚWIĘTA USTAWOWO WOLNE (ustawa z 18.01.1951 o dniach wolnych od pracy) i NIEOBECNOŚCI ZESPOŁU
// 14 dni wolnych: od 2025 r. także Wigilia (24.12). Święta ruchome liczone od Wielkanocy (algorytm Meeusa/Jonesa/Butchera).

const iso = (y, m, d) => `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
const plusDni = (y, m, d, n) => { const t = new Date(Date.UTC(y, m - 1, d + n)); return iso(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate()); };

export function wielkanoc(y) {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4;
  const f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const miesiac = Math.floor((h + l - 7 * m + 114) / 31), dzien = ((h + l - 7 * m + 114) % 31) + 1;
  return { m: miesiac, d: dzien };
}

// Mapa „RRRR-MM-DD” → nazwa święta dla danego roku
export function swieta(y) {
  const w = wielkanoc(y);
  const s = {
    [iso(y, 1, 1)]: "Nowy Rok", [iso(y, 1, 6)]: "Trzech Króli",
    [iso(y, w.m, w.d)]: "Wielkanoc", [plusDni(y, w.m, w.d, 1)]: "Poniedziałek Wielkanocny",
    [iso(y, 5, 1)]: "Święto Pracy", [iso(y, 5, 3)]: "Święto Konstytucji 3 Maja",
    [plusDni(y, w.m, w.d, 49)]: "Zielone Świątki", [plusDni(y, w.m, w.d, 60)]: "Boże Ciało",
    [iso(y, 8, 15)]: "Wniebowzięcie NMP", [iso(y, 11, 1)]: "Wszystkich Świętych", [iso(y, 11, 11)]: "Święto Niepodległości",
    [iso(y, 12, 25)]: "Boże Narodzenie", [iso(y, 12, 26)]: "Drugi dzień Bożego Narodzenia",
  };
  if (y >= 2025) s[iso(y, 12, 24)] = "Wigilia";
  return s;
}

export const swieto = (dataISO) => swieta(+dataISO.slice(0, 4))[dataISO.slice(0, 10)] || null;

// ===== Nieobecności: urlop, wolne, chorobowe, inne =====
// Wpis: { id, kto (login albo imię spoza kont), typ, od, do (RRRR-MM-DD, włącznie), uwagi, dodal, data }
export const TYPY_NIEOBECNOSCI = ["urlop", "wolne", "chorobowe", "inne"];

export function dodajNieobecnosc(lista, wpis) {
  const od = wpis.od, d = wpis.do && wpis.do >= wpis.od ? wpis.do : wpis.od;
  if (!wpis.kto || !od) return lista;
  return [...lista, { id: `n${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, kto: wpis.kto, typ: wpis.typ || "urlop",
    od, do: d, uwagi: (wpis.uwagi || "").trim(), dodal: wpis.dodal || "", data: new Date().toISOString() }];
}
export const usunNieobecnosc = (lista, id) => lista.filter((x) => x.id !== id);
export const nieobecniWDniu = (lista, dataISO) => lista.filter((x) => x.od <= dataISO && dataISO <= x.do);

// Dni robocze w zakresie (bez weekendów i świąt) — do planowania pracy
export function dniRobocze(od, d, wydarzenia = []) {
  let n = 0;
  for (let t = new Date(`${od}T12:00`); t <= new Date(`${d}T12:00`); t.setDate(t.getDate() + 1)) {
    const dz = t.getDay(), s = iso(t.getFullYear(), t.getMonth() + 1, t.getDate());
    if (dz !== 0 && dz !== 6 && !swieto(s) && !dzienWolnyFirmy(wydarzenia, s)) n++;
  }
  return n;
}

// ===== Wydarzenia firmowe: dzień wolny (cała firma), spotkanie, dostawa, inne =====
// Wpis: { id, tytul, typ, od, do (włącznie), uwagi, dodal, data }. „Dzień wolny” liczy się jak święto w dniach roboczych.
export const TYPY_WYDARZEN = ["dzień wolny", "spotkanie", "dostawa", "inne"];
export function dodajWydarzenie(lista, w) {
  const od = w.od, d = w.do && w.do >= w.od ? w.do : w.od;
  if (!od || !(w.tytul || w.typ)) return lista;
  return [...lista, { id: `w${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, tytul: (w.tytul || "").trim() || w.typ,
    typ: w.typ || "inne", od, do: d, uwagi: (w.uwagi || "").trim(), dodal: w.dodal || "", data: new Date().toISOString() }];
}
export const usunWydarzenie = (lista, id) => lista.filter((x) => x.id !== id);
export const wydarzeniaWDniu = (lista, dataISO) => lista.filter((x) => x.od <= dataISO && dataISO <= x.do);
export const dzienWolnyFirmy = (lista, dataISO) => wydarzeniaWDniu(lista, dataISO).some((x) => x.typ === "dzień wolny");
