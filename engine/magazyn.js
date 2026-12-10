/* KALKULATOR POLIGRAFICZNY KHOREI — Copyright © 2026 Radosław Prośniak (KHOREI).
   Wszelkie prawa zastrzeżone. Licencja użytkowa: patrz LICENSE. */

// MAGAZYN PAPIERU
// Dwa segmenty:
//   • magazyn wewnętrzny — papiery z innych zleceń, zwyżki, „fuckupy”, zapas; z niego bierzemy w pierwszej kolejności,
//   • bufor — osobny regał: papier przypisany do konkretnego zlecenia (z magazynu albo z dostawy).
// Stan nie jest „liczbą w komórce”, tylko sumą RUCHÓW (przyjęcie, rezerwacja, dostawa, zużycie, zwrot, korekta).
// Dzięki temu każdy arkusz ma historię, a stan zawsze da się odtworzyć i sprawdzić.
// Wszystkie funkcje są czyste: dostają bazę i zwracają NOWĄ bazę — interfejs i przyszła wspólna baza danych
// (dla wszystkich pracowników Kolorów) używają tej samej logiki.

import { numerZlecenia, tytul, zamienTytul } from "./tekst.js";

const nid = (p = "r") => `${p}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
const teraz = () => new Date().toISOString();
const kopia = (db) => ({ papiery: [...db.papiery], ruchy: [...db.ruchy], licznik: db.licznik || 0,
  zlecenia: db.zlecenia.map((z) => ({ ...z, pozycje: z.pozycje.map((p) => ({ ...p })), etapy: (z.etapy || []).map((e) => ({ ...e })), historia: [...(z.historia || [])] })) });

export const pustaBaza = () => ({ papiery: [], ruchy: [], zlecenia: [], licznik: 0 });

// Baza startowa z przykładową kartoteką i stanami
export function bazaStartowa(papiery, stany) {
  let db = { ...pustaBaza(), papiery: papiery.map((p) => ({ ...p })) };
  for (const [id, n, opis] of stany) db = przyjmij(db, id, n, opis || "Stan początkowy");
  return db;
}

// ===== Stany =====
const ruch = (db, r) => { db.ruchy.push({ id: nid(), data: teraz(), ...r }); };
export const stanMagazynu = (db, papierId) => db.ruchy.reduce((a, r) => (r.segment === "magazyn" && r.papierId === papierId ? a + r.ilosc : a), 0);
export const stanBufora = (db, zlecenieId, papierId) => db.ruchy.reduce((a, r) => (r.segment === "bufor" && r.zlecenieId === zlecenieId && (!papierId || r.papierId === papierId) ? a + r.ilosc : a), 0);

// Wszystkie pozycje bufora: zlecenie × papier, tylko niezerowe
export function pozycjeBufora(db) {
  const m = new Map();
  for (const r of db.ruchy) if (r.segment === "bufor") { const k = `${r.zlecenieId}|${r.papierId}`; m.set(k, (m.get(k) || 0) + r.ilosc); }
  return [...m.entries()].filter(([, n]) => n !== 0).map(([k, ilosc]) => { const [zlecenieId, papierId] = k.split("|"); return { zlecenieId, papierId, ilosc }; });
}

// Ile mamy i ile trzeba domówić — bierzemy z magazynu wewnętrznego, ile się da
export function sprawdz(db, papierId, potrzeba) {
  const dostepne = Math.max(0, stanMagazynu(db, papierId));
  const zMagazynu = Math.min(dostepne, Math.max(0, potrzeba));
  return { dostepne, potrzeba, zMagazynu, domowic: Math.max(0, potrzeba - zMagazynu) };
}

// ===== Operacje =====
export function dodajPapier(db, p) {
  const n = kopia(db);
  const id = p.id || nid("p");
  n.papiery.push({ ...p, id });
  return n;
}
export function edytujPapier(db, id, patch) {
  const n = kopia(db);
  n.papiery = n.papiery.map((p) => (p.id === id ? { ...p, ...patch, id } : p));
  return n;
}

// Przyjęcie papieru do magazynu wewnętrznego (zapas, zwyżka, resztka spoza systemu)
export function przyjmij(db, papierId, ilosc, opis = "Przyjęcie") {
  const n = kopia(db);
  ruch(n, { segment: "magazyn", papierId, ilosc: Math.round(ilosc), typ: "przyjecie", opis });
  return n;
}
// Korekta stanu po inwentaryzacji (+ lub −), z opisem
export function korekta(db, papierId, delta, opis = "Korekta") {
  const n = kopia(db);
  ruch(n, { segment: "magazyn", papierId, ilosc: Math.round(delta), typ: "korekta", opis });
  return n;
}

// Nowe zlecenie: dla każdego papieru przenosimy z magazynu do bufora tyle, ile jest; resztę oznaczamy „do domówienia”.
// pozycje: [{ papierId, potrzeba }]
// Numer: kolejny numer / inicjały opiekuna / produkt, np. „007/MP/Wizytówki” (formatka zlecenia Kolorów).
// Licznik jeden wspólny, numeracja ciągła — WARTOŚĆ ROBOCZA, do potwierdzenia (wspólny czy osobny na opiekuna, reset co rok?).
// tekst — treść zatwierdzona przez klienta (z tytułem „Zlecenie …”): zamrożona, ta sama idzie na produkcję.
export function utworzZlecenie(db, { nazwa, klient, produkt = "", opiekun = "", pozycje, wycena = null, tekst = "", uwagiKlient = "", uwagiProdukcja = "", etapy = [], kto = "", materialy = "", snapshot = null, termin = "", zrodlo = null }) {
  const n = kopia(db);
  n.licznik = (n.licznik || 0) + 1;
  const id = nid("z");
  const numer = numerZlecenia(n.licznik, opiekun, produkt);
  const poz = pozycje.filter((p) => p.papierId && p.potrzeba > 0).map((p) => {
    const s = sprawdz(n, p.papierId, Math.ceil(p.potrzeba));
    if (s.zMagazynu > 0) {
      ruch(n, { segment: "magazyn", papierId: p.papierId, ilosc: -s.zMagazynu, typ: "rezerwacja", zlecenieId: id, opis: `Do bufora — ${numer}` });
      ruch(n, { segment: "bufor", papierId: p.papierId, ilosc: s.zMagazynu, typ: "rezerwacja", zlecenieId: id, opis: `Z magazynu wewnętrznego` });
    }
    const kart = n.papiery.find((q) => q.id === p.papierId);
    return { papierId: p.papierId, potrzeba: s.potrzeba, zMagazynu: s.zMagazynu, domowic: s.domowic, przyjeto: 0,
      dostawca: kart?.dostawca || "", status: s.domowic > 0 ? "do zamówienia" : "gotowy", zamowiono: null, dostarczono: null };
  });
  const tytulZl = tytul({ nazwa, klient, produkt }, numer);
  n.zlecenia.push({ id, numer, tytul: tytulZl, nazwa: nazwa || "", klient: klient || "", produkt: produkt || "", opiekun: opiekun || "",
    status: "w realizacji", utworzone: teraz(), pozycje: poz, wycena,
    tekst: tekst ? zamienTytul(tekst, tytulZl) : "", uwagiKlient, uwagiProdukcja,
    etapy: etapy.map((e) => ({ ...e, gotowe: null })), historia: [{ data: teraz(), kto, opis: "Utworzono zlecenie" }],
    // materiały: link do plików na Dysku Google; snapshot: dane wyceny (formularz, maszyny, cennik, wariant) — z nich
    // produkcja widzi rzut cięcia i kartę cięcia dokładnie taką, jaką zaakceptował klient
    materialy: (materialy || "").trim(), snapshot, termin: termin || "",
    // zrodlo: wycena robocza i wybrany wariant ({ wycenaId, numer, wariant }) — ślad, z czego powstało zlecenie
    zrodlo });
  return { db: n, id, numer };
}

// ===== Statusy pozycji bufora =====
// do zamówienia → zamówiony → gotowy. Pozycja w całości z magazynu jest od razu „gotowa”.
export const STATUSY_BUFORA = ["do zamówienia", "zamówiony", "gotowy"];
export const statusPozycji = (p) => p.status || ((p.domowic || 0) - (p.przyjeto || 0) > 0 ? "do zamówienia" : "gotowy");
const pozycja = (n, zlecenieId, papierId) => n.zlecenia.find((x) => x.id === zlecenieId)?.pozycje.find((x) => x.papierId === papierId);

// Zmiana dostawcy dla pozycji (u kogo domawiamy)
export function ustawDostawce(db, zlecenieId, papierId, dostawca) {
  const n = kopia(db);
  const p = pozycja(n, zlecenieId, papierId);
  if (p) p.dostawca = dostawca;
  return n;
}
// Zamówienie złożone u dostawcy
export function oznaczZamowione(db, zlecenieId, papierId, dostawca) {
  const n = kopia(db);
  const p = pozycja(n, zlecenieId, papierId);
  if (p && statusPozycji(p) === "do zamówienia") { p.status = "zamówiony"; p.zamowiono = teraz(); if (dostawca !== undefined) p.dostawca = dostawca; }
  return n;
}
// Cofnięcie statusu „zamówiony” (pomyłka)
export function cofnijZamowienie(db, zlecenieId, papierId) {
  const n = kopia(db);
  const p = pozycja(n, zlecenieId, papierId);
  if (p && statusPozycji(p) === "zamówiony") { p.status = "do zamówienia"; p.zamowiono = null; }
  return n;
}

// Dostawa domówionego papieru — prosto do bufora zlecenia; komplet → „gotowy”
export function przyjmijDostawe(db, zlecenieId, papierId, ilosc) {
  const n = kopia(db);
  const z = n.zlecenia.find((x) => x.id === zlecenieId);
  if (!z) return n;
  const p = z.pozycje.find((x) => x.papierId === papierId);
  if (p) {
    p.przyjeto = (p.przyjeto || 0) + Math.round(ilosc);
    p.dostawy = [...(p.dostawy || []), { ilosc: Math.round(ilosc), data: teraz() }]; // lista dostaw — żeby dało się cofnąć ostatnią
    if (p.przyjeto >= (p.domowic || 0)) { p.status = "gotowy"; p.dostarczono = teraz(); }
    else if (statusPozycji(p) === "do zamówienia") { p.status = "zamówiony"; p.zamowiono = p.zamowiono || teraz(); }
  }
  ruch(n, { segment: "bufor", papierId, ilosc: Math.round(ilosc), typ: "dostawa", zlecenieId, opis: `Dostawa — ${z.numer}` });
  return n;
}

// Cofnięcie ostatniej dostawy (pomyłka przy kliknięciu „Dostarczono”). Nie kasujemy historii — dopisujemy ruch odwrotny.
export function cofnijDostawe(db, zlecenieId, papierId) {
  const n = kopia(db);
  const z = n.zlecenia.find((x) => x.id === zlecenieId);
  const p = z?.pozycje.find((x) => x.papierId === papierId);
  if (!z || z.status !== "w realizacji" || !p || !(p.przyjeto > 0)) return n;
  const dost = [...(p.dostawy || [])];
  const ost = dost.pop();
  const ilosc = Math.min(ost ? ost.ilosc : p.przyjeto, stanBufora(n, zlecenieId, papierId));
  if (ilosc > 0) ruch(n, { segment: "bufor", papierId, ilosc: -ilosc, typ: "cofniecie", zlecenieId, opis: `Cofnięcie dostawy — ${z.numer}` });
  p.dostawy = dost;
  p.przyjeto = Math.max(0, p.przyjeto - ilosc);
  p.dostarczono = null;
  p.status = "zamówiony";                         // dostawa była po zamówieniu — wracamy do „zamówiony”
  p.zamowiono = p.zamowiono || teraz();
  return n;
}

// Koniec zlecenia: to, co zostało (np. +6 ark.), wraca do magazynu wewnętrznego; reszta bufora = zużycie.
// zostalo: { [papierId]: liczba }
// Zakończenie: „zostało N” wraca do magazynu wewnętrznego, reszta bufora liczy się jako zużyta.
// Ruchy zamknięcia dostają wspólny znacznik `akcja` — dzięki temu zamknięcie można cofnąć ruchami odwrotnymi.
export function zakonczZlecenie(db, zlecenieId, zostalo = {}, kto = "") {
  const n = kopia(db);
  const z = n.zlecenia.find((x) => x.id === zlecenieId);
  if (!z || z.status !== "w realizacji") return n;
  const akcja = nid("zamk");
  const ids = new Set([...z.pozycje.map((p) => p.papierId), ...Object.keys(zostalo)]);
  for (const papierId of ids) {
    const wBuforze = stanBufora(n, zlecenieId, papierId);
    const zwrot = Math.max(0, Math.round(zostalo[papierId] || 0));
    if (wBuforze) ruch(n, { segment: "bufor", papierId, ilosc: -wBuforze, typ: "zuzycie", zlecenieId, akcja, opis: `Zamknięcie bufora — ${z.numer}` });
    if (zwrot) ruch(n, { segment: "magazyn", papierId, ilosc: zwrot, typ: "zwrot", zlecenieId, akcja, opis: `Zostało po ${z.numer}` });
    const p = z.pozycje.find((x) => x.papierId === papierId);
    if (p) { p.zuzyto = Math.max(0, wBuforze - zwrot); p.zwrot = zwrot; }
  }
  z.status = "zakończone";
  z.zakonczone = teraz();
  z.akcjaZamkniecia = akcja;
  (z.historia ||= []).push({ data: teraz(), kto, opis: `Zakończono zlecenie${[...ids].some((i) => zostalo[i] > 0) ? ` (zostało: ${[...ids].filter((i) => zostalo[i] > 0).map((i) => `${zostalo[i]} ark.`).join(", ")})` : ""}` });
  return n;
}

// Anulowanie zlecenia: cały bufor wraca do magazynu wewnętrznego
export function anulujZlecenie(db, zlecenieId, kto = "") {
  const n = kopia(db);
  const z = n.zlecenia.find((x) => x.id === zlecenieId);
  if (!z || z.status !== "w realizacji") return n;
  const akcja = nid("zamk");
  for (const p of z.pozycje) {
    const wBuforze = stanBufora(n, zlecenieId, p.papierId);
    if (wBuforze) {
      ruch(n, { segment: "bufor", papierId: p.papierId, ilosc: -wBuforze, typ: "anulowanie", zlecenieId, akcja, opis: `Anulowanie — ${z.numer}` });
      ruch(n, { segment: "magazyn", papierId: p.papierId, ilosc: wBuforze, typ: "anulowanie", zlecenieId, akcja, opis: `Powrót z bufora — ${z.numer}` });
    }
  }
  z.status = "anulowane";
  z.akcjaZamkniecia = akcja;
  (z.historia ||= []).push({ data: teraz(), kto, opis: "Anulowano zlecenie" });
  return n;
}

// Przywrócenie zakończonego / anulowanego zlecenia („kliknąłem przez przypadek”): każdy ruch zamknięcia dostaje ruch
// odwrotny (typ „cofniecie”) — bufor i magazyn wracają do stanu sprzed zamknięcia, historia zostaje.
export function przywrocZlecenie(db, zlecenieId, kto = "") {
  const n = kopia(db);
  const z = n.zlecenia.find((x) => x.id === zlecenieId);
  if (!z || z.status === "w realizacji") return n;
  const akcja = z.akcjaZamkniecia;
  // Zlecenia zamknięte przed tą wersją nie mają znacznika — bierzemy ruchy zamknięcia po opisie
  const zamkniecia = n.ruchy.filter((r) => r.zlecenieId === zlecenieId && (akcja ? r.akcja === akcja : r.typ === "zwrot" || r.typ === "anulowanie" || (r.typ === "zuzycie" && /^Zamknięcie bufora/.test(r.opis))));
  for (const r of zamkniecia) ruch(n, { segment: r.segment, papierId: r.papierId, ilosc: -r.ilosc, typ: "cofniecie", zlecenieId, opis: `Przywrócenie zlecenia — ${z.numer}` });
  for (const p of z.pozycje) { delete p.zuzyto; delete p.zwrot; }
  const bylo = z.status;
  z.status = "w realizacji";
  delete z.zakonczone; delete z.akcjaZamkniecia;
  (z.historia ||= []).push({ data: teraz(), kto, opis: `Przywrócono zlecenie (było: ${bylo})` });
  return n;
}

// Wszystkie pozycje bufora (zlecenia w realizacji) — lista zakupowa: ile z magazynu, ile domówić, u kogo, status
export function listaBufora(db) {
  const out = [];
  for (const z of db.zlecenia) if (z.status === "w realizacji") for (const p of z.pozycje)
    out.push({ zlecenie: z, poz: p, status: statusPozycji(p), wBuforze: stanBufora(db, z.id, p.papierId), brakuje: Math.max(0, (p.domowic || 0) - (p.przyjeto || 0)) });
  return out;
}

// ===== Filtry kartoteki / magazynu =====
// f = { szukaj, format: "700x1000" | "", kolor, gramMin, gramMax, grubMin, grubMax (mm), typy: [], tylkoNaStanie }
export const kluczFormatu = (p) => `${Math.min(p.a, p.b)}x${Math.max(p.a, p.b)}`;
export function filtruj(papiery, f = {}, stanFn = null) {
  const q = (f.szukaj || "").trim().toLowerCase();
  return papiery.filter((p) =>
    (!q || `${p.nazwa} ${p.kolor} ${p.producent} ${p.dostawca}`.toLowerCase().includes(q)) &&
    (!f.format || kluczFormatu(p) === f.format) &&
    (!f.kolor || p.kolor === f.kolor) &&
    (!f.gramMin || p.gram >= f.gramMin) &&
    (!f.gramMax || p.gram <= f.gramMax) &&
    (!f.grubMin || (p.mikrony || 0) >= f.grubMin * 1000) &&   // grubość w filtrze podawana w mm
    (!f.grubMax || (p.mikrony || 0) <= f.grubMax * 1000) &&
    (!f.typy?.length || f.typy.includes(p.typ)) &&
    (!f.tylkoNaStanie || !stanFn || stanFn(p.id) > 0));
}

// ===== Etapy produkcji =====
// „Gotowe” zapisuje kto i kiedy; cofnięcie zostawia ślad w historii zlecenia (nic nie znika bez śladu).
function etapZmien(db, zlecenieId, etapId, kto, gotowe) {
  const n = kopia(db);
  const z = n.zlecenia.find((x) => x.id === zlecenieId);
  const e = z?.etapy.find((x) => x.id === etapId);
  if (!e || z.status !== "w realizacji" || !!e.gotowe === gotowe) return n;
  e.gotowe = gotowe ? { kto, data: teraz() } : null;
  z.historia.push({ data: teraz(), kto, opis: `${gotowe ? "Gotowe" : "Cofnięto"}: ${e.nazwa}` });
  return n;
}
export const oznaczEtap = (db, zlecenieId, etapId, kto = "") => etapZmien(db, zlecenieId, etapId, kto, true);
export const cofnijEtap = (db, zlecenieId, etapId, kto = "") => etapZmien(db, zlecenieId, etapId, kto, false);

// Zużycie w trakcie (np. pocięto N arkuszy z bufora) — reszta bufora rozlicza się przy zakończeniu
export function zuzyjZBufora(db, zlecenieId, papierId, ilosc, opis = "Zużycie") {
  const n = kopia(db);
  const z = n.zlecenia.find((x) => x.id === zlecenieId);
  const ile = Math.min(Math.max(0, Math.round(ilosc)), stanBufora(n, zlecenieId, papierId));
  if (!z || !ile) return n;
  ruch(n, { segment: "bufor", papierId, ilosc: -ile, typ: "zuzycie", zlecenieId, opis: `${opis} — ${z.numer}` });
  return n;
}

// Link do materiałów (Dysk Google) — można dopisać lub poprawić po utworzeniu zlecenia; zmiana zostaje w historii
export function ustawMaterialy(db, zlecenieId, link, kto = "") {
  const n = kopia(db);
  const z = n.zlecenia.find((x) => x.id === zlecenieId);
  const l = String(link || "").trim();
  if (!z || (z.materialy || "") === l) return n;
  z.materialy = l;
  z.historia.push({ data: teraz(), kto, opis: l ? "Zmieniono link do materiałów" : "Usunięto link do materiałów" });
  return n;
}

// Termin realizacji (RRRR-MM-DD) — zmiana zostaje w historii zlecenia
export function ustawTermin(db, zlecenieId, termin, kto = "") {
  const n = kopia(db);
  const z = n.zlecenia.find((x) => x.id === zlecenieId);
  const t = String(termin || "").slice(0, 10);
  if (!z || (z.termin || "") === t) return n;
  z.historia.push({ data: teraz(), kto, opis: t ? `Termin realizacji: ${z.termin ? `${z.termin} → ` : ""}${t}` : "Usunięto termin realizacji" });
  z.termin = t;
  return n;
}
