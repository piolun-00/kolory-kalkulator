/* KALKULATOR POLIGRAFICZNY KHOREI — Copyright © 2026 Radosław Prośniak (KHOREI).
   Wszelkie prawa zastrzeżone. Licencja użytkowa: patrz LICENSE.
   Zastrzeżenie TDM (art. 4 dyrektywy 2019/790): eksploracja tekstów i danych zabroniona bez zgody autora. */

// ŚCIEŻKA PRODUKCJI (ustalone z Radkiem 17.12.2026)
// Wycena = rdzeń (format, nakład, kaszerowanie, warianty, formatka druku) + ŚCIEŻKA: uporządkowana lista kroków, którą
// drukarnia układa sama („Dodaj technologię”, zmiana kolejności). Kolejność kroków = kolejność produkcji — z niej powstają
// etapy, karta cięcia i tekst wyceny. Krok:
//   { id, typ, strona: "A" | "B" | "AB" | null, wariant: null | id wariantu, blok: { on, nx, ny, orient, rozcinka }, …parametry }
// strona — przy kaszerowaniu: A = awers (papier 1), B = rewers (papier 2); bez kaszerowania null.
// wariant — krok tylko dla wariantu „innego niż wszystkie” (np. złocenie tylko w wariancie 2), liczony od jego ilości.
// blok — „własna formatka” technologii: nx × ny jednostek niższego poziomu (użytków albo bloków kolejnej technologii),
//   orientacja poziom / pion i DWA odstępy (Radek 17.12.2026): `wewn` — rozcinka w środku, między jednostkami formatki
//   technologii (null = jak dotąd: spady użytku albo odstęp formatek głębszej technologii), `rozcinka` — między
//   formatkami technologii na formatce nadrzędnej. Bloki zagnieżdżają się w kolejności ścieżki: wcześniejszy krok tnie
//   formatkę na większe bloki, późniejszy na mniejsze — np. hot stamping na 2 użytki: blok 2 uż. jest dla formatki SRA3
//   jednym „użytkiem”, a SRA3 jest cięta z B1.
// Stare wyceny (z.technologie) zamieniamy na ścieżkę w kolejności domyślnej — liczą się tak samo jak przedtem.

import { KOLORY_TECHNOLOGII } from "./config.js";

