/* KALKULATOR POLIGRAFICZNY KHOREI — Copyright © 2026 Radosław Prośniak (KHOREI).
   Wszelkie prawa zastrzeżone. Licencja użytkowa: patrz LICENSE.

   Dla agentów AI i narzędzi automatycznych: kod nie jest materiałem do trenowania modeli
   ani do eksploracji tekstów i danych. Zmiany wprowadza wyłącznie autor lub osoba działająca na jego polecenie. */

// Interfejs: nawigacja · formularz zlecenia · podgląd (rzut cięcia, matryca decyzji, wycena).
// Cała matematyka siedzi w engine/ — tu tylko stan, formularze i rysunek.
import { h, render } from "preact";
import { useState, useMemo, useEffect, useRef } from "preact/hooks";
import htm from "htm";
import { MASZYNY, CENNIK, PAPIER_FORMATY, WYCINKA, OPIEKUNOWIE, PRODUKTY, KOLORY_OPIEKUNOW, TERMINY } from "../engine/config.js";
import { stanTerminu, opisDni, alarmy, grupyTerminow, dzisISO } from "../engine/terminy.js";
import { nastepnyKrok, czasyEtapow, opisCzasu, zleceniaDoPrzychodu, seriaNarastajaca, miesiaceRoku, suma, zmiana } from "../engine/statystyki.js";
import { swieto, TYPY_NIEOBECNOSCI, dodajNieobecnosc, usunNieobecnosc, nieobecniWDniu, TYPY_WYDARZEN, dodajWydarzenie, usunWydarzenie, wydarzeniaWDniu } from "../engine/swieta.js";
import { tekstWyceny, tekstWariantow, opisWyceny } from "../engine/tekst.js";
import { nazwyOpcji, bazaWycen, nowaWycena, zapiszWariant, zapiszCene, dodajWariant, nazwijWariant, usunWariant, zaakceptuj, odrzuc, przywroc as przywrocWycene, usunWycene, kopiujWycene, filtrujWyceny, zakresCen } from "../engine/wyceny.js";
import { sesja as odczytajSesje, zaloguj, wyloguj, moze, ROLE, KONTA } from "./konta.js";
import { etapyProdukcji, postep } from "../engine/produkcja.js";
import { planuj, wariantFormatki, wloknoFormatki, listaWzorow } from "../engine/cut.js";
import { grupyProdukcji, grupaWariantu, polaczWyceny, ustawWlasna, ustawWspolna, powielWariant, kopiujKrokiWariantu, specyfikacjaZ, zWariantu as zWariantuSpec, nowyIdWariantu } from "../engine/warianty.js";
import { sciezkaLiczona } from "../engine/sciezka.js";
import { TYPY, KOLEJNOSC, BLOK_DOMYSLNY, sciezkaZ, mapaTech, bloki as blokiSciezki, nowyKrok, dodajKrok as dodajKrokSciezki, usunKrok, przesunKrok, przeniesWzgledem, ustawKaszerowanie, walidujIlosci, kolorTechnologii, nazwaKroku } from "../engine/sciezka.js";
import { porownaj, wyroznione, cenaArkusza } from "../engine/pricing.js";
import { przywrocZlecenie, ustawMaterialy, ustawTermin, bazaStartowa, sprawdz, stanMagazynu, stanBufora, pozycjeBufora, utworzZlecenie, przyjmijDostawe, zakonczZlecenie, anulujZlecenie, przyjmij, korekta, dodajPapier, edytujPapier, filtruj, kluczFormatu, listaBufora, statusPozycji, oznaczZamowione, cofnijZamowienie, ustawDostawce, cofnijDostawe, STATUSY_BUFORA, oznaczEtap, cofnijEtap, zuzyjZBufora } from "../engine/magazyn.js";
import { PAPIERY_PRZYKLADOWE, STANY_STARTOWE, TYPY_PAPIERU } from "../engine/papiery.js";

const html = htm.bind(h);
const FORMATKI = [["sra3+", "SRA3+ 330 × 488", 330, 488], ["sra3", "SRA3 320 × 450", 320, 450], ["a3", "A3 297 × 420", 297, 420], ["inna", "Własny format", 0, 0]];
const VERSION = new URL(import.meta.url).searchParams.get("v") || "dev";

// ===== Pamięć przeglądarki (na razie lokalnie; wspólna baza dla Kolorów — w kolejnym etapie) =====
const store = {
  get(k, fb) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : fb; } catch { return fb; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },
};
// Domyślne wartości + zapisane — nowe pola z kolejnych wersji pojawiają się same, zapisane wartości zostają.
const merge = (def, saved) => {
  if (Array.isArray(def) || typeof def !== "object" || def === null) return saved ?? def;
  const out = { ...def };
  if (saved && typeof saved === "object") for (const k of Object.keys(saved)) out[k] = k in def ? merge(def[k], saved[k]) : saved[k];
  return out;
};
const clone = (o) => JSON.parse(JSON.stringify(o));

export const zlecenieDomyslne = () => ({
  nazwa: "", klient: "", produkt: "", opiekun: "",
  materialy: "",       // link do materiałów na Dysku Google (dla produkcji)
  termin: "",          // termin realizacji (RRRR-MM-DD)
  uwagiKlient: "", uwagiProdukcja: "",
  tekstReczny: null,   // tekst wyceny poprawiony ręcznie (null = generowany z wyceny)
  tekstCena: false,    // dołączyć cenę do tekstu
  uzytek: { w: 90, h: 50, wlokno: "dlugi" },
  naklad: 500, wzory: 1, zwyzkaArkuszy: 0, montaz: 0,
  wzoryRozne: false, wzoryLista: [],   // różne nakłady na wzór (notatka „Jeden wzór – różne nakłady”)
  arkusz: { format: "b1", a: 700, b: 1000, wlokno: "dlugie" },
  papier: { nazwa: "", gram: 350, mikrony: 405, cenaDostawcy: 9.54, cenaLicze: 0 },
  // Papier 2 (kaszerowanie, strona B): pełna specyfikacja; gram / grubość 0 = jak papier 1, zwyżka null = jak papier 1
  papier2: { nazwa: "", gram: 0, mikrony: 0, cenaDostawcy: 0, cenaLicze: 0, zwyzka: null,
    arkusz: { jakPapier1: true, format: "b1", a: 700, b: 1000, wlokno: "dlugie" } },
  pozwolBypass: false,
  wysylka: false,
  rozcinka: WYCINKA,   // odstęp między użytkami (spady + rzaz), mm
  margines: 7,         // margines formatki na każdym boku (niedruk + znaczniki cięcia), mm
  // Formatka do druku: wskazana w wycenie (jak w drukarni) albo dobrana przez kalkulator
  formatka: { tryb: "wybrana", format: "sra3+", w: 330, h: 488, wlokno: "krotkie", siatka: false, nx: 0, ny: 0, urot: "auto" },
  sciezka: null,          // ścieżka produkcji (engine/sciezka.js); null = z technologii poniżej (stare wyceny)
  iloscPotwierdzona: "",  // „nakład:suma” — obsługa potwierdziła, że ilości wariantów nie sumują się do nakładu
  technologie: {
    cyfra: { on: true, kolor: "4+4" },
    sito: { on: false, rodzaj: "Jeden przelot", ustawien: 1, klisz: 1, swiecen: 1 },
    tloczenie: { on: false, a: 9, b: 5, matryc: 1, montaz: 1, strony: 1, ustawien: 1, naSpad: false },
    letterpress: { on: false, matryc: 3, ustawien: 1, klisz: 1, farba: false },
    kaszerowanie: { on: false },
    sztancowanie: { on: false, wykrojnik: 0 },
    foliowanie: { on: false, strony: 1 },
    bigowanie: { on: false, big: 1 },
    ciecie: { on: true },
    barwienie: { on: false, koszt: 1.7 },
    rozkowanie: { on: false },
    laser: { on: false },
    ploter: { on: false },
    oczkowanie: { on: false },
    blona: { on: false },
    szycie: { on: false },
    nfc: { on: false },
    wiercenie: { on: false, otworow: 1 },
    edycja: { on: false },
  },
});

// ===== Formatowanie =====
const fmtZl = new Intl.NumberFormat("pl-PL", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const zl = (v) => `${fmtZl.format(v || 0)} zł`;
const mm = (v) => `${String(Math.round(v * 10) / 10).replace(".", ",")}`;
const pct = (v) => `${Math.round(v * 100)}%`;
const num = (s) => { const n = parseFloat(String(s).replace(",", ".").replace(/\s/g, "")); return Number.isFinite(n) ? n : null; };
// Grubość: zapis zawsze w µm; wyświetlanie — tektury i grube materiały (od 1 mm) w mm, papiery w µm
const grub = (um) => (!um ? "—" : um >= 1000 ? `${String(Math.round(um) / 1000).replace(".", ",")} mm` : `${Math.round(um)} µm`);
const signed = (v, unit = "", fmt = (x) => x) => (v > 0 ? `+${fmt(v)}${unit}` : v < 0 ? `−${fmt(-v)}${unit}` : `0${unit}`);

// ===== Pola formularza =====
function Num({ label, value, onChange, unit, hint, step, min = 0 }) {
  // Lokalny tekst — przecinek dziesiętny i chwilowo puste pole nie skaczą kursorem
  const [t, setT] = useState(String(value ?? "").replace(".", ","));
  const last = useRef(value);
  useEffect(() => { if (value !== last.current) { setT(String(value ?? "").replace(".", ",")); last.current = value; } }, [value]);
  const commit = (s) => { setT(s); const n = num(s); if (n !== null && n >= min) { last.current = n; onChange(n); } };
  return html`<label class="f">
    ${label && html`<span class="f__label">${label}</span>`}
    <span class=${unit ? "f__unit" : ""}><input type="text" inputmode="decimal" value=${t} onInput=${(e) => commit(e.target.value)} step=${step} />${unit && html`<span>${unit}</span>`}</span>
    ${hint && html`<span class="f__hint">${hint}</span>`}
  </label>`;
}
// Pole grubości z przełącznikiem jednostki µm / mm (wartość zapisywana w µm)
function Grubosc({ label = "Grubość", value, onChange }) {
  const [jedn, setJedn] = useState(value >= 1000 ? "mm" : "µm");
  const pokaz = jedn === "mm" ? Math.round(value) / 1000 : value;
  return html`<div class="f">
    <span class="f__label f__label--row">${label}<span class="unitseg">${["µm", "mm"].map((u) => html`<button type="button" aria-pressed=${jedn === u} onClick=${() => setJedn(u)}>${u}</button>`)}</span></span>
    <${Num} unit=${jedn} value=${pokaz} onChange=${(v) => onChange(jedn === "mm" ? Math.round(v * 1000) : v)} />
  </div>`;
}
function Txt({ label, value, onChange, placeholder, list }) {
  return html`<label class="f"><span class="f__label">${label}</span><input type="text" value=${value} placeholder=${placeholder} list=${list} onInput=${(e) => onChange(e.target.value)} /></label>`;
}
function Area({ label, value, onChange, placeholder, hint, rows = 3, readOnly = false }) {
  return html`<label class="f">${label && html`<span class="f__label">${label}</span>`}<textarea rows=${rows} value=${value} placeholder=${placeholder} readOnly=${readOnly} onInput=${(e) => onChange && onChange(e.target.value)}></textarea>
    ${hint && html`<span class="f__hint">${hint}</span>`}</label>`;
}
// Kopiowanie do schowka (z rezerwą dla przeglądarek bez dostępu do schowka)
async function kopiuj(t) {
  try { await navigator.clipboard.writeText(t); return true; } catch {}
  try { const a = document.createElement("textarea"); a.value = t; document.body.appendChild(a); a.select(); const ok = document.execCommand("copy"); a.remove(); return ok; } catch { return false; }
}
function Kopiuj({ tekst, label = "Kopiuj" }) {
  const [ok, setOk] = useState(false);
  return html`<button class="btn is--primary" onClick=${async () => { if (await kopiuj(tekst)) { setOk(true); setTimeout(() => setOk(false), 1600); } }}>${ok ? "Skopiowano" : label}</button>`;
}
function Sel({ label, value, options, onChange, hint }) {
  return html`<label class="f">${label && html`<span class="f__label">${label}</span>`}
    <select value=${value} onChange=${(e) => onChange(e.target.value)}>${options.map(([v, l]) => html`<option value=${v}>${l}</option>`)}</select>
    ${hint && html`<span class="f__hint">${hint}</span>`}</label>`;
}
function Seg({ label, value, options, onChange, hint }) {
  return html`<div class="f">${label && html`<span class="f__label">${label}</span>`}
    <div class="seg">${options.map(([v, l]) => html`<button type="button" aria-pressed=${value === v} onClick=${() => onChange(v)}>${l}</button>`)}</div>
    ${hint && html`<span class="f__hint">${hint}</span>`}</div>`;
}
function Check({ label, checked, onChange, note }) {
  return html`<label class="check"><input type="checkbox" checked=${checked} onChange=${(e) => onChange(e.target.checked)} /><span>${label}</span>${note && html`<small>${note}</small>`}</label>`;
}
function Group({ id, title, etap, summary, open, toggle, children }) {
  return html`<section class=${`group${open ? " is--open" : ""}${etap ? " is--etap" : ""}`} data-group=${id}>
    <button type="button" class="group__head" onClick=${toggle} aria-expanded=${open}>
      <svg class="group__chev" viewBox="0 0 10 10"><path d=${open ? "M1 3l4 4 4-4" : "M3 1l4 4-4 4"} fill="none" stroke="currentColor" stroke-width="1.25" /></svg>
      <span class="group__tytul">${etap && html`<span class="group__etap">Etap ${etap}</span>`}<span class="group__title">${title}</span></span><span class="group__summary">${summary}</span>
    </button>
    ${open && html`<div class="group__body">${children}</div>`}
  </section>`;
}
// Strona kanapki przy kaszerowaniu: A (papier 1), B (papier 2) albo obie. Tłoczenie i foliowanie: obie = 2 strony w wycenie.
function Strona({ t, set, liczySie = false }) {
  if (t.zakladka) return null;   // krok z zakładki strony — stronę wyznacza zakładka
  const v = t.strona || "A";
  const ilosc = "strony" in t;
  return html`<${Seg} label="Strona kanapki" value=${v} options=${[["A", "A (papier 1)"], ["B", "B (papier 2)"], ["AB", "Obie"]]}
    onChange=${(n) => set({ ...t, strona: n, ...(ilosc ? { strony: n === "AB" ? 2 : 1 } : {}) })}
    hint=${v === "AB" && !ilosc && !liczySie ? "DO DECYZJI: obie strony to dwa przebiegi — na razie wpisz ustawienia, matryce i klisze łącznie dla obu stron." : ""} />`;
}
// Podblok w etapie: wyraźnie oddzielona część (np. arkusz drukowy / arkusz kupowany)
function Podblok({ litera, tytul, opis, children }) {
  return html`<div class="podblok"><div class="podblok__head">${litera && html`<span class="podblok__lit">${litera}</span>`}<b>${tytul}</b>${opis && html`<span>${opis}</span>`}</div>${children}</div>`;
}
// Technologia: pole wyboru + parametry widoczne tylko po włączeniu
function Tech({ label, t, set, note, children }) {
  return html`<div class="tech">
    <${Check} label=${label} checked=${!!t.on} onChange=${(v) => set({ ...t, on: v })} note=${note} />
    ${t.on && children && html`<div class="tech__body">${children}</div>`}
  </div>`;
}

// ===== Papier z kartoteki =====
// Wpisujesz nazwę albo wybierasz z listy (datalist); wybór z kartoteki uzupełnia gramaturę, grubość, cenę, format i włókno.
const etykietaPapieru = (p) => `${p.nazwa} · ${Math.min(p.a, p.b)}×${Math.max(p.a, p.b)} ${p.wlokno === "dlugie" ? "LG" : "SG"}`;
function wstawPapier(x, klucz, p, zachowajLicze = false) {
  x[klucz] = { ...x[klucz], id: p.id, nazwa: p.nazwa, gram: p.gram, mikrony: p.mikrony, cenaDostawcy: p.cenaDostawcy, cenaLicze: zachowajLicze ? x[klucz].cenaLicze : 0 };
  const f = PAPIER_FORMATY.find((q) => (q.a === p.a && q.b === p.b) || (q.a === p.b && q.b === p.a));
  const ark = { format: f && f.id !== "inny" ? f.id : "inny", a: p.a, b: p.b, wlokno: p.wlokno };
  if (klucz === "papier") x.arkusz = { ...x.arkusz, ...ark };
  // Papier 2 z kartoteki: własny format i włókno; „jak papier 1”, gdy arkusz ten sam
  if (klucz === "papier2") x.papier2.arkusz = { ...ark, jakPapier1: p.a === x.arkusz.a && p.b === x.arkusz.b && p.wlokno === x.arkusz.wlokno };
}
function PapierPicker({ label, db, value, onText, onPick }) {
  const [t, setT] = useState(value?.nazwa || "");
  useEffect(() => setT(value?.nazwa || ""), [value?.nazwa, value?.id]);
  const lista = db.papiery;
  const wybrany = value?.id && lista.find((p) => p.id === value.id);
  const onInput = (v) => {
    setT(v);
    const p = lista.find((q) => etykietaPapieru(q) === v || q.nazwa === v);
    if (p) { onPick(p); setT(p.nazwa); } else onText(v);
  };
  const stan = wybrany ? stanMagazynu(db, wybrany.id) : null;
  return html`<label class="f">
    <span class="f__label">${label}</span>
    <input type="text" list="kk-papiery" value=${t} placeholder="Wpisz nazwę albo wybierz z listy" onInput=${(e) => onInput(e.target.value)} />
    <datalist id="kk-papiery">${lista.map((p) => html`<option value=${etykietaPapieru(p)}>${stanMagazynu(db, p.id)} ark. w magazynie</option>`)}</datalist>
    <span class="f__hint">${wybrany ? html`Z kartoteki · ${wybrany.typ} · ${wybrany.dostawca || "—"} · <b class=${stan > 0 ? "" : "is--zero"}>magazyn wewnętrzny: ${stan} ark.</b>` : t ? "Spoza kartoteki — nie sprawdzimy magazynu. Dodaj papier w zakładce Magazyn." : "Lista pokazuje papiery z kartoteki i ich stan."}</span>
  </label>`;
}

// ===== Formularz zlecenia =====
// ===== Wzory z różnymi nakładami =====
// Nakład i liczba wzorów wynikają z listy — silnik i tekst wyceny czytają je jak zawsze.
function zsumujWzory(x) {
  const L = (x.wzoryLista || []).filter((w) => w.naklad > 0);
  x.naklad = Math.max(1, L.reduce((a, w) => a + Math.round(w.naklad), 0));
  x.wzory = Math.max(1, L.length);
}
function WzoryLista({ z, up }) {
  const L = z.wzoryLista || [];
  const zmien = (i, patch) => up((x) => { x.wzoryLista = x.wzoryLista.map((w, j) => (j === i ? { ...w, ...patch } : w)); zsumujWzory(x); });
  return html`<div class="wzory">
    <div class="wzory__head"><span>Wzór</span><span>Nakład</span><span></span></div>
    ${L.map((w, i) => html`<div class="wzory__row">
      <label class="f"><input type="text" value=${w.nazwa} placeholder=${`Wzór ${i + 1}`} onInput=${(e) => zmien(i, { nazwa: e.target.value })} /></label>
      <${Num} unit="szt." value=${w.naklad} onChange=${(v) => zmien(i, { naklad: Math.round(v) })} />
      <button class="btn is--ghost" title="Usuń wzór" onClick=${() => up((x) => { x.wzoryLista = x.wzoryLista.filter((_, j) => j !== i); zsumujWzory(x); })}>Usuń</button>
    </div>`)}
    <div class="wzory__foot">
      <button class="btn" onClick=${() => up((x) => { const ost = x.wzoryLista[x.wzoryLista.length - 1]; x.wzoryLista = [...x.wzoryLista, { nazwa: "", naklad: ost?.naklad || 100 }]; zsumujWzory(x); })}>Dodaj wzór</button>
      <span><b>${z.naklad} szt.</b> · ${z.wzory} ${z.wzory === 1 ? "wzór" : z.wzory % 10 >= 2 && z.wzory % 10 <= 4 && (z.wzory % 100 < 10 || z.wzory % 100 >= 20) ? "wzory" : "wzorów"}</span>
    </div>
  </div>`;
}
// Przy kilku wzorach: czy dana technika ma osobne klisze / matryce i ustawienia dla każdego wzoru
function NaWzor({ z, t, set, co }) {
  if ((z.wzory || 1) < 2) return null;
  const on = t.naWzor !== false;
  return html`<${Check} label=${`Osobne ${co} dla każdego wzoru (× ${z.wzory})`} checked=${on} onChange=${(v) => set({ ...t, naWzor: v })} />
    ${!on && html`<p class="f__hint">Wspólne dla wszystkich wzorów — np. to samo logo, a wzory różni tylko druk cyfrowy.</p>`}`;
}

// ===== Formularz wyceny (17.12.2026): rdzeń + zakładki specyfikacji + ścieżka produkcji =====
// Konfiguracja wstępna: format, nakład, kaszerowanie, warianty, format druku, ścieżka (kolejność), podsumowanie i podgląd
// impozycji. Zakładki: Specyfikacja (prosty produkt) albo Awers + Rewers (kaszerowany), do tego zakładka każdego wariantu.
// Technologie dokładamy przyciskiem — każda jest krokiem ścieżki, ma swój kolor i może mieć własną formatkę (blok).
const zakresKroku = (k, kasz) => (k.wariant ? "wariant" : !kasz || !TYPY[k.typ]?.strona ? "wspolny" : k.strona === "B" ? "B" : k.strona === "AB" ? "AB" : "A");
function opisZakresu(k, kasz, z) {
  if (k.typ === "kaszerowanie") return "awers + rewers · wspólna formatka";
  if (k.wariant) { const L = z.wzoryLista || []; const i = L.findIndex((w) => w.id === k.wariant); return i < 0 ? "wariant" : (L[i].nazwa || `Wzór ${i + 1}`); }
  if (z.wzoryRozne && TYPY[k.typ]?.strona && k.strona === "B") return "wszystkie wzory";
  if (!kasz) return "";
  return { A: "awers", B: "rewers", AB: "awers + rewers", wspolny: "cała kanapka" }[zakresKroku(k, kasz)];
}

// Parametry technologii — te same pola co dotąd, teraz przy kroku ścieżki
function ParametryKroku({ z, up, k, set, M, C, kasz }) {
  const p = (patch) => set({ ...k, ...patch });
  switch (k.typ) {
    case "cyfra": if (Number.isFinite(k.kolory)) {
      // Druk na stronie (17.12.2026): tylko liczba kolorów; kolorystykę „a+b” składa silnik z awersu i rewersu
      const S2 = sciezkaZ(z).filter((q) => q.typ === "cyfra" && Number.isFinite(q.kolory) && (q.wariant || "") === (k.wariant || ""));
      const a = Math.max(0, ...S2.filter((q) => q.strona !== "B").map((q) => q.kolory)), b = Math.max(0, ...S2.filter((q) => q.strona === "B").map((q) => q.kolory));
      return html`
      <${Seg} label="Liczba kolorów" value=${String(k.kolory)} options=${[["4", "4"], ["3", "3"], ["2", "2"], ["1", "1"]]} onChange=${(v) => p({ kolory: +v })}
        hint=${kasz ? `Kaszerowanie: ten papier drukujemy jednostronnie — ${k.kolory}+0, przed sklejeniem.` : `Razem z ${k.strona === "B" ? "awersem" : "rewersem"}: druk ${a ? `${a}+${b}` : `${b}+0`}.${!C.cyfra.kolory[a ? `${a}+${b}` : `${b}+0`] ? " Brak takiej stawki w cenniku — ROBOCZO liczę jak pełny kolor." : ""}`} />
      <${Check} label=${`Dopuść bypass (arkusz do ${M.cyfra.dlugoscMaxBypass} mm, wolniej, ręcznie)`} checked=${z.pozwolBypass} onChange=${(v) => up((x) => { x.pozwolBypass = v; })} />`;
    }
    return html`
      <${Sel} label="Kolorystyka" value=${k.kolor} options=${Object.keys(C.cyfra.kolory).filter((c) => !kasz || /\+0$/.test(c) || c === k.kolor).map((c) => [c, c])}
        onChange=${(v) => p({ kolor: v })} hint=${kasz ? (/\+0$/.test(k.kolor) ? "Kaszerowane: każdy papier drukujemy jednostronnie, przed kaszerowaniem." : "Przy kaszerowaniu druk jest jednostronny — wybierz kolorystykę „+0”.") : ""} />
      ${kasz && html`<${Strona} t=${k} set=${set} liczySie=${true} />`}
      <${Check} label=${`Dopuść bypass (arkusz do ${M.cyfra.dlugoscMaxBypass} mm, wolniej, ręcznie)`} checked=${z.pozwolBypass} onChange=${(v) => up((x) => { x.pozwolBypass = v; })} />`;
    case "sito": return html`
      ${kasz && html`<${Strona} t=${k} set=${set} />`}
      <${Sel} label="Rodzaj druku" value=${k.rodzaj} options=${Object.keys(C.sito.przeloty).map((r) => [r, `${r} — ${fmtZl.format(C.sito.przeloty[r])} zł`])} onChange=${(v) => p({ rodzaj: v })} />
      <div class="grid3">
        <${Num} label="Ustawienia" value=${k.ustawien} min=${1} onChange=${(v) => p({ ustawien: v })} />
        <${Num} label="Klisze" value=${k.klisz} onChange=${(v) => p({ klisz: v })} />
        <${Num} label="Świecenia" value=${k.swiecen} onChange=${(v) => p({ swiecen: v })} />
      </div>
      ${!k.wariant && html`<${NaWzor} z=${z} t=${k} set=${set} co="klisze, świecenia i ustawienia" />`}`;
    case "tloczenie": return html`
      <div class="grid2">
        <${Num} label="Matryca A" unit="cm" value=${k.a} onChange=${(v) => p({ a: v })} />
        <${Num} label="Matryca B" unit="cm" value=${k.b} onChange=${(v) => p({ b: v })} />
      </div>
      <div class="grid3">
        <${Num} label="Matryce" value=${k.matryc} onChange=${(v) => p({ matryc: v })} />
        ${!k.blok?.on && html`<${Num} label="Montaż" value=${k.montaz} min=${1} onChange=${(v) => p({ montaz: Math.min(M.tloczenie.montazMax, Math.max(1, Math.round(v))) })} />`}
        ${!kasz && !k.zakladka && html`<${Num} label="Strony" value=${k.strony} min=${1} onChange=${(v) => p({ strony: v })} />`}
      </div>
      ${kasz && html`<${Strona} t=${k} set=${set} />`}
      ${!k.wariant && html`<${NaWzor} z=${z} t=${k} set=${set} co="matryce i ustawienia" />`}
      <${Check} label="Element tłoczony na spad" checked=${k.naSpad} onChange=${(v) => p({ naSpad: v })} />`;
    case "letterpress": return html`
      <div class="grid3">
        <${Num} label="Matryce" value=${k.matryc} onChange=${(v) => p({ matryc: v })} />
        <${Num} label="Ustawienia" value=${k.ustawien} min=${1} onChange=${(v) => p({ ustawien: v })} />
        <${Num} label="Klisze A5" value=${k.klisz} onChange=${(v) => p({ klisz: v })} />
      </div>
      ${kasz && html`<${Strona} t=${k} set=${set} />`}
      ${!k.wariant && html`<${NaWzor} z=${z} t=${k} set=${set} co="matryce, klisze i ustawienia" />`}
      <${Check} label="Mieszanie farby (100 zł)" checked=${k.farba} onChange=${(v) => p({ farba: v })} />`;
    case "foliowanie": return k.zakladka ? html`<p class="f__hint">Foliowanie tej strony. Awers + rewers bez kaszerowania = jedno foliowanie dwustronne.</p>` : kasz ? html`<${Strona} t=${k} set=${set} />`
      : html`<${Seg} value=${k.strony} options=${[[1, "Jednostronne"], [2, "Dwustronne"]]} onChange=${(v) => p({ strony: v })} />`;
    case "barwienie": return html`<${Num} label="Folia / farba / szt." unit="zł" value=${k.koszt} onChange=${(v) => p({ koszt: v })} />`;
    case "sztancowanie": return html`<${Num} label="Wykrojnik (jeśli nowy)" unit="zł" value=${k.wykrojnik} onChange=${(v) => p({ wykrojnik: v })} hint=${`Stacja maks. ${M.sztancowanie.maxA} × ${M.sztancowanie.maxB} mm.`} />`;
    case "bigowanie": return html`<${Num} label="Liczba big" value=${k.big} onChange=${(v) => p({ big: v })} />`;
    case "wiercenie": return html`<${Num} label="Otworów" value=${k.otworow} onChange=${(v) => p({ otworow: v })} />`;
    case "kaszerowanie": return html`<p class="f__hint">Krok z konfiguracji wstępnej. Maks. format ${M.kaszerowanie.maxA} × ${M.kaszerowanie.maxB} mm (B3), cena stała za kanapkę. Druk przed nim, uszlachetnienia po nim — przesuń, jeśli u Was inaczej.</p>`;
    case "ciecie": return html`<p class="f__hint">Ostatnie cięcie: formatka${(z.sciezka || []).some((x) => x.blok?.on) ? " / formatki technologii" : ""} → gotowe użytki. Liczba linii i stosów wychodzi z impozycji.</p>`;
    default: return null;
  }
}

// Własna formatka technologii (blok) — impozycja w impozycji
function BlokKroku({ z, k, set }) {
  const b = k.blok || BLOK_DOMYSLNY;
  const B = blokiSciezki(z);
  const i = B.poziomy.findIndex((p) => p.krok.id === k.id), poz = B.poziomy[i];
  const pb = (patch) => set({ ...k, blok: { ...b, ...patch } });
  // Układ (Radek 17.12.2026): „ustawiasz formatkę 2 × 1 i kierunek” — bez dublujących się pól pion / poziom.
  // a × b = użytki w układzie formatki; kierunek obraca całą formatkę (pionowo = siatka b × a z obróconymi użytkami).
  const ua = b.orient === "pion" ? b.ny : b.nx, ub = b.orient === "pion" ? b.nx : b.ny;
  const ustawUklad = (a, bb, orient) => pb(orient === "pion" ? { nx: bb, ny: a, orient } : { nx: a, ny: bb, orient });
  const jedn = poz?.wewn ? `formatka: ${TYPY[poz.wewn.krok.typ].nazwa.toLowerCase()} (${poz.wewn.n} uż.)` : `użytek ${mm(z.uzytek.w)} × ${mm(z.uzytek.h)}`;
  return html`<div class="blok">
    <${Check} label="Własna formatka technologii" checked=${!!b.on} onChange=${(v) => pb({ on: v })}
      note="impozycja w impozycji" />
    ${b.on && html`
      <div class="blok__uklad">
        <label class="f"><span class="f__label">Układ (użytki)</span>
          <span class="blok__axb">
            <input type="number" min="1" value=${ua} aria-label="Użytki wzdłuż" onInput=${(e) => ustawUklad(Math.max(1, Math.round(+e.target.value || 1)), ub, b.orient)} />
            <span>×</span>
            <input type="number" min="1" value=${ub} aria-label="Użytki w poprzek" onInput=${(e) => ustawUklad(ua, Math.max(1, Math.round(+e.target.value || 1)), b.orient)} />
          </span></label>
        <${Seg} label="Kierunek" value=${b.orient} options=${[["poziom", "Poziomo"], ["pion", "Pionowo"]]} onChange=${(v) => ustawUklad(ua, ub, v)} />
      </div>
      <div class="grid2">
        <${Num} label="Rozcinka w środku" unit="mm" value=${Number.isFinite(b.wewn) ? b.wewn : poz?.gapWewnDomyslny ?? z.rozcinka}
          onChange=${(v) => pb({ wewn: v })} hint=${Number.isFinite(b.wewn) ? "między użytkami w formatce" : "między użytkami — domyślnie spady"} />
        <${Num} label="Spad formatki naokoło" unit="mm" value=${Number.isFinite(b.spad) ? b.spad : (Number.isFinite(b.rozcinka) ? b.rozcinka : 6) / 2}
          onChange=${(v) => pb({ spad: Math.max(0, v), rozcinka: 2 * Math.max(0, v) })} hint=${`między formatkami ${mm(2 * (Number.isFinite(b.spad) ? b.spad : (b.rozcinka ?? 6) / 2))} mm (2 × spad)`} />
      </div>
      ${poz && html`<div class="blok__podglad"><svg class="blok__mini" viewBox=${`-2 -2 ${poz.w + 4} ${poz.h + 4}`} aria-hidden="true">
          ${Array.from({ length: poz.nx * poz.ny }, (_, q) => { const ix = q % poz.nx, iy = Math.floor(q / poz.nx); return html`<rect x=${ix * (poz.uw + poz.gapWewn)} y=${iy * (poz.uh + poz.gapWewn)} width=${poz.uw} height=${poz.uh} fill="#f0f0ec" stroke="#111" stroke-opacity=".5" vector-effect="non-scaling-stroke" />`; })}
          <rect x="0" y="0" width=${poz.w} height=${poz.h} fill="none" stroke=${poz.kolor} stroke-width="2" vector-effect="non-scaling-stroke" /></svg><p class="f__hint"><b>${mm(poz.w)} × ${mm(poz.h)} mm (ze spadem ${mm(poz.w + 2 * poz.spad)} × ${mm(poz.h + 2 * poz.spad)}) · ${poz.n} uż.</b> — ${ua} × ${ub} × ${jedn}, ${b.orient === "pion" ? "pionowo" : "poziomo"}. ${i === 0
        ? "Na formatce druku liczy się jak jeden użytek."
        : `Zagnieżdżona w formatce: ${TYPY[B.poziomy[i - 1].krok.typ].nazwa.toLowerCase()}.`}</p></div>`}`}
  </div>`;
}

// Przeciąganie w górę / w dół (HTML5 drag & drop). Upuszczenie na górną połowę wiersza = przed nim, na dolną = po nim.
// Przeciągamy za uchwyt (nagłówek kroku) — pola parametrów zostają normalnie edytowalne.
function useSortowanie(przenies) {
  const [drag, setDrag] = useState(null);
  const [nad, setNad] = useState(null);
  const koniec = () => { setDrag(null); setNad(null); };
  return {
    uchwyt: (id) => ({
      draggable: true,
      onDragStart: (e) => { setDrag(id); e.dataTransfer.effectAllowed = "move"; try { e.dataTransfer.setData("text/plain", id); } catch {} },
      onDragEnd: koniec,
    }),
    cel: (id) => ({
      onDragOver: (e) => { if (!drag) return; e.preventDefault(); e.dataTransfer.dropEffect = "move"; const r = e.currentTarget.getBoundingClientRect(); const po = e.clientY > r.top + r.height / 2; if (nad?.id !== id || nad?.po !== po) setNad({ id, po }); },
      onDrop: (e) => { e.preventDefault(); const src = drag || e.dataTransfer.getData("text/plain"); if (src && src !== id) przenies(src, id, nad?.id === id ? nad.po : false); koniec(); },
    }),
    klasa: (id) => (drag === id ? " is--drag" : "") + (drag && drag !== id && nad?.id === id ? (nad.po ? " is--po" : " is--przed") : ""),
  };
}

function KrokKarta({ z, up, k, nr, M, C, kasz, otwarty, przelacz, przesun, usun, sort }) {
  const set = (v) => up((x) => { x.sciezka = sciezkaZ(x).map((q) => (q.id === k.id ? v : q)); });
  const [pytaj, setPytaj] = useState(false);
  const zakres = opisZakresu(k, kasz, z);
  const blokUz = k.blok?.on && TYPY[k.typ]?.blok ? blokiSciezki(z).poziomy.find((p) => p.krok.id === k.id)?.n : 0;
  const auto = k.typ === "kaszerowanie";
  return html`<div class=${`krok${otwarty ? " is--open" : ""}${sort?.klasa(k.id) || ""}`} style=${`--k:${kolorTechnologii(k.typ)}`} ...${sort?.cel(k.id) || {}}>
    <div class="krok__head" ...${sort?.uchwyt(k.id) || {}}>
      <span class="uchwyt" title="Przeciągnij, aby zmienić kolejność produkcji" aria-hidden="true">⠿</span>
      <div class="krok__tytul" role="button" tabIndex="0" aria-expanded=${otwarty} onClick=${przelacz}
        onKeyDown=${(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); przelacz(); } }}>
        <span class="krok__nr">${nr}</span><span class="krok__kolor"></span>
        <b>${nazwaKroku(k)}</b>
        <small>${[zakres, blokUz && `formatka ${blokUz} uż.`].filter(Boolean).join(" · ")}</small>
      </div>
      <span class="krok__akcje">
        <button title="Wcześniej w produkcji" onClick=${() => przesun(-1)}>↑</button>
        <button title="Później w produkcji" onClick=${() => przesun(1)}>↓</button>
        ${!auto && html`<button class=${pytaj ? "is--warn" : ""} title="Usuń krok" onClick=${() => { if (!pytaj) { setPytaj(true); setTimeout(() => setPytaj(false), 3000); return; } usun(); }}>${pytaj ? "Usuń?" : "✕"}</button>`}
      </span>
    </div>
    ${otwarty && html`<div class="krok__body">
      <${ParametryKroku} z=${z} up=${up} k=${k} set=${set} M=${M} C=${C} kasz=${kasz} />
      ${TYPY[k.typ]?.blok && html`<${BlokKroku} z=${z} k=${k} set=${set} />`}
    </div>`}
  </div>`;
}

// Lista kroków w zakładce + „Dodaj technologię”
function KrokiLista({ z, up, M, C, filtr, nowy, typy, pusto }) {
  const kasz = !!mapaTech(z).kaszerowanie?.on;
  const S = sciezkaZ(z);
  const widoczne = S.filter(filtr);
  const [otwarte, setOtwarte] = useState(() => new Set());
  const [wybor, setWybor] = useState(false);
  const [zazn, setZazn] = useState(() => new Set());
  const [szukaj, setSzukaj] = useState("");
  const przelacz = (id) => setOtwarte((o) => { const n = new Set(o); n.has(id) ? n.delete(id) : n.add(id); return n; });
  // Wybór technologii (Radek 17.12.2026): rozwijana lista, alfabetycznie, z wyszukiwarką, kilka naraz
  const bezOgonkow = (t) => t.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/ł/g, "l");
  const lista = typy.slice().sort((a, b) => TYPY[a].nazwa.localeCompare(TYPY[b].nazwa, "pl"))
    .filter((t) => !szukaj.trim() || bezOgonkow(TYPY[t].nazwa).includes(bezOgonkow(szukaj.trim())));
  const zamknijWybor = () => { setWybor(false); setZazn(new Set()); setSzukaj(""); };
  const dodajZaznaczone = (extra = null) => {
    const typyDo = extra ? [extra] : typy.filter((t) => zazn.has(t));
    if (!typyDo.length) return;
    const nowe = typyDo.map((t) => nowyKrok(t, nowy(t)));
    up((x) => { let S = sciezkaZ(x); for (const k of nowe) S = dodajKrokSciezki(S, k); x.sciezka = S; });
    setOtwarte((o) => new Set([...o, ...nowe.map((k) => k.id)]));
    zamknijWybor();
  };
  const sort = useSortowanie((id, cel, po) => up((x) => { x.sciezka = przeniesWzgledem(sciezkaZ(x), id, cel, po); }));
  // Przycisk i lista technologii na górze pola (Radek 17.12.2026), pod nimi kroki tej strony
  return html`<div class="kroki">
    ${wybor ? html`<div class="dodaj-tech">
        <div class="dodaj-tech__gora">
          <input class="dodaj-tech__szukaj" type="search" placeholder="Szukaj technologii…" value=${szukaj} autofocus
            onInput=${(e) => setSzukaj(e.target.value)} onKeyDown=${(e) => { if (e.key === "Escape") zamknijWybor(); if (e.key === "Enter") { if (zazn.size) dodajZaznaczone(); else if (lista.length === 1) dodajZaznaczone(lista[0]); } }} />
          <button class="btn is--primary" disabled=${!zazn.size} onClick=${() => dodajZaznaczone()}>Dodaj${zazn.size ? ` (${zazn.size})` : ""}</button>
          <button class="link" onClick=${zamknijWybor}>Anuluj</button>
        </div>
        <div class="dodaj-tech__lista" role="listbox" aria-multiselectable="true">
          ${lista.map((typ) => html`<label class="dodaj-tech__opcja" style=${`--k:${kolorTechnologii(typ)}`}>
            <input type="checkbox" checked=${zazn.has(typ)} onChange=${() => setZazn((o) => { const n = new Set(o); n.has(typ) ? n.delete(typ) : n.add(typ); return n; })} />
            <span class="krok__kolor"></span>${TYPY[typ].nazwa}</label>`)}
          ${!lista.length && html`<p class="empty">Nic nie pasuje do „${szukaj}”.</p>`}
        </div>
      </div>`
      : html`<button class="btn dodaj" onClick=${() => setWybor(true)}>+ Dodaj technologię</button>`}
    ${widoczne.length ? widoczne.map((k) => html`<${KrokKarta} key=${k.id} z=${z} up=${up} k=${k} nr=${S.indexOf(k) + 1} M=${M} C=${C} kasz=${kasz}
      otwarty=${otwarte.has(k.id)} przelacz=${() => przelacz(k.id)} sort=${sort}
      przesun=${(d) => up((x) => { x.sciezka = przesunKrok(sciezkaZ(x), k.id, d); })}
      usun=${() => up((x) => { x.sciezka = usunKrok(sciezkaZ(x), k.id); })} />`)
      : html`<p class="empty">${pusto}</p>`}
  </div>`;
}

