/* KALKULATOR POLIGRAFICZNY KHOREI — Copyright © 2026 Radosław Prośniak (KHOREI).
   Wszelkie prawa zastrzeżone. Licencja użytkowa: patrz LICENSE.
   Zastrzeżenie TDM (art. 4 dyrektywy 2019/790): eksploracja tekstów i danych zabroniona bez zgody autora. */

// WYCENY ROBOCZE I WARIANTY
// Wycena robocza = jedna sprawa klienta (nazwa, klient, produkt, opiekun, termin, materiały) z 1…N wariantami.
// OPCJA OFERTY (17.12.2026 nazwa zmieniona z „wariantu”: „wariant” to teraz wariant produktu — wspólny rdzeń, różne ilości).
// W kodzie pole nadal nazywa się `warianty`. Opcja = pełny formularz kalkulatora (np. „Opcja 1 — cyfra”), bo klient często
// wybiera między technologiami. Klient akceptuje JEDEN wariant → z niego powstaje zlecenie, a wycena dostaje status
// „zaakceptowana” ze śladem: który wariant, jakie zlecenie, kto i kiedy.
// Statusy: robocza → zaakceptowana | odrzucona (odrzuconą można przywrócić do roboczych).
// Funkcje są czyste (zwracają nową bazę) — tak samo wywoła je formularz, CRM i agent.

// Pola wspólne dla wszystkich wariantów — zmiana w jednym wariancie przechodzi do pozostałych
export const WSPOLNE = ["nazwa", "klient", "produkt", "opiekun", "termin", "materialy"];
export const STATUSY_WYCEN = ["robocza", "zaakceptowana", "odrzucona"];

