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
import { bazaWycen, nowaWycena, zapiszWariant, zapiszCene, dodajWariant, nazwijWariant, usunWariant, zaakceptuj, odrzuc, przywroc as przywrocWycene, usunWycene, kopiujWycene, filtrujWyceny, zakresCen } from "../engine/wyceny.js";
import { sesja as odczytajSesje, zaloguj, wyloguj, moze, ROLE, KONTA } from "./konta.js";
import { etapyProdukcji, postep } from "../engine/produkcja.js";
import { planuj, wariantFormatki, wloknoFormatki, listaWzorow } from "../engine/cut.js";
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

function Zlecenie({ z, up, M, C, db, edytujWKartotece, opiekunowie, wyc, wariantId, akcje }) {
  const ETAPY = ["uzytek", "papier", "uszl", "wyk", "uwagi"];
  const [open, setOpen] = useState(() => ({ uzytek: true, papier: true, uszl: true, wyk: false, uwagi: false, ...store.get("kk.etapy", {}) }));
  const zapiszOpen = (n) => { setOpen(n); store.set("kk.etapy", n); };
  const tg = (k) => () => zapiszOpen({ ...open, [k]: !open[k] });
  const wszystkieOtwarte = ETAPY.every((k) => open[k]);
  const T = z.technologie;
  const setT = (k) => (v) => up((x) => { x.technologie[k] = v; });
  const fmt = PAPIER_FORMATY.find((f) => f.id === z.arkusz.format) || PAPIER_FORMATY[0];
  const cena1 = cenaArkusza(z.papier, C);
  const druk = [T.cyfra.on && `cyfra ${T.cyfra.kolor}`, T.sito.on && "sito", T.tloczenie.on && "tłoczenie", T.letterpress.on && "letterpress", T.foliowanie.on && "folia", T.barwienie.on && "barwienie"].filter(Boolean).join(" + ") || "bez druku";
  const wykList = ["sztancowanie", "bigowanie", "rozkowanie", "laser", "ploter", "oczkowanie", "blona", "szycie", "nfc", "wiercenie", "edycja"].filter((k) => T[k]?.on);
  const ciezki = z.papier.gram >= M.cyfra.progWloknaGram;
  const F = z.formatka, setF = (patch) => up((x) => { Object.assign(x.formatka, patch); });
  const kart1 = z.papier.id && db.papiery.find((p) => p.id === z.papier.id);
  const kart2 = z.papier2.id && db.papiery.find((p) => p.id === z.papier2.id);

  // Kolejność jak w pracy drukarni: 1 użytek → 2 arkusz, z którego drukuję → 3 arkusz, który kupuję i tnę → technologia
  return html`<div class="panel__inner">
    <div class="panel__top">
      <div><h1 class="h">Wycena</h1>
      <p class="note">Pięć etapów w kolejności pracy drukarni. Kalkulator liczy resztę i pokazuje warianty.</p></div>
      <button class="link" onClick=${() => zapiszOpen(Object.fromEntries(ETAPY.map((k) => [k, !wszystkieOtwarte])))}>${wszystkieOtwarte ? "Zwiń wszystkie" : "Rozwiń wszystkie"}</button>
    </div>
    ${wyc && html`<${WariantyPasek} wyc=${wyc} wariantId=${wariantId} akcje=${akcje} />`}

    <${Group} id="uzytek" etap="1" title="Użytek" open=${open.uzytek} toggle=${tg("uzytek")}
      summary=${`${z.nazwa ? `${z.nazwa} · ` : ""}${mm(z.uzytek.w)} × ${mm(z.uzytek.h)} mm · ${z.naklad} szt.${z.wzory > 1 ? ` · ${z.wzory} ${z.wzory % 10 >= 2 && z.wzory % 10 <= 4 && (z.wzory % 100 < 10 || z.wzory % 100 >= 20) ? "wzory" : "wzorów"}` : ""}`}>
    <${Podblok} litera="A" tytul="Informacje wstępne" opis="zlecenie, klient, termin">
    <div class="grid2">
      <${Txt} label="Nazwa wyceny" value=${z.nazwa} placeholder="np. Wizytówki kaszerowane z HS" onChange=${(v) => up((x) => { x.nazwa = v; })} />
      <${Txt} label="Klient" value=${z.klient} placeholder="—" onChange=${(v) => up((x) => { x.klient = v; })} />
      <${Txt} label="Produkt" value=${z.produkt} placeholder="np. Wizytówki" list="kk-produkty" onChange=${(v) => up((x) => { x.produkt = v; })} />
      <${Sel} label="Opiekun" value=${z.opiekun} onChange=${(v) => up((x) => { x.opiekun = v; })}
        options=${[["", "—"], ...opiekunowie.map((o) => [o.ini, `${o.ini} · ${o.imie}`])]} />
    </div>
    <div class="grid2">
      <label class="f"><span class="f__label">Termin realizacji</span><input type="date" value=${z.termin || ""} min=${dzisISO()} onInput=${(e) => up((x) => { x.termin = e.target.value; })} /></label>
      <${Txt} label="Materiały — link do Dysku" value=${z.materialy || ""} placeholder="https://drive.google.com/…" onChange=${(v) => up((x) => { x.materialy = v; })} />
    </div>
    <datalist id="kk-produkty">${PRODUKTY.map((p) => html`<option value=${p} />`)}</datalist>
    </${Podblok}>
    <${Podblok} litera="B" tytul="Format i nakład" opis="netto, spady, włókno, wzory">
      <div class="grid3">
        <${Num} label="Szerokość netto" unit="mm" value=${z.uzytek.w} onChange=${(v) => up((x) => { x.uzytek.w = v; })} />
        <${Num} label="Wysokość netto" unit="mm" value=${z.uzytek.h} onChange=${(v) => up((x) => { x.uzytek.h = v; })} />
        <${Num} label="Spady" unit="mm" value=${z.rozcinka} onChange=${(v) => up((x) => { x.rozcinka = v; })} />
      </div>
      <p class="f__hint">Spady = odstęp między krawędziami netto sąsiednich użytków (jak w arkuszu: 3 mm, po 1,5 mm na stronę).${z.rozcinka > 0 ? " Tniemy dwa razy na przerwę." : " Użytki stykają się — jedno wspólne cięcie."}</p>
      <${Seg} label="Włókno w gotowym produkcie" value=${z.uzytek.wlokno} onChange=${(v) => up((x) => { x.uzytek.wlokno = v; })}
        options=${[["dlugi", "Wzdłuż dłuższego"], ["krotki", "Wzdłuż krótszego"], ["dowolne", "Dowolnie"]]}
        hint=${z.uzytek.wlokno === "dowolne" ? "Kalkulator może obracać użytki — zwykle więcej sztuk z arkusza." : "Np. wizytówki: włókno wzdłuż dłuższego boku — sztywniejsze, nie wyginają się."} />
      <${Seg} label="Nakład na wzór" value=${z.wzoryRozne ? "rozne" : "rowny"} options=${[["rowny", "Równy"], ["rozne", "Różny dla wzorów"]]}
        onChange=${(v) => up((x) => {
          x.wzoryRozne = v === "rozne";
          if (x.wzoryRozne && !(x.wzoryLista || []).length) x.wzoryLista = listaWzorow({ ...x, wzoryRozne: false }).map((w, i) => ({ nazwa: w.nazwa || `Wzór ${i + 1}`, naklad: w.naklad }));
          if (x.wzoryRozne) zsumujWzory(x);
        })} />
      ${!z.wzoryRozne ? html`<div class="grid2">
        <${Num} label="Nakład" unit="szt." value=${z.naklad} min=${1} onChange=${(v) => up((x) => { x.naklad = Math.round(v); })} />
        <${Num} label="Wzory" value=${z.wzory} min=${1} onChange=${(v) => up((x) => { x.wzory = Math.max(1, Math.round(v)); })}
          hint=${z.wzory > 1 ? `po ${Math.ceil(z.naklad / z.wzory)} szt.` : ""} />
      </div>` : html`<${WzoryLista} z=${z} up=${up} />`}
    </${Podblok}>
    </${Group}>

    <${Group} id="papier" etap="2" title="Papier" open=${open.papier} toggle=${tg("papier")}
      summary=${`${F.tryb === "wybrana" ? `druk ${mm(F.w)} × ${mm(F.h)} ${F.wlokno === "dlugie" ? "LG" : "SG"}` : "druk: dobiera kalkulator"} · kupuję ${fmt.id === "inny" ? `${z.arkusz.a} × ${z.arkusz.b}` : fmt.nazwa} ${z.papier.gram} g${T.kaszerowanie.on ? " · kaszerowanie" : ""}`}>
    <${Podblok} litera="A" tytul="Arkusz, z którego drukuję" opis="formatka do maszyny">
      <${Seg} value=${F.tryb} options=${[["wybrana", "Wskazuję format"], ["auto", "Dobierz za mnie"]]} onChange=${(v) => setF({ tryb: v })}
        hint=${F.tryb === "auto" ? "Kalkulator sam wybiera wymiar arkusza drukowego i jego włókno — najtańszy wariant." : "Format, który wchodzi do maszyny (formatka), np. SRA3+."} />
      ${F.tryb === "wybrana" && html`
        <${Sel} label="Format" value=${F.format} options=${FORMATKI.map(([v, l]) => [v, l])} onChange=${(v) => { const f = FORMATKI.find((x) => x[0] === v); setF(v === "inna" ? { format: v } : { format: v, w: f[2], h: f[3] }); }} />
        ${F.format === "inna" && html`<div class="grid2">
          <${Num} label="Bok A" unit="mm" value=${F.w} onChange=${(v) => setF({ w: v })} />
          <${Num} label="Bok B" unit="mm" value=${F.h} onChange=${(v) => setF({ h: v })} /></div>`}
        <${Seg} label="Włókno" value=${F.wlokno} options=${[["dlugie", "Długie (LG)"], ["krotkie", "Krótkie (SG)"]]} onChange=${(v) => setF({ wlokno: v })}
          hint=${`Włókno wzdłuż boku ${mm(F.wlokno === "dlugie" ? Math.max(F.w, F.h) : Math.min(F.w, F.h))} mm.${T.cyfra.on && ciezki && F.wlokno === "dlugie" ? ` Przy ${z.papier.gram} g producenci zalecają krótkie — decyzja operatora.` : ""}`} />`}
      <${Num} label="Margines" unit="mm" value=${z.margines} onChange=${(v) => up((x) => { x.margines = v; })} hint="Na każdym boku: niedruk + znaczniki cięcia." />
      ${F.tryb === "wybrana" && html`
        <${Check} label="Ustaw siatkę użytków ręcznie" checked=${F.siatka} onChange=${(v) => setF({ siatka: v })} />
        ${F.siatka && html`<div class="grid3">
          <${Num} label="W poziomie" value=${F.nx} hint="0 = najwięcej" onChange=${(v) => setF({ nx: Math.round(v) })} />
          <${Num} label="W pionie" value=${F.ny} hint="0 = najwięcej" onChange=${(v) => setF({ ny: Math.round(v) })} />
          <${Sel} label="Użytek" value=${String(F.urot)} options=${[["auto", "Wg włókna"], ["false", `${mm(z.uzytek.w)} × ${mm(z.uzytek.h)}`], ["true", "Obrócony"]]} onChange=${(v) => setF({ urot: v === "auto" ? "auto" : v === "true" })} />
        </div>`}`}
    </${Podblok}>
    <${Podblok} litera="B" tytul="Arkusz, który kupuję i tnę" opis=${`${fmt.id === "inny" ? `${z.arkusz.a} × ${z.arkusz.b}` : fmt.nazwa} · ${z.arkusz.wlokno === "dlugie" ? "LG" : "SG"} · ${zl(cena1)} / ark.`}>
      <${PapierPicker} label="Papier" db=${db} value=${z.papier} onText=${(v) => up((x) => { x.papier.nazwa = v; x.papier.id = null; })} onPick=${(p) => up((x) => wstawPapier(x, "papier", p))} />
      ${kart1 ? html`
        <!-- Papier z kartoteki: dane stałe — zmienia się je w kartotece, wycena przelicza się sama -->
        <div class="ro">
          <div><span>Format</span><b>${Math.min(kart1.a, kart1.b)} × ${Math.max(kart1.a, kart1.b)}</b></div>
          <div><span>Włókno</span><b>${kart1.wlokno === "dlugie" ? "długie (LG)" : "krótkie (SG)"}</b></div>
          <div><span>Gramatura</span><b>${kart1.gram} g</b></div>
          <div><span>Grubość</span><b>${grub(kart1.mikrony)}</b></div>
          <div><span>Cena dostawcy</span><b>${zl(kart1.cenaDostawcy)}</b></div>
          <div><span>Z marżą ${pct(C.marzaPapier)}</span><b>${zl(kart1.cenaDostawcy * (1 + C.marzaPapier))}</b></div>
        </div>
        <p class="f__hint">Dane z kartoteki — stałe w wycenie. <button class="link" onClick=${() => edytujWKartotece(kart1.id)}>Zmień w kartotece</button></p>
        <div class="grid2">
          <${Num} label="Zwyżka" unit="ark." value=${z.zwyzkaArkuszy} onChange=${(v) => up((x) => { x.zwyzkaArkuszy = Math.round(v); })} />
          <${Num} label="Liczę po" unit="zł" value=${z.papier.cenaLicze} onChange=${(v) => up((x) => { x.papier.cenaLicze = v; })} hint="0 = cena z marżą" />
        </div>`
      : html`
        <${Sel} label="Format" value=${z.arkusz.format} options=${PAPIER_FORMATY.map((f) => [f.id, f.nazwa])}
          onChange=${(v) => up((x) => { const f = PAPIER_FORMATY.find((p) => p.id === v); x.arkusz.format = v; if (v !== "inny") { x.arkusz.a = f.a; x.arkusz.b = f.b; } })} />
        ${z.arkusz.format === "inny" && html`<div class="grid2">
          <${Num} label="Bok A" unit="mm" value=${z.arkusz.a} onChange=${(v) => up((x) => { x.arkusz.a = v; })} />
          <${Num} label="Bok B" unit="mm" value=${z.arkusz.b} onChange=${(v) => up((x) => { x.arkusz.b = v; })} />
        </div>`}
        <${Seg} label="Włókno" value=${z.arkusz.wlokno} onChange=${(v) => up((x) => { x.arkusz.wlokno = v; })}
          options=${[["dlugie", "Długie (LG)"], ["krotkie", "Krótkie (SG)"]]}
          hint=${`Włókno równoległe do ${z.arkusz.wlokno === "dlugie" ? "dłuższego" : "krótszego"} boku. Papiery ozdobne B1 — najczęściej długie. Jeśli kupujesz od razu arkusz drukowy (np. SRA3+), wybierz ten sam format co w części A.`} />
        <div class="grid3">
          <${Num} label="Gramatura" unit="g" value=${z.papier.gram} onChange=${(v) => up((x) => { x.papier.gram = v; })} />
          <${Grubosc} value=${z.papier.mikrony} onChange=${(v) => up((x) => { x.papier.mikrony = v; })} />
          <${Num} label="Zwyżka" unit="ark." value=${z.zwyzkaArkuszy} onChange=${(v) => up((x) => { x.zwyzkaArkuszy = Math.round(v); })} />
        </div>
        <div class="grid2">
          <${Num} label="Cena dostawcy / ark." unit="zł" value=${z.papier.cenaDostawcy} onChange=${(v) => up((x) => { x.papier.cenaDostawcy = v; })} hint=${`z marżą ${pct(C.marzaPapier)}: ${zl(z.papier.cenaDostawcy * (1 + C.marzaPapier))}`} />
          <${Num} label="Liczę po" unit="zł" value=${z.papier.cenaLicze} onChange=${(v) => up((x) => { x.papier.cenaLicze = v; })} hint="0 = cena z marżą" />
        </div>`}
      ${T.cyfra.on && ciezki && html`<p class="f__hint">Od ${M.cyfra.progWloknaGram} g producenci zalecają na ${M.cyfra.nazwa} włókno wzdłuż krawędzi wiodącej (krótkie włókno na SRA3).</p>`}
      ${T.cyfra.on && z.papier.gram > M.cyfra.gramMaxSzuflady && z.papier.gram <= M.cyfra.gramMax && html`<p class="f__hint">Powyżej ${M.cyfra.gramMaxSzuflady} g tylko bypass lub podajnik OHCF${z.papier.gram > M.cyfra.gramMaxDupleks ? `; powyżej ${M.cyfra.gramMaxDupleks} g dupleks ręczny` : ""}.</p>`}
      ${T.cyfra.on && z.papier.gram > M.cyfra.gramMax && html`<p class="f__warn">${M.cyfra.nazwa} przyjmuje maks. ${M.cyfra.gramMax} g.</p>`}
    </${Podblok}>
    <${Podblok} litera="C" tytul="Kaszerowanie" opis=${T.kaszerowanie.on ? `strona A = papier z części B · strona B = papier 2` : "drugi papier sklejony z pierwszym"}>
      <${Tech} label="Kaszerowanie" note=${`maks. ${M.kaszerowanie.maxA} × ${M.kaszerowanie.maxB} (B3)`} t=${T.kaszerowanie} set=${(v) => up((x) => {
        x.technologie.kaszerowanie = v;
        // Kaszerowane = druk jednostronny na każdym papierze: „4+4” zamieniamy na 4+0 na obu papierach (strona A + B)
        const m = String(x.technologie.cyfra.kolor || "").match(/^(\d)\+(\d)$/);
        if (v.on && m && m[2] !== "0") { x.technologie.cyfra.kolor = `${m[1]}+0`; x.technologie.cyfra.strona = "AB"; }
      })} />
      ${T.kaszerowanie.on && html`
        <p class="f__hint">Kanapka ma dwie strony zewnętrzne: <b>A</b> — papier z części B (wierzch) i <b>B</b> — papier 2 (spód). Każdy papier drukujemy i uszlachetniamy tylko z jednej, zewnętrznej strony (druk cyfrowy przed kaszerowaniem, uszlachetnienia po nim) — stronę wybierasz przy każdej technice w Etapie 3.</p>
        <${PapierPicker} label="Papier 2 — strona B" db=${db} value=${z.papier2} onText=${(v) => up((x) => { x.papier2.nazwa = v; x.papier2.id = null; })} onPick=${(p) => up((x) => wstawPapier(x, "papier2", p))} />
        ${kart2 ? html`
          <div class="ro">
            <div><span>Format</span><b>${Math.min(kart2.a, kart2.b)} × ${Math.max(kart2.a, kart2.b)}</b></div>
            <div><span>Włókno</span><b>${kart2.wlokno === "dlugie" ? "długie (LG)" : "krótkie (SG)"}</b></div>
            <div><span>Gramatura</span><b>${kart2.gram} g</b></div>
            <div><span>Grubość</span><b>${grub(kart2.mikrony)}</b></div>
            <div><span>Cena dostawcy</span><b>${zl(kart2.cenaDostawcy)}</b></div>
            <div><span>Z marżą ${pct(C.marzaPapier)}</span><b>${zl(kart2.cenaDostawcy * (1 + C.marzaPapier))}</b></div>
          </div>
          <p class="f__hint">${z.papier2.arkusz?.jakPapier1 ? "Ten sam arkusz co papier 1 — tniemy w tym samym układzie. " : "Inny arkusz niż papier 1 — kalkulator liczy, ile kawałków do kaszerowania wyjdzie z arkusza papieru 2. "}<button class="link" onClick=${() => edytujWKartotece(kart2.id)}>Zmień w kartotece</button></p>`
        : html`
          <${Seg} label="Arkusz papieru 2" value=${z.papier2.arkusz?.jakPapier1 === false ? "inny" : "jak1"} onChange=${(v) => up((x) => { x.papier2.arkusz = { ...(x.papier2.arkusz || {}), jakPapier1: v === "jak1" }; if (v === "inny" && !x.papier2.arkusz.a) Object.assign(x.papier2.arkusz, { format: x.arkusz.format, a: x.arkusz.a, b: x.arkusz.b, wlokno: x.arkusz.wlokno }); })}
            options=${[["jak1", "Jak papier 1"], ["inny", "Inny format / włókno"]]}
            hint=${z.papier2.arkusz?.jakPapier1 === false ? "Kawałki do kaszerowania wycinamy z arkusza papieru 2 tak, żeby włókno szło w tym samym kierunku co w papierze 1 — inaczej kanapka się wygina." : `Ten sam arkusz co papier 1 (${z.arkusz.a} × ${z.arkusz.b}, ${z.arkusz.wlokno === "dlugie" ? "LG" : "SG"}) — tniemy w tym samym układzie.`} />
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
            <${Grubosc} value=${z.papier2.mikrony || z.papier.mikrony} onChange=${(v) => up((x) => { x.papier2.mikrony = v; })} />
          </div>
          <${Num} label="Cena dostawcy / ark." unit="zł" value=${z.papier2.cenaDostawcy} onChange=${(v) => up((x) => { x.papier2.cenaDostawcy = v; })} />`}
        <div class="grid2">
          <${Num} label="Zwyżka papieru 2" unit="ark." value=${z.papier2.zwyzka ?? z.zwyzkaArkuszy} onChange=${(v) => up((x) => { x.papier2.zwyzka = Math.round(v); })} />
          <${Num} label="Liczę po" unit="zł" value=${z.papier2.cenaLicze} onChange=${(v) => up((x) => { x.papier2.cenaLicze = v; })} hint="0 = cena z marżą" />
        </div>`}
    </${Podblok}>
    </${Group}>

    <${Group} id="uszl" etap="3" title="Uszlachetnienia" open=${open.uszl} toggle=${tg("uszl")} summary=${druk}>
      ${T.kaszerowanie.on && html`<p class="f__hint">Kaszerowane: uszlachetnienia robimy po kaszerowaniu, na kanapce. Przy każdej technice wybierz stronę — <b>A</b> (${z.papier.nazwa || "papier 1"}) albo <b>B</b> (${z.papier2.nazwa || "papier 2"}). Wyjątek: druk cyfrowy — każdy papier osobno, jednostronnie, przed kaszerowaniem.</p>`}
      <${Tech} label="Druk cyfrowy" note=${M.cyfra.nazwa} t=${T.cyfra} set=${setT("cyfra")}>
        <${Sel} label="Kolorystyka" value=${T.cyfra.kolor}
          options=${Object.keys(C.cyfra.kolory).filter((k) => !T.kaszerowanie.on || /\+0$/.test(k) || k === T.cyfra.kolor).map((k) => [k, k])}
          onChange=${(v) => setT("cyfra")({ ...T.cyfra, kolor: v })}
          hint=${T.kaszerowanie.on ? (/\+0$/.test(T.cyfra.kolor) ? "Kaszerowane: każdy papier drukujemy jednostronnie, przed kaszerowaniem." : "Przy kaszerowaniu druk jest jednostronny — wybierz kolorystykę „+0” i stronę poniżej.") : ""} />
        ${T.kaszerowanie.on && html`<${Strona} t=${T.cyfra} set=${setT("cyfra")} liczySie=${true} />`}
        <${Check} label=${`Dopuść bypass (arkusz do ${M.cyfra.dlugoscMaxBypass} mm, wolniej, ręcznie)`} checked=${z.pozwolBypass} onChange=${(v) => up((x) => { x.pozwolBypass = v; })} />
      </${Tech}>
      <${Tech} label="Sitodruk" note=${T.cyfra.on ? "na formatce z cyfry" : "formatki 1–4 użytki"} t=${T.sito} set=${setT("sito")}>
        ${T.kaszerowanie.on && html`<${Strona} t=${T.sito} set=${setT("sito")} />`}
        <${Sel} label="Rodzaj druku" value=${T.sito.rodzaj} options=${Object.keys(C.sito.przeloty).map((k) => [k, `${k} — ${fmtZl.format(C.sito.przeloty[k])} zł`])} onChange=${(v) => setT("sito")({ ...T.sito, rodzaj: v })} />
        <div class="grid3">
          <${Num} label="Ustawienia" value=${T.sito.ustawien} min=${1} onChange=${(v) => setT("sito")({ ...T.sito, ustawien: v })} />
          <${Num} label="Klisze" value=${T.sito.klisz} onChange=${(v) => setT("sito")({ ...T.sito, klisz: v })} />
          <${Num} label="Świecenia" value=${T.sito.swiecen} onChange=${(v) => setT("sito")({ ...T.sito, swiecen: v })} />
        </div>
        <${NaWzor} z=${z} t=${T.sito} set=${setT("sito")} co="klisze, świecenia i ustawienia" />
      </${Tech}>
      <${Tech} label="Tłoczenie / hot stamping" t=${T.tloczenie} set=${setT("tloczenie")}>
        <div class="grid2">
          <${Num} label="Matryca A" unit="cm" value=${T.tloczenie.a} onChange=${(v) => setT("tloczenie")({ ...T.tloczenie, a: v })} />
          <${Num} label="Matryca B" unit="cm" value=${T.tloczenie.b} onChange=${(v) => setT("tloczenie")({ ...T.tloczenie, b: v })} />
        </div>
        <div class="grid3">
          <${Num} label="Matryce" value=${T.tloczenie.matryc} onChange=${(v) => setT("tloczenie")({ ...T.tloczenie, matryc: v })} />
          <${Num} label="Montaż" value=${T.tloczenie.montaz} min=${1} onChange=${(v) => setT("tloczenie")({ ...T.tloczenie, montaz: Math.min(M.tloczenie.montazMax, Math.max(1, Math.round(v))) })} />
          ${!T.kaszerowanie.on && html`<${Num} label="Strony" value=${T.tloczenie.strony} min=${1} onChange=${(v) => setT("tloczenie")({ ...T.tloczenie, strony: v })} />`}
        </div>
        ${T.kaszerowanie.on && html`<${Strona} t=${T.tloczenie} set=${setT("tloczenie")} />`}
        <${NaWzor} z=${z} t=${T.tloczenie} set=${setT("tloczenie")} co="matryce i ustawienia" />
        <${Check} label="Element tłoczony na spad" checked=${T.tloczenie.naSpad} onChange=${(v) => setT("tloczenie")({ ...T.tloczenie, naSpad: v })} />
        ${T.tloczenie.naSpad && html`<p class="f__hint">Tłoczymy na formatce z zapasem, dopiero potem gilotyna — patrz karta cięcia.</p>`}
      </${Tech}>
      <${Tech} label="Letterpress" t=${T.letterpress} set=${setT("letterpress")}>
        <div class="grid3">
          <${Num} label="Matryce" value=${T.letterpress.matryc} onChange=${(v) => setT("letterpress")({ ...T.letterpress, matryc: v })} />
          <${Num} label="Ustawienia" value=${T.letterpress.ustawien} min=${1} onChange=${(v) => setT("letterpress")({ ...T.letterpress, ustawien: v })} />
          <${Num} label="Klisze A5" value=${T.letterpress.klisz} onChange=${(v) => setT("letterpress")({ ...T.letterpress, klisz: v })} />
        </div>
        ${T.kaszerowanie.on && html`<${Strona} t=${T.letterpress} set=${setT("letterpress")} />`}
        <${NaWzor} z=${z} t=${T.letterpress} set=${setT("letterpress")} co="matryce, klisze i ustawienia" />
        <${Check} label="Mieszanie farby (100 zł)" checked=${T.letterpress.farba} onChange=${(v) => setT("letterpress")({ ...T.letterpress, farba: v })} />
      </${Tech}>
      ${!T.cyfra.on && (T.sito.on || T.tloczenie.on || T.letterpress.on) && html`
        <${Sel} label="Montaż na formatce" value=${String(z.montaz || 0)} onChange=${(v) => up((x) => { x.montaz = +v; })}
          options=${[["0", "Dobierz najtaniej (1–4)"], ["1", "Jedynki"], ["2", "Dwójki"], ["3", "Trójki"], ["4", "Czwórki"]]} />`}
      <${Tech} label="Foliowanie" t=${T.foliowanie} set=${setT("foliowanie")}>
        ${T.kaszerowanie.on ? html`<${Strona} t=${T.foliowanie} set=${setT("foliowanie")} />`
          : html`<${Seg} value=${T.foliowanie.strony} options=${[[1, "Jednostronne"], [2, "Dwustronne"]]} onChange=${(v) => setT("foliowanie")({ ...T.foliowanie, strony: v })} />`}
      </${Tech}>
      <${Tech} label="Barwienie krawędzi" t=${T.barwienie} set=${setT("barwienie")}>
        <${Num} label="Folia / farba / szt." unit="zł" value=${T.barwienie.koszt} onChange=${(v) => setT("barwienie")({ ...T.barwienie, koszt: v })} />
      </${Tech}>
    </${Group}>

    <${Group} id="wyk" etap="4" title="Wykończenia" open=${open.wyk} toggle=${tg("wyk")} summary=${wykList.length ? `${wykList.length} operacji + cięcie` : "tylko cięcie"}>
      <${Tech} label="Sztancowanie" note=${`maks. ${M.sztancowanie.maxA} × ${M.sztancowanie.maxB}`} t=${T.sztancowanie} set=${setT("sztancowanie")}>
        <${Num} label="Wykrojnik (jeśli nowy)" unit="zł" value=${T.sztancowanie.wykrojnik} onChange=${(v) => setT("sztancowanie")({ ...T.sztancowanie, wykrojnik: v })} />
      </${Tech}>
      <${Tech} label="Bigowanie" t=${T.bigowanie} set=${setT("bigowanie")}>
        <${Num} label="Liczba big" value=${T.bigowanie.big} onChange=${(v) => setT("bigowanie")({ ...T.bigowanie, big: v })} />
      </${Tech}>
      <${Tech} label="Wiercenie" t=${T.wiercenie} set=${setT("wiercenie")}>
        <${Num} label="Otworów" value=${T.wiercenie.otworow} onChange=${(v) => setT("wiercenie")({ ...T.wiercenie, otworow: v })} />
      </${Tech}>
      <div class="checks">
        ${[["ciecie", "Cięcie"], ["rozkowanie", "Rożkowanie"], ["laser", "Cięcie laserem"], ["ploter", "Nacinanie ploterem"], ["oczkowanie", "Oczkowanie"], ["blona", "Podklejanie błony"], ["szycie", "Szycie drutem"], ["nfc", "Tag NFC"], ["edycja", "Edycja graficzna"]].map(([k, l]) =>
          html`<${Check} label=${l} checked=${!!T[k].on} onChange=${(v) => setT(k)({ ...T[k], on: v })} />`)}
        <${Check} label="Wysyłka" checked=${z.wysylka} onChange=${(v) => up((x) => { x.wysylka = v; })} />
      </div>
    </${Group}>

    <${Group} id="uwagi" etap="5" title="Uwagi" open=${open.uwagi} toggle=${tg("uwagi")}
      summary=${[z.uwagiKlient?.trim() && "dla klienta", z.uwagiProdukcja?.trim() && "dla produkcji"].filter(Boolean).join(" · ") || "brak"}>
      <${Area} label="Uwagi dla klienta" value=${z.uwagiKlient} onChange=${(v) => up((x) => { x.uwagiKlient = v; })}
        placeholder="np. termin realizacji 7 dni roboczych od akceptacji projektu" hint="Trafiają do tekstu wyceny i zlecenia." />
      <${Area} label="Uwagi dla produkcji" value=${z.uwagiProdukcja} onChange=${(v) => up((x) => { x.uwagiProdukcja = v; })}
        placeholder="np. folia złota, tłoczyć po kaszerowaniu" hint="Tylko dla produkcji: karta cięcia i karta zlecenia. Klient ich nie widzi." />
    </${Group}>
  </div>`;
}