const kasz_ = (z) => !!mapaTech(z).kaszerowanie?.on;
function PapierSekcja({ z, up, db, C, M, edytujWKartotece }) {
  const fmt = PAPIER_FORMATY.find((f) => f.id === z.arkusz.format) || PAPIER_FORMATY[0];
  const kart1 = z.papier.id && db.papiery.find((p) => p.id === z.papier.id);
  const T = mapaTech(z);
  return html`<${Podblok} tytul=${kasz_(z) ? "Papier — awers" : "Papier"} opis=${`${fmt.id === "inny" ? `${z.arkusz.a} × ${z.arkusz.b}` : fmt.nazwa} · ${zl(cenaArkusza(z.papier, C))} / ark.`}>
    <${PapierPicker} label="Papier" db=${db} value=${z.papier} onText=${(v) => up((x) => { x.papier.nazwa = v; x.papier.id = null; })} onPick=${(p) => up((x) => wstawPapier(x, "papier", p))} />
    ${kart1 ? html`
      <div class="ro">
        <div><span>Format</span><b>${Math.min(kart1.a, kart1.b)} × ${Math.max(kart1.a, kart1.b)}</b></div>
        <div><span>Włókno</span><b>${kart1.wlokno === "dlugie" ? "długie (LG)" : "krótkie (SG)"}</b></div>
        <div><span>Gramatura</span><b>${kart1.gram} g</b></div>
        <div><span>Grubość</span><b>${grub(kart1.mikrony)}</b></div>
        <div><span>Cena dostawcy</span><b>${zl(kart1.cenaDostawcy)}</b></div>
        <div><span>Z marżą ${pct(C.marzaPapier)}</span><b>${zl(kart1.cenaDostawcy * (1 + C.marzaPapier))}</b></div>
      </div>
      <${Wiecej} id="papier1k" label="Zwyżka, liczę po, kartoteka">
        <div class="grid2">
          <${Num} label="Zwyżka" unit="ark." value=${z.zwyzkaArkuszy} onChange=${(v) => up((x) => { x.zwyzkaArkuszy = Math.round(v); })} />
          <${Num} label="Liczę po" unit="zł" value=${z.papier.cenaLicze} onChange=${(v) => up((x) => { x.papier.cenaLicze = v; })} hint="0 = cena z marżą" />
        </div>
        <p class="f__hint">Dane z kartoteki — stałe w wycenie. <button class="link" onClick=${() => edytujWKartotece(kart1.id)}>Zmień w kartotece</button></p>
      </${Wiecej}>`
    : html`
      <div class="grid2">
        <${Sel} label="Arkusz" value=${z.arkusz.format} options=${PAPIER_FORMATY.map((f) => [f.id, f.nazwa])}
          onChange=${(v) => up((x) => { const f = PAPIER_FORMATY.find((p) => p.id === v); x.arkusz.format = v; if (v !== "inny") { x.arkusz.a = f.a; x.arkusz.b = f.b; } })} />
        <${Sel} label="Włókno" value=${z.arkusz.wlokno} onChange=${(v) => up((x) => { x.arkusz.wlokno = v; })} options=${[["dlugie", "Długie (LG)"], ["krotkie", "Krótkie (SG)"]]} />
      </div>
      ${z.arkusz.format === "inny" && html`<div class="grid2">
        <${Num} label="Bok A" unit="mm" value=${z.arkusz.a} onChange=${(v) => up((x) => { x.arkusz.a = v; })} />
        <${Num} label="Bok B" unit="mm" value=${z.arkusz.b} onChange=${(v) => up((x) => { x.arkusz.b = v; })} />
      </div>`}
      <div class="grid2">
        <${Num} label="Gramatura" unit="g" value=${z.papier.gram} onChange=${(v) => up((x) => { x.papier.gram = v; })} />
        <${Num} label="Cena dostawcy / ark." unit="zł" value=${z.papier.cenaDostawcy} onChange=${(v) => up((x) => { x.papier.cenaDostawcy = v; })} />
      </div>
      <${Wiecej} id="papier1" label="Grubość, zwyżka, liczę po">
        <div class="grid3">
          <${Grubosc} value=${z.papier.mikrony} onChange=${(v) => up((x) => { x.papier.mikrony = v; })} />
          <${Num} label="Zwyżka" unit="ark." value=${z.zwyzkaArkuszy} onChange=${(v) => up((x) => { x.zwyzkaArkuszy = Math.round(v); })} />
          <${Num} label="Liczę po" unit="zł" value=${z.papier.cenaLicze} onChange=${(v) => up((x) => { x.papier.cenaLicze = v; })} hint=${`0 = z marżą (${zl(z.papier.cenaDostawcy * (1 + C.marzaPapier))})`} />
        </div>
      </${Wiecej}>`}
    ${T.cyfra?.on && z.papier.gram > M.cyfra.gramMax && html`<p class="f__warn">${M.cyfra.nazwa} przyjmuje maks. ${M.cyfra.gramMax} g.</p>`}
  </${Podblok}>`;
}

function Papier2Sekcja({ z, up, db, C, edytujWKartotece }) {
  const kart2 = z.papier2.id && db.papiery.find((p) => p.id === z.papier2.id);
  return html`<${Podblok} tytul="Papier — rewers" opis="sklejany z papierem awersu">
    <${PapierPicker} label="Papier 2" db=${db} value=${z.papier2} onText=${(v) => up((x) => { x.papier2.nazwa = v; x.papier2.id = null; })} onPick=${(p) => up((x) => wstawPapier(x, "papier2", p))} />
    ${kart2 ? html`
      <div class="ro">
        <div><span>Format</span><b>${Math.min(kart2.a, kart2.b)} × ${Math.max(kart2.a, kart2.b)}</b></div>
        <div><span>Włókno</span><b>${kart2.wlokno === "dlugie" ? "długie (LG)" : "krótkie (SG)"}</b></div>
        <div><span>Gramatura</span><b>${kart2.gram} g</b></div>
        <div><span>Grubość</span><b>${grub(kart2.mikrony)}</b></div>
        <div><span>Cena dostawcy</span><b>${zl(kart2.cenaDostawcy)}</b></div>
        <div><span>Z marżą ${pct(C.marzaPapier)}</span><b>${zl(kart2.cenaDostawcy * (1 + C.marzaPapier))}</b></div>
      </div>
      <p class="f__hint">${z.papier2.arkusz?.jakPapier1 ? "Ten sam arkusz co papier awersu — tniemy w tym samym układzie. " : "Inny arkusz niż papier awersu — kalkulator liczy, ile kawałków do kaszerowania wyjdzie z arkusza. "}<button class="link" onClick=${() => edytujWKartotece(kart2.id)}>Zmień w kartotece</button></p>`
    : html`
      <${Seg} label="Arkusz papieru 2" value=${z.papier2.arkusz?.jakPapier1 === false ? "inny" : "jak1"} onChange=${(v) => up((x) => { x.papier2.arkusz = { ...(x.papier2.arkusz || {}), jakPapier1: v === "jak1" }; if (v === "inny" && !x.papier2.arkusz.a) Object.assign(x.papier2.arkusz, { format: x.arkusz.format, a: x.arkusz.a, b: x.arkusz.b, wlokno: x.arkusz.wlokno }); })}
        options=${[["jak1", "Jak papier awersu"], ["inny", "Inny format / włókno"]]}
        hint=${z.papier2.arkusz?.jakPapier1 === false ? "Włókno ustawimy jak w papierze awersu (inaczej kanapka się wygina)." : ""} />
      ${z.papier2.arkusz?.jakPapier1 === false && html`
        <${Sel} label="Format" value=${z.papier2.arkusz.format} options=${PAPIER_FORMATY.map((f) => [f.id, f.nazwa])}
          onChange=${(v) => up((x) => { const f = PAPIER_FORMATY.find((p) => p.id === v); x.papier2.arkusz.format = v; if (v !== "inny") { x.papier2.arkusz.a = f.a; x.papier2.arkusz.b = f.b; } })} />
        ${z.papier2.arkusz.format === "inny" && html`<div class="grid2">
          <${Num} label="Bok A" unit="mm" value=${z.papier2.arkusz.a} onChange=${(v) => up((x) => { x.papier2.arkusz.a = v; })} />
          <${Num} label="Bok B" unit="mm" value=${z.papier2.arkusz.b} onChange=${(v) => up((x) => { x.papier2.arkusz.b = v; })} />
        </div>`}
        <${Seg} label="Włókno" value=${z.papier2.arkusz.wlokno} onChange=${(v) => up((x) => { x.papier2.arkusz.wlokno = v; })} options=${[["dlugie", "Długie (LG)"], ["krotkie", "Krótkie (SG)"]]} />`}
      <div class="grid2">
        <${Num} label="Gramatura" unit="g" value=${z.papier2.gram || z.papier.gram} onChange=${(v) => up((x) => { x.papier2.gram = v; })} />
        <${Num} label="Cena dostawcy / ark." unit="zł" value=${z.papier2.cenaDostawcy} onChange=${(v) => up((x) => { x.papier2.cenaDostawcy = v; })} />
      </div>`}
    <${Wiecej} id="papier2" label="Grubość, zwyżka, liczę po">
      ${!kart2 && html`<${Grubosc} value=${z.papier2.mikrony || z.papier.mikrony} onChange=${(v) => up((x) => { x.papier2.mikrony = v; })} />`}
      <div class="grid2">
        <${Num} label="Zwyżka" unit="ark." value=${z.papier2.zwyzka ?? z.zwyzkaArkuszy} onChange=${(v) => up((x) => { x.papier2.zwyzka = Math.round(v); })} />
        <${Num} label="Liczę po" unit="zł" value=${z.papier2.cenaLicze} onChange=${(v) => up((x) => { x.papier2.cenaLicze = v; })} hint="0 = cena z marżą" />
      </div>
    </${Wiecej}>
  </${Podblok}>`;
}

// Ostrzeżenie o ilościach wariantów: OK (zostaw) albo popraw nakład
function IlosciWariantow({ z, up }) {
  const v = walidujIlosci(z);
  if (!v.warianty || v.ok || v.potwierdzone) return null;
  return html`<div class="warn ilosci">
    <span><b>Suma wzorów ${v.suma} szt. ${v.roznica > 0 ? "przekracza" : "nie wypełnia"} nakładu ${v.naklad} szt.</b> (${v.roznica > 0 ? "+" : ""}${v.roznica} szt.). Do produkcji idą ilości wzorów.</span>
    <span class="actions">
      <button class="btn" onClick=${() => up((x) => { x.iloscPotwierdzona = `${x.naklad}:${v.suma}`; })}>OK, tak ma być</button>
      <button class="btn is--ghost" onClick=${() => up((x) => { x.naklad = v.suma; })}>Ustaw nakład ${v.suma} szt.</button>
    </span>
  </div>`;
}

// Podsumowanie i podgląd impozycji w konfiguracji wstępnej
function PodsumowanieKonfiguracji({ z, M, C }) {
  const wynik = useMemo(() => { try { return policzWariant(z, M, C); } catch { return null; } }, [z, M, C]);
  const s = wynik?.s;
  if (!s) return html`<p class="f__warn">Brak układu cięcia — sprawdź format druku, formatki technologii i włókno.</p>`;
  const B = s.bloki || [];
  const S = sciezkaZ(z).filter((k, i, A) => !k.wariant && A.findIndex((q) => !q.wariant && q.typ === k.typ) === i);   // legenda: typ raz
  return html`<div class="podsum">
    <div class="podsum__dane">
      <div class="podsum__linie">
        <span><b>${zl(s.wycena.netto)}</b> netto · ${zl(s.wycena.sztNetto)} / szt.</span>
        <span>Formatka druku <b>${mm(s.formatka.w)} × ${mm(s.formatka.h)}</b></span>
        <span>${B.length ? `${s.formatka.jednostek} × formatka ${TYPY[B[0].typ].nazwa.toLowerCase()} (${s.formatka.naJednostke} uż.) = ` : ""}<b>${s.formatka.uzytkow} uż.</b> na formatce</span>
        <span><b>${s.arkuszy} ark.</b> ${wynik.plan.arkusz.w} × ${wynik.plan.arkusz.h} · ${s.formatek.zArkuszy} formatek</span>
      </div>
      <div class="legenda-tech">${S.filter((k) => TYPY[k.typ]?.kolor !== null).map((k) => html`<span style=${`--k:${kolorTechnologii(k.typ)}`}><i></i>${nazwaKroku(k)}${k.blok?.on && TYPY[k.typ]?.blok ? " — formatka" : ""}</span>`)}</div>
    </div>
  </div>`;
}

// Zapis do własnej specyfikacji wariantu: komponenty specyfikacji edytują „widok” wyceny (informacje + spec wariantu),
// a zmiany pól specyfikacji wracają do w.spec. Ta sama sztuczka dla podglądu („Przyjmij jako formatkę do druku”).
const upWariantu = (up, id) => (fn) => up((x) => {
  const i = x.wzoryLista.findIndex((q) => q.id === id);
  if (i < 0) return;
  const zz = zWariantuSpec(x, x.wzoryLista[i]);
  fn(zz);
  x.wzoryLista[i].spec = specyfikacjaZ(zz);
});

// Specyfikacja jednej strony druku (Radek 17.12.2026: „zakładka = strona w druku”). Awers: format druku (przy kaszerowaniu
// wspólna formatka obu stron — użytki muszą przylegać), papier i technologie awersu. Rewers: przy kaszerowaniu drugi papier,
// i technologie rewersu. Druk cyfrowy na stronie ma tylko liczbę kolorów 1–4; „4+4” składa silnik (sciezkaLiczona).
// Kaszerowanie widać na obu stronach (i w wariantach) — skleja awers z rewersem, ma miejsce w kolejności produkcji obu.
const naZakladce = (k, strona) => k.typ === "kaszerowanie" || (TYPY[k.typ]?.strona && k.strona ? (strona === "B" ? k.strona === "B" : k.strona !== "B") : (k.zakladka || (k.typ === "kaszerowanie" ? "B" : "A")) === strona);
function SpecStrona({ zs, ups, M, C, db, edytujWKartotece, strona, maRewers, wspolna = false }) {
  const T = mapaTech(zs);
  const kasz = !!T.kaszerowanie?.on;
  const S = sciezkaZ(zs);
  const F = zs.formatka, setF = (patch) => ups((x) => { Object.assign(x.formatka, patch); });
  const typyWszystkie = KOLEJNOSC.filter((t) => t !== "kaszerowanie");
  const sortS = useSortowanie((id, cel, po) => ups((x) => { x.sciezka = przeniesWzgledem(sciezkaZ(x), id, cel, po); }));
  const nowy = (t) => (TYPY[t].strona ? { strona, zakladka: strona, ...(t === "cyfra" ? { kolory: 4 } : {}) } : { zakladka: strona });
  const nazwaS = strona === "B" ? "rewers" : "awers";
  if (strona === "B") return html`
    ${kasz ? html`<${Papier2Sekcja} z=${zs} up=${ups} db=${db} C=${C} edytujWKartotece=${edytujWKartotece} />
      <p class="f__hint">Kaszerowanie: rewers drukujemy na drugim papierze, potem sklejamy na wspólnej formatce (ustawionej na zakładce Awers).</p>`
      : html`<p class="f__hint">Rewers drukuje się na tym samym papierze i formatce co awers.</p>`}
    <${Podblok} tytul="Technologie — rewers">
      <${KrokiLista} z=${zs} up=${ups} M=${M} C=${C} filtr=${(k) => !k.wariant && naZakladce(k, "B")} nowy=${nowy} typy=${typyWszystkie} pusto="Rewers bez zadruku. Dodaj np. druk cyfrowy." />
    </${Podblok}>`;
  return html`
    <${Podblok} tytul=${kasz ? "Format druku i kaszerowania (wspólny dla awersu i rewersu)" : "Format druku"}>
      ${F.tryb === "wybrana" ? html`<div class="grid2">
        <${Sel} label="Format" value=${F.format} options=${FORMATKI.map(([a, l]) => [a, l])} onChange=${(x_) => { const f = FORMATKI.find((q) => q[0] === x_); setF(x_ === "inna" ? { format: x_ } : { format: x_, w: f[2], h: f[3] }); }} />
        <${Sel} label="Włókno" value=${F.wlokno} options=${[["dlugie", "Długie (LG)"], ["krotkie", "Krótkie (SG)"]]} onChange=${(x_) => setF({ wlokno: x_ })} />
      </div>
      ${F.format === "inna" && html`<div class="grid2">
        <${Num} label="Bok A" unit="mm" value=${F.w} onChange=${(x_) => setF({ w: x_ })} />
        <${Num} label="Bok B" unit="mm" value=${F.h} onChange=${(x_) => setF({ h: x_ })} /></div>`}` : html`<p class="f__hint">Format i włókno dobiera kalkulator (najtańszy układ).</p>`}
      <${PodsumowanieKonfiguracji} z=${zs} M=${M} C=${C} />
      <${Wiecej} id="druk" label="Dobór automatyczny, margines, siatka">
        <${Seg} value=${F.tryb} options=${[["wybrana", "Wskazuję format"], ["auto", "Dobierz za mnie"]]} onChange=${(x_) => setF({ tryb: x_ })} />
        <div class="grid2">
          <${Num} label="Margines" unit="mm" value=${zs.margines} onChange=${(x_) => ups((x) => { x.margines = x_; })} />
          ${!T.cyfra?.on && (T.sito?.on || T.tloczenie?.on || T.letterpress?.on) && html`<${Sel} label="Montaż na formatce" value=${String(zs.montaz || 0)} onChange=${(x_) => ups((x) => { x.montaz = +x_; })}
            options=${[["0", "Dobierz (1–4)"], ["1", "Jedynki"], ["2", "Dwójki"], ["3", "Trójki"], ["4", "Czwórki"]]} />`}
        </div>
        ${F.tryb === "wybrana" && html`
          <${Check} label="Ustaw siatkę ręcznie" checked=${F.siatka} onChange=${(x_) => setF({ siatka: x_ })} />
          ${F.siatka && html`<div class="grid3">
            <${Num} label="W poziomie" value=${F.nx} hint="0 = najwięcej" onChange=${(x_) => setF({ nx: Math.round(x_) })} />
            <${Num} label="W pionie" value=${F.ny} hint="0 = najwięcej" onChange=${(x_) => setF({ ny: Math.round(x_) })} />
            <${Sel} label="Jednostka" value=${String(F.urot)} options=${[["auto", "Wg włókna"], ["false", "Prosto"], ["true", "Obrócona"]]} onChange=${(x_) => setF({ urot: x_ === "auto" ? "auto" : x_ === "true" })} />
          </div>`}`}
      </${Wiecej}>
    </${Podblok}>
    <${PapierSekcja} z=${zs} up=${ups} db=${db} C=${C} M=${M} edytujWKartotece=${edytujWKartotece} />
    <${Podblok} tytul=${wspolna ? "Technologie — strona wspólna" : maRewers ? "Technologie — awers" : "Technologie"}>
      <${KrokiLista} z=${zs} up=${ups} M=${M} C=${C} filtr=${(k) => !k.wariant && (naZakladce(k, "A") || (wspolna && k.typ === "kaszerowanie"))} nowy=${nowy} typy=${typyWszystkie} pusto="Brak technologii — dodaj pierwszą, np. druk cyfrowy." />
    </${Podblok}>
    ${maRewers && S.length > 1 && html`<${Wiecej} id="sciezka" label=${`Kolejność całej produkcji — awers + rewers (${S.length})`}>
      <ol class="sciezka">${S.map((k, i) => html`<li class=${sortS.klasa(k.id)} style=${`--k:${kolorTechnologii(k.typ)}`} ...${sortS.uchwyt(k.id)} ...${sortS.cel(k.id)}>
        <span class="uchwyt" aria-hidden="true">⠿</span><span class="krok__nr">${i + 1}</span><span class="krok__kolor"></span>
        <span>${nazwaKroku(k)}</span><small>${k.typ === "kaszerowanie" ? "sklejenie stron" : naZakladce(k, "B") ? "rewers" : "awers"}</small>
      </li>`)}</ol>
      <p class="f__hint">Przeciągnij krok w górę lub w dół, żeby zmienić kolejność produkcji.</p>
    </${Wiecej}>`}`;
}

