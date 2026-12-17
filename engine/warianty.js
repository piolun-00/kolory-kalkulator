/* KALKULATOR POLIGRAFICZNY KHOREI — Copyright © 2026 Radosław Prośniak (KHOREI).
   Wszelkie prawa zastrzeżone. Licencja użytkowa: patrz LICENSE.
   Zastrzeżenie TDM (art. 4 dyrektywy 2019/790): eksploracja tekstów i danych zabroniona bez zgody autora. */

// WARIANTY I SPECYFIKACJE (ustalone z Radkiem 17.12.2026)
// Wycena = informacje wstępne (zlecenie, produkt, format netto, nakład, czy warianty / kaszerowanie) + SPECYFIKACJA:
// papier, format druku, technologie (ścieżka) i cięcie. Specyfikacja wspólna leży w polach głównych wyceny (z.papier,
// z.formatka, z.sciezka …) i należy do pierwszego wariantu („wspólna dla wszystkich”). Kolejne warianty ją DZIEDZICZĄ
// (żywe powiązanie — zmiana wspólnej zmienia wszystkie dziedziczące), mają tylko własną nazwę i ilość. Wariant
// z WŁASNĄ specyfikacją (`w.wlasna`, `w.spec`) trzyma pełną kopię pól specyfikacji i liczy się osobno: własne arkusze,
// własna formatka, własne technologie. „Powiel wariant” = kopia (z jego specyfikacją, jeśli ma własną).
// Kaszerowanie: osobna technologia, formatka wspólna dla awersu i rewersu (użytki muszą do siebie przylegać) — czyli
// formatka specyfikacji; awers = z.papier + kroki strony A, rewers = z.papier2 + kroki strony B.

const kopia = (o) => JSON.parse(JSON.stringify(o));

// Pola specyfikacji (reszta wyceny to informacje wstępne, wspólne dla wszystkich wariantów)
export const POLA_SPECYFIKACJI = ["papier", "papier2", "arkusz", "zwyzkaArkuszy", "formatka", "margines", "montaz", "pozwolBypass", "sciezka", "technologie"];

export const specyfikacjaZ = (z) => kopia(Object.fromEntries(POLA_SPECYFIKACJI.filter((k) => k in z).map((k) => [k, z[k]])));

// Wycena wariantu z własną specyfikacją: informacje wstępne + jego specyfikacja, nakład = ilość wariantu
export function zWariantu(z, w) {
  return { ...z, ...kopia(w.spec || specyfikacjaZ(z)), naklad: Math.round(w.naklad) || 0, wzoryRozne: false, wzoryLista: [], wzory: 1,
    nazwa: z.nazwa, iloscPotwierdzona: "" };
}

// Grupy produkcji: wspólna specyfikacja (warianty dziedziczące — na cyfrze mieszane na formatce) + każdy wariant z własną.
// Bez wariantów — jedna grupa. Każda grupa liczona tym samym silnikiem (planuj / wariantFormatki / wycena).
export function grupyProdukcji(z) {
  const L = z.wzoryRozne && Array.isArray(z.wzoryLista) ? z.wzoryLista : [];
  if (!L.length) return [{ id: "wspolna", nazwa: "", z, warianty: [] }];
  const wspolne = L.filter((w) => !w.wlasna);
  const grupy = [];
  if (wspolne.length) grupy.push({ id: "wspolna", nazwa: wspolne.length === L.length ? "" : "Specyfikacja wspólna", warianty: wspolne.map((w) => w.id),
    z: { ...z, wzoryLista: wspolne, naklad: wspolne.reduce((a, w) => a + (Math.round(w.naklad) || 0), 0) } });
  for (const w of L.filter((x) => x.wlasna && x.naklad > 0)) grupy.push({ id: w.id, nazwa: w.nazwa || "Wariant", warianty: [w.id], z: zWariantu(z, w) });
  return grupy;
}

// Grupa, którą widać w podglądzie dla otwartej zakładki wariantu
export function grupaWariantu(z, wariantId) {
  const G = grupyProdukcji(z);
  return G.find((g) => g.warianty.includes(wariantId) && g.id !== "wspolna") || G.find((g) => g.id === "wspolna") || G[0];
}

