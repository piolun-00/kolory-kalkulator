/* KALKULATOR POLIGRAFICZNY KHOREI — Copyright © 2026 Radosław Prośniak (KHOREI).
   Wszelkie prawa zastrzeżone. Licencja użytkowa: patrz LICENSE.
   Zastrzeżenie TDM (art. 4 dyrektywy 2019/790): eksploracja tekstów i danych zabroniona bez zgody autora. */

// TERMINY REALIZACJI
// Termin to data (RRRR-MM-DD) w zleceniu. Zlecenie w realizacji jest:
//   • „po terminie”  — termin minął,
//   • „pilne”        — do terminu zostało ≤ próg dni (domyślnie 3, edytowalne w Kalendarzu → TERMINY w config.js),
//   • „wkrótce”      — ≤ 2 × próg,
//   • „w planie”     — później; „bez terminu” — nie wpisano.
// Liczymy dni KALENDARZOWE (ROBOCZO — do decyzji, czy pomijać weekendy). Zakończone i anulowane nie alarmują.

const DZIEN = 86400000;
// Data lokalna bez godziny → liczba dni od epoki (odporne na zmianę czasu letniego)
const naDzien = (d) => {
  if (!d) return null;
  if (typeof d === "string") { const [y, m, dd] = d.slice(0, 10).split("-").map(Number); return Math.round(Date.UTC(y, m - 1, dd) / DZIEN); }
  return Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / DZIEN);
};

export const dzisISO = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

export function dniDoTerminu(termin, dzis = new Date()) {
  const t = naDzien(termin), n = naDzien(dzis);
  return t == null ? null : t - n;
}

export function stanTerminu(zl, dzis = new Date(), prog = 3) {
  if (!zl || zl.status !== "w realizacji") return { stan: "zamkniete", dni: null };
  const dni = dniDoTerminu(zl.termin, dzis);
  if (dni == null) return { stan: "bez terminu", dni };
  if (dni < 0) return { stan: "po terminie", dni };
  if (dni <= prog) return { stan: "pilne", dni };
  if (dni <= prog * 2) return { stan: "wkrótce", dni };
  return { stan: "w planie", dni };
}

// Opis dla ludzi: „dziś”, „jutro”, „za 5 dni”, „2 dni po terminie”
export function opisDni(dni) {
  if (dni == null) return "bez terminu";
  if (dni === 0) return "dziś";
  if (dni === 1) return "jutro";
  if (dni === -1) return "wczoraj — po terminie";
  const n = Math.abs(dni), sl = n === 1 ? "dzień" : "dni";
  return dni > 0 ? `za ${n} ${sl}` : `${n} ${sl} po terminie`;
}

// Zlecenia z alarmem (po terminie + pilne), najpilniejsze pierwsze
export function alarmy(zlecenia, dzis = new Date(), prog = 3) {
  return zlecenia
    .map((z) => ({ z, ...stanTerminu(z, dzis, prog) }))
    .filter((x) => x.stan === "po terminie" || x.stan === "pilne")
    .sort((a, b) => a.dni - b.dni);
}

// Nadchodzące terminy pogrupowane: po terminie / dziś / ten tydzień / następny tydzień / później / bez terminu
export function grupyTerminow(zlecenia, dzis = new Date(), prog = 3) {
  const g = { "Po terminie": [], "Dziś": [], "Do końca tygodnia": [], "Następny tydzień": [], "Później": [], "Bez terminu": [] };
  const dow = (dzis.getDay() + 6) % 7;            // 0 = poniedziałek
  const doNiedzieli = 6 - dow;
  for (const z of zlecenia) {
    const t = stanTerminu(z, dzis, prog);
    if (t.stan === "zamkniete") continue;
    const k = t.dni == null ? "Bez terminu" : t.dni < 0 ? "Po terminie" : t.dni === 0 ? "Dziś" : t.dni <= doNiedzieli ? "Do końca tygodnia" : t.dni <= doNiedzieli + 7 ? "Następny tydzień" : "Później";
    g[k].push({ z, ...t });
  }
  for (const k of Object.keys(g)) g[k].sort((a, b) => (a.dni ?? 1e9) - (b.dni ?? 1e9));
  return g;
}