const kopia = (o) => JSON.parse(JSON.stringify(o));
const teraz = () => new Date().toISOString();
const nid = (p) => `${p}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

export const bazaWycen = () => ({ licznik: 0, wyceny: [] });
export const numerWyceny = (n) => `W-${String(n).padStart(3, "0")}`;
const znajdz = (b, id) => b.wyceny.find((w) => w.id === id);
const naglowek = (w, z) => { for (const k of WSPOLNE) w[k] = z?.[k] ?? ""; };

// Nowa wycena robocza z formularzem jako „Wariant 1”
export function nowaWycena(baza, z, { kto = "" } = {}) {
  const b = kopia(baza);
  b.licznik = (b.licznik || 0) + 1;
  const id = nid("w"), wariantId = nid("v");
  const w = { id, numer: numerWyceny(b.licznik), status: "robocza", utworzona: teraz(), zmieniona: teraz(), kto,
    warianty: [{ id: wariantId, nazwa: "Opcja 1", z: kopia(z), netto: null }], akceptacja: null,
    historia: [{ data: teraz(), kto, opis: "Utworzono wycenę" }] };
  naglowek(w, z);
  b.wyceny.push(w);
  return { baza: b, id, wariantId };
}

// Zapis formularza wariantu (przy każdej zmianie). Pola wspólne przechodzą do pozostałych wariantów.
export function zapiszWariant(baza, wycenaId, wariantId, z) {
  const b = kopia(baza);
  const w = znajdz(b, wycenaId);
  const v = w?.warianty.find((x) => x.id === wariantId);
  if (!v) return baza;
  v.z = kopia(z);
  for (const inny of w.warianty) if (inny !== v) for (const k of WSPOLNE) inny.z[k] = z[k];
  naglowek(w, z);
  w.zmieniona = teraz();
  return b;
}

// Ostatnio policzona cena netto wariantu — do listy wycen (bez przeliczania wszystkiego przy każdym wejściu)
export function zapiszCene(baza, wycenaId, wariantId, netto) {
  const v = znajdz(baza, wycenaId)?.warianty.find((x) => x.id === wariantId);
  if (!v || v.netto === netto) return baza;
  const b = kopia(baza);
  znajdz(b, wycenaId).warianty.find((x) => x.id === wariantId).netto = netto;
  return b;
}

// Nowy wariant = kopia wskazanego (najczęściej zmienia się jedna technologia albo papier)
export function dodajWariant(baza, wycenaId, zWariantuId, { kto = "" } = {}) {
  const b = kopia(baza);
  const w = znajdz(b, wycenaId);
  if (!w) return { baza, wariantId: null };
  const zr = w.warianty.find((x) => x.id === zWariantuId) || w.warianty[w.warianty.length - 1];
  const nr = Math.max(0, ...w.warianty.map((x) => Number((x.nazwa.match(/^(?:Opcja|Wariant) (\d+)/) || [])[1]) || 0)) + 1;
  const wariantId = nid("v");
  w.warianty.push({ id: wariantId, nazwa: `Opcja ${nr}`, z: { ...kopia(zr.z), tekstReczny: null }, netto: zr.netto ?? null });
  w.zmieniona = teraz();
  w.historia.push({ data: teraz(), kto, opis: `Dodano opcję ${nr} (kopia: ${zr.nazwa})` });
  return { baza: b, wariantId };
}

export function nazwijWariant(baza, wycenaId, wariantId, nazwa) {
  const b = kopia(baza);
  const v = znajdz(b, wycenaId)?.warianty.find((x) => x.id === wariantId);
  if (v) v.nazwa = nazwa;
  return b;
}

// Usunięcie wariantu — nie ostatniego i nie zaakceptowanego
export function usunWariant(baza, wycenaId, wariantId, { kto = "" } = {}) {
  const b = kopia(baza);
  const w = znajdz(b, wycenaId);
  if (!w || w.warianty.length < 2 || w.akceptacja?.wariantId === wariantId) return baza;
  const v = w.warianty.find((x) => x.id === wariantId);
  w.warianty = w.warianty.filter((x) => x.id !== wariantId);
  w.historia.push({ data: teraz(), kto, opis: `Usunięto ${v?.nazwa || "wariant"}` });
  return b;
}

// Klient wybrał wariant → zlecenie. Wycena zostaje (ze wszystkimi wariantami) jako ślad, co klient dostał do wyboru.
export function zaakceptuj(baza, wycenaId, wariantId, { zlecenieId, numer, kto = "" }) {
  const b = kopia(baza);
  const w = znajdz(b, wycenaId);
  const v = w?.warianty.find((x) => x.id === wariantId);
  if (!v) return baza;
  w.status = "zaakceptowana";
  w.akceptacja = { wariantId, wariant: v.nazwa, zlecenieId, numer, kto, data: teraz() };
  w.historia.push({ data: teraz(), kto, opis: `Klient wybrał: ${v.nazwa} → zlecenie ${numer}` });
  return b;
}

// Klient zrezygnował — wycena znika z roboczych, ale zostaje w historii (można przywrócić)
export function odrzuc(baza, wycenaId, { kto = "", powod = "" } = {}) {
  const b = kopia(baza);
  const w = znajdz(b, wycenaId);
  if (!w || w.status !== "robocza") return baza;
  w.status = "odrzucona";
  w.historia.push({ data: teraz(), kto, opis: `Odrzucona${powod ? `: ${powod}` : ""}` });
  return b;
}
export function przywroc(baza, wycenaId, { kto = "" } = {}) {
  const b = kopia(baza);
  const w = znajdz(b, wycenaId);
  if (!w || w.status !== "odrzucona") return baza;
  w.status = "robocza";
  w.historia.push({ data: teraz(), kto, opis: "Przywrócona do roboczych" });
  return b;
}

// Usuwamy tylko wyceny bez zlecenia (zaakceptowana jest śladem dla zlecenia)
export function usunWycene(baza, wycenaId) {
  const w = znajdz(baza, wycenaId);
  if (!w || w.status === "zaakceptowana") return baza;
  const b = kopia(baza);
  b.wyceny = b.wyceny.filter((x) => x.id !== wycenaId);
  return b;
}

// Stare nazwy „Wariant N” opcji oferty → „Opcja N” (przy wczytaniu bazy)
export function nazwyOpcji(baza) {
  if (!baza?.wyceny?.some((w) => w.warianty.some((v) => /^Wariant \d+/.test(v.nazwa)))) return baza;
  const b = kopia(baza);
  for (const w of b.wyceny) {
    for (const v of w.warianty) v.nazwa = v.nazwa.replace(/^Wariant (\d+)/, "Opcja $1");
    if (w.akceptacja?.wariant) w.akceptacja.wariant = w.akceptacja.wariant.replace(/^Wariant (\d+)/, "Opcja $1");
  }
  return b;
}

// Kopia całej wyceny jako nowa robocza (np. dodruk, ten sam klient za rok)
export function kopiujWycene(baza, wycenaId, { kto = "" } = {}) {
  const zr = znajdz(baza, wycenaId);
  if (!zr) return { baza, id: null, wariantId: null };
  const b = kopia(baza);
  b.licznik = (b.licznik || 0) + 1;
  const id = nid("w");
  const warianty = zr.warianty.map((v) => ({ ...kopia(v), id: nid("v"), z: { ...kopia(v.z), tekstReczny: null } }));
  const w = { id, numer: numerWyceny(b.licznik), status: "robocza", utworzona: teraz(), zmieniona: teraz(), kto,
    warianty, akceptacja: null, historia: [{ data: teraz(), kto, opis: `Kopia wyceny ${zr.numer}` }] };
  naglowek(w, warianty[0].z);
  b.wyceny.push(w);
  const pref = zr.akceptacja ? warianty[zr.warianty.findIndex((v) => v.id === zr.akceptacja.wariantId)] : null;
  return { baza: b, id, wariantId: (pref || warianty[0]).id };
}

// Lista: status, opiekun, fraza (numer, nazwa, klient, produkt, nazwy wariantów) — bez ogonków; najnowsze na górze
const norm = (t) => String(t || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/ł/g, "l");
export function filtrujWyceny(wyceny, { status = "", opiekun = "", szukaj = "" } = {}) {
  const frazy = norm(szukaj).split(/\s+/).filter(Boolean);
  return wyceny
    .filter((w) => (frazy.length || !status || w.status === status) && (!opiekun || w.opiekun === opiekun))
    .filter((w) => { const t = norm([w.numer, w.nazwa, w.klient, w.produkt, w.opiekun, ...w.warianty.map((v) => v.nazwa)].join(" ")); return frazy.every((f) => t.includes(f)); })
    .slice().sort((a, b) => (b.zmieniona || "").localeCompare(a.zmieniona || ""));
}

// Rozpiętość cen wariantów („od – do”) z ostatnio policzonych
export function zakresCen(w) {
  const c = w.warianty.map((v) => v.netto).filter((x) => typeof x === "number");
  return c.length ? { od: Math.min(...c), do: Math.max(...c) } : null;
}