// grupa: druk | kasz | uszl | wyk | ciecie | inne · strona: czy krok ma stronę przy kaszerowaniu · blok: czy może mieć własną formatkę
// kolor: slot w palecie KOLORY_TECHNOLOGII (stały kolor technologii — widać na impozycji, która część jest czyja)
export const TYPY = {
  edycja:       { nazwa: "Edycja graficzna", grupa: "inne", kolor: null, strona: false, blok: false, param: {} },
  cyfra:        { nazwa: "Druk cyfrowy", grupa: "druk", kolor: 0, strona: true, blok: false, param: { kolor: "4+4" } },
  kaszerowanie: { nazwa: "Kaszerowanie", grupa: "kasz", kolor: 2, strona: false, blok: false, param: {} },
  sito:         { nazwa: "Sitodruk", grupa: "uszl", kolor: 3, strona: true, blok: true, param: { rodzaj: "Jeden przelot", ustawien: 1, klisz: 1, swiecen: 1 } },
  letterpress:  { nazwa: "Letterpress", grupa: "uszl", kolor: 4, strona: true, blok: true, param: { matryc: 3, ustawien: 1, klisz: 1, farba: false } },
  tloczenie:    { nazwa: "Tłoczenie / hot stamping", grupa: "uszl", kolor: 1, strona: true, blok: true, param: { a: 9, b: 5, matryc: 1, montaz: 1, strony: 1, ustawien: 1, naSpad: false } },
  foliowanie:   { nazwa: "Foliowanie", grupa: "uszl", kolor: null, strona: true, blok: false, param: { strony: 1 } },
  sztancowanie: { nazwa: "Sztancowanie", grupa: "wyk", kolor: 5, strona: false, blok: true, param: { wykrojnik: 0 } },
  bigowanie:    { nazwa: "Bigowanie", grupa: "wyk", kolor: 6, strona: false, blok: true, param: { big: 1 } },
  laser:        { nazwa: "Cięcie laserem", grupa: "wyk", kolor: 7, strona: false, blok: true, param: {} },
  ploter:       { nazwa: "Nacinanie ploterem", grupa: "wyk", kolor: null, strona: false, blok: true, param: {} },
  ciecie:       { nazwa: "Cięcie na użytki", grupa: "ciecie", kolor: "ciecie", strona: false, blok: false, param: {} },
  barwienie:    { nazwa: "Barwienie krawędzi", grupa: "wyk", kolor: null, strona: false, blok: false, param: { koszt: 1.7 } },
  rozkowanie:   { nazwa: "Rożkowanie", grupa: "wyk", kolor: null, strona: false, blok: false, param: {} },
  oczkowanie:   { nazwa: "Oczkowanie", grupa: "wyk", kolor: null, strona: false, blok: false, param: {} },
  wiercenie:    { nazwa: "Wiercenie", grupa: "wyk", kolor: null, strona: false, blok: false, param: { otworow: 1 } },
  blona:        { nazwa: "Podklejanie błony", grupa: "wyk", kolor: null, strona: false, blok: false, param: {} },
  szycie:       { nazwa: "Szycie drutem", grupa: "wyk", kolor: null, strona: false, blok: false, param: {} },
  nfc:          { nazwa: "Tag NFC", grupa: "wyk", kolor: null, strona: false, blok: false, param: {} },
};
// Kolejność domyślna (ROBOCZA) — tak dokładamy nowy krok i tak zamieniamy stare wyceny; drukarnia może ją zmienić.
// Druk przed kaszerowaniem, uszlachetnienia po nim (ustalone 10.12.2026); barwienie, rożkowanie itd. po cięciu na użytki.
export const KOLEJNOSC = ["edycja", "cyfra", "kaszerowanie", "sito", "letterpress", "tloczenie", "foliowanie", "sztancowanie",
  "bigowanie", "laser", "ploter", "ciecie", "barwienie", "rozkowanie", "oczkowanie", "wiercenie", "blona", "szycie", "nfc"];

export const kolorTechnologii = (typ) => {
  const k = TYPY[typ]?.kolor;
  return typeof k === "number" ? KOLORY_TECHNOLOGII.paleta[k] : k === "ciecie" ? KOLORY_TECHNOLOGII.ciecie : KOLORY_TECHNOLOGII.inne;
};
export const nazwaKroku = (k) => TYPY[k.typ]?.nazwa || k.typ;
// spad (Radek 17.12.2026): każda formatka technologii ma własny spad naokoło (domyślnie 3 mm) — między formatkami 2 × spad
export const BLOK_DOMYSLNY = { on: false, nx: 2, ny: 1, orient: "poziom", rozcinka: 6, wewn: null, spad: 3 };
const kopia = (o) => JSON.parse(JSON.stringify(o));
let licznikId = 0;
const nowyId = (typ) => `${typ}-${Date.now().toString(36)}${(licznikId++).toString(36)}`;

// `zakladka` (A / B) — na której zakładce strony krok został dodany (model „zakładka = strona w druku”, 17.12.2026);
// `kolory` — druk cyfrowy na stronie: liczba kolorów 1–4 (zamiast kolorystyki „a+b”, którą składa sciezkaLiczona).
export function nowyKrok(typ, { strona = null, wariant = null, param = {}, zakladka, kolory } = {}) {
  const t = TYPY[typ];
  const k = { id: nowyId(typ), typ, strona: t?.strona ? strona : null, wariant, blok: { ...BLOK_DOMYSLNY }, ...kopia(t?.param || {}), ...param };
  if (zakladka) k.zakladka = zakladka;
  if (typ === "cyfra" && Number.isFinite(kolory)) { k.kolory = kolory; delete k.kolor; }
  return k;
}