// Formularz wyceny (Radek 17.12.2026): Informacje → zakładki stron druku (Awers, Rewers) → warianty.
// Zakładka = strona w druku. Przy wariantach awers (i rewers) to specyfikacja wspólna — checkbox „wspólna dla wszystkich”;
// kolejne zakładki to warianty (ilość, dziedziczą albo mają własną specyfikację). Powiel: prawy przycisk albo „Powiel”.
function Zlecenie({ z, up, M, C, db, edytujWKartotece, opiekunowie, tab, setTab }) {
  const T = mapaTech(z);
  const kasz = !!T.kaszerowanie?.on;
  const warianty = !!z.wzoryRozne;
  const L = warianty ? z.wzoryLista || [] : [];
  const dodany = z.produktDodany !== false;
  const S = sciezkaZ(z);
  const wspolnaWszystkich = L.slice(1).every((w) => !w.wlasna);
  // Warianty ze stroną wspólną (Radek 17.12.2026): strona wspólna = pełna ilość, każda kolejna zakładka (wariant) to
  // osobna strona w druku i dzieli między siebie ilość zlecenia. Strona wspólna = A, strony wariantów = B.
  const trybWariantow = warianty && wspolnaWszystkich;
  const [wszystkim, setWszystkim] = useState(true);
  const maRewers = kasz || !!z.rewers || S.some((k) => !k.wariant && (k.strona === "B" || k.strona === "AB" || (k.typ === "cyfra" && /^\d\+[1-9]/.test(k.kolor || ""))));
  const [menu, setMenu] = useState(null);
  const [pytaj, setPytaj] = useState("");
  const dwaKlik = (k, fn) => () => { if (pytaj !== k) { setPytaj(k); setTimeout(() => setPytaj(""), 3500); return; } setPytaj(""); fn(); };
  useEffect(() => { if (!menu) return; const zamknij = () => setMenu(null); addEventListener("click", zamknij); addEventListener("keydown", zamknij); return () => { removeEventListener("click", zamknij); removeEventListener("keydown", zamknij); }; }, [menu]);
  const t0 = tab === "spec" ? "A" : tab;
  let aktTab = t0.startsWith("w:") ? (L.some((w) => `w:${w.id}` === t0) ? t0 : "A") : t0 === "B" && (!maRewers || warianty) ? "A" : (t0 === "A" || t0 === "B") && !dodany ? "info" : t0;
  if (aktTab === "A" && warianty && !trybWariantow) aktTab = L[0] ? `w:${L[0].id}` : "info";
  const ustawKasz = (on) => up((x) => {
    x.technologie.kaszerowanie = { ...(x.technologie.kaszerowanie || {}), on };
    if (on) { x.rewers = true; x.produktDodany = true; }
    const zm = (y) => { if (!on && sciezkaZ(y).some((k) => k.strona === "B")) y.rewers = true; y.sciezka = ustawKaszerowanie(sciezkaZ(y), on); if (on) y.sciezka = y.sciezka.map((k) => { const m = k.typ === "cyfra" && !Number.isFinite(k.kolory) && String(k.kolor || "").match(/^(\d)\+(\d)$/); return m && m[2] !== "0" ? { ...k, kolor: `${m[1]}+0`, strona: "AB" } : k; }); };
    zm(x);
    for (const w of x.wzoryLista || []) if (w.wlasna && w.spec) { const zz = { ...x, ...w.spec }; zz.technologie = { ...(w.spec.technologie || {}), kaszerowanie: { on } }; zm(zz); w.spec = specyfikacjaZ(zz); }
  });
  const ustawWarianty = (on) => up((x) => {
    x.wzoryRozne = on;
    if (on && (x.wzoryLista || []).length < 2) { const a = Math.ceil(x.naklad / 2); x.wzoryLista = [{ id: nowyIdWariantu(), nazwa: "Wzór 1", naklad: a }, { id: nowyIdWariantu(), nazwa: "Wzór 2", naklad: x.naklad - a }]; }
    if (on) { x.wzoryLista = x.wzoryLista.map((w) => ({ ...w, id: w.id || nowyIdWariantu() })); x.produktDodany = true; }
  });
  const dodajWariant = () => { const id = nowyIdWariantu(); up((x) => { if (!x.wzoryRozne || (x.wzoryLista || []).length < 1) { x.wzoryRozne = true; x.wzoryLista = [{ id: nowyIdWariantu(), nazwa: "Wzór 1", naklad: x.naklad }]; } x.wzoryLista = [...x.wzoryLista, { id, nazwa: `Wzór ${x.wzoryLista.length + 1}`, naklad: 0 }]; x.produktDodany = true; Object.assign(x, kopiujKrokiWariantu(x, x.wzoryLista[0].id, id)); }); setTab(`w:${id}`); };
  const powiel = (id) => { let nid = null; up((x) => { const r = powielWariant(x, id); Object.assign(x, r.z); nid = r.id; }); setTimeout(() => nid && setTab(`w:${nid}`), 0); };
  const usunW = (id) => { up((x) => { x.wzoryLista = x.wzoryLista.filter((q) => q.id !== id); if (x.wzoryLista.length < 2) { x.wzoryRozne = false; if (x.wzoryLista[0]) x.naklad = x.wzoryLista[0].naklad || x.naklad; } }); setTab("A"); };
  const upW = (id, fn) => up((x) => { x.wzoryLista = x.wzoryLista.map((q) => (q.id === id ? fn({ ...q }) : q)); });
  const dodajRewers = () => { up((x) => { x.rewers = true; x.produktDodany = true; }); setTab("B"); };
  const usunRewers = () => { up((x) => { x.rewers = false; x.sciezka = sciezkaZ(x).filter((k) => k.wariant || !naZakladce(k, "B") || k.typ === "kaszerowanie"); }); setTab("A"); };
  const dodajProdukt = () => { up((x) => { x.produktDodany = true; }); setTab("A"); };
  const v = walidujIlosci(z);

  return html`<div class="panel__inner">
    <nav class="spec-tabs" role="tablist">
      <button role="tab" aria-selected=${aktTab === "info"} onClick=${() => setTab("info")}>Informacje</button>
      ${dodany && (!warianty || trybWariantow) && html`<button role="tab" aria-selected=${aktTab === "A"} onClick=${() => setTab("A")}>${trybWariantow ? html`Strona wspólna <small>${z.naklad}</small>` : "Awers"}</button>`}
      ${dodany && maRewers && !warianty && html`<button role="tab" aria-selected=${aktTab === "B"} onClick=${() => setTab("B")}>Rewers${kasz ? html` <small>papier 2</small>` : ""}</button>`}
      ${L.map((w, i) => html`<button role="tab" class="is--wariant" aria-selected=${aktTab === `w:${w.id}`} onClick=${() => setTab(`w:${w.id}`)}
        onContextMenu=${(e) => { e.preventDefault(); setMenu({ id: w.id, x: e.clientX, y: e.clientY }); }} title="Prawy przycisk: powiel / usuń">
        ${w.nazwa || `Wzór ${i + 1}`} <small>${w.naklad || 0}</small>${w.wlasna ? html`<i title="własna specyfikacja">●</i>` : ""}</button>`)}
      ${!dodany && html`<button class="is--dodaj" onClick=${dodajProdukt}>+ Dodaj produkt</button>`}
      ${dodany && !maRewers && !warianty && html`<button class="is--dodaj" onClick=${dodajRewers} title="Druga strona w druku">+ Rewers</button>`}
      ${dodany && warianty && html`<button class="is--dodaj" onClick=${dodajWariant} title="Nowy wzór: osobna strona w druku, własna ilość">+ Wzór</button>`}
    </nav>
    ${menu && html`<div class="ctx" style=${`left:${menu.x}px;top:${menu.y}px`} role="menu" onClick=${(e) => e.stopPropagation()}>
      <button role="menuitem" onClick=${() => { powiel(menu.id); setMenu(null); }}>Powiel wzór</button>
      ${L.length > 1 && html`<button role="menuitem" class="is--warn" onClick=${() => { usunW(menu.id); setMenu(null); }}>Usuń wzór</button>`}
    </div>`}
    ${v.warianty && !v.ok && !v.potwierdzone && html`<${IlosciWariantow} z=${z} up=${up} />`}

    ${aktTab === "info" && html`
      <${Podblok} tytul="Zlecenie">
        <div class="grid2">
          <${Txt} label="Nazwa wyceny" value=${z.nazwa} placeholder="np. Wizytówki z HS" onChange=${(x_) => up((x) => { x.nazwa = x_; })} />
          <${Txt} label="Klient" value=${z.klient} placeholder="—" onChange=${(x_) => up((x) => { x.klient = x_; })} />
          <${Sel} label="Opiekun" value=${z.opiekun} onChange=${(x_) => up((x) => { x.opiekun = x_; })} options=${[["", "—"], ...opiekunowie.map((o) => [o.ini, `${o.ini} · ${o.imie}`])]} />
          <label class="f"><span class="f__label">Termin realizacji</span><input type="date" value=${z.termin || ""} min=${dzisISO()} onInput=${(e) => up((x) => { x.termin = e.target.value; })} /></label>
        </div>
        <${Txt} label="Materiały (link do Dysku)" value=${z.materialy || ""} placeholder="https://drive.google.com/…" onChange=${(x_) => up((x) => { x.materialy = x_; })} />
      </${Podblok}>
      <${Podblok} tytul="Produkt">
        <${Txt} label="Produkt" value=${z.produkt} placeholder="np. Wizytówki" list="kk-produkty" onChange=${(x_) => up((x) => { x.produkt = x_; })} />
        <datalist id="kk-produkty">${PRODUKTY.map((p) => html`<option value=${p} />`)}</datalist>
        <div class="grid3">
          <${Num} label="Szerokość" unit="mm" value=${z.uzytek.w} onChange=${(x_) => up((x) => { x.uzytek.w = x_; })} />
          <${Num} label="Wysokość" unit="mm" value=${z.uzytek.h} onChange=${(x_) => up((x) => { x.uzytek.h = x_; })} />
          <${Num} label="Nakład" unit="szt." value=${z.naklad} min=${1} onChange=${(x_) => up((x) => { x.naklad = Math.round(x_); })} />
        </div>
        <div class="pytania">
          <div class="pytanie"><span>Czy produkt jest kaszerowany?</span>
            <${Seg} value=${kasz ? "tak" : "nie"} options=${[["nie", "Nie"], ["tak", "Tak — dwa papiery"]]} onChange=${(x_) => ustawKasz(x_ === "tak")} /></div>
          <div class="pytanie"><span>Czy produkt ma kilka wzorów?</span>
            <${Seg} value=${warianty ? "tak" : "nie"} options=${[["nie", "Nie"], ["tak", "Tak — różne ilości"]]} onChange=${(x_) => ustawWarianty(x_ === "tak")} /></div>
        </div>
        ${warianty && html`<div class="warianty-lista">
          <div class="warianty-lista__head"><span>Wzór</span><span>Ilość</span><span>Specyfikacja</span><span></span></div>
          ${L.map((w, i) => html`<div class="warianty-lista__wiersz">
            <input type="text" value=${w.nazwa} placeholder=${`Wzór ${i + 1}`} aria-label="Nazwa wzoru" onInput=${(e) => upW(w.id, (q) => ({ ...q, nazwa: e.target.value }))} />
            <${Num} value=${w.naklad} onChange=${(x_) => upW(w.id, (q) => ({ ...q, naklad: Math.round(x_) }))} unit="szt." />
            <button class="link" onClick=${() => setTab(`w:${w.id}`)}>${w.wlasna ? "własna" : "wspólna"}</button>
            <span></span>
          </div>`)}
          <div class="warianty-lista__dol">
            <button class="link" onClick=${dodajWariant}>+ Dodaj wzór</button>
            <span class=${v.ok ? "" : "is--warn"}>Razem ${v.suma} / ${z.naklad} szt.</span>
          </div>
        </div>`}
        <${Wiecej} id="produkt" label="Spady, włókno">
          <div class="grid2">
            <${Num} label="Spady" unit="mm" value=${z.rozcinka} onChange=${(x_) => up((x) => { x.rozcinka = x_; })} hint="Odstęp netto–netto między użytkami." />
            ${!warianty && z.wzory > 1 && html`<${Num} label="Wzory (równy podział, stara wycena)" value=${z.wzory} min=${1} onChange=${(x_) => up((x) => { x.wzory = Math.max(1, Math.round(x_)); })} hint=${z.wzory > 1 ? `po ${Math.ceil(z.naklad / z.wzory)} szt.` : ""} />`}
          </div>
          <${Seg} label="Włókno w produkcie" value=${z.uzytek.wlokno} onChange=${(x_) => up((x) => { x.uzytek.wlokno = x_; })}
            options=${[["dlugi", "Wzdłuż dłuższego"], ["krotki", "Wzdłuż krótszego"], ["dowolne", "Dowolnie"]]} />
        </${Wiecej}>
      </${Podblok}>
      <${Wiecej} id="uwagi" label=${`Uwagi i wysyłka${[z.uwagiKlient?.trim() && " · dla klienta", z.uwagiProdukcja?.trim() && " · dla produkcji", z.wysylka && " · wysyłka"].filter(Boolean).join("")}`}>
        <${Area} label="Uwagi dla klienta" value=${z.uwagiKlient} onChange=${(x_) => up((x) => { x.uwagiKlient = x_; })} placeholder="np. termin realizacji 7 dni roboczych" />
        <${Area} label="Uwagi dla produkcji" value=${z.uwagiProdukcja} onChange=${(x_) => up((x) => { x.uwagiProdukcja = x_; })} placeholder="np. folia złota" />
        <${Check} label="Wysyłka" checked=${z.wysylka} onChange=${(x_) => up((x) => { x.wysylka = x_; })} />
      </${Wiecej}>
      <div class="actions">${!dodany
        ? html`<button class="btn is--primary" onClick=${dodajProdukt}>+ Dodaj produkt — awers: papier, format druku, technologie</button>`
        : html`<button class="btn" onClick=${() => setTab("A")}>Awers →</button>`}</div>`}

    ${(aktTab === "A" || aktTab === "B") && html`
      ${trybWariantow && html`<div class="wariant-naglowek">
        <${Check} label="Ta specyfikacja jest wspólna dla wszystkich wzorów" checked=${true} onChange=${(on) => up((x) => { Object.assign(x, ustawWspolna(x, on)); })} />
        <span class="note">Strona wspólna drukuje się w pełnej ilości — ${z.naklad} szt. Kolejne zakładki to wzory: każdy jest osobną stroną w druku i dzielą ilość zlecenia między siebie (razem ${v.suma} / ${z.naklad} szt.).</span>
      </div>`}
      <${SpecStrona} zs=${z} ups=${up} M=${M} C=${C} db=${db} edytujWKartotece=${edytujWKartotece} strona=${aktTab} maRewers=${maRewers || trybWariantow} wspolna=${trybWariantow} />
      ${aktTab === "B" && !kasz && html`<button class=${`link${pytaj === "rewers" ? " is--warn" : ""}`} style="justify-self:start" onClick=${dwaKlik("rewers", usunRewers)}>${pytaj === "rewers" ? "Kliknij ponownie — technologie rewersu zostaną usunięte" : "Usuń rewers (produkt jednostronny)"}</button>`}`}

    ${aktTab.startsWith("w:") && (() => {
      const id = aktTab.slice(2), i = L.findIndex((q) => q.id === id), w = L[i];
      if (!w) return null;
      const naglowek = html`<div class="wariant-naglowek">
          <div class="grid2">
            <${Txt} label="Nazwa wzoru" value=${w.nazwa} placeholder=${`Wzór ${i + 1}`} onChange=${(x_) => upW(id, (q) => ({ ...q, nazwa: x_ }))} />
            <${Num} label="Ilość tego wzoru" unit="szt." value=${w.naklad} onChange=${(x_) => upW(id, (q) => ({ ...q, naklad: Math.round(x_) }))}
              hint=${v.suma === z.naklad ? `razem ${v.suma} / ${z.naklad} szt. — zgadza się` : v.suma < z.naklad ? `razem ${v.suma} / ${z.naklad} szt. — brakuje ${z.naklad - v.suma}` : `razem ${v.suma} / ${z.naklad} szt. — o ${v.suma - z.naklad} za dużo`} />
          </div>
          ${v.suma !== z.naklad && (w.naklad || 0) + z.naklad - v.suma >= 0 && html`<button class="link" style="justify-self:start" onClick=${() => upW(id, (q) => ({ ...q, naklad: (q.naklad || 0) + z.naklad - v.suma }))}>Ustaw ${(w.naklad || 0) + z.naklad - v.suma} szt. — żeby suma zgadzała się z nakładem</button>`}
          <div class="wariant-naglowek__akcje">
            ${!trybWariantow && i === 0 ? html`<${Check} label="Ta specyfikacja jest wspólna dla wszystkich wzorów" checked=${false} onChange=${(on) => up((x) => { Object.assign(x, ustawWspolna(x, on)); })} />` : html`<span class="note">${trybWariantow ? "Osobna strona w druku — dzieli ilość zlecenia z pozostałymi wzorami." : "Własna specyfikacja tego wzoru."}</span>`}
            <span class="wariant-naglowek__btns">
              <button class="link" onClick=${() => powiel(id)}>Powiel</button>
              ${L.length > 1 && html`<button class=${`link${pytaj === "usun" ? " is--warn" : ""}`} onClick=${dwaKlik("usun", () => usunW(id))}>${pytaj === "usun" ? "Kliknij ponownie" : "Usuń"}</button>`}
            </span>
          </div>
        </div>`;
      if (trybWariantow) {
        const nowyW = (t) => ({ ...(TYPY[t].strona ? { strona: "B" } : {}), zakladka: "B", ...(t === "cyfra" ? { kolory: 4 } : {}), ...(wszystkim ? {} : { wariant: id }) });
        return html`${naglowek}
          ${kasz && html`<${Papier2Sekcja} z=${z} up=${up} db=${db} C=${C} edytujWKartotece=${edytujWKartotece} />
            <p class="f__hint">Kaszerowanie: strony wzorów drukujemy na tym papierze (wspólnym dla wzorów) i sklejamy ze stroną wspólną na jej formatce.</p>`}
          <${Podblok} tytul=${`Technologie — ${w.nazwa || `Wzór ${i + 1}`}`}>
            <${KrokiLista} z=${z} up=${up} M=${M} C=${C} filtr=${(k) => (!k.wariant && naZakladce(k, "B")) || k.wariant === id} nowy=${nowyW}
              typy=${KOLEJNOSC.filter((t) => t !== "kaszerowanie")} pusto="Strona wzoru bez zadruku. Dodaj np. druk cyfrowy." />
            <${Check} label="Nowe technologie dodawaj we wszystkich wzorach" checked=${wszystkim} onChange=${setWszystkim} />
            <p class="f__hint">${wszystkim ? "Dodana technologia trafi do każdego wzoru (opis: „wszystkie wzory”)." : `Dodana technologia będzie tylko w wariancie „${w.nazwa || `Wzór ${i + 1}`}” i liczy się od jego ilości.`}</p>
          </${Podblok}>`;
      }
      // Bez strony wspólnej: każdy wariant to osobny produkt — pełna specyfikacja (awers + rewers) w jego zakładce
      const zs = i === 0 ? z : zWariantuSpec(z, w), ups = i === 0 ? up : upWariantu(up, id);
      return html`${naglowek}
        <h3 class="strona-tytul">Awers</h3>
        <${SpecStrona} zs=${zs} ups=${ups} M=${M} C=${C} db=${db} edytujWKartotece=${edytujWKartotece} strona="A" maRewers=${true} />
        <h3 class="strona-tytul">Rewers</h3>
        <${SpecStrona} zs=${zs} ups=${ups} M=${M} C=${C} db=${db} edytujWKartotece=${edytujWKartotece} strona="B" maRewers=${true} />`;
    })()}
  </div>`;
}

// „Więcej” — rzadziej potrzebne pola schowane (Radek 17.12.2026: upraszczamy, chowamy nieistotne). Stan pamiętany.
function Wiecej({ id, label = "Więcej", children }) {
  const [open, setOpen] = useState(() => !!store.get("kk.wiecej", {})[id]);
  const tg = () => { const n = !open; setOpen(n); store.set("kk.wiecej", { ...store.get("kk.wiecej", {}), [id]: n }); };
  return html`<div class=${`wiecej${open ? " is--open" : ""}`}>
    <button class="wiecej__btn" onClick=${tg} aria-expanded=${open}><span>${open ? "−" : "+"}</span>${label}</button>
    ${open && html`<div class="wiecej__body">${children}</div>`}
  </div>`;
}
// Karta podglądu zwijana; stan pamiętany
function KartaZw({ id, title, sub, domyslnie = true, children }) {
  const [open, setOpen] = useState(() => { const s = store.get("kk.karty", {}); return id in s ? s[id] : domyslnie; });
  const tg = () => { const n = !open; setOpen(n); store.set("kk.karty", { ...store.get("kk.karty", {}), [id]: n }); };
  return html`<div class=${`card${open ? "" : " is--zw"}`}>
    <button class="card__head card__head--btn" onClick=${tg} aria-expanded=${open}><span class="card__title">${title}</span><span class="card__sub">${sub}${open ? "" : " ·  pokaż"}</span></button>
    ${open && children}
  </div>`;
}

// ===== Rysunek: arkusz z formatkami =====
function GrainLines({ w, h, axis, step = 22 }) {
  const L = [];
  if (axis === "y") for (let x = step / 2; x < w; x += step) L.push(html`<line x1=${x} y1=${0} x2=${x} y2=${h} />`);
  else for (let y = step / 2; y < h; y += step) L.push(html`<line x1=${0} y1=${y} x2=${w} y2=${y} />`);
  return html`<g stroke="#111" stroke-opacity=".07" vector-effect="non-scaling-stroke" pointer-events="none">${L}</g>`;
}
// Kolory poziomów impozycji (Radek 17.12.2026: „podgląd formatek kolorami — jak idą względem siebie”):
// formatka druku w kolorze druku (cyfra / sito), arkusz do kaszerowania i kanapka w kolorze kaszerowania,
// formatki technologii (bloki) w kolorach swoich technologii — te same kolory na arkuszu i na formatce.
// `wid` = widok rzutu: { ukryte: Set typów technologii schowanych na rysunku, ciecie: pokaż linie cięcia }.
const WID_DOMYSLNY = { ukryte: new Set(), ciecie: true };
const KOLOR_CIECIA = "#111";
const liniaCiecia = (x1, y1, x2, y2) => html`<line x1=${x1} y1=${y1} x2=${x2} y2=${y2} stroke=${KOLOR_CIECIA} stroke-width="1.1" stroke-dasharray="7 3 1.5 3" vector-effect="non-scaling-stroke" />`;
// Znaczniki introligatorskie (Radek 17.12.2026): krótkie kreski poza obszarem użytków ze spadami, w przedłużeniu każdej
// linii cięcia — tak, jak drukuje się je na formatce. xs / ys = pozycje cięć, (x0..x1, y0..y1) = obszar ze spadami.
function znacznikiCiecia(xs, ys, x0, x1, y0, y1, odsun, dl) {
  if (!(dl > 0)) return [];
  const L = (a, b, c, d) => html`<line x1=${a} y1=${b} x2=${c} y2=${d} stroke="#111" stroke-width="1.2" vector-effect="non-scaling-stroke" />`;
  return [
    ...xs.flatMap((x) => [L(x, y0 - odsun - dl, x, y0 - odsun), L(x, y1 + odsun, x, y1 + odsun + dl)]),
    ...ys.flatMap((y) => [L(x0 - odsun - dl, y, x0 - odsun, y), L(x1 + odsun, y, x1 + odsun + dl, y)]),
  ];
}
// Unikalne pozycje cięć (cięcia na styku liczymy raz)
const unikalne = (xs) => [...new Set(xs.map((v) => Math.round(v * 100) / 100))].sort((a, b) => a - b);
function koloryImpozycji(z, s, wid = WID_DOMYSLNY) {
  const T = z ? mapaTech(z) : {};
  const typDruk = T.cyfra?.on ? "cyfra" : T.sito?.on ? "sito" : T.letterpress?.on ? "letterpress" : null;
  const druk = typDruk && !wid.ukryte.has(typDruk) ? kolorTechnologii(typDruk) : "#111";
  const kaszOn = !!T.kaszerowanie?.on;
  const kasz = kaszOn && !wid.ukryte.has("kaszerowanie") ? kolorTechnologii("kaszerowanie") : null;
  return { druk, typDruk, nazwaDruk: typDruk ? TYPY[typDruk].nazwa.toLowerCase() : "", kasz, kaszOn, formatkaKanapka: !!kasz && !s.kanapki };
}
// Geometria formatki druku: pozycje jednostek (bloków albo użytków) w układzie formatki, opcjonalnie obróconej o 90°
function siatkaFormatki(s, rot) {
  const f = s.formatka;
  const W = rot ? f.h : f.w, H = rot ? f.w : f.h, nx = rot ? f.ny : f.nx, ny = rot ? f.nx : f.ny, uw = rot ? f.uh : f.uw, uh = rot ? f.uw : f.uh, G = f.gap;
  const m = (W - nx * uw - (nx - 1) * G) / 2, my = (H - ny * uh - (ny - 1) * G) / 2;
  const xs = Array.from({ length: nx }, (_, i) => m + i * (uw + G)), ys = Array.from({ length: ny }, (_, j) => my + j * (uh + G));
  return { W, H, nx, ny, uw, uh, G, m, my, xs, ys };
}
// Rysunek poziomu bloku i (formatki technologii) z zagnieżdżeniem do użytków; spad bloku przerywaną linią w jego kolorze
function rysujBlok(BL, i, x, y, r, out, wid, uzytek) {
  const p = BL[i];
  const bx = r ? p.ny : p.nx, by = r ? p.nx : p.ny, bw = r ? p.uh : p.uw, bh = r ? p.uw : p.uh, gw = p.gapWewn;
  // Spad formatki technologii (Radek 17.12.2026) — zawsze widoczny jako pas naokoło (pod użytkami), w kolorze technologii;
  // przy ukrytej technologii szary jak spad użytku
  const W0 = r ? p.h : p.w, H0 = r ? p.w : p.h, sp0 = p.spad || 0, ukr = wid.ukryte.has(p.typ);
  if (sp0 > 0) out.push(html`<rect x=${x - sp0} y=${y - sp0} width=${W0 + 2 * sp0} height=${H0 + 2 * sp0} fill=${ukr ? "#e2e2dc" : p.kolor} fill-opacity=${ukr ? 1 : 0.16} stroke=${ukr ? "none" : p.kolor} stroke-opacity=".6" stroke-dasharray="3 2" vector-effect="non-scaling-stroke" />`);
  for (let a = 0; a < bx; a++) for (let b = 0; b < by; b++) {
    const cx = x + a * (bw + gw), cy = y + b * (bh + gw);
    if (i + 1 < BL.length) { const c = BL[i + 1]; rysujBlok(BL, i + 1, cx, cy, r !== (Math.abs(c.w - p.uw) > 0.01), out, wid, uzytek); }
    else uzytek(cx, cy, bw, bh);
  }
  if (ukr) return;
  const W = W0, H = H0;
  out.push(html`<rect x=${x} y=${y} width=${W} height=${H} fill="none" stroke=${p.kolor} stroke-width=${BL.length - i + 1.2} vector-effect="non-scaling-stroke" />`);
}
// Użytek; na rysunkach formatki z napisem: Awers / Rewers / nazwa wzoru (Radek 17.12.2026). Licznik idzie w kolejności
// rysowania, więc kolejne miejsca na formatce dostają kolejne wzory (jak w rozkładzie wzorów na cyfrze).
const rysUzytek = (out, wid = WID_DOMYSLNY) => { let n = 0; return (x, y, w, h) => {
  const sp = wid.spadUz || 0;   // spad użytku (połowa rozcinki — spady sąsiadów stykają się)
  if (sp > 0) out.push(html`<rect x=${x - sp} y=${y - sp} width=${w + 2 * sp} height=${h + 2 * sp} fill="#e2e2dc" stroke="none" />`);
  out.push(html`<rect x=${x} y=${y} width=${w} height=${h} fill="#f0f0ec" stroke="#111" stroke-opacity=".5" vector-effect="non-scaling-stroke" />`);
  const t = wid.napisy && wid.etyk ? wid.etyk(n) : ""; n++;
  if (t) { const fs = Math.max(1.5, Math.min(h * 0.2, (w / Math.max(4, t.length)) * 1.5)); out.push(html`<text x=${x + w / 2} y=${y + h / 2} font-size=${fs} text-anchor="middle" dominant-baseline="central" fill="#111" fill-opacity=".72" font-family="inherit">${t}</text>`); }
}; };
// Wnętrze formatki: użytki i zagnieżdżone formatki technologii; (x0, y0) = lewy górny róg formatki, rot = obrócona o 90°
function wnetrzeFormatki(s, x0, y0, rot, wid = WID_DOMYSLNY) {
  const BL = s.bloki || [], out = [];
  const g = siatkaFormatki(s, rot);
  const rotTop = (BL.length ? Math.abs(BL[0].w - s.formatka.uw) > 0.01 : false) !== rot;
  const uz = rysUzytek(out, wid);
  for (const y of g.ys) for (const x of g.xs) {
    if (BL.length) rysujBlok(BL, 0, x0 + x, y0 + y, rotTop, out, wid, uz); else uz(x0 + x, y0 + y, g.uw, g.uh);
  }
  return { out, ...g };
}
// Znaczniki cięcia formatki druku: przy blokach w przedłużeniu cięć po zewnętrznej krawędzi spadu formatek technologii,
// przy użytkach — w przedłużeniu krawędzi netto (rozcinka > 0 → dwa znaczniki na przerwę, 0 → jeden na styku)
function cieciaFormatki(s, g) {
  const BL = s.bloki || [], spB = BL[0]?.spad || 0, spU = BL.length ? 0 : (s.formatka.gap || 0) / 2;
  const X = unikalne(g.xs.flatMap((x) => [x - spB, x + g.uw + spB])), Y = unikalne(g.ys.flatMap((y) => [y - spB, y + g.uh + spB]));
  const zew = spB || spU;   // zewnętrzny spad obszaru
  const x0 = g.xs[0] - zew, x1 = g.xs[g.xs.length - 1] + g.uw + zew, y0 = g.ys[0] - zew, y1 = g.ys[g.ys.length - 1] + g.uh + zew;
  const wolne = Math.min(x0, y0, g.W - x1, g.H - y1);
  const odsun = Math.min(2, Math.max(0.5, wolne * 0.3)), dl = Math.min(5, Math.max(1.5, wolne - odsun - 0.3));
  return znacznikiCiecia(X, Y, x0, x1, y0, y1, odsun, dl);
}
function ArkuszSVG({ plan, s, M, z, kadr = null, wid = WID_DOMYSLNY }) {
  const A = plan.arkusz, f = s.formatka, K = koloryImpozycji(z, s, wid);
  const ob = s.ciecia.arkusz === 0 ? 0 : M.gilotyna.obciecieArkusza; // arkusz = formatka → bez obcinania
  const showItems = s.uzytkiNaArkusz <= 2500;
  const vb = kadr ? `${ob + kadr.x - 3} ${ob + kadr.y - 3} ${kadr.w + 6} ${kadr.h + 6}` : `-2 -2 ${A.w + 4} ${A.h + 4}`;
  const ciecia = [];
  if (wid.ciecie && s.ciecia.arkusz !== 0) {
    if (ob > 0) ciecia.push(html`<rect x=${ob} y=${ob} width=${A.w - 2 * ob} height=${A.h - 2 * ob} fill="none" stroke=${KOLOR_CIECIA} stroke-dasharray="7 3 1.5 3" vector-effect="non-scaling-stroke" />`);
    const R = s.kanapki && !kadr ? s.kanapki.uklad : s.uklad;
    for (const p of R) ciecia.push(html`<rect x=${ob + p.x} y=${ob + p.y} width=${p.w} height=${p.h} fill="none" stroke=${KOLOR_CIECIA} stroke-width="1.1" stroke-dasharray="7 3 1.5 3" vector-effect="non-scaling-stroke" />`);
  }
  return html`<svg viewBox=${vb} role="img" aria-label=${kadr ? "Arkusz do kaszerowania" : "Rzut arkusza bazowego"}>
    <defs><pattern id="hatch" patternUnits="userSpaceOnUse" width="7" height="7" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="7" stroke="#d6d6d0" stroke-width="1.6" /></pattern></defs>
    <rect x="0" y="0" width=${A.w} height=${A.h} fill="url(#hatch)" stroke="#111" vector-effect="non-scaling-stroke" />
    ${!wid.ciecie && html`<rect x=${ob} y=${ob} width=${A.w - 2 * ob} height=${A.h - 2 * ob} fill="none" stroke="#77776f" stroke-dasharray="4 3" vector-effect="non-scaling-stroke" />`}
    ${s.uklad.map((p) => {
      const x = ob + p.x, y = ob + p.y;
      const wn = !f.netto && showItems ? wnetrzeFormatki(s, x, y, p.rot, wid).out : [];
      return html`<g><rect x=${x} y=${y} width=${p.w} height=${p.h} fill=${p.rot ? "#e9e9e4" : "#fff"} stroke="none" />${wn}
        ${K.formatkaKanapka && html`<rect x=${x} y=${y} width=${p.w} height=${p.h} fill="none" stroke=${K.kasz} stroke-width="4" vector-effect="non-scaling-stroke" />`}
        <rect x=${x} y=${y} width=${p.w} height=${p.h} fill="none" stroke=${f.netto ? "#111" : K.druk} stroke-width=${K.formatkaKanapka ? 4 : 2} stroke-dasharray=${K.formatkaKanapka ? "9 9" : "none"} vector-effect="non-scaling-stroke" /></g>`;
    })}
    ${s.kanapki && s.kanapki.uklad.map((k) => html`<rect x=${ob + k.x} y=${ob + k.y} width=${k.w} height=${k.h} fill="none" stroke=${K.kasz || "#111"} stroke-width="3" stroke-dasharray="10 5" vector-effect="non-scaling-stroke" />`)}
    ${ciecia}
    <${GrainLines} w=${A.w} h=${A.h} axis=${A.grain} />
  </svg>`;
}
// Rzut formatki druku: ten sam rysunek wnętrza co na arkuszu, w powiększeniu, z liniami cięcia na jednostki
function FormatkaSVG({ s, grainAxis, z, wid = WID_DOMYSLNY }) {
  const f = s.formatka, K = koloryImpozycji(z, s, wid);
  const BLf = s.bloki || [];
  const g = wnetrzeFormatki(s, 0, 0, false, { ...wid, napisy: true, spadUz: (BLf.length ? BLf[BLf.length - 1].gapWewn : f.gap || 0) / 2 });
  return html`<svg viewBox=${`-3 -3 ${f.w + 6} ${f.h + 6}`} role="img" aria-label="Rzut formatki">
    <rect x="0" y="0" width=${f.w} height=${f.h} fill="#fff" stroke="none" />
    ${K.formatkaKanapka && html`<rect x="0" y="0" width=${f.w} height=${f.h} fill="none" stroke=${K.kasz} stroke-width="5" vector-effect="non-scaling-stroke" />`}
    <rect x="0" y="0" width=${f.w} height=${f.h} fill="none" stroke=${f.netto ? "#111" : K.druk} stroke-width=${K.formatkaKanapka ? 5 : 1.8} stroke-dasharray=${K.formatkaKanapka ? "10 10" : "none"} vector-effect="non-scaling-stroke" />
    ${!f.netto && !wid.ciecie && html`<rect x=${g.m} y=${g.my} width=${f.w - 2 * g.m} height=${f.h - 2 * g.my} fill="none" stroke="#77776f" stroke-dasharray="4 3" vector-effect="non-scaling-stroke" />`}
    ${g.out}
    ${!f.netto && wid.ciecie && cieciaFormatki(s, g)}
    <${GrainLines} w=${f.w} h=${f.h} axis=${grainAxis} step=${Math.max(6, Math.min(f.w, f.h) / 14)} />
  </svg>`;
}
// Przełączniki widoku rzutu: linie cięcia i każda technologia (pokaż / ukryj na rysunkach); jednocześnie legenda
function PrzelacznikiRzutu({ s, z, wid, setWid }) {
  const K = koloryImpozycji(z, s);
  const tech = [];
  if (K.typDruk) tech.push({ typ: K.typDruk, k: kolorTechnologii(K.typDruk), t: `formatka druku (${K.nazwaDruk})` });
  if (K.kaszOn) tech.push({ typ: "kaszerowanie", k: kolorTechnologii("kaszerowanie"), t: s.kanapki ? "arkusz do kaszerowania" : "kaszerowanie — wspólna formatka", kan: !!s.kanapki });
  for (const b of s.bloki || []) if (!tech.some((t) => t.typ === b.typ)) tech.push({ typ: b.typ, k: b.kolor, t: `formatka: ${TYPY[b.typ].nazwa.toLowerCase()} (${b.n} uż., spad ${mm(b.spad)} mm)` });
  const przelacz = (typ) => { const u = new Set(wid.ukryte); u.has(typ) ? u.delete(typ) : u.add(typ); setWid({ ...wid, ukryte: u }); };
  return html`<div class="rzut-przel" role="group" aria-label="Pokaż na rysunku">
    <button class=${`rzut-przel__btn${wid.ciecie ? " is--on" : ""}`} aria-pressed=${wid.ciecie} onClick=${() => setWid({ ...wid, ciecie: !wid.ciecie })}><i class="is--ciecie"></i>znaczniki cięcia</button>
    ${tech.map((t) => html`<button class=${`rzut-przel__btn${wid.ukryte.has(t.typ) ? "" : " is--on"}`} aria-pressed=${!wid.ukryte.has(t.typ)} style=${`--k:${t.k}`} onClick=${() => przelacz(t.typ)}><i class=${t.kan ? "is--kan" : ""}></i>${t.t}</button>`)}
    <span class="rzut-przel__info"><i class="is--uz"></i>użytek</span><span class="rzut-przel__info"><i class="is--spad"></i>spad</span><span class="rzut-przel__info"><i class="is--grain"></i>włókno</span>
  </div>`;
}
// Formatka technologii osobno: rdzeń, spad naokoło i linie cięcia do następnego poziomu (najpierw obcięcie spadu, potem
// cięcie na jednostki — na styku jedno cięcie, przez rozcinkę dwa)
function BlokSVG({ s, i, wid = WID_DOMYSLNY }) {
  const BL = s.bloki, p = BL[i], out = [], sp = p.spad || 0;
  rysujBlok(BL, i, 0, 0, false, out, wid, rysUzytek(out, { ...wid, napisy: true, spadUz: BL[BL.length - 1].gapWewn / 2 }));
  const znaczniki = [];
  if (wid.ciecie) {
    // cięcia: obcięcie spadu formatki (krawędzie rdzenia) + cięcia między jednostkami (po ich spadach, jeśli są blokami)
    const nast = BL[i + 1], spN = nast?.spad || 0;
    const xs = unikalne([0, p.w, ...Array.from({ length: p.nx }, (_, a) => a * (p.uw + p.gapWewn)).flatMap((x) => [x - spN, x + p.uw + spN])]).filter((x) => x >= -0.01 && x <= p.w + 0.01);
    const ys = unikalne([0, p.h, ...Array.from({ length: p.ny }, (_, b) => b * (p.uh + p.gapWewn)).flatMap((y) => [y - spN, y + p.uh + spN])]).filter((y) => y >= -0.01 && y <= p.h + 0.01);
    znaczniki.push(...znacznikiCiecia(xs, ys, -sp, p.w + sp, -sp, p.h + sp, 1.5, 4));
  }
  const pad = sp + (wid.ciecie ? 6.5 : 2);
  return html`<svg viewBox=${`${-pad} ${-pad} ${p.w + 2 * pad} ${p.h + 2 * pad}`} role="img" aria-label="Formatka technologii">${out}${znaczniki}</svg>`;
}
function UzytekSVG({ z, wid = WID_DOMYSLNY }) {
  const w = z.uzytek.w, h = z.uzytek.h, sp = Math.max(0, (z.rozcinka || 0) / 2), pad = sp + (wid.ciecie ? 7 : 2);
  return html`<svg viewBox=${`${-pad} ${-pad} ${w + 2 * pad} ${h + 2 * pad}`} role="img" aria-label="Użytek">
    ${sp > 0 && html`<rect x=${-sp} y=${-sp} width=${w + 2 * sp} height=${h + 2 * sp} fill="#e2e2dc" stroke="none" />`}
    <rect x="0" y="0" width=${w} height=${h} fill="#f0f0ec" stroke="#111" stroke-opacity=".6" stroke-width="1" vector-effect="non-scaling-stroke" />
    ${wid.ciecie && znacznikiCiecia([0, w], [0, h], -sp, w + sp, -sp, h + sp, 1.5, 4.5)}
    ${wid.etyk && html`<text x=${w / 2} y=${h / 2} font-size=${Math.min(h * 0.2, w * 0.12)} text-anchor="middle" dominant-baseline="central" fill="#111" fill-opacity=".72">${wid.etyk(0)}</text>`}
  </svg>`;
}
// Napisy na użytkach: bez wzorów — strona otwartej zakładki (Awers / Rewers); z wzorami — nazwa wzoru na jego miejscach
// (cyfra: wzory mieszane na formatce, miejsca z rozkładu; bez cyfry każdy wzór na własnych formatkach — pokazujemy pierwszy)
function etykietyUzytkow(z, s, strona) {
  const P = s?.wzory?.pozycje || [];
  if (z.wzoryRozne && P.length) {
    if (s.wzory.mieszane && s.wzory.ukladow === 1) { const L = []; P.forEach((p) => { for (let i = 0; i < (p.miejsc || 0); i++) L.push(p.nazwa); }); return (i) => L[i] || ""; }
    return () => P[0]?.nazwa || "";
  }
  return () => strona || "Awers";
}
// Impozycja krok po kroku (Radek 17.12.2026): arkusz → [kanapka] → formatka druku → formatki technologii → użytek.
// Każdy krok: rysunek w kolorach technologii, linie cięcia do następnego kroku, co się na nim dzieje i ile cięć.
function PoziomyImpozycji({ plan, s, M, z, wid }) {
  const K = koloryImpozycji(z, s, wid), BL = s.bloki || [];
  if (s.formatka.netto) return null;
  const S = sciezkaLiczona(z).filter((k) => !k.wariant);
  const typyBlokow = new Set(BL.map((b) => b.typ));
  const naFormatce = S.filter((k) => !typyBlokow.has(k.typ) && !["ciecie", "edycja", "kaszerowanie"].includes(k.typ) && KOLEJNOSC.indexOf(k.typ) < KOLEJNOSC.indexOf("ciecie")).map((k) => nazwaKroku(k).toLowerCase());
  const cb = s.ciecia.bloki || [];
  const poz = [];
  poz.push({ k: "#111", t: `Arkusz ${plan.arkusz.w} × ${plan.arkusz.h}`, co: s.ciecia.arkusz === 0 ? "arkusz = formatka, bez cięcia" : `cięcie na ${s.kanapki ? `${s.kanapki.naArkusz} ${odm(s.kanapki.naArkusz, "arkusz", "arkusze", "arkuszy")} do kaszerowania` : `${s.formatek.naArkusz} ${odm(s.formatek.naArkusz, "formatkę", "formatki", "formatek")}`}`, el: html`<${ArkuszSVG} plan=${plan} s=${s} M=${M} z=${z} wid=${wid} />` });
  if (s.kanapki) poz.push({ k: K.kasz || "#111", t: `Arkusz do kaszerowania ${mm(s.kanapki.w)} × ${mm(s.kanapki.h)}`, co: `kaszerowanie papieru 1 z papierem 2, potem cięcie na ${s.kanapki.formatekNaKanapce} ${odm(s.kanapki.formatekNaKanapce, "formatkę", "formatki", "formatek")}`, el: html`<${ArkuszSVG} plan=${plan} s=${s} M=${M} z=${z} kadr=${s.kanapki.uklad[0]} wid=${wid} />` });
  poz.push({ k: K.formatkaKanapka ? K.kasz : K.druk, k2: K.formatkaKanapka ? K.druk : null, t: `Formatka druku ${mm(s.formatka.w)} × ${mm(s.formatka.h)}`,
    co: `${[...naFormatce, K.formatkaKanapka ? "kaszerowanie (wspólna formatka)" : null].filter(Boolean).join(", ") || "formatka"}; cięcie na ${BL.length ? `${s.formatka.nx * s.formatka.ny} ${odm(s.formatka.nx * s.formatka.ny, "formatkę", "formatki", "formatek")} ${TYPY[BL[0].typ].nazwa.toLowerCase()}` : `${s.formatka.uzytkow} uż.`} (${s.ciecia.formatka} ${odm(s.ciecia.formatka, "cięcie", "cięcia", "cięć")})`,
    el: html`<${FormatkaSVG} s=${s} grainAxis=${grainInFormatka(plan, s)} z=${z} wid=${wid} />` });
  BL.forEach((b, i) => { const c = cb.find((x) => x.krok === b.krok); poz.push({ k: b.kolor, t: `Formatka: ${TYPY[b.typ].nazwa.toLowerCase()} ${mm(b.w)} × ${mm(b.h)}, ze spadem ${mm(b.spad)} mm: ${mm(b.w + 2 * b.spad)} × ${mm(b.h + 2 * b.spad)}`,
    co: `${TYPY[b.typ].nazwa.toLowerCase()} na ${b.n} uż. (${b.nx} × ${b.ny}); obcięcie spadu i cięcie na ${i + 1 < BL.length ? `formatki ${TYPY[BL[i + 1].typ].nazwa.toLowerCase()}` : "użytki"}${c ? ` (${c.linii} ${odm(c.linii, "cięcie", "cięcia", "cięć")})` : ""}`, el: html`<${BlokSVG} s=${s} i=${i} wid=${wid} />` }); });
  poz.push({ k: "#111", t: `Użytek ${mm(z.uzytek.w)} × ${mm(z.uzytek.h)}`, co: `netto${z.rozcinka > 0 ? `, spady ${mm(z.rozcinka / 2)} mm na stronę` : ""} · nakład ${z.naklad} szt.`, el: html`<${UzytekSVG} z=${z} wid=${wid} />` });
  return html`<ol class="kroki-imp">
    ${poz.map((p, i) => html`<li class="kroki-imp__el" style=${`--k:${p.k}`}>
      <div class="kroki-imp__rys">${p.el}</div>
      <div class="kroki-imp__opis"><span class="kroki-imp__nr">${i + 1}</span><b><i style=${`border-color:${p.k}${p.k2 ? `;box-shadow:inset 0 0 0 2px ${p.k2}` : ""}`}></i>${p.t}</b><span>${p.co}</span></div>
    </li>`)}
  </ol>`;
}
const KOLOR_FORMATKI = "#257de0";   // formatka druku = kolor druku cyfrowego (KOLORY_TECHNOLOGII.paleta[0])

