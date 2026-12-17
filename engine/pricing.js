/* KALKULATOR POLIGRAFICZNY KHOREI — Copyright © 2026 Radosław Prośniak (KHOREI).
   Wszelkie prawa zastrzeżone. Licencja użytkowa: patrz LICENSE. */

// WYCENA — formuły przeniesione 1:1 z arkusza „WunderWaffe” (zakładki Kalkulator, Papier, Sito, Tłoczenie,
// Letterpress, Cyfra Ceny, Sito Ceny, Sztancowanie Ceny). Komentarz przy każdej pozycji wskazuje komórkę źródłową.
// Jedyna zmiana względem arkusza: liczby arkuszy, formatek i użytków nie są wpisywane ręcznie („Użytki / B1”)
// ani zakładane („1 B1 = 4 SRA3”) — dostarcza je scenariusz z silnika cięcia (engine/cut.js).
// Miejsca, w których arkusz liczy podejrzanie, oznaczone „DO DECYZJI” — działają jak w arkuszu, dopóki Radek nie zdecyduje.

import { sciezkaLiczona as sciezkaZ, mapaTech, uzytkowWBloku, TYPY } from "./sciezka.js";

const r2 = (v) => Math.round(v * 100) / 100;

// Cena przelotu cyfry: wiersz = kolorystyka, kolumna = próg liczby arkuszy (Kalkulator!C32)
// Kolorystyka bez własnego wiersza w cenniku (np. 2+0, 4+3 — strony mają 1–4 kolory): ROBOCZO liczymy wg najbliższego
// wiersza „w górę” — 2–4 kolory jak 4 (pełny kolor), 1 jak 1. DO DECYZJI: osobne stawki dla 2 i 3 kolorów (dopisz w Cennikach).
export function kluczCyfry(kolor, C) {
  if (C.cyfra.kolory[kolor]) return kolor;
  const m = String(kolor).match(/^(\d)\+(\d)$/);
  if (!m) return kolor;
  const zaokr = (n) => (n >= 2 ? 4 : n);
  const a = zaokr(+m[1]), b = zaokr(+m[2]);
  const k = `${Math.max(a, b)}+${Math.min(a, b)}`;
  return C.cyfra.kolory[k] ? k : kolor;
}
export function cenaPrzelotu(kolor, arkuszy, C) {
  const row = C.cyfra.kolory[kluczCyfry(kolor, C)] || [0, 0, 0, 0];
  const p = C.cyfra.progi;
  const i = arkuszy <= p[0] ? 0 : arkuszy <= p[1] ? 1 : arkuszy <= p[2] ? 2 : 3;
  return row[i];
}

// Cena 1 arkusza B1 do wyceny: „B1 liczę po”, a gdy puste — cena dostawcy + marża 30% (Papier!C3, D3)
export const cenaArkusza = (p, C) => (p?.cenaLicze > 0 ? p.cenaLicze : (p?.cenaDostawcy || 0) * (1 + C.marzaPapier));