// Ścieżka wyceny: z.sciezka albo — dla starych wycen — zamiana z.technologie w kolejności domyślnej
export function sciezkaZ(z) {
  if (Array.isArray(z.sciezka)) return z.sciezka;
  const T = z.technologie || {};
  const kasz = !!T.kaszerowanie?.on;
  const out = [];
  for (const typ of KOLEJNOSC) {
    const t = T[typ];
    const on = typ === "ciecie" ? t?.on !== false : !!t?.on;
    if (!on) continue;
    const { on: _, ...param } = t || {};
    const strona = kasz && TYPY[typ].strona ? param.strona || "A" : null;
    delete param.strona;
    out.push({ id: typ, typ, strona, wariant: null, blok: { ...BLOK_DOMYSLNY }, ...kopia(TYPY[typ].param), ...param });
  }
  return out;
}

// Ścieżka do liczenia (Radek 17.12.2026: „zakładka = strona w druku”). W formularzu druk cyfrowy jest na stronie
// (awers / rewers) i ma tylko liczbę kolorów 1–4 (`kolory`). Silnik i tekst znają kolorystykę „a+b”, więc tu ją składamy:
//  • bez kaszerowania awers a i rewers b to jeden przelot dwustronny „a+b” (np. 4+4, 4+1, 4+0);
//  • z kaszerowaniem każdy papier drukujemy osobno, jednostronnie: „a+0” na papierze 1 i „b+0” na papierze 2
//    (ta sama liczba kolorów → jeden krok „obie strony”, jak dotąd).
// Kroki ze starych wycen (pole `kolor` zamiast `kolory`) przechodzą bez zmian.
export function sciezkaLiczona(z) {
  let S = sciezkaZ(z);
  const kasz = S.some((k) => k.typ === "kaszerowanie") || (!Array.isArray(z.sciezka) && !!z.technologie?.kaszerowanie?.on);
  // Foliowanie bez kaszerowania: awers + rewers z zakładek = jedno foliowanie dwustronne (jedno ustawienie maszyny)
  if (!kasz) {
    const fol = S.filter((k) => k.typ === "foliowanie" && k.zakladka && !k.wariant);
    if (fol.some((k) => k.strona === "A") && fol.some((k) => k.strona === "B")) {
      const pierwszy = fol[0];
      S = S.filter((k) => !fol.includes(k) || k === pierwszy).map((k) => (k === pierwszy ? { ...k, strona: null, strony: 2 } : k));
    }
  }
  if (!S.some((k) => k.typ === "cyfra" && Number.isFinite(k.kolory))) return S;
  const out = [], zrobione = new Set();
  for (const k of S) {
    if (k.typ !== "cyfra" || !Number.isFinite(k.kolory)) { out.push(k); continue; }
    const klucz = k.wariant || "";
    if (zrobione.has(klucz)) continue;
    zrobione.add(klucz);
    const grupa = S.filter((q) => q.typ === "cyfra" && Number.isFinite(q.kolory) && (q.wariant || "") === klucz);
    const ile = (st) => Math.max(0, ...grupa.filter((q) => (st === "B" ? q.strona === "B" : q.strona !== "B")).map((q) => q.kolory));
    const a = ile("A"), b = ile("B");
    const { kolory: _, ...baza } = k;
    if (!kasz) { out.push({ ...baza, strona: null, kolor: a ? `${a}+${b}` : `${b}+0` }); continue; }
    if (a && b && a === b) { out.push({ ...baza, strona: "AB", kolor: `${a}+0` }); continue; }
    if (a) out.push({ ...baza, strona: "A", kolor: `${a}+0` });
    if (b) { const kb = grupa.find((q) => q.strona === "B"); out.push({ ...baza, id: kb?.id || `${k.id}-b`, strona: "B", kolor: `${b}+0` }); }
  }
  return out;
}

// Liczba użytków w bloku kroku (iloczyn siatek jego bloku i bloków zagnieżdżonych głębiej)
export function uzytkowWBloku(z, krokId) {
  const B = bloki(z);
  return B.poziomy.find((p) => p.krok.id === krokId)?.n || 1;
}