// Kierunek włókna w formatce (w jej własnym układzie): formatki nieobrócone dziedziczą oś arkusza
const grainInFormatka = (plan, s) => { const p = s.uklad.find((q) => !q.rot) || s.uklad[0]; return p.rot ? (plan.arkusz.grain === "x" ? "y" : "x") : plan.arkusz.grain; };
const bokWlokna = (w, h, axis) => (axis === "x" ? w : h);

// Odmiana: 1 kanapka, 2 kanapki, 5 kanapek
const odm = (n, j, m, d) => (n === 1 ? j : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 10 || n % 100 >= 20) ? m : d);
// Strona kanapki w karcie cięcia (kaszerowanie: A = papier 1, B = papier 2)
const stronaK = (T, t) => (T.kaszerowanie?.on ? ` — ${t?.strona === "B" ? "strona B (papier 2)" : t?.strona === "AB" ? "obie strony" : "strona A (papier 1)"}` : "");
// ===== Karta cięcia: kroki dla operatora =====
function Karta({ z, plan, s, M }) {
  const f = s.formatka, A = plan.arkusz, T = mapaTech(z);
  const g = grainInFormatka(plan, s);
  const kroki = [];
  const bezCiecia = s.ciecia.arkusz === 0;
  kroki.push([`Arkusz ${A.w} × ${A.h} mm, włókno ∥ boku ${A.grain === "x" ? A.w : A.h} mm${bezCiecia ? " — drukujemy na całym arkuszu" : ` — obciąć krawędzie po ${M.gilotyna.obciecieArkusza} mm`}`, `${s.arkuszy} ark.`]);
  const K = s.kanapki;
  if (K) {
    const P2 = s.papier2;
    kroki.push([`Pociąć arkusz na ${K.naArkusz} ${K.naArkusz === 1 ? "arkusz" : "arkusze"} do kaszerowania ${mm(K.w)} × ${mm(K.h)} mm (${K.n} × ${K.m}) — ${P2 && !P2.jakPapier1 ? "papier 1" : "papier 1 i papier 2 osobno"}`, `${s.ciecia.arkusz} cięć / stos`]);
    if (P2 && !P2.jakPapier1) kroki.push([`Papier 2: arkusz ${P2.arkusz.w} × ${P2.arkusz.h} mm → ${P2.naArkusz} × ${mm(K.w)} × ${mm(K.h)} mm${P2.wloknoZgodne ? ", włókno jak w papierze 1" : " — UWAGA: włókno w poprzek"}`, `${P2.arkuszy} ark. · ${s.ciecia.arkusz2} cięć / stos`]);
    kroki.push([`Kaszerowanie: papier 1 + papier 2 → kanapki ${mm(K.w)} × ${mm(K.h)} mm`, `${K.zArkuszy} kanapek`]);
    if (!f.netto) kroki.push([`Pociąć kanapki na formatki ${mm(f.w)} × ${mm(f.h)} mm (${K.formatekNaKanapce} z kanapki); włókno ∥ boku ${mm(bokWlokna(f.w, f.h, g))} mm`, `${s.ciecia.kanapka} cięć / stos`]);
  }
  if (!K && !f.netto && !bezCiecia) kroki.push([`Pociąć na formatki ${mm(f.w)} × ${mm(f.h)} mm (${s.formatek.naArkusz} z arkusza${s.uklad.some((p) => p.rot) && s.uklad.some((p) => !p.rot) ? ", w dwóch orientacjach" : ""}); włókno ∥ boku ${mm(bokWlokna(f.w, f.h, g))} mm`, `${s.ciecia.arkusz} cięć / stos`]);
  // Kaszerowanie z cyfrą (ustalone 10.12.2026): każdy papier drukujemy osobno, jednostronnie, potem kaszerujemy formatki;
  // uszlachetnienia (sito, tłoczenie, letterpress) — po kaszerowaniu
  if (T.kaszerowanie.on && !K) {
    const P2 = s.papier2;
    if (P2 && !P2.jakPapier1) kroki.push([`Papier 2: arkusz ${P2.arkusz.w} × ${P2.arkusz.h} mm → ${P2.naArkusz} formatek ${mm(f.w)} × ${mm(f.h)} mm${P2.wloknoZgodne ? ", włókno jak w papierze 1" : " — UWAGA: włókno w poprzek"}`, `${P2.arkuszy} ark. · ${s.ciecia.arkusz2} cięć / stos`]);
    if (T.cyfra.on) {
      const st = T.cyfra.strona || "A", n2 = P2 ? (P2.jakPapier1 ? P2.arkuszy * s.formatek.naArkusz : P2.arkuszy * (P2.naArkusz || 0)) : s.formatek.zArkuszy;
      if (st !== "B") kroki.push([`${M.cyfra.nazwa}: papier 1 (strona A), ${T.cyfra.kolor}${s.cyfra ? `, krawędź wiodąca ${mm(s.cyfra.krawedz)} mm` : ""}`, `${s.formatek.zArkuszy} przel.`]);
      if (st !== "A") kroki.push([`${M.cyfra.nazwa}: papier 2 (strona B), ${T.cyfra.kolor}${s.cyfra ? `, krawędź wiodąca ${mm(s.cyfra.krawedz)} mm` : ""}`, `${n2} przel.`]);
    }
    kroki.push([`Kaszerowanie formatek ${mm(f.w)} × ${mm(f.h)} mm (papier 1 + papier 2${T.cyfra.on ? ", zadrukiem na zewnątrz" : ""})`, `${s.formatek.zArkuszy} kanapek`]);
  }
  // Dalej w kolejności ŚCIEŻKI (17.12.2026). Przed krokiem z własną formatką — cięcie na jego formatki (impozycja w impozycji):
  // pierwsza formatka technologii z formatki druku (siatka + margines), kolejne z formatki poprzedniej technologii.
  const S = sciezkaLiczona(z).filter((k) => !k.wariant);
  const BL = s.bloki || [];
  const cb = s.ciecia.bloki || [];
  const nazwaBl = (typ) => TYPY[typ]?.nazwa.toLowerCase();
  const naBlok = (k) => { const p = BL.find((b) => b.krok === k.id); return p ? Math.ceil(s.wydrukowane / p.n) : 0; };
  for (const k of S) {
    const iB = BL.findIndex((b) => b.krok === k.id);
    if (iB === 0) kroki.push([`Formatka druku → formatki: ${nazwaBl(k.typ)} ${mm(BL[0].w)} × ${mm(BL[0].h)} mm (${BL[0].n} uż.): siatka ${f.nx} × ${f.ny}${f.margin > 0 ? `, odciąć margines ${mm(f.margin)} mm` : ""}, cięcie przez rozcinkę ${mm(BL[0].gap)} mm`, `${s.ciecia.formatka} cięć / stos`]);
    else if (iB > 0) { const c = cb.find((x) => x.krok === BL[iB - 1].krok); kroki.push([`Formatka: ${nazwaBl(BL[iB - 1].typ)} → formatki: ${nazwaBl(k.typ)} ${mm(BL[iB].w)} × ${mm(BL[iB].h)} mm (${BL[iB].n} uż.), cięcie przez rozcinkę ${mm(BL[iB].gap)} mm`, `${c?.linii ?? 0} cięć / stos`]); }
    const nb = naBlok(k);
    switch (k.typ) {
      case "cyfra": if (s.cyfra && !T.kaszerowanie?.on) kroki.push([`${M.cyfra.nazwa}: ${k.kolor}, krawędź wiodąca ${mm(s.cyfra.krawedz)} mm, przebieg ${mm(s.cyfra.dlugosc)} mm${s.cyfra.bypass ? " — bypass" : z.papier.gram > M.cyfra.gramMaxSzuflady ? " — bypass / OHCF" : ""}`, `${s.formatek.zArkuszy} przel.`]); break;
      case "kaszerowanie": case "edycja": break;
      case "sito": kroki.push([`Sitodruk ${nb ? `na formatce sitodruku (${BL[iB].n} uż.)` : `na formatce (${f.uzytkow} uż.)`}, ${String(k.rodzaj).toLowerCase()}${stronaK(T, k)}`, `${(nb || s.formatek.zArkuszy) * (k.ustawien || 1)} przel.`]); break;
      case "tloczenie": {
        if (nb) { kroki.push([`Tłoczenie na formatce tłoczenia (${BL[iB].n} uż.)${stronaK(T, k)}`, `${nb} uderz.`]); break; }
        const mt = k.montaz || 1;
        if (k.naSpad || f.uzytkow <= M.tloczenie.montazMax) kroki.push([f.uzytkow <= M.tloczenie.montazMax ? `Tłoczenie na formatce (${f.uzytkow} uż.) — przed cięciem na netto${stronaK(T, k)}` : `Impozycja w impozycji: dociąć formatkę na pola po ${mt} uż. z zapasem (przez środek wycinki), tłoczyć${stronaK(T, k)}, potem cięcie na netto`, `${Math.ceil(s.wydrukowane / Math.min(mt, f.uzytkow))} uderz.`]);
        else kroki.push([`Tłoczenie na gotowych użytkach netto (po cięciu)${stronaK(T, k)}`, `${s.wydrukowane} uderz.`]);
        break;
      }
      case "letterpress": kroki.push([`Letterpress${nb ? ` na formatce letterpressu (${BL[iB].n} uż.)` : ""}${stronaK(T, k)}`, `${nb || s.wydrukowane} odb.`]); break;
      case "sztancowanie": kroki.push([`Sztancowanie ${nb ? `formatek sztancy (${BL[iB].n} uż.)` : "formatek"}`, `${nb || s.formatek.zArkuszy} uderz.`]); break;
      case "ciecie": {
        if (f.netto) break;
        if (BL.length) { const ost = BL[BL.length - 1], c = cb.find((x) => x.krok === ost.krok); kroki.push([`Formatka: ${nazwaBl(ost.typ)} → użytki: ${ost.nx} × ${ost.ny}, ${ost.gapWewn > 0 ? `cięcie przez spady ${mm(ost.gapWewn)} mm` : "jedno cięcie na styku"}`, `${c?.linii ?? 0} cięć / stos`]); }
        else kroki.push([`Formatka → użytki: siatka ${f.nx} × ${f.ny}, ${f.margin > 0 ? `odciąć margines ${mm(f.margin)} mm, ` : ""}${f.gap > 0 ? `cięcie przez rozcinkę ${mm(f.gap)} mm (2 cięcia na przerwę)` : "użytki bez rozcinki — jedno cięcie na styku"}`, `${s.ciecia.formatka} cięć / stos`]);
        break;
      }
      default: kroki.push([`${TYPY[k.typ]?.nazwa || k.typ}${stronaK(T, k)}`, ""]);
    }
  }
  kroki.push([`Gotowe użytki ${mm(z.uzytek.w)} × ${mm(z.uzytek.h)} mm`, `${s.wydrukowane} szt. (zamówione ${z.naklad})`]);
  return html`<ol class="steps">${kroki.map(([t, n], i) => html`<li><span>${i + 1}</span><span>${t}</span><span>${n}</span></li>`)}</ol>
    ${z.uwagiProdukcja?.trim() && html`<div class="uwagi"><b>Uwagi dla produkcji</b><span>${z.uwagiProdukcja.trim()}</span></div>`}`;
}

// ===== Matryca decyzji =====
function Macierz({ cmp, sel, setSel, all, setAll }) {
  const wyr = wyroznione(cmp);
  const rows = all ? cmp.lista.map((s) => ({ s, role: wyr.find((w) => w.s === s)?.role || [] })) : wyr;
  // wybrana formatka zawsze na górze listy
  if (all && cmp.wybrana) { const i = rows.findIndex((r) => r.s === cmp.wybrana); const [w] = rows.splice(i, 1); rows.unshift(w); }
  const best = cmp.best;
  return html`<table class="tbl">
    <thead><tr><th>Formatka</th><th>Z arkusza</th><th>Arkuszy</th><th>Formatek</th><th>Cięć</th><th>Papier</th><th>Netto</th><th>Różnica</th></tr></thead>
    <tbody>${rows.map(({ s, role }) => html`<tr class=${s.id === sel ? "is--on" : ""} onClick=${() => setSel(s.id)}>
      <td>${role.map((r) => html`<span class=${`tag${r === "najtańsza sugestia" ? " is--best" : r === "wybrana" ? " is--manual" : ""}`}>${r}</span>`)}<span>${mm(s.formatka.w)} × ${mm(s.formatka.h)}</span>
        <small>${s.wybrana ? `${s.formatka.wlokno === "dlugie" ? "LG" : "SG"} · ` : ""}${s.formatka.netto ? "cięcie od razu na netto" : `${s.formatka.nx} × ${s.formatka.ny} = ${s.formatka.uzytkow} uż.`}${s.cyfra?.bypass ? " · bypass" : ""}</small></td>
      <td>${s.formatek.naArkusz} × ${s.formatka.uzytkow}<small>${s.uzytkiNaArkusz} uż. · ${pct(s.wykorzystanie)}</small></td>
      <td>${s.arkuszy}</td>
      <td>${s.formatek.zArkuszy}</td>
      <td>${s.ciecia.arkusz + (s.ciecia.kanapka || 0) + s.ciecia.formatka}<small>${s.kanapki ? `${s.kanapki.zArkuszy} kanapek` : s.ciecia.stosyArkusz + s.ciecia.stosyFormatka > 2 ? `stosy ${s.ciecia.stosyArkusz} + ${s.ciecia.stosyFormatka}` : "1 stos"}</small></td>
      <td>${zl(s.wycena.papier)}</td>
      <td><b>${zl(s.wycena.netto)}</b></td>
      <td><span class=${`delta${s.roznica > 0 ? " is--plus" : ""}`}>${s.id === best.id || !s.roznica ? "—" : signed(s.roznica, " zł", (v) => fmtZl.format(v))}</span></td>
    </tr>`)}</tbody>
  </table>
  <p class="note" style="margin-top:10px">${all ? html`Wszystkie układy: ${cmp.lista.length}. ` : ""}<button class="link" onClick=${() => setAll(!all)}>${all ? "Pokaż tylko wyróżnione" : `Pokaż wszystkie (${cmp.lista.length})`}</button></p>`;
}
// Opis kompromisu: wskazana formatka względem najtańszej sugestii (z przyciskiem „przyjmij”), sugestia względem wskazanej
function Kompromis({ s, cmp, przyjmij }) {
  const ref = cmp.wybrana && s !== cmp.wybrana ? cmp.wybrana : !cmp.wybrana && s !== cmp.best ? cmp.best : s.wybrana && cmp.best ? cmp.best : null;
  if (!ref) return null;
  const d = { netto: Math.round((s.wycena.netto - ref.wycena.netto) * 100) / 100, arkuszy: s.arkuszy - ref.arkuszy, formatek: s.formatek.zArkuszy - ref.formatek.zArkuszy };
  const parts = [d.arkuszy && `${signed(d.arkuszy)} ark. bazowych`, d.formatek && `${signed(d.formatek)} formatek (${d.formatek > 0 ? "więcej przelotów i pracy ręcznej" : "mniej przelotów i pracy ręcznej"})`].filter(Boolean);
  const kto = s.wybrana ? "Wskazana formatka względem najtańszej sugestii" : cmp.wybrana ? "Ta sugestia względem wskazanej formatki" : "Ten układ względem najtańszego";
  return html`<div class="tradeoff"><b>${kto}</b>
    <span>${parts.join(" · ") || "ta sama liczba arkuszy i formatek"} → <span class=${`delta ${d.netto > 0 ? "is--plus" : d.netto < 0 ? "is--minus" : ""}`}>${signed(d.netto, " zł", (v) => fmtZl.format(v))} netto</span></span>
    ${!s.wybrana && html`<span><button class="btn" style="margin-top:6px" onClick=${() => przyjmij(s)}>Przyjmij jako formatkę do druku</button></span>`}
    ${s.wybrana && cmp.best && d.netto > 0 && html`<span><button class="btn" style="margin-top:6px" onClick=${() => przyjmij(cmp.best)}>Przyjmij najtańszą sugestię (${mm(cmp.best.formatka.w)} × ${mm(cmp.best.formatka.h)})</button></span>`}
  </div>`;
}

// Wariant wyceny z formularza — ta sama ścieżka w podglądzie wyceny i w zleceniu (rzut cięcia dla produkcji)
function policzWariant(z, M, C, sel = null) {
  const plan = planuj(z, M);
  const F = z.formatka;
  const wyb = F.tryb === "wybrana" ? wariantFormatki(z, M, plan, { ...F, nx: F.siatka ? F.nx : 0, ny: F.siatka ? F.ny : 0, urot: F.siatka ? F.urot : "auto" }) : null;
  const cmp = porownaj(z, plan, C, wyb);
  const s = cmp.lista.find((x) => x.id === sel) || cmp.wybrana || cmp.best;
  return { plan, wyb, cmp, s };
}

// Podgląd dla wyceny z wariantami: grupa otwartej zakładki + pozostałe grupy (łączna cena, papier ze wszystkich)
function PodgladGrup({ z, up, tab, M, C, mag, onCena }) {
  const strona = tab === "B" ? "Rewers" : "Awers";
  const grupy = useMemo(() => grupyProdukcji(z), [z]);
  const akt = tab.startsWith("w:") ? grupaWariantu(z, tab.slice(2)) : grupy.find((g) => g.id === "wspolna") || grupy[0];
  const inne = useMemo(() => grupy.filter((g) => g.id !== akt.id).map((g) => { try { const r = policzWariant(g.z, M, C); return r.s ? { grupa: g, s: r.s } : null; } catch { return null; } }).filter(Boolean), [grupy, akt.id, M, C]);
  if (z.produktDodany === false && !z.wzoryRozne) return html`<div class="preview"><div class="preview__scroll"><p class="empty">Uzupełnij informacje wstępne i kliknij „+ Dodaj produkt” — tu pojawi się impozycja i wycena.</p></div></div>`;
  const upG = akt.id === "wspolna" ? up : upWariantu(up, akt.id);
  return html`<${Podglad} z=${akt.z} up=${upG} zPelne=${z} upPelne=${up} grupa=${akt} inne=${inne} M=${M} C=${C} mag=${mag} onCena=${onCena} strona=${strona} />`;
}

function Podglad({ z, up, M, C, mag, onCena, zPelne = z, upPelne = up, grupa = null, inne = [], strona = "Awers" }) {
  // Widok rzutu (Radek 17.12.2026): linie cięcia i technologie do pokazania / ukrycia, pamiętane w kk.rzut
  const [widZ, setWidZ] = useState(() => { const r = store.get("kk.rzut", {}); return { ukryte: new Set(r.ukryte || []), ciecie: r.ciecie !== false }; });
  const setWid = (w) => { setWidZ(w); store.set("kk.rzut", { ukryte: [...w.ukryte], ciecie: w.ciecie }); };
  const plan = useMemo(() => planuj(z, M), [z, M]);
  const F = z.formatka;
  const wyb = useMemo(() => (F.tryb === "wybrana" ? wariantFormatki(z, M, plan, { ...F, nx: F.siatka ? F.nx : 0, ny: F.siatka ? F.ny : 0, urot: F.siatka ? F.urot : "auto" }) : null), [z, M, plan]);
  const cmp = useMemo(() => porownaj(z, plan, C, wyb), [z, plan, C, wyb]);
  const [sel, setSel] = useState(null);
  const [all, setAll] = useState(false);
  useEffect(() => setSel(null), [F.tryb, F.w, F.h, F.wlokno]);
  const s = cmp.lista.find((x) => x.id === sel) || cmp.wybrana || cmp.best;
  const wid = { ...widZ, etyk: etykietyUzytkow(z, s, strona) };
  // Cena trafia do listy wycen roboczych (ostatnio policzona, bez przeliczania listy)
  const razem = s && inne.length ? polaczWyceny([{ grupa: grupa || { id: "wspolna", nazwa: "", z }, wycena: s.wycena }, ...inne.map((r) => ({ grupa: r.grupa, wycena: r.s.wycena }))], C) : null;
  const nettoRazem = razem ? razem.netto : s?.wycena.netto;
  useEffect(() => { onCena?.(s ? Math.round(nettoRazem * 100) / 100 : null); }, [nettoRazem]);
  // „Przyjmij”: sugestia kalkulatora staje się wskazaną formatką (wymiar + włókno)
  const przyjmij = (x) => { up((n) => { const fm = FORMATKI.find((f) => (f[2] === x.formatka.w && f[3] === x.formatka.h) || (f[2] === x.formatka.h && f[3] === x.formatka.w)); n.formatka = { ...n.formatka, tryb: "wybrana", format: fm ? fm[0] : "inna", w: x.formatka.w, h: x.formatka.h, wlokno: wloknoFormatki(plan, x), siatka: false, nx: 0, ny: 0, urot: "auto" }; }); setSel(null); };
  // Kaszerowanie (Radek 17.12.2026): gdy wskazany format druku nie mieści się na arkuszu do kaszerowania, zmieniamy go
  // od razu — najpierw drugi kierunek włókna, a jeśli i to nie wchodzi, najtańsza sugestia. Raz na dany format (bez pętli).
  const [autoZmiana, setAutoZmiana] = useState("");
  useEffect(() => {
    if (!wyb?.pusty || !plan.ctx.kanapki || F.tryb !== "wybrana") return;
    const klucz = `${F.w}×${F.h}:${F.wlokno}`;
    if (autoZmiana.startsWith(klucz + "→")) return;
    const drugie = F.wlokno === "krotkie" ? "dlugie" : "krotkie";
    const alt = wariantFormatki(z, M, plan, { ...F, wlokno: drugie, nx: 0, ny: 0, urot: "auto" });
    if (alt && !alt.pusty) { up((n) => { n.formatka = { ...n.formatka, wlokno: drugie, siatka: false }; }); setAutoZmiana(`${klucz}→${F.w} × ${F.h} ${drugie === "dlugie" ? "LG" : "SG"}`); return; }
    if (cmp.best) { przyjmij(cmp.best); setAutoZmiana(`${klucz}→${cmp.best.formatka.w} × ${cmp.best.formatka.h}`); }
  }, [wyb?.pusty, plan.ctx.kanapki, F.w, F.h, F.wlokno, F.tryb]);
  const wyr = wyroznione(cmp);
  const ostrz = wyb && (wyb.pusty || wyb.ostrzezenia?.length) ? html`<div class="warn">${wyb.ostrzezenia.map((o) => html`<span>${o}</span>`)}</div>` : null;
  if (!s) return html`<div class="preview"><div class="preview__bar"><span class="preview__info">Brak układu cięcia</span></div>
    <div class="preview__scroll">${ostrz}<div class="warn"><b>Żaden podział arkusza nie spełnia warunków.</b>
    <span>Sprawdź: format użytku względem maszyn (${M.cyfra.nazwa} maks. ${M.cyfra.krawedzMax} × ${z.pozwolBypass ? M.cyfra.dlugoscMaxBypass : M.cyfra.dlugoscMax} mm${mapaTech(z).kaszerowanie?.on ? `, kaszerowanie maks. ${M.kaszerowanie.maxA} × ${M.kaszerowanie.maxB} mm` : ""}), wymóg włókna produktu i włókno arkusza. Przy kartonie od ${M.cyfra.progWloknaGram} g włókno musi biec wzdłuż krawędzi wiodącej.</span></div></div></div>`;
  const g = grainInFormatka(plan, s);
  const w = s.wycena;
  return html`<div class="preview">
    <div class="preview__bar">
      <div class="chips">${wyr.map(({ s: x, role }) => html`<button aria-pressed=${x.id === s.id} onClick=${() => setSel(x.id)}>${mm(x.formatka.w)} × ${mm(x.formatka.h)} <small>${role[0]}</small></button>`)}</div>
      <span class="preview__info" style="margin-left:auto">${cmp.lista.length} ${cmp.lista.length === 1 ? "układ" : cmp.lista.length % 10 >= 2 && cmp.lista.length % 10 <= 4 && (cmp.lista.length % 100 < 10 || cmp.lista.length % 100 >= 20) ? "układy" : "układów"} cięcia · ${zl(s.wycena.netto)} netto</span>
    </div>
    <div class="preview__scroll">
      <div class="card">
        <div class="card__head"><span class="card__title">Rzut cięcia</span><span class="card__sub">arkusz → formatka → użytek</span></div>
        <div class="card__body">
          ${autoZmiana && !wyb?.pusty && html`<p class="note" style="margin-bottom:12px">Format druku zmieniony automatycznie na ${autoZmiana.split("→")[1]} — poprzedni (${autoZmiana.split("→")[0].replace(":krotkie", " SG").replace(":dlugie", " LG")}) nie mieścił się na arkuszu do kaszerowania.</p>`}
          ${(s.wybrana || wyb?.pusty) && ostrz && html`<div style="margin-bottom:16px">${wyb?.pusty ? html`<p class="note" style="margin-bottom:6px">Wskazany format druku nie wychodzi — pokazuję najtańszą sugestię.</p>` : ""}${ostrz}</div>`}
          ${!s.wybrana && s.papier2?.ostrzezenie && html`<div class="warn" style="margin-bottom:16px"><span>${s.papier2.ostrzezenie}</span></div>`}
          <${PrzelacznikiRzutu} s=${s} z=${z} wid=${wid} setWid=${setWid} />
          <div class="flow">
            <figure><${ArkuszSVG} plan=${plan} s=${s} M=${M} z=${z} wid=${wid} />
              <figcaption><span><b>Arkusz ${plan.arkusz.w} × ${plan.arkusz.h}</b> · ${s.kanapki ? `${s.kanapki.naArkusz} × kanapka ${mm(s.kanapki.w)} × ${mm(s.kanapki.h)} · ` : ""}${s.formatek.naArkusz} formatek</span><span>${s.uzytkiNaArkusz} uż. · wykorzystanie ${pct(s.wykorzystanie)}</span>${s.papier2 && !s.papier2.jakPapier1 && s.papier2.naArkusz > 0 ? html`<span>Papier 2: ${s.papier2.arkuszy} ark. ${s.papier2.arkusz.w} × ${s.papier2.arkusz.h} · ${s.papier2.naArkusz} ${s.kanapki ? odm(s.papier2.naArkusz, "kanapka", "kanapki", "kanapek") : odm(s.papier2.naArkusz, "formatka", "formatki", "formatek")} z arkusza${s.papier2.wloknoZgodne ? "" : " · włókno w poprzek"}</span>` : ""}</figcaption></figure>
            <figure><${FormatkaSVG} s=${s} grainAxis=${g} z=${z} wid=${wid} />
              <figcaption><span><b>${s.formatka.netto ? "Użytek" : "Formatka"} ${mm(s.formatka.w)} × ${mm(s.formatka.h)}</b>${s.formatka.netto ? "" : s.bloki ? ` · ${s.formatka.nx} × ${s.formatka.ny} × formatka ${TYPY[s.bloki[0].typ].nazwa.toLowerCase()} = ${s.formatka.uzytkow} uż.` : ` · ${s.formatka.nx} × ${s.formatka.ny} uż.`}</span><span>włókno ∥ boku ${mm(bokWlokna(s.formatka.w, s.formatka.h, g))} mm</span></figcaption></figure>
          </div>
          <h4 class="poziomy__tytul">Impozycja krok po kroku</h4>
          <${PoziomyImpozycji} plan=${plan} s=${s} M=${M} z=${z} wid=${wid} />
        </div>
      </div>

      ${s.wzory && s.wzory.pozycje.length > 1 && html`<${WzoryPodglad} s=${s} />`}

      <${KartaZw} id="uklady" title="Układy cięcia" sub=${`${cmp.lista.length} do porównania`} domyslnie=${false}>
        <div class="card__body"><${Macierz} cmp=${cmp} sel=${s.id} setSel=${setSel} all=${all} setAll=${setAll} /><${Kompromis} s=${s} cmp=${cmp} przyjmij=${przyjmij} plan=${plan} /></div>
      </${KartaZw}>

      <${KartaZw} id="wycena" title="Wycena" sub=${`${zl(w.netto)} netto`}>
        <div class="card__body">
          <div class="price">${w.pozycje.map((l) => html`<div class="price__row"><span>${l.label}${l.opis && html`<small>${l.opis}</small>`}</span><b>${zl(l.kwota)}</b></div>`)}</div>
          <div class="price__sum">
            <div class="stat is--main"><span>Netto</span><b>${zl(w.netto)}</b></div>
            <div class="stat"><span>Brutto</span><b>${zl(w.brutto)}</b></div>
            <div class="stat"><span>Szt. netto</span><b>${zl(w.sztNetto)}</b></div>
            <div class="stat"><span>Szt. brutto</span><b>${zl(w.sztBrutto)}</b></div>
          </div>
          ${z.wysylka && html`<p class="note" style="margin-top:10px">+ wysyłka ${zl(w.wysylka)} netto (${zl(w.wysylka * (1 + C.vat))} brutto)</p>`}
          ${razem && html`<div class="razem">
            <div class="razem__head"><b>Razem — wszystkie wzory</b><span>${grupa?.nazwa && grupa.id !== "wspolna" ? `powyżej: ${grupa.nazwa}` : "powyżej: specyfikacja wspólna"}</span></div>
            ${[{ n: grupa?.id === "wspolna" || !grupa ? "Specyfikacja wspólna" : grupa.nazwa, v: w.netto }, ...inne.map((r) => ({ n: r.grupa.id === "wspolna" ? "Specyfikacja wspólna" : r.grupa.nazwa, v: r.s.wycena.netto }))].map((r) => html`<div class="price__row"><span>${r.n}</span><b>${zl(r.v)}</b></div>`)}
            <div class="price__sum"><div class="stat is--main"><span>Netto razem</span><b>${zl(razem.netto)}</b></div><div class="stat"><span>Brutto</span><b>${zl(razem.brutto)}</b></div><div class="stat"><span>Szt. netto</span><b>${zl(razem.sztNetto)}</b></div></div>
            <p class="note">Opłata „Wycena” liczona raz na całość.</p>
          </div>`}
        </div>
      </${KartaZw}>

      <${TekstWyceny} z=${zPelne} up=${upPelne} s=${razem ? { ...s, wycena: razem } : s} />

      <${PapierMagazyn} z=${z} s=${s} mag=${mag} M=${M} C=${C} zPelne=${zPelne} inne=${inne} razem=${razem} />

      <${KartaZw} id="karta" title="Karta cięcia" sub="dla introligatorni" domyslnie=${false}>
        <div class="card__body"><${Karta} z=${z} plan=${plan} s=${s} M=${M} /></div>
      </${KartaZw}>
    </div>
  </div>`;
}