// ===== Rysunek: arkusz z formatkami =====
function GrainLines({ w, h, axis, step = 22 }) {
  const L = [];
  if (axis === "y") for (let x = step / 2; x < w; x += step) L.push(html`<line x1=${x} y1=${0} x2=${x} y2=${h} />`);
  else for (let y = step / 2; y < h; y += step) L.push(html`<line x1=${0} y1=${y} x2=${w} y2=${y} />`);
  return html`<g stroke="#111" stroke-opacity=".07" vector-effect="non-scaling-stroke" pointer-events="none">${L}</g>`;
}
function ArkuszSVG({ plan, s, M }) {
  const A = plan.arkusz, f = s.formatka;
  const ob = s.ciecia.arkusz === 0 ? 0 : M.gilotyna.obciecieArkusza; // arkusz = formatka → bez obcinania
  const showItems = s.uzytkiNaArkusz <= 2500;
  return html`<svg viewBox=${`-2 -2 ${A.w + 4} ${A.h + 4}`} role="img" aria-label="Rzut arkusza bazowego">
    <defs><pattern id="hatch" patternUnits="userSpaceOnUse" width="7" height="7" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="7" stroke="#d6d6d0" stroke-width="1.6" /></pattern></defs>
    <rect x="0" y="0" width=${A.w} height=${A.h} fill="url(#hatch)" stroke="#111" vector-effect="non-scaling-stroke" />
    <rect x=${ob} y=${ob} width=${A.w - 2 * ob} height=${A.h - 2 * ob} fill="none" stroke="#77776f" stroke-dasharray="4 3" vector-effect="non-scaling-stroke" />
    ${s.uklad.map((p) => {
      const x = ob + p.x, y = ob + p.y;
      // w układzie formatki: rot = obrócona o 90° → kolumny/rzędy użytków zamieniają się
      const nx = p.rot ? f.ny : f.nx, ny = p.rot ? f.nx : f.ny, uw = p.rot ? f.uh : f.uw, uh = p.rot ? f.uw : f.uh;
      const G = f.gap;
      const m = (p.w - nx * uw - (nx - 1) * G) / 2;
      const items = [];
      if (showItems && !f.netto) for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++)
        items.push(html`<rect x=${x + m + i * (uw + G)} y=${y + (p.h - ny * uh - (ny - 1) * G) / 2 + j * (uh + G)} width=${uw} height=${uh} fill="none" stroke="#111" stroke-opacity=".35" vector-effect="non-scaling-stroke" />`);
      return html`<g><rect x=${x} y=${y} width=${p.w} height=${p.h} fill=${p.rot ? "#e9e9e4" : "#fff"} stroke="#111" vector-effect="non-scaling-stroke" />${items}</g>`;
    })}
    ${s.kanapki && s.kanapki.uklad.map((k) => html`<rect x=${ob + k.x} y=${ob + k.y} width=${k.w} height=${k.h} fill="none" stroke="#111" stroke-width="2.5" stroke-dasharray="10 5" vector-effect="non-scaling-stroke" />`)}
    <${GrainLines} w=${A.w} h=${A.h} axis=${A.grain} />
  </svg>`;
}
function FormatkaSVG({ s, grainAxis }) {
  const f = s.formatka;
  const G = f.gap;
  const m = (f.w - f.nx * f.uw - (f.nx - 1) * G) / 2, my = (f.h - f.ny * f.uh - (f.ny - 1) * G) / 2;
  const items = [];
  for (let i = 0; i < f.nx; i++) for (let j = 0; j < f.ny; j++)
    items.push(html`<rect x=${m + i * (f.uw + G)} y=${my + j * (f.uh + G)} width=${f.uw} height=${f.uh} fill="#f0f0ec" stroke="#111" vector-effect="non-scaling-stroke" />`);
  return html`<svg viewBox=${`-2 -2 ${f.w + 4} ${f.h + 4}`} role="img" aria-label="Rzut formatki">
    <rect x="0" y="0" width=${f.w} height=${f.h} fill="#fff" stroke="#111" vector-effect="non-scaling-stroke" />
    ${!f.netto && html`<rect x=${m} y=${my} width=${f.w - 2 * m} height=${f.h - 2 * my} fill="none" stroke="#77776f" stroke-dasharray="4 3" vector-effect="non-scaling-stroke" />`}
    ${items}
    <${GrainLines} w=${f.w} h=${f.h} axis=${grainAxis} step=${Math.max(6, Math.min(f.w, f.h) / 14)} />
  </svg>`;
}