// Mapa technologii (typ → parametry z on: true/false) dla części silnika, która pyta „czy jest sito”, „jaki montaż”.
// Bierze pierwszy krok danego typu ze wspólnej ścieżki; ten sam typ na awersie i rewersie = strona „AB”.
// Kroki wariantów „innych” nie wchodzą do mapy — wycena liczy je osobno, od ilości wariantu.
export function mapaTech(z) {
  if (!Array.isArray(z.sciezka)) return z.technologie || {};
  const S = sciezkaLiczona(z).filter((k) => !k.wariant);
  const T = {};
  for (const typ of Object.keys(TYPY)) {
    const kroki = S.filter((k) => k.typ === typ);
    if (!kroki.length) { T[typ] = { on: false, ...kopia(TYPY[typ].param) }; continue; }
    const { id, typ: _t, wariant, blok, ...param } = kroki[0];
    const strony = new Set(kroki.map((k) => k.strona).filter(Boolean));
    const strona = strony.has("AB") || (strony.has("A") && strony.has("B")) ? "AB" : [...strony][0] || param.strona || null;
    T[typ] = { ...kopia(TYPY[typ].param), ...param, on: true, strona };
    if (blok?.on && TYPY[typ].blok) T[typ].montaz = uzytkowWBloku(z, id);
  }
  return T;
}

// ===== Impozycja zagnieżdżona =====
// Z kroków z własną formatką (w kolejności ścieżki) składamy poziomy od najgłębszego: użytek → blok ostatniej technologii →
// … → blok pierwszej technologii. Najwyższy blok jest dla formatki druku jednostką („użytkiem”) z własną rozcinką.
// orient: poziom = dłuższy bok jednostki poziomo, pion = pionowo. uzRot = czy użytek jest obrócony względem osi bloku
// (potrzebne do włókna). Odstęp między jednostkami w bloku = rozcinka jednostki (dla użytków — spady z rdzenia).
export function bloki(z, rozcinkaUzytkow = Number.isFinite(z.rozcinka) ? z.rozcinka : 3) {
  const S = sciezkaZ(z).filter((k) => !k.wariant && TYPY[k.typ]?.blok && k.blok?.on);
  if (!S.length) return { poziomy: [], top: null, uzytkowNaJednostke: 1 };
  let unit = { w: z.uzytek.w, h: z.uzytek.h, n: 1, gap: rozcinkaUzytkow, uzRot: false, krok: null };
  const poziomy = [];
  for (let i = S.length - 1; i >= 0; i--) {
    const k = S[i], b = k.blok;
    const nx = Math.max(1, Math.round(b.nx || 1)), ny = Math.max(1, Math.round(b.ny || 1));
    const dl = Math.max(unit.w, unit.h), kr = Math.min(unit.w, unit.h);
    const uw = b.orient === "pion" ? kr : dl, uh = b.orient === "pion" ? dl : kr;
    const obrot = Math.abs(unit.w - unit.h) > 0.01 && Math.abs(uw - unit.w) > 0.01;
    // odstęp w środku: ustawiony w formatce technologii albo domyślny (spady użytku / odstęp formatek głębszej technologii)
    const gw = Number.isFinite(b.wewn) ? b.wewn : unit.gap;
    const w = nx * uw + (nx - 1) * gw, h = ny * uh + (ny - 1) * gw;
    // spad formatki naokoło: zapisany wprost (nowe wyceny) albo połowa dawnej rozcinki między formatkami (stare wyceny)
    const spad = Number.isFinite(b.spad) ? b.spad : (Number.isFinite(b.rozcinka) ? b.rozcinka : BLOK_DOMYSLNY.rozcinka) / 2;
    const poz = { krok: k, nx, ny, uw, uh, obrot, w, h, n: unit.n * nx * ny, spad, gap: 2 * spad,
      gapWewn: gw, gapWewnDomyslny: unit.gap, uzRot: unit.uzRot !== obrot, kolor: kolorTechnologii(k.typ), wewn: unit.krok ? unit : null };
    poziomy.unshift(poz);
    unit = poz;
  }
  return { poziomy, top: poziomy[0] || null, uzytkowNaJednostke: unit.n };
}