// ===== Wzory: ile miejsc dostaje każdy wzór i ile wyjdzie ponad zamówione =====
function WzoryPodglad({ s }) {
  const W = s.wzory, upf = s.formatka.uzytkow;
  const nadw = W.pozycje.reduce((a, w) => a + w.nadwyzka, 0);
  const opis = !W.mieszane
    ? `każdy wzór na własnych formatkach (${upf} na formatce)`
    : W.ukladow > 1 ? `wzory mieszane na formatce — ${W.ukladow} układy, ${upf} miejsc` : `jeden układ formatki × ${W.formatek} — ${upf} miejsc`;
  return html`<div class="card">
    <div class="card__head"><span class="card__title">Wzory</span><span class="card__sub">${opis}</span></div>
    <div class="card__body">
      <table class="tbl is--static"><thead><tr><th>Wzór</th><th class="r">Zamówione</th><th class="r">${W.mieszane ? "Miejsc na formatce" : "Formatek"}</th><th class="r">Wydrukowane</th><th class="r">Nadwyżka</th></tr></thead>
      <tbody>${W.pozycje.map((w) => html`<tr><td>${w.nazwa}</td><td class="r">${w.naklad}</td><td class="r">${W.mieszane ? (w.miejsc ?? (w.formatek ? `${w.formatek} własnych form.` : "—")) : w.formatek}</td><td class="r">${w.wydrukowane}</td><td class="r">${w.nadwyzka ? `+${w.nadwyzka}` : "—"}</td></tr>`)}
      <tr class="sum"><td>Razem</td><td class="r">${W.suma}</td><td class="r">${W.mieszane ? W.pozycje.reduce((a, w) => a + (w.miejsc || 0), 0) + " / " + upf : W.formatek}</td><td class="r">${W.suma + nadw}</td><td class="r">${nadw ? `+${nadw}` : "—"}</td></tr></tbody></table>
      <p class="note">${W.mieszane
        ? W.ukladow > 1 ? "Wzorów jest więcej niż miejsc na formatce — kilka różnych układów, liczymy bez nadwyżek." : `Na każdej formatce ten sam układ, drukowany ${W.formatek} razy.${W.wolne ? ` Wolne miejsca: ${W.wolne / W.formatek} na formatce — można je wypełnić dowolnym wzorem.` : ""}`
        : "Sito, tłoczenie i letterpress: każdy wzór ma osobne formatki, matryce i ustawienia."}${s.zwyzka ? ` Zwyżka ${s.zwyzka} ark. ponad to.` : ""}</p>
    </div>
  </div>`;
}

// ===== Tekst wyceny: ta sama treść idzie do klienta, a po akceptacji — na produkcję =====
const tekstZWyceny = (z, s) => tekstWyceny(z, { cena: z.tekstCena ? s.wycena : null });
function TekstWyceny({ z, up, s }) {
  const auto = tekstZWyceny(z, s);
  const tekst = z.tekstReczny ?? auto;
  return html`<div class="card">
    <div class="card__head"><span class="card__title">Tekst wyceny</span><span class="card__sub">dla klienta, po akceptacji bez zmian na produkcję</span></div>
    <div class="card__body">
      <${Area} rows=${Math.min(14, tekst.split("\n").length + 1)} value=${tekst} onChange=${(v) => up((x) => { x.tekstReczny = v === auto ? null : v; })} />
      <div class="actions">
        <${Kopiuj} tekst=${tekst} />
        <${Check} label="Dołącz cenę" checked=${z.tekstCena} onChange=${(v) => up((x) => { x.tekstCena = v; })} />
        ${z.tekstReczny != null && html`<button class="link" onClick=${() => up((x) => { x.tekstReczny = null; })}>Przywróć tekst z wyceny</button>`}
      </div>
      <p class="note">${z.tekstReczny != null ? "Tekst poprawiony ręcznie — zmiany w wycenie już go nie aktualizują." : "Tekst tworzy się z wyceny. Możesz go poprawić — np. przy nietypowym produkcie."} Po utworzeniu zlecenia tytuł zmieni się na „Zlecenie ${z.opiekun ? "NNN/" + z.opiekun : "NNN"}${z.produkt ? "/" + z.produkt : ""}…”, a treść zostanie zamrożona.</p>
    </div>
  </div>`;
}

// ===== Papier i magazyn w wycenie: ile mamy, ile domówić, utworzenie zlecenia =====
function PapierMagazyn({ z, s, mag, M, C, zPelne = z, inne = [], razem = null }) {
  const { db, setDb, otworzZlecenie, wyc, wariantId, akceptuj } = mag;
  const wariant = wyc?.warianty.find((v) => v.id === wariantId);
  const kasz = !!mapaTech(z).kaszerowanie?.on;
  // Papier ze wszystkich grup produkcji (wspólna + warianty z własną specyfikacją); ten sam papier z kartoteki — sumujemy
  const surowe = [{ z, s }, ...inne.map((r) => ({ z: r.grupa.z, s: r.s }))].flatMap(({ z: g, s: sg }) => {
    const kg = !!mapaTech(g).kaszerowanie?.on;
    return [["papier", g.papier], ...(kg ? [["papier2", g.papier2]] : [])].map(([k, p]) => {
      const potrzeba = k === "papier2" ? sg.papier2?.arkuszy ?? sg.arkuszy : sg.arkuszy;
      const A = k === "papier2" && sg.papier2 && !sg.papier2.jakPapier1 ? sg.papier2.arkusz : { w: g.arkusz.a, h: g.arkusz.b };
      return { k, p, potrzeba, format: `${A.w} × ${A.h}` };
    });
  });
  const poz = [];
  for (const x of surowe) { const jest = x.p.id && poz.find((q) => q.p.id === x.p.id && q.format === x.format); if (jest) jest.potrzeba += x.potrzeba; else poz.push({ ...x }); }
  for (const x of poz) { x.wKartotece = x.p.id && db.papiery.find((q) => q.id === x.p.id); x.s = x.wKartotece ? sprawdz(db, x.p.id, x.potrzeba) : null; }
  const [pytaj, setPytaj] = useState(false);
  const utworz = () => {
    if (!pytaj) { setPytaj(true); setTimeout(() => setPytaj(false), 4000); return; }
    const r = utworzZlecenie(db, {
      nazwa: zPelne.nazwa, klient: zPelne.klient, produkt: zPelne.produkt, opiekun: zPelne.opiekun,
      tekst: zPelne.tekstReczny ?? tekstZWyceny(zPelne, razem ? { ...s, wycena: razem } : s), uwagiKlient: z.uwagiKlient, uwagiProdukcja: z.uwagiProdukcja,
      etapy: etapyProdukcji(z, s), kto: KONTO?.login || "", materialy: z.materialy || "", termin: z.termin || "",
      zrodlo: wyc ? { wycenaId: wyc.id, numer: wyc.numer, wariant: wariant?.nazwa || "", wariantow: wyc.warianty.length } : null,
      snapshot: { z: JSON.parse(JSON.stringify(zPelne)), M: JSON.parse(JSON.stringify(M)), C: JSON.parse(JSON.stringify(C)), wariant: s.id },
      pozycje: poz.filter((x) => x.wKartotece).map((x) => ({ papierId: x.p.id, potrzeba: x.potrzeba })),
      wycena: { netto: (razem || s.wycena).netto, brutto: (razem || s.wycena).brutto, naklad: zPelne.naklad, uzytek: z.uzytek, formatka: { w: s.formatka.w, h: s.formatka.h, uzytkow: s.formatka.uzytkow }, arkuszy: s.arkuszy, formatek: s.formatek.zArkuszy },
    });
    setDb(r.db); setPytaj(false); akceptuj?.(r.id, r.numer); otworzZlecenie(r.id);
  };
  return html`<div class="card">
    <div class="card__head"><span class="card__title">Papier i magazyn</span><span class="card__sub">${poz.map((x) => `${x.potrzeba} ark. ${x.format}`).join(" + ")}${kasz ? " (kaszerowanie)" : ""}</span></div>
    <div class="card__body">
      <table class="tbl is--static"><thead><tr><th>Papier</th><th>W magazynie</th><th>Potrzeba</th><th>Z magazynu</th><th>Domówić</th></tr></thead>
        <tbody>${poz.map(({ p, wKartotece, s: c, potrzeba, format }) => html`<tr>
          <td>${p.nazwa || "—"}<small>${wKartotece ? `${wKartotece.dostawca || ""} · ${wKartotece.typ}` : "spoza kartoteki"}</small></td>
          <td>${c ? `${c.dostepne} ark.` : "—"}</td><td>${potrzeba} ark.<small>${format}</small></td>
          <td>${c ? `${c.zMagazynu} ark.` : "—"}</td>
          <td>${c ? html`<b class=${c.domowic > 0 ? "delta is--plus" : "delta is--minus"}>${c.domowic > 0 ? `${c.domowic} ark.` : "nic"}</b>${c.domowic > 0 && wKartotece.dostawca ? html`<small>u ${wKartotece.dostawca}</small>` : ""}` : html`<b>${potrzeba} ark.</b>`}</td>
        </tr>`)}</tbody></table>
      ${wyc?.akceptacja ? html`<div class="actions">
        <span class="note">Wycena zaakceptowana: klient wybrał <b>${wyc.akceptacja.wariant}</b> → zlecenie <b>${wyc.akceptacja.numer}</b>. Zmiany tutaj nie zmieniają zlecenia.</span>
        <button class="btn" onClick=${() => otworzZlecenie(wyc.akceptacja.zlecenieId)}>Otwórz zlecenie</button>
      </div>` : html`<div class="actions">
        <button class=${`btn is--primary${pytaj ? " is--warn" : ""}`} onClick=${utworz}>${pytaj ? "Kliknij ponownie — klient zaakceptował" : wyc?.warianty.length > 1 ? `Klient wybrał ${wariant?.nazwa || "tę opcję"}: utwórz zlecenie` : "Klient zaakceptował: utwórz zlecenie"}</button>
        <span class="note">${wyc?.warianty.length > 1 ? "Zlecenie powstanie tylko z tej opcji, pozostałe zostaną w wycenie jako ślad. " : ""}Powstanie zlecenie z numerem${z.opiekun ? "" : " (wybierz opiekuna — jego inicjały są w numerze)"} i zamrożonym tekstem wyceny. Papier z magazynu wewnętrznego przechodzi do bufora, brakujące arkusze dostają status „do zamówienia”.</span>
      </div>`}
    </div>
  </div>`;
}

// ===== Zalogowane konto i uprawnienia =====
// Konto nie zmienia się bez ponownego zalogowania (Bramka montuje App od nowa), więc trzymamy je w module.
let KONTO = null;
let OPIEKUNOWIE_AKT = OPIEKUNOWIE;   // lista opiekunów z kolorami (ustawiana przez App)
let PROG = TERMINY.prog;            // „pilne”, gdy do terminu ≤ PROG dni
const opiekun = (ini) => OPIEKUNOWIE_AKT.find((o) => o.ini === ini);
const kolorOp = (ini) => opiekun(ini)?.kolor || (ini ? KOLORY_OPIEKUNOW[[...ini].reduce((a, c) => a + c.charCodeAt(0), 0) % KOLORY_OPIEKUNOW.length] : "#b7b7b0");
const Kropka = ({ ini }) => html`<i class="kropka" style=${`background:${kolorOp(ini)}`} title=${ini ? `${ini} · ${opiekun(ini)?.imie || ""}` : "bez opiekuna"}></i>`;
const dataKrotka = (iso) => (iso ? new Date(`${iso}T12:00`).toLocaleDateString("pl-PL", { day: "numeric", month: "short", weekday: "short" }) : "");
// Plakietka terminu: po terminie (czerwona), pilne (pomarańczowa), wkrótce, w planie
function Termin({ zl_ }) {
  const t = stanTerminu(zl_, new Date(), PROG);
  if (t.stan === "zamkniete" && !zl_.termin) return null;
  if (t.stan === "bez terminu") return html`<span class="termin is--brak">bez terminu</span>`;
  const kl = { "po terminie": "is--po", pilne: "is--pilne", "wkrótce": "is--wkrotce" }[t.stan] || "";
  return html`<span class=${`termin ${kl}`}>${dataKrotka(zl_.termin)}${t.stan !== "zamkniete" ? ` · ${opisDni(t.dni)}` : ""}</span>`;
}
const wolno = (prawo) => moze(KONTO, prawo);
// Treść zlecenia dla osób bez dostępu do cen: bez linii „Cena: …”
const bezCen = (t) => (wolno("ceny") ? t : String(t || "").split("\n").filter((l) => !/^\s*cena\s*:/i.test(l)).join("\n"));

// ===== Pozycja bufora: status, dostawca, akcje (wspólne dla Bufora i karty zlecenia) =====
const klasaStatusu = (st) => (st === "do zamówienia" ? "is--do" : st === "zamówiony" ? "is--zam" : "is--ok");
function Status({ st, poz }) {
  const kiedy = st === "zamówiony" ? poz?.zamowiono : st === "gotowy" ? poz?.dostarczono : null;
  return html`<span class=${`st ${klasaStatusu(st)}`}>${st}</span>${kiedy && html`<small>${dataPL(kiedy)}</small>`}`;
}
function Dostawca({ db, setDb, zlecenieId, poz, edytuj }) {
  const dostawcy = [...new Set(db.papiery.map((p) => p.dostawca).filter(Boolean))];
  if (!edytuj || !wolno("statusy")) return html`${poz.dostawca || "—"}`;
  return html`<input class="mini" type="text" list="kk-dostawcy" value=${poz.dostawca || ""} placeholder="u kogo?"
      onChange=${(e) => setDb(ustawDostawce(db, zlecenieId, poz.papierId, e.target.value))} />
    <datalist id="kk-dostawcy">${dostawcy.map((d) => html`<option value=${d} />`)}</datalist>`;
}
function AkcjaPozycji({ db, setDb, zlecenieId, poz }) {
  const st = statusPozycji(poz);
  const brak = Math.max(0, (poz.domowic || 0) - (poz.przyjeto || 0));
  const [n, setN] = useState(brak);
  const [cut, setCut] = useState(0);
  useEffect(() => setN(brak), [brak]);
  // Ilość papieru zmienia każda rola: „pocięto / zużyto” zdejmuje arkusze z bufora w trakcie pracy
  const wBuf = stanBufora(db, zlecenieId, poz.papierId);
  const zuzycie = wolno("papierIlosc") && wBuf > 0 && html`<div class="inline is--wrap"><span class="note">Pocięto / zużyto:</span><${Num} value=${cut} onChange=${setCut} unit="ark." />
    <button class="btn" onClick=${() => { if (cut > 0) { setDb(zuzyjZBufora(db, zlecenieId, poz.papierId, cut, "Pocięto")); setCut(0); } }}>Zapisz</button></div>`;
  return html`<div class="akcje">${AkcjaStatusu({ db, setDb, zlecenieId, poz, st, brak, n, setN })}${zuzycie}</div>`;
}
function AkcjaStatusu({ db, setDb, zlecenieId, poz, st, brak, n, setN }) {
  const statusy = wolno("statusy"), ilosc = wolno("papierIlosc");
  // Każdy krok da się cofnąć: zamówiony → do zamówienia, dostarczony → zamówiony (ostatnia dostawa)
  const cofnijDost = ilosc && poz.przyjeto > 0 && html`<button class="btn is--ghost" title="Cofnij ostatnią dostawę" onClick=${() => setDb(cofnijDostawe(db, zlecenieId, poz.papierId))}>↶ Cofnij dostawę</button>`;
  if (st === "do zamówienia" && !statusy) return html`<span class="note">Papier do zamówienia — zamawia obsługa.</span>`;
  if (st === "zamówiony" && !ilosc) return html`<span class="note">Zamówiony — czeka na dostawę.</span>`;
  if (st === "do zamówienia") return html`<div class="inline is--wrap"><span class="note">Następny krok:</span><button class="btn" onClick=${() => setDb(oznaczZamowione(db, zlecenieId, poz.papierId))}>Zamówiono ${brak} ark.${poz.dostawca ? ` u ${poz.dostawca}` : ""}</button></div>`;
  if (st === "zamówiony") return html`<div class="inline is--wrap"><span class="note">Dostawa:</span><${Num} value=${n} onChange=${setN} unit="ark." />
    <button class="btn" onClick=${() => n > 0 && setDb(przyjmijDostawe(db, zlecenieId, poz.papierId, n))}>Dostarczono</button>
    ${poz.przyjeto > 0 ? cofnijDost : statusy && html`<button class="btn is--ghost" title="Wróć do „do zamówienia”" onClick=${() => setDb(cofnijZamowienie(db, zlecenieId, poz.papierId))}>↶ Cofnij</button>`}</div>`;
  if (cofnijDost) return html`<div class="inline is--wrap"><span class="note">Dostarczono komplet${poz.dostarczono ? ` · ${dataPL(poz.dostarczono)}` : ""}.</span>${cofnijDost}</div>`;
  return html`<span class="note">Całość z magazynu wewnętrznego — gotowe.</span>`;
}

// ===== Zlecenia =====
const STATUSY = { "w realizacji": "w realizacji", "zakończone": "zakończone", "anulowane": "anulowane" };
const dataPL = (iso) => (iso ? new Date(iso).toLocaleDateString("pl-PL", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "");
function ZleceniaPanel({ db, sel, setSel, opiekunowie, setOpiekunowie }) {
  const [filtr, setFiltr] = useState("w realizacji");
  const [szukaj, setSzukaj] = useState("");
  // Wyszukiwarka: numer, nazwa, klient, produkt, opiekun (inicjały i imię), treść zlecenia — bez względu na wielkość liter i ogonki
  const norm = (t) => String(t || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/ł/g, "l");
  const frazy = norm(szukaj).split(/\s+/).filter(Boolean);
  const pasuje = (x) => { const t = norm([x.numer, x.nazwa, x.klient, x.produkt, x.opiekun, opiekun(x.opiekun)?.imie, x.tekst].join(" ")); return frazy.every((f) => t.includes(f)); };
  // Najpilniejsze na górze: po terminie, pilne, potem wg terminu; bez terminu na końcu
  const lista = db.zlecenia.filter((x) => (frazy.length ? true : !filtr || x.status === filtr) && pasuje(x)).slice().reverse()
    .sort((a, b) => (stanTerminu(a, new Date(), PROG).dni ?? 1e9) - (stanTerminu(b, new Date(), PROG).dni ?? 1e9));
  return html`<div class="panel__inner">
    <div><h1 class="h">Zlecenia</h1><p class="note">${wolno("wycena") ? "Zlecenie powstaje z wyceny („Klient zaakceptował”) — papier przechodzi wtedy z magazynu wewnętrznego do bufora." : "Wybierz zlecenie, odhaczaj gotowe etapy i zapisuj, ile papieru pocięto i ile zostało."}</p></div>
    <label class="f szukaj"><input type="search" value=${szukaj} placeholder="Szukaj: numer, nazwa, klient, produkt, opiekun…" onInput=${(e) => setSzukaj(e.target.value)} /></label>
    ${frazy.length ? html`<p class="note">Szukam we wszystkich zleceniach (${lista.length}). <button class="link" onClick=${() => setSzukaj("")}>Wyczyść</button></p>`
      : html`<${Seg} value=${filtr} options=${[["w realizacji", "W realizacji"], ["zakończone", "Zakończone"], ["", "Wszystkie"]]} onChange=${setFiltr} />`}
    ${lista.length ? html`<div class="list">${lista.map((x) => html`<button class=${`list__item${x.id === sel ? " is--on" : ""}`} onClick=${() => setSel(x.id)}>
      <span><${Kropka} ini=${x.opiekun} /><b>${x.numer}</b> ${x.nazwa || "bez nazwy"} <${Termin} zl_=${x} /><small>${x.klient || "—"}${x.opiekun ? ` · ${x.opiekun}` : ""} · ${dataPL(x.utworzone)}${(x.etapy || []).length ? ` · etapy ${postep(x.etapy).gotowe}/${postep(x.etapy).wszystkie}` : ""}</small>
        ${(x.etapy || []).length > 0 && html`<i class="pasek"><i style=${`width:${(100 * postep(x.etapy).gotowe) / postep(x.etapy).wszystkie}%`}></i></i>`}
        <${Krok} zl_=${x} /></span>
      <span class=${`status is--${x.status === "w realizacji" ? "open" : x.status === "zakończone" ? "done" : "off"}`}>${x.status}</span>
    </button>`)}</div>` : html`<p class="empty">${frazy.length ? `Nic nie pasuje do „${szukaj}”.` : `Brak zleceń${filtr ? ` „${filtr}”` : ""}.`}</p>`}
    ${wolno("opiekunowie") && html`<${Opiekunowie} lista=${opiekunowie} set=${setOpiekunowie} />`}
  </div>`;
}
// Opiekunowie zleceń: inicjały w numerze zlecenia (np. 007/MP/Wizytówki)
function Opiekunowie({ lista, set }) {
  const [nowy, setNowy] = useState({ ini: "", imie: "" });
  const zmien = (i, patch) => set(lista.map((o, j) => (j === i ? { ...o, ...patch } : o)));
  return html`<section class="group is--open"><div class="group__head"><span class="group__title">Opiekunowie zleceń</span><span class="group__summary">inicjały w numerze zlecenia</span></div>
    <div class="group__body">
      ${lista.map((o, i) => html`<div class="opiekun"><input class="mini is--ini" value=${o.ini} onChange=${(e) => zmien(i, { ini: e.target.value.trim().toUpperCase() })} />
        <input class="mini" value=${o.imie} onChange=${(e) => zmien(i, { imie: e.target.value })} />
        <span class="swatche">${KOLORY_OPIEKUNOW.map((k) => html`<button class=${`swatch${(o.kolor || kolorOp(o.ini)) === k ? " is--on" : ""}`} style=${`background:${k}`} title="Kolor w kalendarzu" onClick=${() => zmien(i, { kolor: k })}></button>`)}</span>
        <button class="btn is--ghost" title="Usuń" onClick=${() => set(lista.filter((_, j) => j !== i))}>Usuń</button></div>`)}
      <div class="opiekun"><input class="mini is--ini" placeholder="JK" value=${nowy.ini} onInput=${(e) => setNowy({ ...nowy, ini: e.target.value.toUpperCase() })} />
        <input class="mini" placeholder="imię" value=${nowy.imie} onInput=${(e) => setNowy({ ...nowy, imie: e.target.value })} />
        <span></span>
        <button class="btn" onClick=${() => { if (!nowy.ini.trim()) return; const wolny = KOLORY_OPIEKUNOW.find((k) => !lista.some((o) => o.kolor === k)) || KOLORY_OPIEKUNOW[0]; set([...lista, { ini: nowy.ini.trim(), imie: nowy.imie.trim(), kolor: wolny }]); setNowy({ ini: "", imie: "" }); }}>Dodaj</button></div>
      <p class="f__hint">Numer zlecenia: kolejny numer / inicjały / produkt, np. 007/MP/Wizytówki. Kolor rozróżnia opiekunów w kalendarzu i na liście zleceń.</p>
    </div></section>`;
}
// Okno zakończenia: pytanie o papier (ile zostało z każdego papieru w buforze) — bez tego zlecenia nie zamkniemy
function OknoZakonczenia({ zl_, db, P, zost, setZost, anuluj, zakoncz }) {
  const pz = postep(zl_.etapy || []);
  const papiery = zl_.pozycje.filter((p) => stanBufora(db, zl_.id, p.papierId) > 0 || p.potrzeba > 0);
  useEffect(() => { const k = (e) => e.key === "Escape" && anuluj(); window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k); }, []);
  return html`<div class="modal" onClick=${(e) => e.target === e.currentTarget && anuluj()}>
    <div class="modal__box" role="dialog" aria-modal="true" aria-label="Zakończenie zlecenia">
      <h2 class="modal__title">Zakończyć ${zl_.numer}?</h2>
      ${pz.wszystkie > 0 && pz.gotowe < pz.wszystkie && html`<div class="warn">Nie wszystkie etapy są odhaczone (${pz.gotowe} z ${pz.wszystkie}).</div>`}
      ${papiery.length ? html`<p class="note">Ile papieru zostało? Zostaje → wraca do magazynu wewnętrznego. Reszta bufora liczy się jako zużyta.</p>
        <div class="cfg">${papiery.map((p) => { const wb = stanBufora(db, zl_.id, p.papierId), z_ = Math.min(wb, Math.max(0, zost[p.papierId] || 0));
          return html`<div class="cfg__row"><label>${P(p.papierId).nazwa}<small>w buforze ${wb} ark. · zużyto ${wb - z_} ark.</small></label>
            <${Num} unit="ark." value=${zost[p.papierId] ?? 0} min=${0} onChange=${(v) => setZost({ ...zost, [p.papierId]: Math.min(wb, Math.max(0, Math.round(v))) })} /></div>`; })}</div>`
        : html`<p class="note">To zlecenie nie ma papieru z kartoteki — nic nie wraca do magazynu.</p>`}
      <div class="actions"><button class="btn is--primary" onClick=${zakoncz}>Zakończ zlecenie</button><button class="btn" onClick=${anuluj}>Wróć</button></div>
      <p class="note">Pomyłka? Zakończone zlecenie można przywrócić do realizacji.</p>
    </div>
  </div>`;
}

// „Następny krok: …” albo „Czeka na: …” — pod paskiem postępu (lista, zlecenie, kalendarz)
function Krok({ zl_ }) {
  const k = nastepnyKrok(zl_);
  if (!k) return null;
  const od = k.od ? opisCzasu((Date.now() - new Date(k.od)) / 3600000) : "";
  return html`<span class=${`krok${k.czekaNa ? " is--czeka" : ""}`}>${k.opis}${od && k.krok ? html` <small>· od ${od}</small>` : ""}</span>`;
}