// Kierunek włókna w formatce (w jej własnym układzie): formatki nieobrócone dziedziczą oś arkusza
const grainInFormatka = (plan, s) => { const p = s.uklad.find((q) => !q.rot) || s.uklad[0]; return p.rot ? (plan.arkusz.grain === "x" ? "y" : "x") : plan.arkusz.grain; };
const bokWlokna = (w, h, axis) => (axis === "x" ? w : h);

// Odmiana: 1 kanapka, 2 kanapki, 5 kanapek
const odm = (n, j, m, d) => (n === 1 ? j : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 10 || n % 100 >= 20) ? m : d);
// Strona kanapki w karcie cięcia (kaszerowanie: A = papier 1, B = papier 2)
const stronaK = (T, t) => (T.kaszerowanie?.on ? ` — ${t?.strona === "B" ? "strona B (papier 2)" : t?.strona === "AB" ? "obie strony" : "strona A (papier 1)"}` : "");
// ===== Karta cięcia: kroki dla operatora =====
function Karta({ z, plan, s, M }) {
  const f = s.formatka, A = plan.arkusz, T = z.technologie;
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
  if (T.cyfra.on && s.cyfra && !T.kaszerowanie.on) kroki.push([`${M.cyfra.nazwa}: krawędź wiodąca ${mm(s.cyfra.krawedz)} mm, przebieg ${mm(s.cyfra.dlugosc)} mm${s.cyfra.bypass ? " — bypass" : z.papier.gram > M.cyfra.gramMaxSzuflady ? " — bypass / OHCF" : ""}`, `${s.formatek.zArkuszy} przel.`]);
  if (T.sito.on) kroki.push([`Sitodruk na formatce (${f.uzytkow} uż.), ${T.sito.rodzaj.toLowerCase()}${stronaK(T, T.sito)}`, `${s.formatek.zArkuszy * (T.sito.ustawien || 1)} przel.`]);
  if (T.tloczenie.on) {
    const mt = T.tloczenie.montaz || 1;
    if (T.tloczenie.naSpad || f.uzytkow <= M.tloczenie.montazMax) kroki.push([f.uzytkow <= M.tloczenie.montazMax ? `Tłoczenie na formatce (${f.uzytkow} uż.) — przed cięciem na netto${stronaK(T, T.tloczenie)}` : `Impozycja w impozycji: dociąć formatkę na pola po ${mt} uż. z zapasem (przez środek wycinki), tłoczyć${stronaK(T, T.tloczenie)}, potem cięcie na netto`, `${Math.ceil(s.wydrukowane / Math.min(mt, f.uzytkow))} uderz.`]);
    else kroki.push([`Tłoczenie na gotowych użytkach netto (po cięciu)${stronaK(T, T.tloczenie)}`, `${s.wydrukowane} uderz.`]);
  }
  if (T.letterpress.on) kroki.push([`Letterpress${stronaK(T, T.letterpress)}`, `${s.wydrukowane} odb.`]);
  if (T.sztancowanie.on) kroki.push([`Sztancowanie formatek`, `${s.formatek.zArkuszy} uderz.`]);
  if (!f.netto) kroki.push([`Formatka → użytki: siatka ${f.nx} × ${f.ny}, ${f.margin > 0 ? `odciąć margines ${mm(f.margin)} mm, ` : ""}${f.gap > 0 ? `cięcie przez rozcinkę ${mm(f.gap)} mm (2 cięcia na przerwę)` : "użytki bez rozcinki — jedno cięcie na styku"}`, `${s.ciecia.formatka} cięć / stos`]);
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

function Podglad({ z, up, M, C, mag, onCena }) {
  const plan = useMemo(() => planuj(z, M), [z, M]);
  const F = z.formatka;
  const wyb = useMemo(() => (F.tryb === "wybrana" ? wariantFormatki(z, M, plan, { ...F, nx: F.siatka ? F.nx : 0, ny: F.siatka ? F.ny : 0, urot: F.siatka ? F.urot : "auto" }) : null), [z, M, plan]);
  const cmp = useMemo(() => porownaj(z, plan, C, wyb), [z, plan, C, wyb]);
  const [sel, setSel] = useState(null);
  const [all, setAll] = useState(false);
  useEffect(() => setSel(null), [F.tryb, F.w, F.h, F.wlokno]);
  const s = cmp.lista.find((x) => x.id === sel) || cmp.wybrana || cmp.best;
  // Cena trafia do listy wycen roboczych (ostatnio policzona, bez przeliczania listy)
  useEffect(() => { onCena?.(s ? Math.round(s.wycena.netto * 100) / 100 : null); }, [s?.wycena.netto]);
  // „Przyjmij”: sugestia kalkulatora staje się wskazaną formatką (wymiar + włókno)
  const przyjmij = (x) => { up((n) => { const fm = FORMATKI.find((f) => (f[2] === x.formatka.w && f[3] === x.formatka.h) || (f[2] === x.formatka.h && f[3] === x.formatka.w)); n.formatka = { ...n.formatka, tryb: "wybrana", format: fm ? fm[0] : "inna", w: x.formatka.w, h: x.formatka.h, wlokno: wloknoFormatki(plan, x), siatka: false, nx: 0, ny: 0, urot: "auto" }; }); setSel(null); };
  const wyr = wyroznione(cmp);
  const ostrz = wyb && (wyb.pusty || wyb.ostrzezenia?.length) ? html`<div class="warn">${wyb.ostrzezenia.map((o) => html`<span>${o}</span>`)}</div>` : null;
  if (!s) return html`<div class="preview"><div class="preview__bar"><span class="preview__info">Brak układu cięcia</span></div>
    <div class="preview__scroll">${ostrz}<div class="warn"><b>Żaden podział arkusza nie spełnia warunków.</b>
    <span>Sprawdź: format użytku względem maszyn (${M.cyfra.nazwa} maks. ${M.cyfra.krawedzMax} × ${z.pozwolBypass ? M.cyfra.dlugoscMaxBypass : M.cyfra.dlugoscMax} mm${z.technologie.kaszerowanie.on ? `, kaszerowanie maks. ${M.kaszerowanie.maxA} × ${M.kaszerowanie.maxB} mm` : ""}), wymóg włókna produktu i włókno arkusza. Przy kartonie od ${M.cyfra.progWloknaGram} g włókno musi biec wzdłuż krawędzi wiodącej.</span></div></div></div>`;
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
          ${s.wybrana && ostrz && html`<div style="margin-bottom:16px">${ostrz}</div>`}
          ${!s.wybrana && s.papier2?.ostrzezenie && html`<div class="warn" style="margin-bottom:16px"><span>${s.papier2.ostrzezenie}</span></div>`}
          <div class="flow">
            <figure><${ArkuszSVG} plan=${plan} s=${s} M=${M} />
              <figcaption><span><b>Arkusz ${plan.arkusz.w} × ${plan.arkusz.h}</b> · ${s.kanapki ? `${s.kanapki.naArkusz} × kanapka ${mm(s.kanapki.w)} × ${mm(s.kanapki.h)} · ` : ""}${s.formatek.naArkusz} formatek</span><span>${s.uzytkiNaArkusz} uż. · wykorzystanie ${pct(s.wykorzystanie)}</span>${s.papier2 && !s.papier2.jakPapier1 && s.papier2.naArkusz > 0 ? html`<span>Papier 2: ${s.papier2.arkuszy} ark. ${s.papier2.arkusz.w} × ${s.papier2.arkusz.h} · ${s.papier2.naArkusz} ${s.kanapki ? odm(s.papier2.naArkusz, "kanapka", "kanapki", "kanapek") : odm(s.papier2.naArkusz, "formatka", "formatki", "formatek")} z arkusza${s.papier2.wloknoZgodne ? "" : " · włókno w poprzek"}</span>` : ""}</figcaption></figure>
            <figure><${FormatkaSVG} s=${s} grainAxis=${g} />
              <figcaption><span><b>${s.formatka.netto ? "Użytek" : "Formatka"} ${mm(s.formatka.w)} × ${mm(s.formatka.h)}</b>${s.formatka.netto ? "" : ` · ${s.formatka.nx} × ${s.formatka.ny} uż.`}</span><span>włókno ∥ boku ${mm(bokWlokna(s.formatka.w, s.formatka.h, g))} mm</span></figcaption></figure>
          </div>
          <div class="legend" style="margin-top:12px">${s.kanapki && html`<span><i class="is--kan"></i>arkusz do kaszerowania</span>`}<span><i></i>formatka</span><span><i class="is--rot"></i>formatka obrócona</span><span><i class="is--waste"></i>odpad</span><span><i class="is--grain"></i>kierunek włókna</span></div>
        </div>
      </div>

      ${s.wzory && s.wzory.pozycje.length > 1 && html`<${WzoryPodglad} s=${s} />`}

      <div class="card">
        <div class="card__head"><span class="card__title">Układy cięcia</span><span class="card__sub">kliknij wiersz, aby zobaczyć rzut</span></div>
        <div class="card__body"><${Macierz} cmp=${cmp} sel=${s.id} setSel=${setSel} all=${all} setAll=${setAll} /><${Kompromis} s=${s} cmp=${cmp} przyjmij=${przyjmij} plan=${plan} /></div>
      </div>

      <div class="card">
        <div class="card__head"><span class="card__title">Wycena wariantu</span><span class="card__sub">${mm(s.formatka.w)} × ${mm(s.formatka.h)}</span></div>
        <div class="card__body">
          <div class="price">${w.pozycje.map((l) => html`<div class="price__row"><span>${l.label}${l.opis && html`<small>${l.opis}</small>`}</span><b>${zl(l.kwota)}</b></div>`)}</div>
          <div class="price__sum">
            <div class="stat is--main"><span>Netto</span><b>${zl(w.netto)}</b></div>
            <div class="stat"><span>Brutto</span><b>${zl(w.brutto)}</b></div>
            <div class="stat"><span>Szt. netto</span><b>${zl(w.sztNetto)}</b></div>
            <div class="stat"><span>Szt. brutto</span><b>${zl(w.sztBrutto)}</b></div>
          </div>
          ${z.wysylka && html`<p class="note" style="margin-top:10px">+ wysyłka ${zl(w.wysylka)} netto (${zl(w.wysylka * (1 + C.vat))} brutto)</p>`}
        </div>
      </div>

      <${TekstWyceny} z=${z} up=${up} s=${s} />

      <${PapierMagazyn} z=${z} s=${s} mag=${mag} M=${M} C=${C} />

      <div class="card">
        <div class="card__head"><span class="card__title">Karta cięcia</span><span class="card__sub">dla introligatorni</span></div>
        <div class="card__body"><${Karta} z=${z} plan=${plan} s=${s} M=${M} /></div>
      </div>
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
      <tbody>${W.pozycje.map((w) => html`<tr><td>${w.nazwa}</td><td class="r">${w.naklad}</td><td class="r">${W.mieszane ? w.miejsc ?? "—" : w.formatek}</td><td class="r">${w.wydrukowane}</td><td class="r">${w.nadwyzka ? `+${w.nadwyzka}` : "—"}</td></tr>`)}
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
function PapierMagazyn({ z, s, mag, M, C }) {
  const { db, setDb, otworzZlecenie, wyc, wariantId, akceptuj } = mag;
  const wariant = wyc?.warianty.find((v) => v.id === wariantId);
  const kasz = z.technologie.kaszerowanie.on;
  const poz = [["papier", z.papier], ...(kasz ? [["papier2", z.papier2]] : [])].map(([k, p]) => {
    const wKartotece = p.id && db.papiery.find((q) => q.id === p.id);
    const potrzeba = k === "papier2" ? s.papier2?.arkuszy ?? s.arkuszy : s.arkuszy;
    const A = k === "papier2" && s.papier2 && !s.papier2.jakPapier1 ? s.papier2.arkusz : { w: z.arkusz.a, h: z.arkusz.b };
    return { k, p, wKartotece, potrzeba, format: `${A.w} × ${A.h}`, s: wKartotece ? sprawdz(db, p.id, potrzeba) : null };
  });
  const [pytaj, setPytaj] = useState(false);
  const utworz = () => {
    if (!pytaj) { setPytaj(true); setTimeout(() => setPytaj(false), 4000); return; }
    const r = utworzZlecenie(db, {
      nazwa: z.nazwa, klient: z.klient, produkt: z.produkt, opiekun: z.opiekun,
      tekst: z.tekstReczny ?? tekstZWyceny(z, s), uwagiKlient: z.uwagiKlient, uwagiProdukcja: z.uwagiProdukcja,
      etapy: etapyProdukcji(z, s), kto: KONTO?.login || "", materialy: z.materialy || "", termin: z.termin || "",
      zrodlo: wyc ? { wycenaId: wyc.id, numer: wyc.numer, wariant: wariant?.nazwa || "", wariantow: wyc.warianty.length } : null,
      snapshot: { z: JSON.parse(JSON.stringify(z)), M: JSON.parse(JSON.stringify(M)), C: JSON.parse(JSON.stringify(C)), wariant: s.id },
      pozycje: poz.filter((x) => x.wKartotece).map((x) => ({ papierId: x.p.id, potrzeba: x.potrzeba })),
      wycena: { netto: s.wycena.netto, brutto: s.wycena.brutto, naklad: z.naklad, uzytek: z.uzytek, formatka: { w: s.formatka.w, h: s.formatka.h, uzytkow: s.formatka.uzytkow }, arkuszy: s.arkuszy, formatek: s.formatek.zArkuszy },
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
        <button class=${`btn is--primary${pytaj ? " is--warn" : ""}`} onClick=${utworz}>${pytaj ? "Kliknij ponownie — klient zaakceptował" : wyc?.warianty.length > 1 ? `Klient wybrał ${wariant?.nazwa || "ten wariant"}: utwórz zlecenie` : "Klient zaakceptował: utwórz zlecenie"}</button>
        <span class="note">${wyc?.warianty.length > 1 ? "Zlecenie powstanie tylko z tego wariantu, pozostałe zostaną w wycenie jako ślad. " : ""}Powstanie zlecenie z numerem${z.opiekun ? "" : " (wybierz opiekuna — jego inicjały są w numerze)"} i zamrożonym tekstem wyceny. Papier z magazynu wewnętrznego przechodzi do bufora, brakujące arkusze dostają status „do zamówienia”.</span>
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
        <figure><${ArkuszSVG} plan=${plan} s=${s} M=${snap.M} />
          <figcaption><span><b>Arkusz ${plan.arkusz.w} × ${plan.arkusz.h}</b> · ${s.kanapki ? `${s.kanapki.naArkusz} × kanapka ${mm(s.kanapki.w)} × ${mm(s.kanapki.h)} · ` : ""}${s.formatek.naArkusz} formatek</span><span>${s.arkuszy} ark. · ${s.formatek.zArkuszy} formatek · ${s.wydrukowane} uż.</span></figcaption></figure>
        <figure><${FormatkaSVG} s=${s} grainAxis=${g} />
          <figcaption><span><b>${s.formatka.netto ? "Użytek" : "Formatka"} ${mm(s.formatka.w)} × ${mm(s.formatka.h)}</b>${s.formatka.netto ? "" : ` · ${s.formatka.nx} × ${s.formatka.ny} uż.`}</span><span>włókno ∥ boku ${mm(bokWlokna(s.formatka.w, s.formatka.h, g))} mm · użytek ${mm(z.uzytek.w)} × ${mm(z.uzytek.h)}</span></figcaption></figure>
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
          ${zl_.zrodlo && html`<p class="note">Z wyceny ${zl_.zrodlo.numer}${zl_.zrodlo.wariantow > 1 ? ` — klient wybrał: ${zl_.zrodlo.wariant} (z ${zl_.zrodlo.wariantow} wariantów)` : ""}.</p>`}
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
// Pasek wariantów nad formularzem: przełączanie, dodanie (kopia bieżącego), nazwa, usunięcie
function WariantyPasek({ wyc, wariantId, akcje }) {
  const v = wyc.warianty.find((x) => x.id === wariantId);
  const [pytaj, setPytaj] = useState(false);
  const zaakc = wyc.akceptacja?.wariantId;
  return html`<div class="warianty">
    <div class="warianty__head">
      <span><b>${wyc.numer}</b> <span class=${`status is--${statusWyceny(wyc.status)}`}>${wyc.status}</span></span>
      <button class="link" onClick=${akcje.lista}>Porównaj warianty i tekst dla klienta →</button>
    </div>
    <div class="chips warianty__chips">
      ${wyc.warianty.map((x) => html`<button aria-pressed=${x.id === wariantId} onClick=${() => akcje.otworz(x.id)}>${x.id === zaakc ? "✓ " : ""}${x.nazwa}${typeof x.netto === "number" ? html` <small>${kwotaKrotka(x.netto)}</small>` : ""}</button>`)}
      <button class="warianty__dodaj" title="Nowy wariant jako kopia otwartego — zmień w nim technologię albo papier" onClick=${akcje.dodaj}>+ Wariant</button>
    </div>
    ${wyc.warianty.length > 1 && html`<div class="warianty__nazwa">
      <label class="f"><span class="f__label">Nazwa wariantu (widzi ją klient)</span><input type="text" value=${v?.nazwa || ""} placeholder="np. Wariant 2 — letterpress" onInput=${(e) => akcje.nazwij(wariantId, e.target.value)} /></label>
      ${wariantId !== zaakc && html`<button class=${`link${pytaj ? " is--warn" : ""}`} onClick=${() => { if (!pytaj) { setPytaj(true); setTimeout(() => setPytaj(false), 4000); return; } setPytaj(false); akcje.usun(wariantId); }}>${pytaj ? "Kliknij ponownie, aby usunąć" : "Usuń wariant"}</button>`}
    </div>`}
    ${wyc.warianty.length > 1 && html`<p class="note">Nazwa, klient, produkt, opiekun, termin i materiały są wspólne dla wszystkich wariantów. Reszta — osobno w każdym.</p>`}
  </div>`;
}
function WycenyPanel({ wyceny, sel, setSel, f, setF, opiekunowie, akt }) {
  const lista = filtrujWyceny(wyceny, f);
  const ile = (st) => wyceny.filter((w) => w.status === st).length;
  return html`<div class="panel__inner">
    <div><h1 class="h">Wyceny robocze</h1><p class="note">Wyceny, których klient jeszcze nie zaakceptował. Klient waha się między technologiami? Zrób kilka wariantów w jednej wycenie, wyślij jeden tekst z cenami, a zaakceptowany wariant zamień w zlecenie.</p></div>
    <label class="f szukaj"><input type="search" value=${f.szukaj} placeholder="Szukaj: numer, nazwa, klient, produkt, wariant…" onInput=${(e) => setF({ ...f, szukaj: e.target.value })} /></label>
    <${Seg} value=${f.status} options=${[["robocza", `Robocze ${ile("robocza") || ""}`], ["zaakceptowana", "Zaakceptowane"], ["odrzucona", "Odrzucone"], ["", "Wszystkie"]]} onChange=${(v) => setF({ ...f, status: v })} />
    <${Sel} label="Opiekun" value=${f.opiekun} onChange=${(v) => setF({ ...f, opiekun: v })} options=${[["", "Wszyscy"], ...opiekunowie.map((o) => [o.ini, `${o.ini} · ${o.imie}`])]} />
    ${lista.length ? html`<div class="list">${lista.map((w) => { const c = zakresCen(w); return html`<button class=${`list__item${w.id === sel ? " is--on" : ""}`} onClick=${() => setSel(w.id)}>
      <span><${Kropka} ini=${w.opiekun} /><b>${w.numer}</b> ${w.nazwa || "bez nazwy"}${w.id === akt ? html` <small class="inline-tag">otwarta</small>` : ""}
        <small>${w.klient || "—"}${w.opiekun ? ` · ${w.opiekun}` : ""} · ${dataPL(w.zmieniona)} · ${w.warianty.length} ${w.warianty.length === 1 ? "wariant" : w.warianty.length < 5 ? "warianty" : "wariantów"}${c ? ` · ${c.od === c.do ? kwotaKrotka(c.od) : `${kwotaKrotka(c.od)} – ${kwotaKrotka(c.do)}`} netto` : ""}${w.akceptacja ? ` · ${w.akceptacja.wariant} → ${w.akceptacja.numer}` : ""}</small></span>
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
  if (!wyc) return html`<div class="preview"><div class="preview__scroll"><p class="empty">Wybierz wycenę z listy — zobaczysz warianty obok siebie i tekst dla klienta.</p></div></div>`;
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
      <span class=${`status is--${statusWyceny(wyc.status)}`} style="margin-left:auto">${wyc.status}</span></div>
    <div class="preview__scroll">
      ${wyc.akceptacja && html`<div class="tradeoff"><b>Klient wybrał: ${wyc.akceptacja.wariant}</b><span>Zlecenie ${wyc.akceptacja.numer} · ${dataPL(wyc.akceptacja.data)}${wyc.akceptacja.kto ? ` · ${wyc.akceptacja.kto}` : ""}</span>
        <span><button class="btn" style="margin-top:6px" onClick=${() => otworzZlecenie(wyc.akceptacja.zlecenieId)}>Otwórz zlecenie</button></span></div>`}
      <div class="card">
        <div class="card__head"><span class="card__title">Warianty</span><span class="card__sub">${wyc.warianty.length > 1 ? "zaznaczone wiersze = tym się różnią" : "jeden wariant — dodaj kolejny w edytorze"}</span></div>
        <div class="card__body porownanie">
          <table class="tbl is--static"><thead><tr><th></th>${policzone.map(({ v }) => html`<th>${v.id === zaakc ? "✓ " : ""}${v.nazwa}</th>`)}</tr></thead>
          <tbody>
            ${wiersze.map(([k, vals]) => { const rozne = new Set(vals).size > 1; return html`<tr class=${rozne ? "is--rozne" : ""}><td>${k}</td>${vals.map((x) => html`<td>${x}</td>`)}</tr>`; })}
            <tr class="sum"><td>Netto</td>${policzone.map(({ s }) => html`<td>${s ? html`${zl(s.wycena.netto)}${policzone.length > 1 && s.wycena.netto === najtanszy ? html` <small>najtańszy</small>` : ""}` : "brak układu cięcia"}</td>`)}</tr>
            <tr><td>Szt. netto</td>${policzone.map(({ s }) => html`<td>${s ? zl(s.wycena.sztNetto) : "—"}</td>`)}</tr>
            <tr><td>Brutto</td>${policzone.map(({ s }) => html`<td>${s ? zl(s.wycena.brutto) : "—"}</td>`)}</tr>
            <tr><td></td>${policzone.map(({ v }) => html`<td><button class="btn" onClick=${() => akcje.otworz(wyc.id, v.id)}>Otwórz</button></td>`)}</tr>
          </tbody></table>
          ${wyc.status === "robocza" && html`<p class="note">Klient wybrał? Otwórz ten wariant i kliknij „Klient wybrał…: utwórz zlecenie” — przed utworzeniem zobaczysz stan papieru w magazynie.</p>`}
        </div>
      </div>
      <div class="card">
        <div class="card__head"><span class="card__title">Tekst dla klienta</span><span class="card__sub">${wyc.warianty.length > 1 ? "wszystkie warianty w jednej wiadomości" : "jak w edytorze"}</span></div>
        <div class="card__body">
          <pre class="tekst">${tekst}</pre>
          <div class="actions"><${Kopiuj} tekst=${tekst} /><${Check} label="Z cenami" checked=${ceny} onChange=${setCeny} /></div>
          <p class="note">Wspólne linie są raz, pod każdym wariantem tylko to, czym się różni. Ręczne poprawki tekstu z edytora nie wchodzą do tej wersji.</p>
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
  const [view, setViewRaw] = useState(() => (moze(konto, "wycena") ? "wycena" : "zlecenia"));
  const WIDOKI = { wycena: "wycena", wyceny: "wycena", zlecenia: "zlecenia", kalendarz: "kalendarz", raporty: "raporty", magazyn: "magazyn", maszyny: "maszyny", cenniki: "cenniki" };
  const setView = (v) => setViewRaw(moze(konto, WIDOKI[v] || v) ? v : "zlecenia");
  // Wyceny robocze: baza wycen z wariantami + otwarta para (wycena, wariant). Formularz edytuje otwarty wariant.
  // Pierwsze uruchomienie: dotychczasowa wycena z tej przeglądarki (kk.zlecenie) staje się wyceną roboczą W-001.
  const nowyFormularz = () => { const n = zlecenieDomyslne(); n.opiekun = konto.ini || ""; return n; };
  const [W, setWRaw] = useState(() => {
    let b = store.get("kk.wyceny", null), a = store.get("kk.wycenaAkt", null);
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
  const zWariantu = (b, a) => merge(zlecenieDomyslne(), b.wyceny.find((w) => w.id === a.wycenaId)?.warianty.find((v) => v.id === a.wariantId)?.z);
  const [z, setZ] = useState(() => zWariantu(W.b, W.a));
  // Otwarcie wariantu w edytorze (z listy, z paska wariantów, po dodaniu / usunięciu)
  const otworzWariant = (b, a, widok = "wycena") => { setW(() => ({ b, a })); setZ(zWariantu(b, a)); if (widok) setView(widok); };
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
  const roboczych = W.b.wyceny.filter((w) => w.status === "robocza").length;
  const wariantAkt = wycAkt?.warianty.find((v) => v.id === W.a.wariantId);
  return html`<div class=${`app${newVersion ? " has--banner" : ""}`}>
    ${newVersion && html`<div class="banner">Jest nowa wersja kalkulatora. Odśwież stronę skrótem <b>Cmd+Shift+R</b> — bieżąca wycena zostanie.</div>`}
    <header class="top">
      <span class="top__brand">KHOREI <span>Kalkulator</span><small>${VERSION}</small></span>
      <span class="top__status">${view === "wycena" ? `${wycAkt?.numer || ""} · ${z.nazwa || "Nowa wycena"}${z.klient ? ` · ${z.klient}` : ""}${wycAkt?.warianty.length > 1 ? ` · ${wariantAkt?.nazwa || ""}` : ""}` : ""}</span>
      <div class="top__actions">${moze(konto, "wycena") && html`<button class="btn" onClick=${nowe}>Nowa wycena</button>`}
        <span class="top__user">${konto.imie}${konto.ini ? ` · ${konto.ini}` : ""} ${ROLE[konto.rola]?.nazwa !== konto.imie ? html`<small>${ROLE[konto.rola]?.nazwa || ""}</small>` : ""}</span><button class="link" onClick=${onWyloguj}>Wyloguj</button></div>
    </header>
    <nav class="nav">
      ${moze(konto, "wycena") && html`<button class=${view === "wycena" ? "is--on" : ""} onClick=${() => setView("wycena")}>Wycena</button>`}
      ${moze(konto, "wycena") && html`<button class=${view === "wyceny" ? "is--on" : ""} onClick=${() => setView("wyceny")}>Wyceny robocze <small>${roboczych || ""}</small></button>`}
      <button class=${view === "zlecenia" ? "is--on" : ""} onClick=${() => setView("zlecenia")}>Zlecenia <small>${aktywne || ""}</small></button>
      ${moze(konto, "raporty") && html`<button class=${view === "raporty" ? "is--on" : ""} onClick=${() => setView("raporty")}>Raporty</button>`}
      <button class=${view === "kalendarz" ? "is--on" : ""} onClick=${() => setView("kalendarz")}>Kalendarz ${alarmy(db.zlecenia, new Date(), prog).length > 0 && html`<small class="is--alarm">${alarmy(db.zlecenia, new Date(), prog).length}</small>`}</button>
      ${moze(konto, "magazyn") && html`<button class=${view === "magazyn" ? "is--on" : ""} onClick=${() => setView("magazyn")}>Magazyn papieru</button>`}
      ${(moze(konto, "maszyny") || moze(konto, "cenniki")) && html`<span class="nav__label">Ustawienia</span>`}
      ${moze(konto, "maszyny") && html`<button class=${view === "maszyny" ? "is--on" : ""} onClick=${() => setView("maszyny")}>Maszyny <small>${Object.keys(M).length}</small></button>`}
      ${moze(konto, "cenniki") && html`<button class=${view === "cenniki" ? "is--on" : ""} onClick=${() => setView("cenniki")}>Cenniki</button>`}
      <span class="nav__label">Wkrótce</span>
      <p class="nav__note">Karta produkcyjna · Broszury · Wielki format · Offset · wspólna baza dla zespołu</p>
    </nav>
    <main class="panel">
      ${view === "wyceny" && html`<${WycenyPanel} wyceny=${W.b.wyceny} sel=${selWyc} setSel=${setSelWyc} f=${wycF} setF=${setWycF} opiekunowie=${opiekunowie} akt=${W.a.wycenaId} />`}
      ${view === "wycena" && html`<${Zlecenie} wyc=${wycAkt} wariantId=${W.a.wariantId} akcje=${akcjeWariantow} z=${z} up=${up} M=${M} C=${C} db=${db} opiekunowie=${opiekunowie} edytujWKartotece=${(id) => { setMagEdit(id); setMagSeg("magazyn"); setView("magazyn"); }} />`}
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
      : html`<${Podglad} z=${z} up=${up} M=${M} C=${C} onCena=${(netto) => setW((p) => { const b = zapiszCene(p.b, p.a.wycenaId, p.a.wariantId, netto); return b === p.b ? p : { ...p, b }; })}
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