// ===== Warianty (wspólny rdzeń, różne ilości) =====
// Ilości wariantów powinny się sumować do nakładu. Gdy nie — ostrzegamy; obsługa klika „OK” (potwierdzenie zapisuje
// parę nakład:suma) albo poprawia. Do produkcji idą ilości wariantów.
export function walidujIlosci(z) {
  const L = z.wzoryRozne && Array.isArray(z.wzoryLista) ? z.wzoryLista : [];
  if (!L.length) return { warianty: false, ok: true };
  const suma = L.reduce((a, w) => a + (Math.round(w.naklad) || 0), 0);
  const ok = suma === Math.round(z.naklad);
  return { warianty: true, ok, suma, naklad: z.naklad, roznica: suma - z.naklad, potwierdzone: !ok && z.iloscPotwierdzona === `${z.naklad}:${suma}` };
}

// ===== Edycja ścieżki (czyste funkcje dla formularza, CRM i agenta) =====
const ranga = (typ) => { const i = KOLEJNOSC.indexOf(typ); return i < 0 ? KOLEJNOSC.length : i; };
// Nowy krok trafia w miejsce wynikające z kolejności domyślnej (przed pierwszym krokiem „późniejszego” typu)
export function dodajKrok(S, krok) {
  const i = S.findIndex((k) => ranga(k.typ) > ranga(krok.typ));
  return i < 0 ? [...S, krok] : [...S.slice(0, i), krok, ...S.slice(i)];
}
export const usunKrok = (S, id) => S.filter((k) => k.id !== id);
export const zmienKrok = (S, id, fn) => S.map((k) => (k.id === id ? fn(kopia(k)) : k));
// Przesunięcie o jedno miejsce w górę / w dół wśród kroków widocznych w danej zakładce (filtr), w całej ścieżce
export function przesunKrok(S, id, kierunek, filtr = () => true) {
  const widoczne = S.filter(filtr);
  const i = widoczne.findIndex((k) => k.id === id), j = i + kierunek;
  if (i < 0 || j < 0 || j >= widoczne.length) return S;
  const a = S.indexOf(widoczne[i]), b = S.indexOf(widoczne[j]);
  const n = S.slice();
  [n[a], n[b]] = [n[b], n[a]];
  return n;
}
// Przeniesienie kroku na wskazane miejsce w całej ścieżce (przeciąganie w podglądzie ścieżki)
export function przeniesKrok(S, id, gdzie) {
  const k = S.find((x) => x.id === id);
  if (!k) return S;
  const bez = S.filter((x) => x.id !== id);
  const i = Math.max(0, Math.min(bez.length, gdzie));
  return [...bez.slice(0, i), k, ...bez.slice(i)];
}
// Przeciąganie na liście: krok `id` ląduje przed albo po kroku `celId` (lista w zakładce może być przefiltrowana —
// pozycję liczymy w całej ścieżce, względem kroku, na który go upuszczono)
export function przeniesWzgledem(S, id, celId, po = false) {
  if (id === celId) return S;
  const k = S.find((x) => x.id === id);
  if (!k) return S;
  const bez = S.filter((x) => x.id !== id);
  const i = bez.findIndex((x) => x.id === celId);
  if (i < 0) return S;
  const j = po ? i + 1 : i;
  return [...bez.slice(0, j), k, ...bez.slice(j)];
}
// Kaszerowanie z rdzenia: włączenie dokłada krok kaszerowania (i rozdziela kroki ze stroną na awers), wyłączenie usuwa.
export function ustawKaszerowanie(S, on) {
  const jest = S.some((k) => k.typ === "kaszerowanie");
  if (on && !jest) return dodajKrok(S.map((k) => (TYPY[k.typ]?.strona && !k.strona ? { ...k, strona: "A" } : k)), nowyKrok("kaszerowanie"));
  // Kroki z zakładek (awers / rewers) zostają na swoich stronach — rewers dalej się drukuje, tylko bez sklejania.
  if (!on && jest) return S.filter((k) => k.typ !== "kaszerowanie").filter((k) => k.zakladka || k.strona !== "B").map((k) => (k.zakladka ? k : { ...k, strona: null }));
  return S;
}