export function wycena(z, s, C) {
  const T = mapaTech(z), W = C.wykonczenie;
  const kasz = !!T.kaszerowanie?.on;
  const naklad = z.naklad;
  const wzory = s.wzory?.pozycje?.length || Math.max(1, z.wzory || 1);
  const wydr = s.wydrukowane;               // C7 = Papier!H7: arkusze × użytki na arkusz
  const naWzorZeZwyzka = wydr / wzory;      // C9 = C7 / C6
  const formatek = s.formatek.zArkuszy;     // jedna warstwa (C14)
  const formatekWszystkie = formatek * (kasz ? 2 : 1); // obie warstwy przy kaszerowaniu (C13)
  // Przygotowanie na wzór (potwierdzone przez Radka 2.12.2026): każda klisza / matryca to osobne ustawienie, więc przy kilku
  // wzorach klisze, matryce i ustawienia liczą się × liczba wzorów. Przełącznik „osobna dla każdego wzoru” (domyślnie tak)
  // — wyłączony, gdy wzory różni tylko druk cyfrowy, a np. tłoczenie logo jest wspólne. Przy 1 wzorze = arkusz 1:1.
  const xW = (t) => (t?.naWzor === false ? 1 : wzory);
  const wz = (n) => `${n} ${n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 10 || n % 100 >= 20) ? "wzory" : "wzorów"}`;
  // C23 = Papier!K9; przy kaszerowaniu suma grubości obu papierów (arkusz: ×2, gdy papiery jednakowe)
  const grubosc = ((z.papier.mikrony || 0) + (kasz ? z.papier2?.mikrony || z.papier.mikrony || 0 : 0)) / 1000;
  const L = [];
  // opisy po polsku: przecinek dziesiętny
  const add = (id, label, kwota, opis = "") => { if (kwota) L.push({ id, label, kwota: r2(kwota), opis: opis.replace(/(\d)\.(\d)/g, "$1,$2") }); };

  // Papier (Papier!H9): cena arkusza × arkusze. Przy kaszerowaniu papier 2 ma własną liczbę arkuszy (własny format i zwyżka),
  // a gdy format jak papier 1 — tyle samo arkuszy co papier 1 (jak w arkuszu).
  const c1 = cenaArkusza(z.papier, C), c2 = kasz ? cenaArkusza(z.papier2, C) : 0;
  const ark2 = kasz ? s.papier2?.arkuszy ?? s.arkuszy : 0;
  add("papier", "Papier", c1 * s.arkuszy + c2 * ark2, `${s.arkuszy} ark. × ${r2(c1)} zł${kasz ? ` + papier 2: ${ark2} ark. × ${r2(c2)} zł` : ""}`);

  // ===== Kroki ścieżki (17.12.2026) =====
  // Każdy krok ścieżki liczony swoją formułą z arkusza — w kolejności produkcji. Ta sama technologia może wystąpić kilka
  // razy (np. tłoczenie na awersie i na rewersie, każde z własną matrycą i ustawieniem). Stare wyceny (z.technologie)
  // dostają ścieżkę w kolejności domyślnej, więc liczą się 1:1 jak przedtem (testy z komórkami arkusza).
  // Kroki wariantu „innego niż wszystkie” liczymy od ilości tego wariantu (jego wydrukowanych sztuk i formatek).
  // Własna formatka kroku (blok): operacje liczone na blok — tłoczenie: montaż = użytki w bloku; sito, letterpress,
  // sztanca: ⌈wydrukowane / użytki w bloku⌉ (ROBOCZO, do potwierdzenia z Kolorami).
  const S = sciezkaZ(z);
  const wielu = (typ) => S.filter((k) => k.typ === typ && !k.wariant).length > 1;
  for (const t of S) {
    let kWydr = wydr, kFormatek = formatek, kW = xW(t), dopisek = "";
    if (t.wariant) {
      const v = (s.wzory?.pozycje || []).find((p) => p.id === t.wariant);
      if (!v) continue;   // wariant bez ilości albo usunięty
      kWydr = v.wydrukowane; kFormatek = v.formatek ?? Math.ceil(formatek * (v.wydrukowane / Math.max(1, wydr))); kW = 1;
      dopisek = ` — ${v.nazwa}`;
    } else if (kasz && t.strona && t.strona !== "AB" && t.typ !== "cyfra" && wielu(t.typ)) dopisek = ` — strona ${t.strona}`;
    const blokUz = t.blok?.on && TYPY[t.typ]?.blok ? uzytkowWBloku(z, t.id) : 0;
    const naBlok = blokUz ? Math.ceil(kWydr / blokUz) : 0;
    const blokOpis = blokUz ? ` · własna formatka ${blokUz} uż.` : "";
    switch (t.typ) {
      // Druk cyfrowy (C32–C33): przelot wg progu, minimalka 30 zł
      // Przy kaszerowaniu (ustalone 10.12.2026): każdy papier drukujemy osobno, jednostronnie, PRZED kaszerowaniem — strona A
      // (papier 1), B (papier 2) albo obie = dwa osobne przeloty jednostronne. Próg ceny liczony dla każdego nakładu osobno.
      // DO DECYZJI: minimalka raz na zlecenie (tak liczymy) czy na każdy papier?
      case "cyfra": {
        if (kasz) {
          const st = t.strona || "A";
          const P2 = s.papier2, n2 = P2 ? (P2.jakPapier1 ? P2.arkuszy * s.formatek.naArkusz : P2.arkuszy * (P2.naArkusz || 0)) : kFormatek;
          const przeb = [st !== "B" && ["A", kFormatek], st !== "A" && ["B", t.wariant ? kFormatek : n2]].filter(Boolean);
          const czesci = przeb.map(([k, n]) => ({ k, n, p: cenaPrzelotu(t.kolor, n, C) }));
          const suma = czesci.reduce((a, c) => a + c.n * c.p, 0);
          add("cyfra", `Druk cyfrowy ${t.kolor} — ${st === "AB" ? "strona A + B" : `strona ${st}`}${dopisek}`, Math.max(C.cyfra.minimalka, suma),
            `${czesci.map((c) => `${c.k}: ${c.n} przel. × ${r2(c.p)} zł`).join(" + ")}, min. ${C.cyfra.minimalka} zł`);
        } else {
          const p = cenaPrzelotu(t.kolor, kFormatek, C), kl = kluczCyfry(t.kolor, C);
          add("cyfra", `Druk cyfrowy ${t.kolor}${dopisek}`, Math.max(C.cyfra.minimalka, kFormatek * p), `${kFormatek} przel. × ${r2(p)} zł${kl !== t.kolor ? ` (stawka ${kl} — ROBOCZO)` : ""}, min. ${C.cyfra.minimalka} zł`);
        }
        break;
      }
      // Sitodruk (Sito!C6–C11): klisze + świecenie + ustawienie·n, druk = przeloty × cena rodzaju; minimalka 325 zł.
      // DO DECYZJI: przy zleceniu z cyfrą sito drukuje na formatce cyfrowej — tu liczymy przelot na formatkę (jak w arkuszu
      // „wydrukowane / montaż”). Czy cena przelotu sita zależy od wielkości formatki?
      case "sito": {
        const SC = C.sito, n = t.ustawien || 1, w = kW;
        const stale = (SC.klisze * (t.klisz || 1) + SC.swiecenie * (t.swiecen || 1) + SC.ustawienie * n) * w;
        const cena = SC.przeloty[t.rodzaj] ?? 1.5;
        const przelotow = (blokUz ? naBlok : kFormatek) * n;
        add("sito", `Sitodruk — ${t.rodzaj}${dopisek}`, Math.max(SC.minimalka, stale + cena * przelotow), `stałe ${stale} zł${w > 1 ? ` (${wz(w)})` : ""} + ${przelotow} przel. × ${cena} zł${blokOpis}, min. ${SC.minimalka} zł`);
        break;
      }
      // Tłoczenie (Tłoczenie!B9, B22): matryca = (a+1)(b+1) cm² × 1,65 × matryce + transport, × 1,5;
      // razem = matryca + ustawienie × n + strony × uderzenia × montaż × 0,70; minimalka 380 zł.
      case "tloczenie": {
        const K = C.tloczenie;
        const pole = (t.a + K.zapasMatrycyCm) * (t.b + K.zapasMatrycyCm);
        const w = kW;
        const matryca = (pole * K.matrycaCm2 * (t.matryc ?? 1) * w + (t.transport ?? K.transport)) * K.marzaMatryca;
        const montaz = blokUz || t.montaz || 1;
        const uderzen = kWydr / montaz;
        const suma = matryca + K.ustawienie * (t.ustawien || 1) * w + (t.strony || 1) * uderzen * montaz * K.uderzenie;
        add("tloczenie", `Tłoczenie${dopisek}`, Math.max(K.minimalka, suma), `matryca ${r2(matryca)} zł${w > 1 ? ` (${wz(w)})` : ""}, ${Math.ceil(uderzen)} uderz. (montaż ${montaz}${blokUz ? ", własna formatka" : ""}), min. ${K.minimalka} zł`);
        break;
      }
      // Letterpress (Letterpress!B14): matryca max(60, a·b·0,70) × matryce + klisze + ustawienie + farba + odbicia
      // DO DECYZJI: odbicia „kolejny kolor” liczą się od liczby USTAWIEŃ (B6), a nie od liczby KOLORÓW (B10) — jak w arkuszu.
      case "letterpress": {
        const K = C.letterpress;
        const a = z.uzytek.w / 10, b = z.uzytek.h / 10;
        const w = kW;
        const matryca = Math.max(K.matrycaMin, a * b * K.matrycaCm2) * (t.matryc ?? K.matryc) * w;
        const klisze = (K.kliszaA5 * (t.klisz ?? 1) * w + K.kliszeTransport) * K.kliszeMarza;
        const ust = t.ustawien || 1;
        const odb = blokUz ? naBlok : kWydr;
        const odbicia = odb * K.uderzeniePierwszy + odb * Math.max(0, ust - 1) * K.uderzenieKolejny;
        add("letterpress", `Letterpress${dopisek}`, matryca + klisze + K.ustawienie * ust * w + (t.farba ? 100 : K.mieszanieFarby) + odbicia, `matryca ${r2(matryca)} zł, klisze ${r2(klisze)} zł${w > 1 ? ` (${wz(w)})` : ""}, ${odb} odbić${blokOpis}`);
        break;
      }
      // Wykończenie (Kalkulator!C46–C86)
      case "barwienie": add("barwienie", `Barwienie krawędzi${dopisek}`, Math.max(W.barwienieMin, kWydr * (t.koszt ?? W.barwienieSzt)), `${kWydr} szt., min. ${W.barwienieMin} zł`); break;
      case "bigowanie": { const n = t.big || 0; add("bigowanie", `Bigowanie${dopisek}`, W.bigowanieUst * n + n * kWydr * W.bigowanieSzt, `${n} big × ${kWydr} szt.`); break; }
      // Cięcie (zamiast stałych 30 zł z Kalkulator!C54): stawka za linię cięcia × powtórzenia; minimalka 30 zł.
      case "ciecie": {
        if (t.wariant) break;
        // Z kaszerowaniem bez cyfry dochodzi trzeci poziom: kanapka → formatki (stos w podwójnej grubości).
        // Własne formatki technologii (bloki): formatka → bloki → … → użytki, każdy poziom we własnych stosach.
        const K = C.ciecie, c = s.ciecia || { arkusz: 0, formatka: 0, stosyArkusz: 1, stosyFormatka: 1 };
        const naStos = K.tryb !== "arkusz";
        // Arkusz papieru 1 i papieru 2 tniemy osobno (każdy w swoim układzie i swoich stosach)
        const r1 = naStos ? c.stosyArkusz1 ?? c.stosyArkusz : s.arkuszy, r2_ = naStos ? c.stosyFormatka : formatek;
        const rb = kasz ? (naStos ? c.stosyArkusz2 || 0 : ark2) : 0;
        const rk = naStos ? c.stosyKanapka || 0 : s.kanapki?.zArkuszy || 0;
        const bl = (c.bloki || []).map((p) => ({ linii: p.linii, r: naStos ? p.stosy : p.sztuk }));
        const liniiBl = bl.reduce((a, p) => a + p.linii * p.r, 0);
        const linii = c.arkusz * r1 + (c.arkusz2 || 0) * rb + (c.kanapka || 0) * rk + c.formatka * r2_ + liniiBl;
        const jedn = naStos ? "stos." : "szt.";
        add("ciecie", "Cięcie", Math.max(K.minimalka, linii * K.stawkaLinia),
          `${c.arkusz} linii × ${r1} ${jedn}${rb ? ` + papier 2: ${c.arkusz2 || 0} linii × ${rb} ${jedn}` : ""}${c.kanapka ? ` + ${c.kanapka} linii × ${rk} ${jedn} (kanapki)` : ""} + ${c.formatka} linii × ${r2_} ${jedn}${bl.map((p) => ` + ${p.linii} linii × ${p.r} ${jedn} (bloki)`).join("")} = ${linii} × ${K.stawkaLinia} zł, min. ${K.minimalka} zł`);
        break;
      }
      case "foliowanie": {
        const fW = t.wariant ? kFormatek * (kasz ? 2 : 1) : formatekWszystkie;
        if (kasz) add("foliowanie", `Foliowanie${dopisek}`, W.foliowanieUst + fW * W.foliowanieArk * (t.strony === 2 ? 2 : 1), `${fW} formatek`);
        else { const dwu = t.strony === 2; add("foliowanie", `Foliowanie ${dwu ? "dwustronne" : "jednostronne"}${dopisek}`, W.foliowanieUst + fW * W.foliowanieArk * (dwu ? 2 : 1), `${fW} formatek`); }
        break;
      }
      // Kaszerowanie (Kalkulator!C61): stała cena za kanapkę, niezależnie od formatu (potwierdzone przez Radka 2.12.2026).
      // Kanapka = arkusz kaszerowany: bez cyfry arkusz B3 z arkusza bazowego (s.kanapki), z cyfrą — formatka drukowa.
      case "kaszerowanie": {
        if (!kasz || t.wariant) break;
        const k = s.kanapki ? s.kanapki.zArkuszy : formatek;
        add("kaszerowanie", "Kaszerowanie", k <= 20 ? W.kaszerowanieDo20 : (k - 20) * W.kaszerowanieKanapka + W.kaszerowanieDo20, `${k} kanapek${s.kanapki ? ` ${s.kanapki.w} × ${s.kanapki.h} mm` : ""}`);
        break;
      }
      case "laser": add("laser", `Cięcie laserem${dopisek}`, W.laserUst + kWydr * (t.szt ?? W.laserSzt)); break;
      case "ploter": { const fW = t.wariant ? kFormatek * (kasz ? 2 : 1) : formatekWszystkie; add("ploter", `Nacinanie ploterem${dopisek}`, W.ploterArk * fW, `${fW} formatek`); break; }
      case "oczkowanie": add("oczkowanie", `Oczkowanie${dopisek}`, W.oczkowanieUst + kWydr * W.oczkowanieSzt); break;
      case "blona": add("blona", `Podklejanie błony${dopisek}`, (t.wariant ? kFormatek * (kasz ? 2 : 1) : formatekWszystkie) * W.blonaArk); break;
      // Rożkowanie i szycie drutem liczą się od nakładu NA WZÓR (C9) — tak jak w arkuszu; potwierdzone przez Radka 2.12.2026.
      case "rozkowanie": add("rozkowanie", `Rożkowanie${dopisek}`, (t.wariant ? kWydr : naWzorZeZwyzka) * W.rozkowanieSzt); break;
      case "sztancowanie": {
        // Sztancowanie Ceny + Kalkulator!C74. DO DECYZJI: powyżej 1000 uderzeń cała nadwyżka ponad 400 idzie po 0,30 zł,
        // więc 1001 uderzeń wychodzi taniej niż 1000 (380,30 zł < 440 zł).
        const K = C.sztancowanie, n = blokUz ? naBlok : kFormatek;
        const kw = n <= K.prog1 ? K.minimalka : n <= K.prog2 ? K.minimalka + (n - K.prog1) * K.cena1 : K.minimalka + (n - K.prog1) * K.cena2;
        add("sztancowanie", `Sztancowanie${dopisek}`, kw, `${n} uderzeń${blokOpis}`);
        if (t.wykrojnik) add("wykrojnik", `Wykrojnik${dopisek}`, t.wykrojnik);
        break;
      }
      case "szycie": add("szycie", `Szycie drutem${dopisek}`, (t.wariant ? kWydr : naWzorZeZwyzka) * W.szycieSzt * W.szycieZszywek + W.szycieUst); break;
      case "nfc": add("nfc", `Tag NFC${dopisek}`, (t.wariant ? kWydr : naklad) * W.nfcSzt); break;
      case "wiercenie": { const o = t.otworow || 0; add("wiercenie", `Wiercenie${dopisek}`, o * (W.wiercenieUst + ((W.wiercenieWsp * grubosc) / 10) * kWydr), `${o} otw.`); break; }
      case "edycja": add("edycja", "Edycja graficzna", W.edycjaGraficzna); break;
    }
  }
  add("wycena", "Wycena", W.wycena);

  const netto = r2(L.reduce((a, l) => a + l.kwota, 0));
  return {
    pozycje: L,
    netto, brutto: r2(netto * (1 + C.vat)),
    sztNetto: r2(netto / naklad), sztBrutto: r2((netto / naklad) * (1 + C.vat)),
    papier: L.find((l) => l.id === "papier")?.kwota || 0,
    wysylka: z.wysylka ? W.wysylka : 0,
  };
}