// Łączna wycena kilku grup: pozycje każdej grupy (z dopiskiem wariantu), opłata „Wycena” raz na całość
export function polaczWyceny(wyniki, C) {
  if (wyniki.length === 1) return wyniki[0].wycena;
  const pozycje = [];
  let wycenaRaz = false;
  for (const { grupa, wycena } of wyniki) for (const l of wycena.pozycje) {
    if (l.id === "wycena") { if (wycenaRaz) continue; wycenaRaz = true; pozycje.push(l); continue; }
    pozycje.push({ ...l, label: grupa.nazwa && grupa.id !== "wspolna" ? `${l.label} — ${grupa.nazwa}` : l.label, grupa: grupa.id });
  }
  const netto = Math.round(pozycje.reduce((a, l) => a + l.kwota, 0) * 100) / 100;
  const naklad = wyniki.reduce((a, r) => a + (r.grupa.z.naklad || 0), 0) || 1;
  const r2 = (v) => Math.round(v * 100) / 100;
  return { pozycje, netto, brutto: r2(netto * (1 + C.vat)), sztNetto: r2(netto / naklad), sztBrutto: r2((netto / naklad) * (1 + C.vat)),
    papier: r2(pozycje.filter((l) => l.id === "papier").reduce((a, l) => a + l.kwota, 0)), wysylka: wyniki[0].wycena.wysylka };
}

// ===== Edycja wariantów (czyste funkcje) =====
let licz = 0;
export const nowyIdWariantu = () => `w${Date.now().toString(36)}${(licz++).toString(36)}`;
// Własna specyfikacja: kopia wspólnej w chwili przełączenia; powrót do wspólnej porzuca kopię
export function ustawWlasna(z, id, wlasna) {
  const n = kopia(z);
  n.wzoryLista = n.wzoryLista.map((w) => (w.id !== id ? w : wlasna ? { ...w, wlasna: true, spec: w.spec || specyfikacjaZ(z) } : { ...w, wlasna: false, spec: undefined }));
  return n;
}
// „Specyfikacja wspólna dla wszystkich” (checkbox pierwszego wariantu): wyłączenie daje każdemu kolejnemu wariantowi kopię
export function ustawWspolna(z, wspolna) {
  const n = kopia(z);
  n.wzoryLista = n.wzoryLista.map((w, i) => (i === 0 ? { ...w, wlasna: false, spec: undefined } : wspolna ? { ...w, wlasna: false, spec: undefined } : { ...w, wlasna: true, spec: w.spec || specyfikacjaZ(z) }));
  return n;
}
// Powiel wariant: kopia z nazwą „… (kopia)” zaraz za oryginałem; ilość 0 (żeby suma nie zmieniła się po cichu)
export function powielWariant(z, id) {
  const n = kopia(z);
  const i = n.wzoryLista.findIndex((w) => w.id === id);
  if (i < 0) return { z, id: null };
  const nowy = { ...kopia(n.wzoryLista[i]), id: nowyIdWariantu(), nazwa: `${n.wzoryLista[i].nazwa || `Wariant ${i + 1}`} (kopia)`, naklad: 0 };
  n.wzoryLista.splice(i + 1, 0, nowy);
  return { z: kopiujKrokiWariantu(n, id, nowy.id), id: nowy.id };
}
// Kroki tylko jednego wariantu (np. tłoczenie na jego stronie) — kopia dla innego wariantu. Nowy wariant przejmuje
// specyfikację pierwszego (Radek 17.12.2026), powielony — swojego źródła.
export function kopiujKrokiWariantu(z, zId, doId) {
  if (!Array.isArray(z.sciezka)) return z;
  const n = kopia(z), out = [];
  for (const k of n.sciezka) {
    out.push(k);
    if (k.wariant === zId) out.push({ ...kopia(k), id: `${k.typ}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, wariant: doId });
  }
  n.sciezka = out;
  return n;
}