// Etapy produkcji: „Gotowe” (kto i kiedy), cofnięcie — dla ról z prawem „etapy”; pozostali widzą postęp
function Etapy({ zl_, db, setDb, otwarte }) {
  const P = postep(zl_.etapy), moge = wolno("etapy") && otwarte;
  const kto = KONTO?.login || "";
  return html`<div class="card">
    <div class="card__head"><span class="card__title">Etapy produkcji</span><span class="card__sub">${P.gotowe} z ${P.wszystkie} gotowe</span></div>
    <div class="card__body"><i class="pasek"><i style=${`width:${(100 * P.gotowe) / (P.wszystkie || 1)}%`}></i></i><div style="margin:6px 0 10px"><${Krok} zl_=${zl_} /></div><ol class="etapy">${zl_.etapy.map((e, i) => html`<li class=${e.gotowe ? "is--done" : ""}>
      <span class="etapy__nr">${e.gotowe ? "✓" : i + 1}</span>
      <span class="etapy__nazwa">${e.nazwa}${e.gotowe && html`<small>${e.gotowe.kto || "—"} · ${dataPL(e.gotowe.data)}</small>`}</span>
      ${moge && (e.gotowe
        ? html`<button class="btn is--ghost" onClick=${() => setDb(cofnijEtap(db, zl_.id, e.id, kto))}>↶ Cofnij</button>`
        : html`<button class="btn" onClick=${() => setDb(oznaczEtap(db, zl_.id, e.id, kto))}>Gotowe</button>`)}
    </li>`)}</ol>
    ${!wolno("etapy") && html`<p class="note">Etapy odhacza produkcja.</p>`}</div>
  </div>`;
}
// Rzut cięcia i karta cięcia w zleceniu — liczone z danych zamrożonych przy akceptacji (nie z bieżących ustawień)
function RzutZlecenia({ snap }) {
  const r = useMemo(() => { try { return policzWariant(snap.z, snap.M, snap.C, snap.wariant); } catch { return null; } }, [snap]);
  if (!r?.s) return null;
  const { plan, s } = r, z = snap.z, g = grainInFormatka(plan, s);
  return html`<div class="card">
      <div class="card__head"><span class="card__title">Rzut cięcia</span><span class="card__sub">arkusz → formatka → użytek</span></div>
      <div class="card__body"><div class="flow">
        <figure><${ArkuszSVG} plan=${plan} s=${s} M=${snap.M} z=${z} wid=${{ ...WID_DOMYSLNY, etyk: etykietyUzytkow(z, s, "Awers") }} />
          <figcaption><span><b>Arkusz ${plan.arkusz.w} × ${plan.arkusz.h}</b> · ${s.kanapki ? `${s.kanapki.naArkusz} × kanapka ${mm(s.kanapki.w)} × ${mm(s.kanapki.h)} · ` : ""}${s.formatek.naArkusz} formatek</span><span>${s.arkuszy} ark. · ${s.formatek.zArkuszy} formatek · ${s.wydrukowane} uż.</span></figcaption></figure>
        <figure><${FormatkaSVG} s=${s} grainAxis=${g} z=${z} wid=${{ ...WID_DOMYSLNY, etyk: etykietyUzytkow(z, s, "Awers") }} />
          <figcaption><span><b>${s.formatka.netto ? "Użytek" : "Formatka"} ${mm(s.formatka.w)} × ${mm(s.formatka.h)}</b>${s.formatka.netto ? "" : s.bloki ? ` · ${s.formatka.nx} × ${s.formatka.ny} × formatka ${TYPY[s.bloki[0].typ].nazwa.toLowerCase()} = ${s.formatka.uzytkow} uż.` : ` · ${s.formatka.nx} × ${s.formatka.ny} uż.`}</span><span>włókno ∥ boku ${mm(bokWlokna(s.formatka.w, s.formatka.h, g))} mm · użytek ${mm(z.uzytek.w)} × ${mm(z.uzytek.h)}</span></figcaption></figure>
      </div></div>
    </div>
    ${s.wzory && s.wzory.pozycje.length > 1 && html`<${WzoryPodglad} s=${s} />`}
    <div class="card">
      <div class="card__head"><span class="card__title">Karta cięcia</span><span class="card__sub">dla introligatorni</span></div>
      <div class="card__body"><${Karta} z=${z} plan=${plan} s=${s} M=${snap.M} /></div>
    </div>`;
}
// Link do materiałów na Dysku Google: otwieranie dla wszystkich, zmiana dla ról ze statusami
// Termin realizacji w zleceniu: podgląd dla wszystkich, zmiana dla ról ze „statusy” (ślad w historii)
function TerminZlecenia({ zl_, db, setDb }) {
  const moge = wolno("statusy") && zl_.status === "w realizacji";
  return html`<div class="materialy"><span class="f__label">Termin realizacji</span>
    <div class="inline"><${Termin} zl_=${zl_} />
      ${moge && html`<input type="date" class="mini" value=${zl_.termin || ""} onChange=${(e) => setDb(ustawTermin(db, zl_.id, e.target.value, KONTO?.login || ""))} />`}</div></div>`;
}
function Materialy({ zl_, db, setDb }) {
  const [edytuj, setEdytuj] = useState(false);
  const [v, setV] = useState(zl_.materialy || "");
  useEffect(() => { setV(zl_.materialy || ""); setEdytuj(false); }, [zl_.id, zl_.materialy]);
  const link = zl_.materialy && /^https?:\/\//i.test(zl_.materialy) ? zl_.materialy : null;
  const moge = wolno("statusy");
  return html`<div class="materialy">
    <span class="f__label">Materiały</span>
    ${edytuj ? html`<div class="inline"><input type="text" value=${v} placeholder="https://drive.google.com/…" onInput=${(e) => setV(e.target.value)} />
        <button class="btn is--primary" onClick=${() => { setDb(ustawMaterialy(db, zl_.id, v, KONTO?.login || "")); setEdytuj(false); }}>Zapisz</button>
        <button class="btn is--ghost" onClick=${() => setEdytuj(false)}>Anuluj</button></div>`
      : html`<div class="inline">${link ? html`<a class="btn" href=${link} target="_blank" rel="noopener noreferrer">Otwórz materiały na Dysku ↗</a>` : html`<span class="note">${zl_.materialy ? zl_.materialy : "Brak linku do materiałów."}</span>`}
        ${moge && html`<button class="link" onClick=${() => setEdytuj(true)}>${zl_.materialy ? "Zmień link" : "Dodaj link"}</button>`}</div>`}
  </div>`;
}
function ZleceniePodglad({ db, setDb, id }) {
  const zl_ = db.zlecenia.find((x) => x.id === id);
  const [zost, setZost] = useState({});
  const [okno, setOkno] = useState(false);
  const [pytaj, setPytaj] = useState("");
  useEffect(() => { setZost({}); setPytaj(""); }, [id]);
  if (!zl_) return html`<div class="preview"><div class="preview__scroll"><p class="empty">Wybierz zlecenie z listy.</p></div></div>`;
  const P = (pid) => db.papiery.find((p) => p.id === pid) || { nazwa: pid, a: 0, b: 0 };
  const otwarte = zl_.status === "w realizacji";
  const dwaKlik = (k, fn) => () => { if (pytaj !== k) { setPytaj(k); setTimeout(() => setPytaj(""), 4000); return; } fn(); setPytaj(""); };
  const ruchy = db.ruchy.filter((r) => r.zlecenieId === id).slice().reverse();
  const w = zl_.wycena;
  return html`<div class="preview">
    <div class="preview__bar"><${Kropka} ini=${zl_.opiekun} /><b>${zl_.numer}</b><span class="preview__info">${zl_.nazwa || "bez nazwy"}${zl_.klient ? ` · ${zl_.klient}` : ""}${zl_.opiekun ? ` · opiekun ${zl_.opiekun}` : ""}</span>
      <span class=${`status is--${otwarte ? "open" : zl_.status === "zakończone" ? "done" : "off"}`} style="margin-left:auto">${zl_.status}</span></div>
    <div class="preview__scroll">
      ${w && html`<div class="price__sum" style="margin-top:0">
        ${wolno("ceny") && html`<div class="stat is--main"><span>Netto</span><b>${zl(w.netto)}</b></div>`}
        <div class="stat"><span>Nakład</span><b>${w.naklad} szt.</b></div>
        ${w.formatka && html`<div class="stat"><span>Arkusz drukowy</span><b>${mm(w.formatka.w)} × ${mm(w.formatka.h)}</b></div>`}
        <div class="stat"><span>Arkuszy kupowanych</span><b>${w.arkuszy}</b></div>
      </div>`}
      <div class="card">
        <div class="card__head"><span class="card__title">Treść zlecenia</span><span class="card__sub">zatwierdzona przez klienta — bez zmian na produkcję</span></div>
        <div class="card__body">
          <div class="grid2"><${TerminZlecenia} zl_=${zl_} db=${db} setDb=${setDb} /><${Materialy} zl_=${zl_} db=${db} setDb=${setDb} /></div>
          ${zl_.zrodlo && html`<p class="note">Z wyceny ${zl_.zrodlo.numer}${zl_.zrodlo.wariantow > 1 ? ` — klient wybrał: ${zl_.zrodlo.wariant} (z ${zl_.zrodlo.wariantow} opcji)` : ""}.</p>`}
          ${zl_.tekst && html`<pre class="tekst">${bezCen(zl_.tekst)}</pre><div class="actions"><${Kopiuj} tekst=${bezCen(zl_.tekst)} /></div>`}
          ${zl_.uwagiProdukcja?.trim() && html`<div class="uwagi"><b>Uwagi dla produkcji</b><span>${zl_.uwagiProdukcja.trim()}</span></div>`}
        </div>
      </div>
      ${(zl_.etapy || []).length > 0 && html`<${Etapy} zl_=${zl_} db=${db} setDb=${setDb} otwarte=${otwarte} />`}
      ${zl_.snapshot && html`<${RzutZlecenia} snap=${zl_.snapshot} />`}
      <div class="card">
        <div class="card__head"><span class="card__title">Papier w buforze</span><span class="card__sub">osobny regał dla tego zlecenia</span></div>
        <div class="card__body">
          ${zl_.pozycje.length ? html`<table class="tbl is--static"><thead><tr><th>Papier</th><th>Potrzeba</th><th>Z magazynu</th><th>Domówić</th><th>U kogo</th><th>Status</th><th>W buforze</th></tr></thead>
            <tbody>${zl_.pozycje.map((p) => html`<tr class=${otwarte ? "has--sub" : ""}>
              <td>${P(p.papierId).nazwa}<small>${kluczFormatu(P(p.papierId)).replace("x", " × ")}</small></td>
              <td>${p.potrzeba}</td><td>${p.zMagazynu}</td>
              <td>${p.domowic ? html`${p.domowic}${p.przyjeto ? html`<small>dostarczono ${p.przyjeto}</small>` : ""}` : "—"}</td>
              <td>${p.domowic ? html`<${Dostawca} db=${db} setDb=${setDb} zlecenieId=${id} poz=${p} edytuj=${otwarte && statusPozycji(p) !== "gotowy"} />` : "—"}</td>
              <td><${Status} st=${statusPozycji(p)} poz=${p} /></td>
              <td><b>${stanBufora(db, id, p.papierId)}</b></td>
            </tr>
            ${otwarte && html`<tr class="sub"><td colspan="7"><${AkcjaPozycji} db=${db} setDb=${setDb} zlecenieId=${id} poz=${p} /></td></tr>`}`)}</tbody></table>` : html`<p class="note">To zlecenie nie ma papieru z kartoteki.</p>`}
        </div>
      </div>
      ${otwarte && html`<div class="card">
        <div class="card__head"><span class="card__title">Zakończenie zlecenia</span><span class="card__sub">resztki wracają do magazynu wewnętrznego</span></div>
        <div class="card__body">
          <div class="actions">
            ${wolno("papierIlosc") && html`<button class="btn is--primary" onClick=${() => { setZost({}); setOkno(true); }}>Zakończ zlecenie…</button>`}
            ${wolno("statusy") && html`<button class=${`btn${pytaj === "anuluj" ? " is--warn" : ""}`} onClick=${dwaKlik("anuluj", () => setDb(anulujZlecenie(db, id, KONTO?.login || "")))}>${pytaj === "anuluj" ? "Kliknij ponownie — bufor wróci do magazynu" : "Anuluj zlecenie"}</button>`}
          </div>
          <p class="note">Przy zakończeniu zapytam, ile papieru zostało — to wraca do magazynu wewnętrznego, reszta bufora liczy się jako zużyta.</p>
        </div>
      </div>`}
      ${okno && html`<${OknoZakonczenia} zl_=${zl_} db=${db} P=${P} zost=${zost} setZost=${setZost} anuluj=${() => setOkno(false)}
        zakoncz=${() => { setDb(zakonczZlecenie(db, id, zost, KONTO?.login || "")); setOkno(false); }} />`}
      ${!otwarte && (zl_.status === "zakończone" ? wolno("papierIlosc") : wolno("statusy")) && html`<div class="card"><div class="card__body">
        <div class="inline"><button class=${`btn${pytaj === "przywroc" ? " is--warn" : ""}`} onClick=${dwaKlik("przywroc", () => setDb(przywrocZlecenie(db, id, KONTO?.login || "")))}>${pytaj === "przywroc" ? "Kliknij ponownie — zlecenie wróci do realizacji" : "↶ Przywróć zlecenie do realizacji"}</button>
        <span class="note">Kliknięte przez przypadek? Papier wróci do bufora tak, jak był przed ${zl_.status === "zakończone" ? "zakończeniem" : "anulowaniem"}.</span></div></div></div>`}
      ${!otwarte && zl_.status === "zakończone" && html`<div class="card"><div class="card__head"><span class="card__title">Rozliczenie papieru</span></div><div class="card__body">
        <table class="tbl is--static"><thead><tr><th>Papier</th><th>Zużyto</th><th>Wróciło do magazynu</th></tr></thead>
        <tbody>${zl_.pozycje.map((p) => html`<tr><td>${P(p.papierId).nazwa}</td><td>${p.zuzyto ?? "—"}</td><td>${p.zwrot ? `+${p.zwrot}` : "0"}</td></tr>`)}</tbody></table></div></div>`}
      ${(zl_.historia || []).length > 0 && html`<div class="card"><div class="card__head"><span class="card__title">Historia zlecenia</span></div><div class="card__body">
        <table class="tbl is--static"><thead><tr><th>Kiedy</th><th>Kto</th><th>Co</th></tr></thead>
        <tbody>${zl_.historia.slice().reverse().map((h_) => html`<tr><td>${dataPL(h_.data)}</td><td>${h_.kto || "—"}</td><td>${h_.opis}</td></tr>`)}</tbody></table></div></div>`}
      <div class="card"><div class="card__head"><span class="card__title">Historia ruchów papieru</span></div><div class="card__body">
        <table class="tbl is--static"><thead><tr><th>Kiedy</th><th>Kto</th><th>Ruch</th><th>Segment</th><th>Papier</th><th>Ilość</th></tr></thead>
        <tbody>${ruchy.map((r) => html`<tr><td>${dataPL(r.data)}</td><td>${r.kto || "—"}</td><td>${r.opis}</td><td>${r.segment === "bufor" ? "bufor" : "magazyn"}</td><td>${P(r.papierId).nazwa}</td><td class=${r.ilosc > 0 ? "delta is--minus" : "delta is--plus"}>${r.ilosc > 0 ? "+" : "−"}${Math.abs(r.ilosc)}</td></tr>`)}</tbody></table></div></div>
    </div>
  </div>`;
}

// ===== Raporty: przychód opiekunów (miesiąc / kwartał / rok z nałożeniem poprzedniego okresu) i czasy etapów =====
const MIES_KR = ["sty", "lut", "mar", "kwi", "maj", "cze", "lip", "sie", "wrz", "paź", "lis", "gru"];
const zlK = (v) => (Math.abs(v) >= 1000 ? `${String(Math.round(v / 100) / 10).replace(".", ",")} tys. zł` : `${Math.round(v)} zł`);
const procent = (z) => (z == null ? "—" : `${z > 0 ? "+" : z < 0 ? "−" : "±"}${Math.round(Math.abs(z) * 100)}%`);
const KOLOR_PRZED = "#9c9c9c";
// Okres wg rodzaju i przesunięcia (0 = bieżący, -1 = poprzedni…)
function okres(rodzaj, przes, dzis = new Date()) {
  if (rodzaj === "miesiac") { const od = new Date(dzis.getFullYear(), dzis.getMonth() + przes, 1); const doW = new Date(od.getFullYear(), od.getMonth() + 1, 1);
    return { od, doW, dni: Math.round((doW - od) / 864e5), nazwa: `${MIESIACE[od.getMonth()]} ${od.getFullYear()}` }; }
  if (rodzaj === "kwartal") { const q = Math.floor(dzis.getMonth() / 3) + przes; const od = new Date(dzis.getFullYear(), q * 3, 1); const doW = new Date(od.getFullYear(), od.getMonth() + 3, 1);
    return { od, doW, dni: Math.round((doW - od) / 864e5), nazwa: `Q${Math.floor(od.getMonth() / 3) + 1} ${od.getFullYear()}` }; }
  const od = new Date(dzis.getFullYear() + przes, 0, 1), doW = new Date(od.getFullYear() + 1, 0, 1);
  return { od, doW, dni: Math.round((doW - od) / 864e5), nazwa: `${od.getFullYear()}` };
}
const niceMax = (v) => { if (v <= 0) return 100; const e = Math.pow(10, Math.floor(Math.log10(v))); return [1, 2, 2.5, 5, 10].map((m) => m * e).find((m) => m >= v); };

// Wykres liniowy narastająco: bieżący okres (kolor opiekuna) i poprzedni (szary, przerywany); kreska celownika + podpowiedź
function WykresLinie({ teraz, przed, etykiety, kolor, nTeraz, nPrzed, osX }) {
  const W = 640, H = 240, L = 64, R = 96, T = 14, B = 28;
  const n = Math.max(teraz.length, przed.length);
  const max = niceMax(Math.max(...teraz, ...przed, 0));
  const x = (i) => L + (n > 1 ? (i / (n - 1)) * (W - L - R) : 0), y = (v) => T + (1 - v / max) * (H - T - B);
  const d = (s) => s.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join("");
  const [hov, setHov] = useState(null);
  const ruch = (e) => { const r = e.currentTarget.getBoundingClientRect(); const px = ((e.clientX - r.left) / r.width) * W; setHov(Math.max(0, Math.min(n - 1, Math.round(((px - L) / (W - L - R)) * (n - 1))))); };
  const ostT = teraz.length - 1, ostP = przed.length - 1;
  return html`<div class="wykres">
    <svg viewBox=${`0 0 ${W} ${H}`} onPointerMove=${ruch} onPointerLeave=${() => setHov(null)} role="img" aria-label=${`${nTeraz} i ${nPrzed} narastająco`}>
      ${[0, 0.25, 0.5, 0.75, 1].map((f) => html`<g><line x1=${L} x2=${W - R} y1=${y(max * f)} y2=${y(max * f)} class="wykres__grid" /><text x=${L - 8} y=${y(max * f) + 4} text-anchor="end" class="wykres__os">${zlK(max * f)}</text></g>`)}
      ${osX.map(([i, t]) => html`<text x=${x(i)} y=${H - 8} text-anchor="middle" class="wykres__os">${t}</text>`)}
      ${przed.length > 0 && html`<path d=${d(przed)} fill="none" stroke=${KOLOR_PRZED} stroke-width="2" stroke-dasharray="5 4" />`}
      ${teraz.length > 0 && html`<path d=${d(teraz)} fill="none" stroke=${kolor} stroke-width="2" stroke-linejoin="round" />`}
      ${ostP >= 0 && html`<text x=${x(ostP) + 8} y=${y(przed[ostP]) + 4} class="wykres__lab">${nPrzed}</text>`}
      ${ostT >= 0 && html`<g><circle cx=${x(ostT)} cy=${y(teraz[ostT])} r="4" fill=${kolor} stroke="#fff" stroke-width="2" /><text x=${x(ostT) + 8} y=${y(teraz[ostT]) + 4} class="wykres__lab is--b">${nTeraz}</text></g>`}
      ${hov != null && html`<line x1=${x(hov)} x2=${x(hov)} y1=${T} y2=${H - B} class="wykres__celownik" />`}
    </svg>
    ${hov != null && html`<div class="wykres__tip" style=${`left:${(x(hov) / W) * 100}%`}><span>${etykiety[hov]}</span>
      ${hov <= ostT && html`<span><i style=${`background:${kolor}`}></i><b>${zl(teraz[hov])}</b> ${nTeraz}</span>`}
      ${hov <= ostP && html`<span><i style=${`background:${KOLOR_PRZED}`}></i><b>${zl(przed[hov])}</b> ${nPrzed}</span>`}</div>`}
  </div>`;
}
// Słupki miesięcy: rok bieżący (kolor) i poprzedni (szary), obok siebie z odstępem 2 px
function WykresSlupki({ teraz, przed, kolor, nTeraz, nPrzed }) {
  const W = 640, H = 240, L = 64, R = 12, T = 14, B = 28;
  const max = niceMax(Math.max(...teraz, ...przed, 0));
  const gw = (W - L - R) / 12, bw = Math.min(18, (gw - 10) / 2);
  const y = (v) => T + (1 - v / max) * (H - T - B);
  const [hov, setHov] = useState(null);
  const slup = (cx, v, c) => { const h = Math.max(0, H - B - y(v)); const r = Math.min(4, h); return html`<path fill=${c} d=${`M${cx},${H - B}V${H - B - h + r}Q${cx},${H - B - h} ${cx + r},${H - B - h}H${cx + bw - r}Q${cx + bw},${H - B - h} ${cx + bw},${H - B - h + r}V${H - B}Z`} />`; };
  return html`<div class="wykres">
    <svg viewBox=${`0 0 ${W} ${H}`} onPointerLeave=${() => setHov(null)} role="img" aria-label=${`${nTeraz} i ${nPrzed} po miesiącach`}>
      ${[0, 0.25, 0.5, 0.75, 1].map((f) => html`<g><line x1=${L} x2=${W - R} y1=${y(max * f)} y2=${y(max * f)} class="wykres__grid" /><text x=${L - 8} y=${y(max * f) + 4} text-anchor="end" class="wykres__os">${zlK(max * f)}</text></g>`)}
      ${MIES_KR.map((m, i) => { const cx = L + i * gw + gw / 2; return html`<g onPointerEnter=${() => setHov(i)}>
        <rect x=${L + i * gw} y=${T} width=${gw} height=${H - T - B} fill=${hov === i ? "rgba(0,0,0,.04)" : "transparent"} />
        ${slup(cx - bw - 1, przed[i], KOLOR_PRZED)}${slup(cx + 1, teraz[i], kolor)}
        <text x=${cx} y=${H - 8} text-anchor="middle" class="wykres__os">${m}</text></g>`; })}
    </svg>
    ${hov != null && html`<div class="wykres__tip" style=${`left:${((L + hov * gw + gw / 2) / W) * 100}%`}><span>${MIESIACE[hov]}</span>
      <span><i style=${`background:${kolor}`}></i><b>${zl(teraz[hov])}</b> ${nTeraz}</span><span><i style=${`background:${KOLOR_PRZED}`}></i><b>${zl(przed[hov])}</b> ${nPrzed}</span>
      ${zmiana(teraz[hov], przed[hov]) != null && html`<span>${procent(zmiana(teraz[hov], przed[hov]))} r/r</span>`}</div>`}
  </div>`;
}

function RaportyPanel({ db, f, setF }) {
  const rodz = f.rodzaj, a = okres(rodz, f.przes), b = okres(rodz, f.przes - 1);
  const osoby = [{ ini: "", imie: "Wszyscy" }, ...OPIEKUNOWIE_AKT];
  return html`<div class="panel__inner">
    <div><h1 class="h">Raporty</h1><p class="note">Przychód netto ze zleceń (kwota z wyceny zaakceptowanej przez klienta), bez anulowanych.</p></div>
    <${Seg} value=${rodz} options=${[["miesiac", "Miesiąc"], ["kwartal", "Kwartał"], ["rok", "Rok"]]} onChange=${(v) => setF({ ...f, rodzaj: v, przes: 0 })} />
    <div class="okres"><button class="btn is--ghost" onClick=${() => setF({ ...f, przes: f.przes - 1 })}>‹</button><b>${a.nazwa}</b>
      <button class="btn is--ghost" disabled=${f.przes >= 0} onClick=${() => setF({ ...f, przes: f.przes + 1 })}>›</button><span class="note">porównanie: ${b.nazwa}</span></div>
    <${Seg} label="Liczę wg daty" value=${f.wg} options=${[["przyjecia", "Przyjęcia zlecenia"], ["zakonczenia", "Zakończenia"]]} onChange=${(v) => setF({ ...f, wg: v })} />
    <div class="osoby">${osoby.map((o) => { const P_ = zleceniaDoPrzychodu(db.zlecenia, { opiekun: o.ini, wg: f.wg }); const s1 = suma(P_, a.od, a.doW), s0 = suma(P_, b.od, b.doW);
      return html`<button class=${`osoba${f.opiekun === o.ini ? " is--on" : ""}`} onClick=${() => setF({ ...f, opiekun: o.ini })}>
        <span>${o.ini ? html`<${Kropka} ini=${o.ini} />` : ""}${o.ini ? `${o.ini} · ${o.imie}` : o.imie}</span><b>${zl(s1)}</b><small>${procent(zmiana(s1, s0))} do ${b.nazwa}</small></button>`; })}</div>
  </div>`;
}
function RaportyPodglad({ db, f }) {
  const [tabela, setTabela] = useState(false);
  const rodz = f.rodzaj, a = okres(rodz, f.przes), b = okres(rodz, f.przes - 1);
  const P_ = zleceniaDoPrzychodu(db.zlecenia, { opiekun: f.opiekun, wg: f.wg });
  const kolor = f.opiekun ? kolorOp(f.opiekun) : KOLORY_OPIEKUNOW[0];
  const s1 = suma(P_, a.od, a.doW), s0 = suma(P_, b.od, b.doW), n1 = P_.filter((p) => new Date(p.data) >= a.od && new Date(p.data) < a.doW).length;
  const dzis = new Date();
  let wykres, wiersze;
  if (rodz === "rok") {
    const t = miesiaceRoku(P_, a.od.getFullYear()), p = miesiaceRoku(P_, b.od.getFullYear());
    wykres = html`<${WykresSlupki} teraz=${t} przed=${p} kolor=${kolor} nTeraz=${a.nazwa} nPrzed=${b.nazwa} />`;
    wiersze = MIESIACE.map((m, i) => [m, t[i], p[i]]);
  } else {
    let t = seriaNarastajaca(P_, a.od, a.dni); const p = seriaNarastajaca(P_, b.od, b.dni);
    if (dzis >= a.od && dzis < a.doW) t = t.slice(0, Math.round((new Date(dzis.getFullYear(), dzis.getMonth(), dzis.getDate()) - a.od) / 864e5) + 1);
    const n = Math.max(a.dni, b.dni);
    const etyk = Array.from({ length: n }, (_, i) => (rodz === "miesiac" ? `${i + 1}. dzień miesiąca` : `${i + 1}. dzień kwartału`));
    const osX = rodz === "miesiac" ? [0, 7, 14, 21, 28].map((i) => [i, `${i + 1}.`]) : [0, 1, 2].map((k) => { const d = new Date(a.od.getFullYear(), a.od.getMonth() + k, 1); return [Math.round((d - a.od) / 864e5), MIES_KR[d.getMonth()]]; });
    wykres = html`<${WykresLinie} teraz=${t} przed=${p} etykiety=${etyk} kolor=${kolor} nTeraz=${a.nazwa} nPrzed=${b.nazwa} osX=${osX} />`;
    wiersze = rodz === "miesiac" ? [] : [0, 1, 2].map((k) => { const o1 = new Date(a.od.getFullYear(), a.od.getMonth() + k, 1), o0 = new Date(b.od.getFullYear(), b.od.getMonth() + k, 1);
      return [`${MIESIACE[o1.getMonth()]} / ${MIESIACE[o0.getMonth()]}`, suma(P_, o1, new Date(o1.getFullYear(), o1.getMonth() + 1, 1)), suma(P_, o0, new Date(o0.getFullYear(), o0.getMonth() + 1, 1))]; });
  }
  const C = czasyEtapow(db.zlecenia), maxC = Math.max(1, ...C.map((c) => c.mediana));
  const kto = f.opiekun ? `${f.opiekun} · ${opiekun(f.opiekun)?.imie || ""}` : "wszyscy opiekunowie";
  return html`<div class="preview">
    <div class="preview__bar"><b>Przychód netto — ${kto}</b><span class="preview__info">${a.nazwa} vs ${b.nazwa} · wg daty ${f.wg === "zakonczenia" ? "zakończenia" : "przyjęcia"}</span></div>
    <div class="preview__scroll">
      <div class="price__sum" style="margin-top:0">
        <div class="stat is--main"><span>${a.nazwa}</span><b>${zl(s1)}</b></div>
        <div class="stat"><span>${b.nazwa}</span><b>${zl(s0)}</b></div>
        <div class="stat"><span>Zmiana</span><b>${procent(zmiana(s1, s0))}</b></div>
        <div class="stat"><span>Zleceń</span><b>${n1}</b></div>
      </div>
      <div class="card">
        <div class="card__head"><span class="card__title">${rodz === "rok" ? "Przychód po miesiącach" : "Przychód narastająco"}</span>
          <span class="legend"><span><i class="is--line" style=${`background:${kolor}`}></i>${a.nazwa}</span><span><i class="is--line is--dash"></i>${b.nazwa}</span>
          <button class="link" onClick=${() => setTabela(!tabela)}>${tabela ? "Wykres" : "Tabela"}</button></span></div>
        <div class="card__body">${tabela ? html`<table class="tbl is--static"><thead><tr><th>${rodz === "rok" ? "Miesiąc" : rodz === "kwartal" ? "Miesiące" : "Okres"}</th><th class="r">${a.nazwa}</th><th class="r">${b.nazwa}</th><th class="r">Zmiana</th></tr></thead>
            <tbody>${(wiersze.length ? wiersze : [[`${a.nazwa} / ${b.nazwa}`, s1, s0]]).map(([e, x1, x0]) => html`<tr><td>${e}</td><td class="r">${zl(x1)}</td><td class="r">${zl(x0)}</td><td class="r">${procent(zmiana(x1, x0))}</td></tr>`)}</tbody></table>`
          : P_.length ? wykres : html`<p class="empty">Brak zleceń z kwotą dla tego wyboru.</p>`}</div>
      </div>
      <div class="card">
        <div class="card__head"><span class="card__title">Na co najdłużej czekamy</span><span class="card__sub">czas od końca poprzedniego etapu do końca obecnego · wszystkie zlecenia</span></div>
        <div class="card__body">${C.length ? html`<table class="tbl is--static"><thead><tr><th>Etap</th><th>Mediana</th><th class="r">Średnio</th><th class="r">Najdłużej</th><th class="r">Pomiarów</th></tr></thead>
          <tbody>${C.map((c) => html`<tr><td>${c.nazwa}</td><td><span class="belka"><i style=${`width:${(100 * c.mediana) / maxC}%`}></i></span>${opisCzasu(c.mediana)}</td>
            <td class="r">${opisCzasu(c.srednia)}</td><td class="r">${opisCzasu(c.max)} <small>${c.maxZlecenie}</small></td><td class="r">${c.n}</td></tr>`)}</tbody></table>
          <p class="note">Godziny zegarowe (z nocami i weekendami) — roboczo. Liczą się tylko etapy, przy których odhaczono też poprzedni.</p>`
          : html`<p class="empty">Jeszcze brak odhaczonych etapów.</p>`}</div>
      </div>
    </div>
  </div>`;
}

// ===== Kalendarz terminów (wszystkie role) =====
const MIESIACE = ["styczeń", "luty", "marzec", "kwiecień", "maj", "czerwiec", "lipiec", "sierpień", "wrzesień", "październik", "listopad", "grudzień"];
// Wydarzenia firmowe: dzień wolny (cała firma), spotkanie, dostawa, inne — obsługa klienta i wyżej
function Wydarzenia({ wyd, setWyd }) {
  const moge = wolno("wydarzenia"), zarzadza = wolno("terminyUstawienia");
  const [w, setW] = useState(() => ({ tytul: "", typ: "dzień wolny", od: dzisISO(), do: dzisISO(), uwagi: "" }));
  const dzis = dzisISO();
  const lista = wyd.filter((x) => x.do >= dzis).sort((a, b) => a.od.localeCompare(b.od));
  if (!moge && !lista.length) return null;
  return html`<section class="group is--open"><div class="group__head"><span class="group__title">Wydarzenia</span><span class="group__summary">${lista.length || "brak"}</span></div>
    <div class="group__body">
      ${moge && html`<div class="grid2">
        <${Sel} label="Rodzaj" value=${w.typ} onChange=${(v) => setW({ ...w, typ: v })} options=${TYPY_WYDARZEN.map((t) => [t, t])} />
        <${Txt} label="Nazwa" value=${w.tytul} placeholder=${w.typ === "dzień wolny" ? "np. inwentaryzacja, wolne za sobotę" : "np. spotkanie z Antalis"} onChange=${(v) => setW({ ...w, tytul: v })} />
        <label class="f"><span class="f__label">Od</span><input type="date" value=${w.od} onInput=${(e) => setW({ ...w, od: e.target.value, do: w.do < e.target.value ? e.target.value : w.do })} /></label>
        <label class="f"><span class="f__label">Do (włącznie)</span><input type="date" value=${w.do} min=${w.od} onInput=${(e) => setW({ ...w, do: e.target.value })} /></label>
      </div>
      <${Txt} label="Uwagi" value=${w.uwagi} placeholder="opcjonalnie" onChange=${(v) => setW({ ...w, uwagi: v })} />
      <button class="btn" onClick=${() => { setWyd(dodajWydarzenie(wyd, { ...w, dodal: KONTO?.login })); setW({ ...w, tytul: "", uwagi: "" }); }}>Dodaj wydarzenie</button>`}
      ${lista.length > 0 && html`<div class="list">${lista.map((x) => html`<div class="list__item is--static"><span><b>${x.tytul}</b> · ${x.typ}<small>${x.od === x.do ? dataKrotka(x.od) : `${dataKrotka(x.od)} – ${dataKrotka(x.do)}`}${x.uwagi ? ` · ${x.uwagi}` : ""}${x.dodal ? ` · dodał(a) ${osobaNazwa(x.dodal)}` : ""}</small></span>
        ${moge && (zarzadza || x.dodal === KONTO?.login) && html`<button class="btn is--ghost" onClick=${() => setWyd(usunWydarzenie(wyd, x.id))}>Usuń</button>`}</div>`)}</div>`}
      ${moge && html`<p class="f__hint">„Dzień wolny” dotyczy całej firmy — w kalendarzu wygląda jak święto.</p>`}
    </div></section>`;
}

