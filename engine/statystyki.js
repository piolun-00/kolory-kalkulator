/* KALKULATOR POLIGRAFICZNY KHOREI — Copyright © 2026 Radosław Prośniak (KHOREI).
   Wszelkie prawa zastrzeżone. Licencja użytkowa: patrz LICENSE.
   Zastrzeżenie TDM (art. 4 dyrektywy 2019/790): eksploracja tekstów i danych zabroniona bez zgody autora. */

// STATYSTYKI: następny krok zlecenia, czasy etapów, przychód opiekunów w okresach

import { statusPozycji } from "./magazyn.js";

// ===== Następny krok / Czeka na =====
// Następny krok = pierwszy nieodhaczony etap. „Czeka na” — gdy ten krok nie może ruszyć: papier niezamówiony
// albo w drodze (tylko przed rozpoczęciem pracy na papierze). Zakończone zlecenie → brak kroku.
export function nastepnyKrok(zl) {
  if (!zl || zl.status !== "w realizacji") return null;
  const etapy = zl.etapy || [];
  const i = etapy.findIndex((e) => !e.gotowe);
  const krok = i >= 0 ? etapy[i] : null;
  const poprzedni = i > 0 ? etapy[i - 1] : null;
  let czekaNa = null;
  const papierZaczety = etapy.some((e) => e.gotowe && e.id !== "papier");
  if (!papierZaczety) {
    const poz = zl.pozycje || [];
    const doZam = poz.filter((p) => statusPozycji(p) === "do zamówienia");
    const wDrodze = poz.filter((p) => statusPozycji(p) === "zamówiony");
    if (doZam.length) czekaNa = `zamówienie papieru (${doZam.reduce((a, p) => a + Math.max(0, (p.domowic || 0) - (p.przyjeto || 0)), 0)} ark.)`;
    else if (wDrodze.length) czekaNa = `dostawę papieru${wDrodze[0].dostawca ? ` (${wDrodze.map((p) => p.dostawca).filter(Boolean).join(", ")})` : ""}`;
  }
  if (!krok) return { krok: null, czekaNa: null, opis: "Wszystkie etapy gotowe — do zakończenia zlecenia", od: etapy.at(-1)?.gotowe?.data || null };
  return { krok, czekaNa, opis: czekaNa ? `Czeka na: ${czekaNa}` : `Następny krok: ${krok.nazwa}`, od: poprzedni?.gotowe?.data || zl.utworzone || null };
}

// ===== Czasy etapów =====
// Czas etapu = od końca poprzedniego etapu (dla pierwszego: od utworzenia zlecenia) do końca obecnego.
// Liczymy tylko, gdy oba końce są odhaczone. Godziny zegarowe (ROBOCZO — bez odliczania nocy, weekendów i świąt).
const H = 3600000;
export function czasyEtapow(zlecenia) {
  const m = new Map();
  for (const z of zlecenia) {
    if (z.status === "anulowane") continue;
    const E = z.etapy || [];
    E.forEach((e, i) => {
      if (!e.gotowe) return;
      const start = i === 0 ? z.utworzone : E[i - 1].gotowe?.data;
      if (!start) return;
      const godz = (new Date(e.gotowe.data) - new Date(start)) / H;
      if (!(godz >= 0)) return;
      const k = m.get(e.id) || { id: e.id, nazwa: e.nazwa.replace(/\s+\d\+\d$/, ""), czasy: [] };
      k.czasy.push({ godz, zlecenie: z.numer });
      m.set(e.id, k);
    });
  }
  return [...m.values()].map((k) => {
    const c = k.czasy.map((x) => x.godz).sort((a, b) => a - b);
    const med = c.length % 2 ? c[(c.length - 1) / 2] : (c[c.length / 2 - 1] + c[c.length / 2]) / 2;
    const najdl = k.czasy.reduce((a, x) => (x.godz > a.godz ? x : a), k.czasy[0]);
    return { id: k.id, nazwa: k.nazwa, n: c.length, srednia: c.reduce((a, b) => a + b, 0) / c.length, mediana: med, max: najdl.godz, maxZlecenie: najdl.zlecenie };
  }).sort((a, b) => b.mediana - a.mediana);
}

// Czytelny czas: „45 min”, „6 h”, „2,5 dnia”
export function opisCzasu(godz) {
  if (godz == null || isNaN(godz)) return "—";
  if (godz < 1) return `${Math.max(1, Math.round(godz * 60))} min`;
  if (godz < 24) return `${Math.round(godz * 10) / 10} h`.replace(".", ",");
  const d = Math.round((godz / 24) * 10) / 10;
  if (Number.isInteger(d)) return `${d} ${d === 1 ? "dzień" : "dni"}`;
  return `${String(d).replace(".", ",")} dnia`;
}

// ===== Przychód =====
// Kwota zlecenia = netto z wyceny zamrożonej przy akceptacji. Data: przyjęcia (utworzone) albo zakończenia.
// Anulowane pomijamy; przy dacie zakończenia — tylko zakończone.
const dataZl = (z, wg) => (wg === "zakonczenia" ? (z.status === "zakończone" ? z.zakonczone : null) : z.utworzone);
export function zleceniaDoPrzychodu(zlecenia, { opiekun = "", wg = "przyjecia" } = {}) {
  return zlecenia
    .filter((z) => z.status !== "anulowane" && z.wycena?.netto > 0 && (!opiekun || z.opiekun === opiekun))
    .map((z) => ({ z, data: dataZl(z, wg), kwota: z.wycena.netto }))
    .filter((x) => x.data);
}

// Seria narastająca w okresie: punkty [dzień okresu (1..n) → suma od początku okresu]
// okres: { od: Date (pierwszy dzień), dni: liczba dni }
export function seriaNarastajaca(pozycje, od, dni) {
  const s = new Array(dni).fill(0);
  const t0 = Date.UTC(od.getFullYear(), od.getMonth(), od.getDate());
  for (const p of pozycje) {
    const d = new Date(p.data), t = Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
    const i = Math.round((t - t0) / 86400000);
    if (i >= 0 && i < dni) s[i] += p.kwota;
  }
  for (let i = 1; i < dni; i++) s[i] += s[i - 1];
  return s;
}

// Suma po miesiącach roku: [12]
export function miesiaceRoku(pozycje, rok) {
  const s = new Array(12).fill(0);
  for (const p of pozycje) { const d = new Date(p.data); if (d.getFullYear() === rok) s[d.getMonth()] += p.kwota; }
  return s;
}

export const suma = (pozycje, od, doWyl) => pozycje.reduce((a, p) => { const d = new Date(p.data); return d >= od && d < doWyl ? a + p.kwota : a; }, 0);
export const zmiana = (teraz, przed) => (przed > 0 ? (teraz - przed) / przed : null);