// Scenariusze z wyceną, posortowane od najtańszego. Do każdego dopisujemy różnicę względem najtańszego
// i względem „jak dziś” (standardowa formatka SRA3+ / pierwsza z brzegu), żeby matryca decyzji miała punkt odniesienia.
export function porownaj(z, plan, C, wybrana = null) {
  const lista = plan.scenariusze.map((s) => ({ ...s, wycena: wycena(z, s, C) }));
  const rec = wybrana && !wybrana.pusty ? { ...wybrana, wycena: wycena(z, wybrana, C) } : null;
  // remis cenowy: mniej formatek, mniej arkuszy, więcej użytków z arkusza (zapas na makulaturę), na końcu znana formatka standardowa
  lista.sort((a, b) => a.wycena.netto - b.wycena.netto || a.formatek.zArkuszy - b.formatek.zArkuszy || a.arkuszy - b.arkuszy
    || b.uzytkiNaArkusz - a.uzytkiNaArkusz || (b.formatka.standard ? 1 : 0) - (a.formatka.standard ? 1 : 0));
  const best = lista[0];
  const ref = lista.find((s) => s.formatka.standard) || null;
  if (rec) lista.push(rec); // wybrana formatka nie bierze udziału w wyborze „najtańszego” — porównujemy ją z sugestiami
  for (const s of lista) {
    s.roznica = best ? r2(s.wycena.netto - best.wycena.netto) : 0;
    s.wzgledemStandardu = ref ? { netto: r2(s.wycena.netto - ref.wycena.netto), arkuszy: s.arkuszy - ref.arkuszy, formatek: s.formatek.zArkuszy - ref.formatek.zArkuszy } : null;
  }
  return { lista, best, ref, wybrana: rec };
}

// Krótkie scenariusze do matrycy decyzji: najtańszy, najmniej papieru, najmniej formatek (przelotów / pracy ręcznej), standard.
export function wyroznione(cmp) {
  const { best, ref } = cmp;
  const lista = cmp.lista.filter((s) => !s.wybrana);
  if (!lista.length) return cmp.wybrana ? [{ s: cmp.wybrana, role: ["wybrana"] }] : [];
  const minBy = (f) => lista.reduce((a, b) => (f(b) < f(a) || (f(b) === f(a) && b.wycena.netto < a.wycena.netto) ? b : a));
  const out = [];
  const push = (s, rola) => { if (!s) return; const e = out.find((o) => o.s === s); if (e) e.role.push(rola); else out.push({ s, role: [rola] }); };
  push(cmp.wybrana, "wybrana");
  push(best, "najtańsza sugestia");
  push(minBy((s) => s.arkuszy), "najmniej papieru");
  push(minBy((s) => s.formatek.zArkuszy), "najmniej formatek");
  push(ref, "standard SRA3+");
  return out;
}