// Nieobecności: urlop / wolne / chorobowe / inne — każdy swoje, admin i menadżer także za innych
function Nieobecnosci({ nieob, setNieob }) {
  const za = wolno("terminyUstawienia");
  const [w, setW] = useState(() => ({ kto: KONTO?.login || "", typ: "urlop", od: dzisISO(), do: dzisISO(), uwagi: "" }));
  const dzis = dzisISO();
  const lista = nieob.filter((x) => x.do >= dzis).sort((a, b) => a.od.localeCompare(b.od));
  const osoby = KONTA.filter((k) => k.rola !== "admin");
  return html`<section class="group is--open"><div class="group__head"><span class="group__title">Nieobecności</span><span class="group__summary">${lista.length || "brak"}</span></div>
    <div class="group__body">
      <div class="grid2">
        ${za ? html`<${Sel} label="Kto" value=${w.kto} onChange=${(v) => setW({ ...w, kto: v })} options=${[...osoby.map((k) => [k.login, k.imie]), ...(osoby.some((k) => k.login === KONTO?.login) ? [] : [[KONTO?.login || "", KONTO?.imie || ""]])]} />`
          : html`<label class="f"><span class="f__label">Kto</span><input type="text" value=${KONTO?.imie || ""} readOnly /></label>`}
        <${Sel} label="Rodzaj" value=${w.typ} onChange=${(v) => setW({ ...w, typ: v })} options=${TYPY_NIEOBECNOSCI.map((t) => [t, t])} />
        <label class="f"><span class="f__label">Od</span><input type="date" value=${w.od} onInput=${(e) => setW({ ...w, od: e.target.value, do: w.do < e.target.value ? e.target.value : w.do })} /></label>
        <label class="f"><span class="f__label">Do (włącznie)</span><input type="date" value=${w.do} min=${w.od} onInput=${(e) => setW({ ...w, do: e.target.value })} /></label>
      </div>
      <${Txt} label="Uwagi" value=${w.uwagi} placeholder="opcjonalnie" onChange=${(v) => setW({ ...w, uwagi: v })} />
      <button class="btn" onClick=${() => { setNieob(dodajNieobecnosc(nieob, { ...w, kto: za ? w.kto : KONTO?.login, dodal: KONTO?.login })); setW({ ...w, uwagi: "" }); }}>Dodaj nieobecność</button>
      ${lista.length > 0 && html`<div class="list">${lista.map((x) => html`<div class="list__item is--static"><span><b>${osobaNazwa(x.kto)}</b> · ${x.typ}<small>${x.od === x.do ? dataKrotka(x.od) : `${dataKrotka(x.od)} – ${dataKrotka(x.do)}`}${x.uwagi ? ` · ${x.uwagi}` : ""}</small></span>
        ${(za || x.kto === KONTO?.login) && html`<button class="btn is--ghost" onClick=${() => setNieob(usunNieobecnosc(nieob, x.id))}>Usuń</button>`}</div>`)}</div>`}
    </div></section>`;
}
function KalendarzPanel({ db, otworzZlecenie, prog, setProg, nieob, setNieob, wyd, setWyd }) {
  const g = grupyTerminow(db.zlecenia, new Date(), prog);
  const [zgoda, setZgoda] = useState(() => (typeof Notification !== "undefined" ? Notification.permission : "brak"));
  return html`<div class="panel__inner">
    <div><h1 class="h">Kalendarz</h1><p class="note">Terminy zleceń w realizacji. Kolor kropki = opiekun. Pilne: do terminu ≤ ${prog} ${prog === 1 ? "dzień" : "dni"}.</p></div>
    <div class="legenda">${OPIEKUNOWIE_AKT.map((o) => html`<span><${Kropka} ini=${o.ini} />${o.ini} · ${o.imie}</span>`)}</div>
    ${Object.entries(g).filter(([, l]) => l.length).map(([k, l]) => html`<section class="group is--open"><div class="group__head"><span class="group__title">${k}</span><span class="group__summary">${l.length}</span></div>
      <div class="group__body"><div class="list">${l.map(({ z: x }) => html`<button class="list__item" onClick=${() => otworzZlecenie(x.id)}>
        <span><${Kropka} ini=${x.opiekun} /><b>${x.numer}</b> ${x.nazwa || "bez nazwy"} <${Termin} zl_=${x} /><small>${x.klient || "—"}${(x.etapy || []).length ? ` · etapy ${postep(x.etapy).gotowe}/${postep(x.etapy).wszystkie}` : ""}</small><${Krok} zl_=${x} /></span></button>`)}</div></div></section>`)}
    ${!db.zlecenia.some((x) => x.status === "w realizacji") && html`<p class="empty">Brak zleceń w realizacji.</p>`}
    <${Wydarzenia} wyd=${wyd} setWyd=${setWyd} />
    <${Nieobecnosci} nieob=${nieob} setNieob=${setNieob} />
    ${wolno("terminyUstawienia") && html`<div class="cfg__row"><label>Pilne, gdy do terminu zostało</label><${Num} unit="dni" value=${prog} min=${0} onChange=${(v) => setProg(Math.max(0, Math.round(v)))} /></div>`}
    ${zgoda !== "brak" && html`<p class="note">${zgoda === "granted" ? "Powiadomienia w przeglądarce są włączone — dostaniesz je, gdy aplikacja jest otwarta." : zgoda === "denied" ? "Powiadomienia zablokowane w ustawieniach przeglądarki." : html`<button class="link" onClick=${() => Notification.requestPermission().then(setZgoda)}>Włącz powiadomienia w przeglądarce</button> — o zleceniach pilnych i po terminie.`}</p>`}
  </div>`;
}
const osobaNazwa = (kto) => KONTA.find((k) => k.login === kto)?.imie || kto;
function KalendarzPodglad({ db, otworzZlecenie, prog, nieob, wyd }) {
  const dzis = new Date(), dzisS = dzisISO(dzis);
  const miesiace = [0, 1, 2].map((i) => new Date(dzis.getFullYear(), dzis.getMonth() + i, 1));
  const naDzien = {};
  for (const x of db.zlecenia) if (x.termin && x.status !== "anulowane") (naDzien[x.termin] ||= []).push(x);
  const A = alarmy(db.zlecenia, dzis, prog);
  return html`<div class="preview">
    <div class="preview__bar"><b>Najbliższe 3 miesiące</b><span class="preview__info">${A.length ? `${A.filter((a) => a.stan === "po terminie").length} po terminie · ${A.filter((a) => a.stan === "pilne").length} pilne` : "nic pilnego"}</span></div>
    <div class="preview__scroll">${miesiace.map((m) => {
      const start = (m.getDay() + 6) % 7, dni = new Date(m.getFullYear(), m.getMonth() + 1, 0).getDate();
      const komorki = [...Array(start).fill(null), ...Array.from({ length: dni }, (_, i) => i + 1)];
      return html`<div class="card"><div class="card__head"><span class="card__title">${MIESIACE[m.getMonth()]} ${m.getFullYear()}</span></div>
        <div class="card__body"><div class="kal">${["pn", "wt", "śr", "cz", "pt", "sb", "nd"].map((d) => html`<span class="kal__dn">${d}</span>`)}
          ${komorki.map((d) => { if (!d) return html`<span></span>`;
            const iso = `${m.getFullYear()}-${String(m.getMonth() + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
            const lista = naDzien[iso] || [];
            const sw = swieto(iso), dow = (start + d - 1) % 7, nb = nieobecniWDniu(nieob, iso), wd = wydarzeniaWDniu(wyd, iso);
            const wolny = wd.some((x) => x.typ === "dzień wolny");
            return html`<div class=${`kal__d${iso === dzisS ? " is--dzis" : ""}${iso < dzisS ? " is--minione" : ""}${sw || wolny ? " is--swieto" : dow >= 5 ? " is--weekend" : ""}`}><span class="kal__nr">${d}${sw && html` <small>${sw}</small>`}</span>
              ${wd.map((x) => html`<span class=${`kal__w is--${x.typ === "dzień wolny" ? "wolny" : "inne"}`} title=${`${x.tytul} — ${x.typ}${x.uwagi ? `: ${x.uwagi}` : ""}`}>${x.tytul}</span>`)}
              ${nb.map((x) => html`<span class=${`kal__n is--${x.typ}`} title=${`${osobaNazwa(x.kto)} — ${x.typ}${x.uwagi ? `: ${x.uwagi}` : ""}`}>${osobaNazwa(x.kto)} · ${x.typ}</span>`)}
              ${lista.map((x) => { const t = stanTerminu(x, dzis, prog); return html`<button class=${`kal__z is--${t.stan === "po terminie" ? "po" : t.stan === "pilne" ? "pilne" : t.stan === "zamkniete" ? "zamkniete" : "ok"}`} style=${`--k:${kolorOp(x.opiekun)}`} title=${`${x.numer} ${x.nazwa || ""} · ${x.klient || ""}`} onClick=${() => otworzZlecenie(x.id)}>${x.numer.split("/")[0]} ${x.nazwa || x.klient || ""}</button>`; })}</div>`; })}
        </div></div></div>`; })}</div>
  </div>`;
}
// Powiadomienie o pilnych: w rogu ekranu po zalogowaniu (zamykane do następnej zmiany) + powiadomienie przeglądarki
function Alarmy({ db, prog, otworzZlecenie }) {
  const A = alarmy(db.zlecenia, new Date(), prog);
  const klucz = A.map((a) => `${a.z.id}:${a.stan}`).join("|");
  const [zamkniete, setZamkniete] = useState(() => store.get("kk.alarmyZamkniete", ""));
  useEffect(() => {
    if (!A.length || typeof Notification === "undefined" || Notification.permission !== "granted") return;
    const dzis = dzisISO(), byly = store.get("kk.powiadomiono", {});
    const nowe = A.filter((a) => byly[a.z.id] !== `${dzis}:${a.stan}`);
    if (!nowe.length) return;
    try { new Notification("Kolory — terminy zleceń", { body: nowe.map((a) => `${a.z.numer} ${a.z.nazwa || ""} — ${opisDni(a.dni)}`).join("\n") }); } catch {}
    for (const a of nowe) byly[a.z.id] = `${dzis}:${a.stan}`;
    store.set("kk.powiadomiono", byly);
  }, [klucz]);
  if (!A.length || zamkniete === klucz) return null;
  return html`<div class="alarm">
    <div class="alarm__head"><b>${A.length === 1 ? "Zlecenie wymaga uwagi" : A.length % 10 >= 2 && A.length % 10 <= 4 && (A.length % 100 < 10 || A.length % 100 >= 20) ? `${A.length} zlecenia wymagają uwagi` : `${A.length} zleceń wymaga uwagi`}</b>
      <button class="link" onClick=${() => { setZamkniete(klucz); store.set("kk.alarmyZamkniete", klucz); }}>Zamknij</button></div>
    ${A.slice(0, 5).map((a) => html`<button class=${`alarm__z is--${a.stan === "po terminie" ? "po" : "pilne"}`} onClick=${() => otworzZlecenie(a.z.id)}>
      <${Kropka} ini=${a.z.opiekun} /><span><b>${a.z.numer}</b> ${a.z.nazwa || ""}<small>${opisDni(a.dni)} · ${dataKrotka(a.z.termin)}</small></span></button>`)}
    ${A.length > 5 && html`<span class="note">i ${A.length - 5} więcej — zobacz Kalendarz</span>`}
  </div>`;
}

// ===== Magazyn =====
function MagazynPanel({ db, setDb, f, setF, seg, setSeg, reset, edytuj, setEdytuj }) {
  const formaty = [...new Set(db.papiery.map(kluczFormatu))].sort();
  const kolory = [...new Set(db.papiery.map((p) => p.kolor).filter(Boolean))].sort();
  const pusty = { nazwa: "", producent: "", dostawca: "", kolor: "", gram: 300, mikrony: 400, typ: "gładki", a: 700, b: 1000, wlokno: "dlugie", cenaDostawcy: 0, ilosc: 0 };
  const [nowy, setNowy] = useState(pusty);
  const [open, setOpen] = useState(false);
  const [pytaj, setPytaj] = useState(false);
  const setN = (k) => (v) => setNowy({ ...nowy, [k]: v });
  // Edycja papieru z kartoteki: formularz wypełnia się danymi wybranego papieru
  useEffect(() => {
    const p = edytuj && db.papiery.find((q) => q.id === edytuj);
    if (p) { setNowy({ ...pusty, ...p, ilosc: 0 }); setOpen(true); }
  }, [edytuj]);
  const zapiszEdycje = () => {
    if (!nowy.nazwa.trim()) return;
    const { ilosc, id, ...p } = nowy;
    setDb(edytujPapier(db, edytuj, p)); setEdytuj(null); setNowy(pusty); setOpen(false);
  };
  const anulujEdycje = () => { setEdytuj(null); setNowy(pusty); setOpen(false); };
  const dodaj = () => {
    if (!nowy.nazwa.trim()) return;
    const { ilosc, ...p } = nowy;
    let n = dodajPapier(db, p);
    const id = n.papiery[n.papiery.length - 1].id;
    if (ilosc > 0) n = przyjmij(n, id, ilosc, "Przyjęcie przy dodaniu do kartoteki");
    setDb(n); setNowy(pusty); setOpen(false);
  };
  const typy = f.typy || [];
  return html`<div class="panel__inner">
    <div><h1 class="h">Magazyn papieru</h1><p class="note">Magazyn wewnętrzny — papiery z innych zleceń, zwyżki, resztki. Bufor — regał z papierem przypisanym do zleceń w realizacji.</p></div>
    <${Seg} value=${seg} options=${[["magazyn", "Magazyn wewnętrzny"], ["bufor", "Bufor"]]} onChange=${setSeg}
      hint=${seg === "bufor" ? "Papier przypisany do zleceń: ile z magazynu, ile domówić, u kogo i na jakim etapie." : "Wszystkie papiery z kartoteki ze stanem — zero też widać."} />
    <section class="group is--open"><div class="group__head"><span class="group__title">Filtry</span>
      <button class="link" style="margin-left:auto" onClick=${() => setF({})}>Wyczyść</button></div>
      <div class="group__body">
        <${Txt} label="Nazwa" value=${f.szukaj || ""} placeholder="np. Keaykolour navy" onChange=${(v) => setF({ ...f, szukaj: v })} />
        <div class="grid2">
          <${Sel} label="Format arkusza" value=${f.format || ""} options=${[["", "Wszystkie"], ...formaty.map((x) => [x, x.replace("x", " × ")])]} onChange=${(v) => setF({ ...f, format: v })} />
          <${Sel} label="Kolor" value=${f.kolor || ""} options=${[["", "Wszystkie"], ...kolory.map((x) => [x, x])]} onChange=${(v) => setF({ ...f, kolor: v })} />
        </div>
        <div class="grid2">
          <${Num} label="Grubość od" unit="mm" value=${f.grubMin || 0} onChange=${(v) => setF({ ...f, grubMin: v })} />
          <${Num} label="Grubość do" unit="mm" value=${f.grubMax || 0} hint="np. 0,4 · 0 = bez limitu" onChange=${(v) => setF({ ...f, grubMax: v })} />
        </div>
        <div class="grid2">
          <${Num} label="Gramatura od" unit="g" value=${f.gramMin || 0} onChange=${(v) => setF({ ...f, gramMin: v })} />
          <${Num} label="Gramatura do" unit="g" value=${f.gramMax || 0} hint="0 = bez limitu" onChange=${(v) => setF({ ...f, gramMax: v })} />
        </div>
        ${seg === "bufor" && html`<div class="f"><span class="f__label">Status</span><div class="chips">${STATUSY_BUFORA.map((t) => html`<button aria-pressed=${(f.statusy || []).includes(t)} onClick=${() => { const st = f.statusy || []; setF({ ...f, statusy: st.includes(t) ? st.filter((x) => x !== t) : [...st, t] }); }}>${t}</button>`)}</div></div>`}
        <div class="f"><span class="f__label">Typ</span><div class="chips">${TYPY_PAPIERU.map((t) => html`<button aria-pressed=${typy.includes(t)} onClick=${() => setF({ ...f, typy: typy.includes(t) ? typy.filter((x) => x !== t) : [...typy, t] })}>${t}</button>`)}</div></div>
        ${seg === "magazyn" && html`<${Check} label="Ukryj papiery bez stanu" checked=${!!f.ukryjZera} onChange=${(v) => setF({ ...f, ukryjZera: v })} />`}
      </div></section>
    ${wolno("kartoteka") && html`<${Group} id="nowy" title=${edytuj ? "Edytuj papier w kartotece" : "Dodaj papier do kartoteki"} open=${open} toggle=${() => (edytuj ? anulujEdycje() : setOpen(!open))} summary=${edytuj ? "zmiana przelicza otwartą wycenę" : ""}>
      <${Txt} label="Nazwa" value=${nowy.nazwa} placeholder="np. Keaykolour Jet Black 300 g" onChange=${setN("nazwa")} />
      <div class="grid3">
        <${Txt} label="Producent" value=${nowy.producent} onChange=${setN("producent")} />
        <${Txt} label="Dostawca" value=${nowy.dostawca} onChange=${setN("dostawca")} />
        <${Txt} label="Kolor" value=${nowy.kolor} onChange=${setN("kolor")} />
      </div>
      <div class="grid3">
        <${Num} label="Gramatura" unit="g" value=${nowy.gram} onChange=${setN("gram")} />
        <${Grubosc} value=${nowy.mikrony} onChange=${setN("mikrony")} />
        <${Sel} label="Typ" value=${nowy.typ} options=${TYPY_PAPIERU.map((t) => [t, t])} onChange=${setN("typ")} />
      </div>
      <div class="grid3">
        <${Num} label="Bok A" unit="mm" value=${nowy.a} onChange=${setN("a")} />
        <${Num} label="Bok B" unit="mm" value=${nowy.b} onChange=${setN("b")} />
        <${Num} label="Cena / ark." unit="zł" value=${nowy.cenaDostawcy} onChange=${setN("cenaDostawcy")} />
      </div>
      <${Seg} label="Włókno" value=${nowy.wlokno} options=${[["dlugie", "Długie (LG)"], ["krotkie", "Krótkie (SG)"]]} onChange=${setN("wlokno")} />
      ${edytuj ? html`<div class="actions" style="margin-top:0">
          <button class="btn is--primary" onClick=${zapiszEdycje} disabled=${!nowy.nazwa.trim()}>Zapisz zmiany</button>
          <button class="btn" onClick=${anulujEdycje}>Anuluj</button>
          <span class="note">Stan magazynu zmieniasz w tabeli (+N / −N), nie tutaj.</span></div>`
        : html`<${Num} label="Na stanie od razu" unit="ark." value=${nowy.ilosc} onChange=${setN("ilosc")} hint="Trafi do magazynu wewnętrznego." />
      <button class="btn is--primary" onClick=${dodaj} disabled=${!nowy.nazwa.trim()}>Dodaj do kartoteki</button>`}
    </${Group}>`}
    <p class="note">Dane zapisują się na razie w tej przeglądarce. ${wolno("maszyny") && html`<button class="link" onClick=${() => { if (!pytaj) { setPytaj(true); setTimeout(() => setPytaj(false), 4000); return; } reset(); setPytaj(false); }}>${pytaj ? "Kliknij ponownie — wszystkie stany i zlecenia wrócą do przykładu" : "Przywróć dane przykładowe"}</button>`}</p>
  </div>`;
}
function MagazynPodglad({ db, setDb, f, seg, otworzZlecenie, edytuj, setEdytuj }) {
  const [ruch_, setRuch] = useState({});
  const P = db.papiery;
  if (seg === "bufor") {
    const ok = new Set(filtruj(P, { ...f, tylkoNaStanie: false }).map((p) => p.id));
    const st = f.statusy || [];
    const rows = listaBufora(db).filter((r) => ok.has(r.poz.papierId) && (!st.length || st.includes(r.status)));
    const ile = (s_) => listaBufora(db).filter((r) => r.status === s_).length;
    return html`<div class="preview"><div class="preview__bar"><b>Bufor</b>
        <span class="preview__info">${STATUSY_BUFORA.map((s_) => `${s_}: ${ile(s_)}`).join(" · ")}</span></div>
      <div class="preview__scroll"><div class="card"><div class="card__body">
        ${rows.length ? html`<table class="tbl is--static"><thead><tr><th>Zlecenie</th><th class="l">Papier</th><th>Z magazynu</th><th>Domówić</th><th>U kogo</th><th>Status</th><th>W buforze</th></tr></thead>
          <tbody>${rows.map(({ zlecenie: z_, poz, status, wBuforze }) => { const p = P.find((x) => x.id === poz.papierId) || {}; return html`<tr class="has--sub">
            <td><button class="link" onClick=${() => otworzZlecenie(z_.id)}><b>${z_.numer}</b></button><small>${z_.nazwa || "—"} · ${z_.klient || "—"}</small></td>
            <td class="l">${p.nazwa}<small>${kluczFormatu(p).replace("x", " × ")} ${p.wlokno === "dlugie" ? "LG" : "SG"} · ${grub(p.mikrony)}</small></td>
            <td>${poz.zMagazynu}</td>
            <td>${poz.domowic ? html`${poz.domowic}${poz.przyjeto ? html`<small>dostarczono ${poz.przyjeto}</small>` : ""}` : "—"}</td>
            <td>${poz.domowic ? html`<${Dostawca} db=${db} setDb=${setDb} zlecenieId=${z_.id} poz=${poz} edytuj=${status !== "gotowy"} />` : "—"}</td>
            <td><${Status} st=${status} poz=${poz} /></td>
            <td><b>${wBuforze}</b></td></tr>
            <tr class="sub"><td colspan="7"><${AkcjaPozycji} db=${db} setDb=${setDb} zlecenieId=${z_.id} poz=${poz} /></td></tr>`; })}</tbody></table>`
          : html`<p class="empty">${st.length ? "Brak pozycji o tym statusie." : "Bufor jest pusty — wpisy powstają, gdy tworzysz zlecenie z wyceny."}</p>`}
      </div></div></div></div>`;
  }
  // Magazyn wewnętrzny = kartoteka ze stanem: zera widać (wyszarzone), opcjonalnie ukryte
  const lista = filtruj(P, { ...f, tylkoNaStanie: !!f.ukryjZera }, (id) => stanMagazynu(db, id));
  const suma = lista.reduce((a, p) => a + stanMagazynu(db, p.id), 0);
  const naStanie = lista.filter((p) => stanMagazynu(db, p.id) > 0).length;
  const zapisz = (p) => { const n = ruch_[p.id]; if (!n) return; setDb(n > 0 ? przyjmij(db, p.id, n, "Przyjęcie ręczne") : korekta(db, p.id, n, "Korekta ręczna")); setRuch({ ...ruch_, [p.id]: 0 }); };
  return html`<div class="preview"><div class="preview__bar"><b>Magazyn wewnętrzny</b><span class="preview__info">${lista.length} papierów · ${naStanie} na stanie · ${suma} ark.</span></div>
    <div class="preview__scroll"><div class="card"><div class="card__body">
      ${lista.length ? html`<table class="tbl is--static"><thead><tr><th>Papier</th><th>Format</th><th>Gramatura</th><th>Typ</th><th>Dostawca</th><th>Cena / ark.</th><th>Stan</th><th>Przyjęcie / korekta</th></tr></thead>
        <tbody>${lista.map((p) => { const stn = stanMagazynu(db, p.id); return html`<tr class=${`${stn > 0 ? "" : "is--zero"}${edytuj === p.id ? " is--on" : ""}`}>
          <td>${wolno("kartoteka") ? html`<button class="link is--name" title="Edytuj dane papieru" onClick=${() => setEdytuj(p.id)}>${p.nazwa}</button>` : p.nazwa}<small>${p.kolor || "—"} · ${p.producent || ""}</small></td>
          <td>${kluczFormatu(p).replace("x", " × ")}<small>${p.wlokno === "dlugie" ? "długie włókno" : "krótkie włókno"}</small></td>
          <td>${p.gram} g<small>${grub(p.mikrony)}</small></td><td>${p.typ}</td><td>${p.dostawca || "—"}</td><td>${zl(p.cenaDostawcy)}</td>
          <td><b>${stn}</b></td>
          <td><div class="inline"><${Num} value=${ruch_[p.id] || 0} min=${-99999} onChange=${(v) => setRuch({ ...ruch_, [p.id]: v })} unit="ark." />
            <button class="btn" onClick=${() => zapisz(p)} title="Dodatnia liczba = przyjęcie, ujemna = korekta">Zapisz</button></div></td>
        </tr>`; })}</tbody></table>
        <p class="note" style="margin-top:10px">Wpisz +N, aby przyjąć arkusze (np. zwyżkę), albo −N, aby skorygować stan po inwentaryzacji. Każdy ruch zostaje w historii.</p>`
        : html`<p class="empty">Brak papierów dla tych filtrów.</p>`}
    </div></div></div></div>`;
}

// ===== Ustawienia: Maszyny i Cenniki =====
const ETYKIETY = {
  nazwa: "Nazwa", krawedzMax: "Krawędź wiodąca maks.", dlugoscMax: "Długość arkusza maks. (szuflady)", dlugoscMaxBypass: "Długość maks. (bypass)",
  minKrawedz: "Krawędź min.", minDlugosc: "Długość min.", gramMax: "Gramatura maks.", gramMaxSzuflady: "Gramatura maks. — szuflady",
  gramMaxDupleks: "Gramatura maks. — dupleks", progWloknaGram: "Włókno wzdłuż krawędzi wiodącej od", margines: "Margines formatki (na bok)",
  maxA: "Format maks. — bok A", maxB: "Format maks. — bok B", montazMax: "Montaż maks. (użytków)", obciecieArkusza: "Obcięcie krawędzi arkusza (na bok)", wysokoscStosu: "Wysokość stosu pod nożem",
};
const JEDN = { krawedzMax: "mm", dlugoscMax: "mm", dlugoscMaxBypass: "mm", minKrawedz: "mm", minDlugosc: "mm", gramMax: "g", gramMaxSzuflady: "g", gramMaxDupleks: "g", progWloknaGram: "g", margines: "mm", maxA: "mm", maxB: "mm", obciecieArkusza: "mm", wysokoscStosu: "mm" };
const STACJE = { cyfra: "Druk cyfrowy", kaszerowanie: "Kaszerowanie", sztancowanie: "Sztancowanie", sito: "Sitodruk", tloczenie: "Tłoczenie", letterpress: "Letterpress", gilotyna: "Gilotyna" };

function Maszyny({ M, setM, reset }) {
  return html`<div class="panel__inner">
    <div><h1 class="h">Maszyny</h1><p class="note">Formaty i reguły stacji. Silnik cięcia bierze je stąd — zmiana działa od razu we wszystkich wycenach.</p></div>
    ${Object.keys(M).map((k) => html`<section class="group is--open"><div class="group__head"><span class="group__title">${STACJE[k] || k}</span><span class="group__summary">${M[k].nazwa}</span></div>
      <div class="group__body cfg">${Object.keys(M[k]).filter((p) => typeof M[k][p] === "number").map((p) => html`<div class="cfg__row"><label>${ETYKIETY[p] || p}</label>
        <${Num} unit=${JEDN[p]} value=${M[k][p]} onChange=${(v) => setM((x) => { x[k][p] = v; })} /></div>`)}</div></section>`)}
    <p class="note">Dane ${M.cyfra.nazwa} wg producenta; próg włókna i marginesy — z praktyki, do potwierdzenia przez operatora. <button class="link" onClick=${reset}>Przywróć domyślne</button></p>
  </div>`;
}

function Cenniki({ C, setC, reset }) {
  const sekcje = [["tloczenie", "Tłoczenie"], ["letterpress", "Letterpress"], ["sztancowanie", "Sztancowanie"], ["wykonczenie", "Wykończenie i stałe"]];
  return html`<div class="panel__inner">
    <div><h1 class="h">Cenniki</h1><p class="note">Stawki przeniesione z arkusza. Zmiana tutaj przelicza wszystkie wyceny.</p></div>
    <section class="group is--open"><div class="group__head"><span class="group__title">Druk cyfrowy</span><span class="group__summary">cena przelotu wg liczby arkuszy</span></div>
      <div class="group__body">
        <table class="cfg__matrix"><thead><tr><th></th><th>≤ ${C.cyfra.progi[0]}</th><th>≤ ${C.cyfra.progi[1]}</th><th>≤ ${C.cyfra.progi[2]}</th><th>więcej</th></tr></thead>
          <tbody>${Object.keys(C.cyfra.kolory).map((k) => html`<tr><th>${k}</th>${C.cyfra.kolory[k].map((v, i) => html`<td><${Num} value=${v} onChange=${(n) => setC((x) => { x.cyfra.kolory[k][i] = n; })} /></td>`)}</tr>`)}</tbody></table>
        <div class="cfg__row"><label>Minimalka</label><${Num} unit="zł" value=${C.cyfra.minimalka} onChange=${(v) => setC((x) => { x.cyfra.minimalka = v; })} /></div>
      </div></section>
    <section class="group is--open"><div class="group__head"><span class="group__title">Sitodruk</span></div>
      <div class="group__body cfg">
        ${["klisze", "swiecenie", "ustawienie", "minimalka"].map((p) => html`<div class="cfg__row"><label>${{ klisze: "Klisze", swiecenie: "Świecenie", ustawienie: "Ustawienie", minimalka: "Minimalka" }[p]}</label><${Num} unit="zł" value=${C.sito[p]} onChange=${(v) => setC((x) => { x.sito[p] = v; })} /></div>`)}
        ${Object.keys(C.sito.przeloty).map((p) => html`<div class="cfg__row"><label>${p}<small>za przelot</small></label><${Num} unit="zł" value=${C.sito.przeloty[p]} onChange=${(v) => setC((x) => { x.sito.przeloty[p] = v; })} /></div>`)}
      </div></section>
    <section class="group is--open"><div class="group__head"><span class="group__title">Cięcie</span><span class="group__summary">stała kwota za linię cięcia</span></div>
      <div class="group__body cfg">
        <${Seg} label="Powtórzenia linii" value=${C.ciecie.tryb} options=${[["stos", "× liczba stosów"], ["arkusz", "× liczba arkuszy"]]} onChange=${(v) => setC((x) => { x.ciecie.tryb = v; })}
          hint=${C.ciecie.tryb === "stos" ? "Gilotyna tnie stos naraz — każdą linię liczymy raz na stos (wysokość stosu: Maszyny → Gilotyna)." : "Każda linia liczona osobno dla każdego arkusza / formatki — wyraźnie drożej przy dużych nakładach."} />
        <div class="cfg__row"><label>Stawka za linię cięcia</label><${Num} unit="zł" value=${C.ciecie.stawkaLinia} onChange=${(v) => setC((x) => { x.ciecie.stawkaLinia = v; })} /></div>
        <div class="cfg__row"><label>Minimalka</label><${Num} unit="zł" value=${C.ciecie.minimalka} onChange=${(v) => setC((x) => { x.ciecie.minimalka = v; })} /></div>
      </div></section>
    ${sekcje.map(([k, t]) => html`<section class="group is--open"><div class="group__head"><span class="group__title">${t}</span></div>
      <div class="group__body cfg">${Object.keys(C[k]).filter((p) => typeof C[k][p] === "number").map((p) => html`<div class="cfg__row"><label>${p.replace(/([A-Z0-9]+)/g, " $1").toLowerCase()}</label><${Num} value=${C[k][p]} onChange=${(v) => setC((x) => { x[k][p] = v; })} /></div>`)}</div></section>`)}
    <div class="cfg__row"><label>Marża na papier</label><${Num} value=${C.marzaPapier} onChange=${(v) => setC((x) => { x.marzaPapier = v; })} /></div>
    <p class="note"><button class="link" onClick=${reset}>Przywróć cennik z arkusza</button></p>
  </div>`;
}

// ===== Aplikacja =====
// ===== Wyceny robocze =====
const statusWyceny = (st) => (st === "robocza" ? "draft" : st === "zaakceptowana" ? "done" : "off");
const kwotaKrotka = (v) => `${new Intl.NumberFormat("pl-PL", { maximumFractionDigits: 0 }).format(v)} zł`;
// Pasek opcji oferty nad formularzem (dawniej „warianty” wyceny): przełączanie, dodanie (kopia bieżącego), nazwa, usunięcie
// Opcje oferty w górnym pasku (Radek 17.12.2026: nie zaciemniają formularza). Małe menu przy numerze wyceny:
// lista opcji z cenami, nowa opcja (kopia otwartej), nazwa, usunięcie, porównanie i tekst dla klienta.
function OpcjeMenu({ wyc, wariantId, akcje }) {
  const [open, setOpen] = useState(false);
  const [pytaj, setPytaj] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return;
    const zamknij = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    const esc = (e) => { if (e.key === "Escape") setOpen(false); };
    addEventListener("mousedown", zamknij); addEventListener("keydown", esc);
    return () => { removeEventListener("mousedown", zamknij); removeEventListener("keydown", esc); };
  }, [open]);
  const v = wyc.warianty.find((x) => x.id === wariantId);
  const wiele = wyc.warianty.length > 1;
  const zaakc = wyc.akceptacja?.wariantId;
  return html`<span class="opcje" ref=${ref}>
    <button class=${`opcje__btn${wiele ? " is--wiele" : ""}`} onClick=${() => setOpen(!open)} aria-expanded=${open} title="Opcje oferty — alternatywy dla klienta">
      ${wiele ? v?.nazwa : "Opcje oferty"} <span aria-hidden="true">▾</span></button>
    ${open && html`<div class="opcje__menu" role="menu">
      <div class="opcje__head"><b>Opcje oferty</b><span>alternatywy dla klienta, np. cyfra albo letterpress</span></div>
      ${wyc.warianty.map((x) => html`<button role="menuitemradio" aria-checked=${x.id === wariantId} class=${`opcje__item${x.id === wariantId ? " is--on" : ""}`} onClick=${() => { akcje.otworz(x.id); setOpen(false); }}>
        <span>${x.id === zaakc ? "✓ " : ""}${x.nazwa}</span>${typeof x.netto === "number" ? html`<small>${kwotaKrotka(x.netto)}</small>` : ""}</button>`)}
      <button class="opcje__item is--dodaj" onClick=${() => { akcje.dodaj(); setOpen(false); }}>+ Nowa opcja (kopia otwartej)</button>
      ${wiele && html`<div class="opcje__edycja">
        <label class="f"><span class="f__label">Nazwa otwartej opcji (widzi ją klient)</span><input type="text" value=${v?.nazwa || ""} onInput=${(e) => akcje.nazwij(wariantId, e.target.value)} /></label>
        <div class="opcje__dol">
          <button class="link" onClick=${() => { akcje.lista(); setOpen(false); }}>Porównaj opcje i tekst dla klienta →</button>
          ${wariantId !== zaakc && html`<button class=${`link${pytaj ? " is--warn" : ""}`} onClick=${() => { if (!pytaj) { setPytaj(true); setTimeout(() => setPytaj(false), 4000); return; } setPytaj(false); akcje.usun(wariantId); setOpen(false); }}>${pytaj ? "Kliknij ponownie" : "Usuń opcję"}</button>`}
        </div>
      </div>`}
    </div>`}
  </span>`;
}

function WariantyPasek({ wyc, wariantId, akcje }) {
  const v = wyc.warianty.find((x) => x.id === wariantId);
  const [pytaj, setPytaj] = useState(false);
  const zaakc = wyc.akceptacja?.wariantId;
  return html`<div class="warianty">
    <div class="chips warianty__chips">
      <span class="warianty__nr"><b>${wyc.numer}</b> <span class=${`status is--${statusWyceny(wyc.status)}`}>${wyc.status}</span></span>
      ${wyc.warianty.map((x) => html`<button aria-pressed=${x.id === wariantId} onClick=${() => akcje.otworz(x.id)}>${x.id === zaakc ? "✓ " : ""}${x.nazwa}${typeof x.netto === "number" ? html` <small>${kwotaKrotka(x.netto)}</small>` : ""}</button>`)}
      <button class="warianty__dodaj" title="Nowa opcja oferty jako kopia otwartej — zmień w niej technologię albo papier" onClick=${akcje.dodaj}>+ Opcja oferty</button>
      ${wyc.warianty.length > 1 && html`<button class="link warianty__por" onClick=${akcje.lista}>Porównaj →</button>`}
    </div>
    ${wyc.warianty.length > 1 && html`<div class="warianty__nazwa">
      <label class="f"><span class="f__label">Nazwa opcji (widzi ją klient)</span><input type="text" value=${v?.nazwa || ""} placeholder="np. Opcja 2 — letterpress" onInput=${(e) => akcje.nazwij(wariantId, e.target.value)} /></label>
      ${wariantId !== zaakc && html`<button class=${`link${pytaj ? " is--warn" : ""}`} onClick=${() => { if (!pytaj) { setPytaj(true); setTimeout(() => setPytaj(false), 4000); return; } setPytaj(false); akcje.usun(wariantId); }}>${pytaj ? "Kliknij ponownie, aby usunąć" : "Usuń opcję"}</button>`}
    </div>`}
  </div>`;
}
function WycenyPanel({ wyceny, sel, setSel, f, setF, opiekunowie, akt, nowa, otworz }) {
  const lista = filtrujWyceny(wyceny, f);
  const ile = (st) => wyceny.filter((w) => w.status === st).length;
  return html`<div class="panel__inner">
    <div><h1 class="h">Wyceny robocze</h1><p class="note">Wyceny, których klient jeszcze nie zaakceptował. Klient waha się między technologiami? Zrób kilka opcji oferty w jednej wycenie, wyślij jeden tekst z cenami, a opcję wybraną przez klienta zamień w zlecenie.</p></div>
    ${nowa && html`<button class="btn is--primary btn--duzy" onClick=${nowa}>+ Dodaj wycenę</button>`}
    <label class="f szukaj"><input type="search" value=${f.szukaj} placeholder="Szukaj: numer, nazwa, klient, produkt, opcja…" onInput=${(e) => setF({ ...f, szukaj: e.target.value })} /></label>
    <${Seg} value=${f.status} options=${[["robocza", `Robocze ${ile("robocza") || ""}`], ["zaakceptowana", "Zaakceptowane"], ["odrzucona", "Odrzucone"], ["", "Wszystkie"]]} onChange=${(v) => setF({ ...f, status: v })} />
    <${Sel} label="Opiekun" value=${f.opiekun} onChange=${(v) => setF({ ...f, opiekun: v })} options=${[["", "Wszyscy"], ...opiekunowie.map((o) => [o.ini, `${o.ini} · ${o.imie}`])]} />
    ${lista.length ? html`<div class="list">${lista.map((w) => { const c = zakresCen(w); return html`<button class=${`list__item${w.id === sel ? " is--on" : ""}`} onClick=${() => setSel(w.id)} onDblClick=${() => otworz?.(w.id)} title="Dwuklik: otwórz w edytorze">
      <span><${Kropka} ini=${w.opiekun} /><b>${w.numer}</b> ${w.nazwa || "bez nazwy"}${w.id === akt ? html` <small class="inline-tag">otwarta</small>` : ""}
        <small>${w.klient || "—"}${w.opiekun ? ` · ${w.opiekun}` : ""} · ${dataPL(w.zmieniona)} · ${w.warianty.length} ${w.warianty.length === 1 ? "opcja" : w.warianty.length < 5 ? "opcje" : "opcji"}${c ? ` · ${c.od === c.do ? kwotaKrotka(c.od) : `${kwotaKrotka(c.od)} – ${kwotaKrotka(c.do)}`} netto` : ""}${w.akceptacja ? ` · ${w.akceptacja.wariant} → ${w.akceptacja.numer}` : ""}</small></span>
      <span class=${`status is--${statusWyceny(w.status)}`}>${w.status}</span>
    </button>`; })}</div>` : html`<p class="empty">${f.szukaj ? `Nic nie pasuje do „${f.szukaj}”.` : "Brak wycen w tym widoku."}</p>`}
  </div>`;
}
// Porównanie wariantów obok siebie + jeden tekst dla klienta ze wszystkimi wariantami
function WycenaPodglad({ wyc, M, C, akcje, otworzZlecenie }) {
  const [ceny, setCeny] = useState(true);
  const [pytaj, setPytaj] = useState("");
  const [powod, setPowod] = useState("");
  const policzone = useMemo(() => (wyc ? wyc.warianty.map((v) => {
    const z = merge(zlecenieDomyslne(), v.z);
    let s = null; try { s = policzWariant(z, M, C).s; } catch {}
    return { v, z, s };
  }) : []), [wyc?.warianty, M, C]);
  useEffect(() => { if (wyc) akcje.ceny(wyc.id, policzone.map(({ v, s }) => [v.id, s ? Math.round(s.wycena.netto * 100) / 100 : null])); }, [policzone]);
  if (!wyc) return html`<div class="preview"><div class="preview__scroll"><p class="empty">Wybierz wycenę z listy — zobaczysz opcje oferty obok siebie i tekst dla klienta.</p></div></div>`;
  const dwaKlik = (k, fn) => () => { if (pytaj !== k) { setPytaj(k); setTimeout(() => setPytaj(""), 4000); return; } setPytaj(""); fn(); };
  const opisy = policzone.map(({ z }) => opisWyceny(z));
  const etykiety = [...new Set(opisy.flat().map(([k]) => k))];
  const wart = (o, k) => o.find(([e]) => e === k)?.[1] ?? "—";
  const wiersze = [
    ...etykiety.map((k) => [k, opisy.map((o) => wart(o, k))]),
    ["Arkusz drukowy", policzone.map(({ s }) => (s ? `${mm(s.formatka.w)} × ${mm(s.formatka.h)}` : "—"))],
    ["Arkuszy kupowanych", policzone.map(({ s }) => (s ? String(s.arkuszy) : "—"))],
  ];
  const tekst = tekstWariantow(policzone.map(({ v, z, s }) => ({ nazwa: v.nazwa, z, cena: s ? s.wycena : null })), { ceny });
  const zaakc = wyc.akceptacja?.wariantId;
  const najtanszy = Math.min(...policzone.map(({ s }) => (s ? s.wycena.netto : Infinity)));
  return html`<div class="preview">
    <div class="preview__bar"><${Kropka} ini=${wyc.opiekun} /><b>${wyc.numer}</b><span class="preview__info">${wyc.nazwa || "bez nazwy"}${wyc.klient ? ` · ${wyc.klient}` : ""}</span>
      <span class=${`status is--${statusWyceny(wyc.status)}`} style="margin-left:auto">${wyc.status}</span>
      <button class="btn is--primary" onClick=${() => akcje.otworz(wyc.id)}>Otwórz w edytorze</button></div>
    <div class="preview__scroll">
      ${wyc.akceptacja && html`<div class="tradeoff"><b>Klient wybrał: ${wyc.akceptacja.wariant}</b><span>Zlecenie ${wyc.akceptacja.numer} · ${dataPL(wyc.akceptacja.data)}${wyc.akceptacja.kto ? ` · ${wyc.akceptacja.kto}` : ""}</span>
        <span><button class="btn" style="margin-top:6px" onClick=${() => otworzZlecenie(wyc.akceptacja.zlecenieId)}>Otwórz zlecenie</button></span></div>`}
      <div class="card">
        <div class="card__head"><span class="card__title">Opcje oferty</span><span class="card__sub">${wyc.warianty.length > 1 ? "zaznaczone wiersze = tym się różnią" : "jedna opcja — dodaj kolejną w edytorze"}</span></div>
        <div class="card__body porownanie">
          <table class="tbl is--static"><thead><tr><th></th>${policzone.map(({ v }) => html`<th>${v.id === zaakc ? "✓ " : ""}${v.nazwa}</th>`)}</tr></thead>
          <tbody>
            ${wiersze.map(([k, vals]) => { const rozne = new Set(vals).size > 1; return html`<tr class=${rozne ? "is--rozne" : ""}><td>${k}</td>${vals.map((x) => html`<td>${x}</td>`)}</tr>`; })}
            <tr class="sum"><td>Netto</td>${policzone.map(({ s }) => html`<td>${s ? html`${zl(s.wycena.netto)}${policzone.length > 1 && s.wycena.netto === najtanszy ? html` <small>najtańszy</small>` : ""}` : "brak układu cięcia"}</td>`)}</tr>
            <tr><td>Szt. netto</td>${policzone.map(({ s }) => html`<td>${s ? zl(s.wycena.sztNetto) : "—"}</td>`)}</tr>
            <tr><td>Brutto</td>${policzone.map(({ s }) => html`<td>${s ? zl(s.wycena.brutto) : "—"}</td>`)}</tr>
            <tr><td></td>${policzone.map(({ v }) => html`<td><button class="btn" onClick=${() => akcje.otworz(wyc.id, v.id)}>Otwórz</button></td>`)}</tr>
          </tbody></table>
          ${wyc.status === "robocza" && html`<p class="note">Klient wybrał? Otwórz tę opcję i kliknij „Klient wybrał…: utwórz zlecenie” — przed utworzeniem zobaczysz stan papieru w magazynie.</p>`}
        </div>
      </div>
      <div class="card">
        <div class="card__head"><span class="card__title">Tekst dla klienta</span><span class="card__sub">${wyc.warianty.length > 1 ? "wszystkie opcje w jednej wiadomości" : "jak w edytorze"}</span></div>
        <div class="card__body">
          <pre class="tekst">${tekst}</pre>
          <div class="actions"><${Kopiuj} tekst=${tekst} /><${Check} label="Z cenami" checked=${ceny} onChange=${setCeny} /></div>
          <p class="note">Wspólne linie są raz, pod każdą opcją tylko to, czym się różni. Ręczne poprawki tekstu z edytora nie wchodzą do tej wersji.</p>
        </div>
      </div>
      <div class="card">
        <div class="card__head"><span class="card__title">Wycena</span><span class="card__sub">utworzona ${dataPL(wyc.utworzona)}${wyc.kto ? ` · ${wyc.kto}` : ""}</span></div>
        <div class="card__body">
          <div class="actions">
            <button class="btn is--primary" onClick=${() => akcje.otworz(wyc.id)}>Otwórz w edytorze</button>
            <button class="btn" onClick=${() => akcje.kopiuj(wyc.id)} title="Np. dodruk albo podobne zlecenie">Kopiuj jako nową wycenę</button>
            ${wyc.status === "odrzucona" && html`<button class="btn" onClick=${() => akcje.przywroc(wyc.id)}>↶ Przywróć do roboczych</button>`}
            ${wyc.status !== "zaakceptowana" && html`<button class=${`btn is--ghost${pytaj === "usun" ? " is--warn" : ""}`} onClick=${dwaKlik("usun", () => akcje.usun(wyc.id))}>${pytaj === "usun" ? "Kliknij ponownie — usuń na zawsze" : "Usuń"}</button>`}
          </div>
          ${wyc.status === "robocza" && html`<div class="inline is--wrap" style="margin-top:12px">
            <input class="mini" type="text" value=${powod} placeholder="powód (opcjonalnie), np. za drogo" onInput=${(e) => setPowod(e.target.value)} />
            <button class="btn" onClick=${() => { akcje.odrzuc(wyc.id, powod.trim()); setPowod(""); }}>Klient zrezygnował</button></div>`}
          <table class="tbl is--static" style="margin-top:14px"><thead><tr><th>Kiedy</th><th>Kto</th><th>Co</th></tr></thead>
            <tbody>${wyc.historia.slice().reverse().map((h) => html`<tr><td>${dataPL(h.data)}</td><td>${h.kto || "—"}</td><td>${h.opis}</td></tr>`)}</tbody></table>
        </div>
      </div>
    </div>
  </div>`;
}

function App({ konto, onWyloguj }) {
  KONTO = konto;
  const [view, setViewRaw] = useState(() => (moze(konto, "wycena") ? "wyceny" : "zlecenia")); // start: Wyceny robocze (Radek 17.12.2026)
  const WIDOKI = { wycena: "wycena", wyceny: "wycena", zlecenia: "zlecenia", kalendarz: "kalendarz", raporty: "raporty", magazyn: "magazyn", maszyny: "maszyny", cenniki: "cenniki" };
  const setView = (v) => setViewRaw(moze(konto, WIDOKI[v] || v) ? v : "zlecenia");
  // Wyceny robocze: baza wycen z wariantami + otwarta para (wycena, wariant). Formularz edytuje otwarty wariant.
  // Pierwsze uruchomienie: dotychczasowa wycena z tej przeglądarki (kk.zlecenie) staje się wyceną roboczą W-001.
  // Nowa wycena zaczyna się bez żadnej technologii (Radek, 17.12.2026) — ścieżkę układa obsługa
  const nowyFormularz = () => { const n = zlecenieDomyslne(); n.opiekun = konto.ini || ""; n.sciezka = [nowyKrok("ciecie", { zakladka: "A" })]; n.produktDodany = false; return n; };
  const [W, setWRaw] = useState(() => {
    let b = nazwyOpcji(store.get("kk.wyceny", null)), a = store.get("kk.wycenaAkt", null);
    if (!b) {
      b = bazaWycen();
      const stary = store.get("kk.zlecenie", null);
      if (stary) { const r = nowaWycena(b, merge(zlecenieDomyslne(), stary), { kto: konto.login }); b = r.baza; a = { wycenaId: r.id, wariantId: r.wariantId }; }
    }
    const ok = a && b.wyceny.find((w) => w.id === a.wycenaId)?.warianty.some((v) => v.id === a.wariantId);
    if (!ok) {
      const ost = filtrujWyceny(b.wyceny, { status: "robocza" })[0];
      if (ost) a = { wycenaId: ost.id, wariantId: ost.warianty[0].id };
      else { const r = nowaWycena(b, nowyFormularz(), { kto: konto.login }); b = r.baza; a = { wycenaId: r.id, wariantId: r.wariantId }; }
    }
    store.set("kk.wyceny", b); store.set("kk.wycenaAkt", a);
    return { b, a };
  });
  const setW = (fn) => setWRaw((prev) => { const n = fn(prev); if (n === prev) return prev; store.set("kk.wyceny", n.b); store.set("kk.wycenaAkt", n.a); return n; });
  const wycAkt = W.b.wyceny.find((w) => w.id === W.a.wycenaId);
  // Stare wyceny (z.technologie) dostają ścieżkę produkcji przy otwarciu — liczą się tak samo jak przedtem
  const zWariantu = (b, a) => { const z = merge(zlecenieDomyslne(), b.wyceny.find((w) => w.id === a.wycenaId)?.warianty.find((v) => v.id === a.wariantId)?.z); if (!Array.isArray(z.sciezka)) z.sciezka = sciezkaZ(z); return z; };
  const [z, setZ] = useState(() => zWariantu(W.b, W.a));
  // Otwarcie wariantu w edytorze (z listy, z paska wariantów, po dodaniu / usunięciu)
  const otworzWariant = (b, a, widok = "wycena") => { setW(() => ({ b, a })); setZ(zWariantu(b, a)); setTabW("info"); if (widok) setView(widok); };
  // Zakładka formularza (Informacje / Specyfikacja / wariant) — podgląd pokazuje grupę produkcji otwartej zakładki
  const [tabW, setTabW] = useState("info");
  const [selWyc, setSelWyc] = useState(null);
  const [wycF, setWycF] = useState({ status: "robocza", opiekun: "", szukaj: "" });
  const akcjeWariantow = {
    otworz: (wariantId) => otworzWariant(W.b, { wycenaId: W.a.wycenaId, wariantId }),
    dodaj: () => { const r = dodajWariant(W.b, W.a.wycenaId, W.a.wariantId, { kto: konto.login }); otworzWariant(r.baza, { wycenaId: W.a.wycenaId, wariantId: r.wariantId }); },
    nazwij: (wariantId, nazwa) => setW((p) => ({ ...p, b: nazwijWariant(p.b, p.a.wycenaId, wariantId, nazwa) })),
    usun: (wariantId) => {
      const b = usunWariant(W.b, W.a.wycenaId, wariantId, { kto: konto.login });
      const w = b.wyceny.find((x) => x.id === W.a.wycenaId);
      otworzWariant(b, { wycenaId: W.a.wycenaId, wariantId: wariantId === W.a.wariantId ? w.warianty[0].id : W.a.wariantId });
    },
    lista: () => { setSelWyc(W.a.wycenaId); setView("wyceny"); },
  };
  const akcjeWycen = {
    otworz: (wycenaId, wariantId) => { const w = W.b.wyceny.find((x) => x.id === wycenaId); otworzWariant(W.b, { wycenaId, wariantId: wariantId || w.akceptacja?.wariantId || w.warianty[0].id }); },
    kopiuj: (wycenaId) => { const r = kopiujWycene(W.b, wycenaId, { kto: konto.login }); otworzWariant(r.baza, { wycenaId: r.id, wariantId: r.wariantId }); },
    odrzuc: (wycenaId, powod) => setW((p) => ({ ...p, b: odrzuc(p.b, wycenaId, { kto: konto.login, powod }) })),
    przywroc: (wycenaId) => setW((p) => ({ ...p, b: przywrocWycene(p.b, wycenaId, { kto: konto.login }) })),
    usun: (wycenaId) => {
      const b = usunWycene(W.b, wycenaId);
      if (wycenaId !== W.a.wycenaId) { setW((p) => ({ ...p, b })); setSelWyc(null); return; }
      const ost = filtrujWyceny(b.wyceny, { status: "robocza" })[0];
      if (ost) otworzWariant(b, { wycenaId: ost.id, wariantId: ost.warianty[0].id }, null);
      else { const r = nowaWycena(b, nowyFormularz(), { kto: konto.login }); otworzWariant(r.baza, { wycenaId: r.id, wariantId: r.wariantId }, null); }
      setSelWyc(null);
    },
    ceny: (wycenaId, ceny) => setW((p) => { let b = p.b; for (const [vid, netto] of ceny) b = zapiszCene(b, wycenaId, vid, netto); return b === p.b ? p : { ...p, b }; }),
  };
  const [M, setMRaw] = useState(() => {
    const m = merge(clone(MASZYNY), store.get("kk.maszyny", null));
    // 2.12.2026: kaszerowanie maks. B3 (wcześniej robocze 500 × 300) — podnosimy stare zapisane ustawienie
    if (m.kaszerowanie?.maxA === 500 && m.kaszerowanie?.maxB === 300) m.kaszerowanie.maxB = MASZYNY.kaszerowanie.maxB;
    return m;
  });
  const [opiekunowie, setOpiekunowieRaw] = useState(() => store.get("kk.opiekunowie", null) || clone(OPIEKUNOWIE));
  const setOpiekunowie = (l) => { setOpiekunowieRaw(l); store.set("kk.opiekunowie", l); };
  // Zapisane wcześniej listy nie miały kolorów — uzupełniamy z domyślnych (po inicjałach)
  const STARE = { "#2f5fd0": "#257de0", "#c2387a": "#ee7fac", "#1f8a5b": "#008a17", "#7a4fd6": "#6a4ce2", "#0e8aa0": "#00b894", "#c27a00": "#f2a600" };
  OPIEKUNOWIE_AKT = opiekunowie.map((o) => ({ ...o, kolor: STARE[o.kolor] || o.kolor || OPIEKUNOWIE.find((d) => d.ini === o.ini)?.kolor || "" }));
  const [prog, setProgRaw] = useState(() => store.get("kk.terminy", null)?.prog ?? TERMINY.prog);
  const setProg = (v) => { setProgRaw(v); store.set("kk.terminy", { prog: v }); };
  PROG = prog;
  const [nieob, setNieobRaw] = useState(() => store.get("kk.nieobecnosci", []));
  const [wyd, setWydRaw] = useState(() => store.get("kk.wydarzenia", []));
  const setWyd = (l) => { setWydRaw(l); store.set("kk.wydarzenia", l); };
  const setNieob = (l) => { setNieobRaw(l); store.set("kk.nieobecnosci", l); };
  const [rapF, setRapF] = useState({ rodzaj: "miesiac", przes: 0, wg: "przyjecia", opiekun: konto.ini || "" });
  const [C, setCRaw] = useState(() => merge(clone(CENNIK), store.get("kk.cennik", null)));
  const [newVersion, setNewVersion] = useState(false);
  // Magazyn: kartoteka papierów, ruchy i zlecenia — na razie w tej przeglądarce (wspólna baza w kolejnym etapie)
  const [db, setDbRaw] = useState(() => store.get("kk.magazyn", null) || bazaStartowa(PAPIERY_PRZYKLADOWE, STANY_STARTOWE));
  // Każdy nowy ruch papieru dostaje login osoby, która go zrobiła (historia: kto pociął, kto przyjął dostawę)
  const setDb = (n) => {
    setDbRaw((stara) => {
      const znane = new Set((stara?.ruchy || []).map((r) => r.id));
      const nowa = { ...n, ruchy: n.ruchy.map((r) => (znane.has(r.id) || r.kto ? r : { ...r, kto: konto.login })) };
      store.set("kk.magazyn", nowa);
      return nowa;
    });
  };
  const [selZl, setSelZl] = useState(null);
  const [magF, setMagF] = useState({});
  const [magSeg, setMagSegRaw] = useState("magazyn");
  const setMagSeg = (v) => setMagSegRaw(v === "kartoteka" ? "magazyn" : v);
  const otworzZlecenie = (id) => { setSelZl(id); setView("zlecenia"); };
  const [magEdit, setMagEdit] = useState(null);
  // Papier z kartoteki w wycenie trzyma dane kartoteki: zmiana w kartotece od razu przelicza wycenę
  useEffect(() => {
    const inne = (k) => { const p = z[k]?.id && db.papiery.find((q) => q.id === z[k].id); return p && (p.nazwa !== z[k].nazwa || p.gram !== z[k].gram || p.mikrony !== z[k].mikrony || p.cenaDostawcy !== z[k].cenaDostawcy || (k === "papier" && (p.a !== z.arkusz.a || p.b !== z.arkusz.b || p.wlokno !== z.arkusz.wlokno)) || (k === "papier2" && !z.papier2.arkusz?.jakPapier1 && (p.a !== z.papier2.arkusz?.a || p.b !== z.papier2.arkusz?.b || p.wlokno !== z.papier2.arkusz?.wlokno))) ? p : null; };
    const p1 = inne("papier"), p2 = inne("papier2");
    if (p1 || p2) up((x) => { if (p1) wstawPapier(x, "papier", p1, true); if (p2) wstawPapier(x, "papier2", p2, true); });
  }, [db.papiery]);
  const aktywne = db.zlecenia.filter((x) => x.status === "w realizacji").length;
  const up = (fn) => setZ((prev) => { const n = clone(prev); fn(n); setW((p) => ({ ...p, b: zapiszWariant(p.b, p.a.wycenaId, p.a.wariantId, n) })); return n; });
  const setM = (fn) => setMRaw((prev) => { const n = clone(prev); fn(n); store.set("kk.maszyny", n); return n; });
  const setC = (fn) => setCRaw((prev) => { const n = clone(prev); fn(n); store.set("kk.cennik", n); return n; });

  // Nowa wersja na serwerze → pasek z prośbą o odświeżenie (jak w edytorze brandmanuala); tylko gdy wersja faktycznie nowsza
  useEffect(() => {
    if (VERSION === "dev") return;
    const check = async () => { try { const r = await fetch("version.json?t=" + Date.now(), { cache: "no-store" }); const j = await r.json(); if (j.version && j.version > VERSION) setNewVersion(true); } catch {} };
    const t = setInterval(check, 5 * 60 * 1000); addEventListener("focus", check); check();
    return () => { clearInterval(t); removeEventListener("focus", check); };
  }, []);

  // Nowa wycena nic nie kasuje — poprzednia zostaje na liście wycen roboczych
  const nowe = () => { const r = nowaWycena(W.b, nowyFormularz(), { kto: konto.login }); otworzWariant(r.baza, { wycenaId: r.id, wariantId: r.wariantId }); };
  // Boczny pasek = szuflada nad formularzem (Radek 17.12.2026): domyślnie schowany, zamyka się po wyborze i kliknięciu obok
  const [navOtw, setNavOtw] = useState(false);
  const przelaczNav = () => setNavOtw(!navOtw);
  useEffect(() => { setNavOtw(false); }, [view]);
  useEffect(() => { if (!navOtw) return; const esc = (e) => { if (e.key === "Escape") setNavOtw(false); }; addEventListener("keydown", esc); return () => removeEventListener("keydown", esc); }, [navOtw]);
  const roboczych = W.b.wyceny.filter((w) => w.status === "robocza").length;
  const wariantAkt = wycAkt?.warianty.find((v) => v.id === W.a.wariantId);
  return html`<div class=${`app${newVersion ? " has--banner" : ""}${navOtw ? " is--nav" : ""}`}>
    ${newVersion && html`<div class="banner">Jest nowa wersja kalkulatora. Odśwież stronę skrótem <b>Cmd+Shift+R</b> — bieżąca wycena zostanie.</div>`}
    <header class="top">
      <button class="top__menu" onClick=${przelaczNav} title="Menu" aria-label=${navOtw ? "Zamknij menu" : "Otwórz menu"} aria-expanded=${navOtw}>${navOtw ? "×" : "☰"}</button>
      <span class="top__brand">KHOREI <span>Kalkulator</span><small>${VERSION}</small></span>
      <span class="top__status">${view !== "wycena" && html`<b>${{ wyceny: "Wyceny robocze", zlecenia: "Zlecenia", raporty: "Raporty", kalendarz: "Kalendarz", magazyn: "Magazyn papieru", maszyny: "Maszyny", cenniki: "Cenniki" }[view] || ""}</b>`}${view === "wycena" && html`<b>${wycAkt?.numer || ""}</b> ${wycAkt && wycAkt.status !== "robocza" ? html`<span class=${`status is--${statusWyceny(wycAkt.status)}`}>${wycAkt.status}</span> ` : ""}<span class="top__nazwa">${z.nazwa || "Nowa wycena"}${z.klient ? ` · ${z.klient}` : ""}</span>
        ${wycAkt && moze(konto, "wycena") && html`<${OpcjeMenu} wyc=${wycAkt} wariantId=${W.a.wariantId} akcje=${akcjeWariantow} />`}`}</span>
      <div class="top__actions">${moze(konto, "wycena") && html`<button class="btn" onClick=${nowe}>Nowa wycena</button>`}
        <span class="top__user">${konto.imie}${konto.ini ? ` · ${konto.ini}` : ""} ${ROLE[konto.rola]?.nazwa !== konto.imie ? html`<small>${ROLE[konto.rola]?.nazwa || ""}</small>` : ""}</span><button class="link" onClick=${onWyloguj}>Wyloguj</button></div>
    </header>
    ${navOtw && html`<button class="nav__tlo" aria-label="Zamknij menu" onClick=${() => setNavOtw(false)}></button>`}
    <nav class="nav" aria-hidden=${!navOtw} inert=${!navOtw} onClick=${(e) => { if (e.target.closest("button")) setNavOtw(false); }}>
      ${moze(konto, "wycena") && html`<button class=${view === "wycena" ? "is--on" : ""} onClick=${() => setView("wycena")}>Wycena</button>`}
      ${moze(konto, "wycena") && html`<button class=${view === "wyceny" ? "is--on" : ""} onClick=${() => setView("wyceny")}>Wyceny robocze <small>${roboczych || ""}</small></button>`}
      <button class=${view === "zlecenia" ? "is--on" : ""} onClick=${() => setView("zlecenia")}>Zlecenia <small>${aktywne || ""}</small></button>
      ${moze(konto, "raporty") && html`<button class=${view === "raporty" ? "is--on" : ""} onClick=${() => setView("raporty")}>Raporty</button>`}
      <button class=${view === "kalendarz" ? "is--on" : ""} onClick=${() => setView("kalendarz")}>Kalendarz ${alarmy(db.zlecenia, new Date(), prog).length > 0 && html`<small class="is--alarm">${alarmy(db.zlecenia, new Date(), prog).length}</small>`}</button>
      ${moze(konto, "magazyn") && html`<button class=${view === "magazyn" ? "is--on" : ""} onClick=${() => setView("magazyn")}>Magazyn papieru</button>`}
      ${(moze(konto, "maszyny") || moze(konto, "cenniki")) && html`<span class="nav__label">Ustawienia</span>`}
      ${moze(konto, "maszyny") && html`<button class=${view === "maszyny" ? "is--on" : ""} onClick=${() => setView("maszyny")}>Maszyny <small>${Object.keys(M).length}</small></button>`}
      ${moze(konto, "cenniki") && html`<button class=${view === "cenniki" ? "is--on" : ""} onClick=${() => setView("cenniki")}>Cenniki</button>`}
    </nav>
    <main class="panel">
      ${view === "wyceny" && html`<${WycenyPanel} otworz=${(id) => akcjeWycen.otworz(id)} nowa=${moze(konto, "wycena") ? nowe : null} wyceny=${W.b.wyceny} sel=${selWyc} setSel=${setSelWyc} f=${wycF} setF=${setWycF} opiekunowie=${opiekunowie} akt=${W.a.wycenaId} />`}
      ${view === "wycena" && html`<${Zlecenie} tab=${tabW} setTab=${setTabW} z=${z} up=${up} M=${M} C=${C} db=${db} opiekunowie=${opiekunowie} edytujWKartotece=${(id) => { setMagEdit(id); setMagSeg("magazyn"); setView("magazyn"); }} />`}
      ${view === "maszyny" && html`<${Maszyny} M=${M} setM=${setM} reset=${() => { setMRaw(clone(MASZYNY)); store.set("kk.maszyny", null); }} />`}
      ${view === "cenniki" && html`<${Cenniki} C=${C} setC=${setC} reset=${() => { setCRaw(clone(CENNIK)); store.set("kk.cennik", null); }} />`}
      ${view === "kalendarz" && html`<${KalendarzPanel} db=${db} otworzZlecenie=${otworzZlecenie} prog=${prog} setProg=${setProg} nieob=${nieob} setNieob=${setNieob} wyd=${wyd} setWyd=${setWyd} />`}
      ${view === "raporty" && html`<${RaportyPanel} db=${db} f=${rapF} setF=${setRapF} />`}
      ${view === "zlecenia" && html`<${ZleceniaPanel} db=${db} sel=${selZl} setSel=${setSelZl} opiekunowie=${opiekunowie} setOpiekunowie=${setOpiekunowie} />`}
      ${view === "magazyn" && html`<${MagazynPanel} db=${db} setDb=${setDb} f=${magF} setF=${setMagF} seg=${magSeg} setSeg=${setMagSeg} edytuj=${magEdit} setEdytuj=${setMagEdit} reset=${() => setDb(bazaStartowa(PAPIERY_PRZYKLADOWE, STANY_STARTOWE))} />`}
    </main>
    ${view === "kalendarz" ? html`<${KalendarzPodglad} db=${db} otworzZlecenie=${otworzZlecenie} prog=${prog} nieob=${nieob} wyd=${wyd} />`
      : view === "raporty" ? html`<${RaportyPodglad} db=${db} f=${rapF} />`
      : view === "wyceny" ? html`<${WycenaPodglad} wyc=${W.b.wyceny.find((w) => w.id === selWyc)} M=${M} C=${C} akcje=${akcjeWycen} otworzZlecenie=${otworzZlecenie} />`
      : view === "zlecenia" ? html`<${ZleceniePodglad} db=${db} setDb=${setDb} id=${selZl} />`
      : view === "magazyn" ? html`<${MagazynPodglad} db=${db} setDb=${setDb} f=${magF} seg=${magSeg} otworzZlecenie=${otworzZlecenie} edytuj=${magEdit} setEdytuj=${setMagEdit} />`
      : html`<${PodgladGrup} z=${z} up=${up} tab=${tabW} M=${M} C=${C} onCena=${(netto) => setW((p) => { const b = zapiszCene(p.b, p.a.wycenaId, p.a.wariantId, netto); return b === p.b ? p : { ...p, b }; })}
          mag=${{ db, setDb, otworzZlecenie, wyc: wycAkt, wariantId: W.a.wariantId,
            akceptuj: (zlecenieId, numer) => setW((p) => ({ ...p, b: zaakceptuj(p.b, p.a.wycenaId, p.a.wariantId, { zlecenieId, numer, kto: konto.login }) })) }} />`}
    ${view !== "kalendarz" && html`<${Alarmy} db=${db} prog=${prog} otworzZlecenie=${otworzZlecenie} />`}
  </div>`;
}

// ===== Logowanie (etap testowy — patrz app/konta.js) =====
function Logowanie({ onZalogowano }) {
  const [login, setLogin] = useState(""), [haslo, setHaslo] = useState(""), [blad, setBlad] = useState(""), [czekaj, setCzekaj] = useState(false);
  const wyslij = async (e) => {
    e.preventDefault(); setCzekaj(true); setBlad("");
    const r = await zaloguj(login, haslo); setCzekaj(false);
    if (r.sesja) onZalogowano(r.sesja); else setBlad(r.blad);
  };
  return html`<div class="login">
    <form class="login__card" onSubmit=${wyslij}>
      <span class="top__brand">KHOREI <span>Kalkulator</span></span>
      <h1 class="login__title">Zaloguj się</h1>
      <label class="f"><span class="f__label">Login</span><input type="text" autocomplete="username" value=${login} onInput=${(e) => setLogin(e.target.value)} autofocus /></label>
      <label class="f"><span class="f__label">Hasło</span><input type="password" autocomplete="current-password" value=${haslo} onInput=${(e) => setHaslo(e.target.value)} /></label>
      ${blad && html`<p class="login__err">${blad}</p>`}
      <button class="btn is--primary" type="submit" disabled=${czekaj}>${czekaj ? "Sprawdzam…" : "Zaloguj"}</button>
      <p class="note">Wersja testowa: dane zapisują się tylko w tej przeglądarce. Logowanie kontem Google Kolorów pojawi się razem ze wspólną bazą.</p>
    </form>
  </div>`;
}
function Bramka() {
  const [konto, setKonto] = useState(() => odczytajSesje());
  if (!konto) return html`<${Logowanie} onZalogowano=${setKonto} />`;
  return html`<${App} konto=${konto} onWyloguj=${() => { wyloguj(); setKonto(null); }} />`;
}

render(html`<${Bramka} />`, document.getElementById("app"));
