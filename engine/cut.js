/* KALKULATOR POLIGRAFICZNY KHOREI — Copyright © 2026 Radosław Prośniak (KHOREI).
   Wszelkie prawa zastrzeżone. Licencja użytkowa: patrz LICENSE. */
import { mapaTech, bloki as blokiSciezki } from "./sciezka.js";

// SILNIK CIĘCIA I IMPOZYCJI
// Droga papieru: arkusz bazowy (B1) → formatka robocza (to, co wchodzi do maszyny) → użytek netto.
// Każdy prostokąt zna kierunek włókna. Włókno nie zmienia się przy cięciu — zmienia się tylko to,
// do którego boku formatki / użytku jest równoległe, zależnie od tego, jak go obrócimy na arkuszu.
//
// Układ współrzędnych: oś X = bok A arkusza (szerokość), oś Y = bok B. Włókno opisujemy osią: "x" albo "y".
// Cięcie gilotynowe: każde cięcie przechodzi przez cały kawałek — dlatego formatki układamy algorytmem
// „gilotynowym” (rekurencyjny podział prostokąta), a nie dowolnym pakowaniem.

const EPS = 1e-6;
const flip = (g) => (g === "x" ? "y" : "x");

// Ile elementów o rozmiarze `size` zmieści się w `avail`, z odstępem `gap` tylko MIĘDZY nimi.
export function ileWRzedzie(avail, size, gap = 0) {
  if (size <= 0 || avail + EPS < size) return 0;
  return Math.floor((avail + gap + EPS) / (size + gap));
}

// Wymiar formatki dla siatki nx × ny użytków: użytki + wycinka między nimi + margines maszyny po obu stronach.
// (Ta sama formuła co w arkuszu „Papier”: n·użytek + (n−1)·3 + 14.)
export function wymiarFormatki(nx, ny, uw, uh, gap, margin) {
  return { w: nx * uw + (nx - 1) * gap + 2 * margin, h: ny * uh + (ny - 1) * gap + 2 * margin };
}

// Oś długiego boku prostokąta (null = kwadrat — włókno bez znaczenia).
const osDlugiego = (w, h) => (Math.abs(w - h) < EPS ? null : w > h ? "x" : "y");

// Czy użytek spełnia wymóg włókna produktu. wymog: "dowolne" | "dlugi" | "krotki" (względem użytku).
export function wloknoOK(uw, uh, grain, wymog) {
  if (!wymog || wymog === "dowolne") return true;
  const lng = osDlugiego(uw, uh);
  if (!lng) return true;
  return wymog === "dlugi" ? grain === lng : grain !== lng;
}

// Włókno użytku, gdy na formatce leżą bloki: jednostka obrócona (urot) i użytek obrócony w bloku (uzRot) się składają.
export function uzytekWlokno(z, B, urot, g) {
  const r = !!urot !== !!B?.top?.uzRot;
  return wloknoOK(r ? z.uzytek.h : z.uzytek.w, r ? z.uzytek.w : z.uzytek.h, g, z.uzytek.wlokno);
}

// Czy formatka (fw × fh, włókno `grain` w jej układzie) wejdzie do maszyny cyfrowej — i jak.
// Zwraca { ok, krawedz, dlugosc, bypass, powod }.
export function cyfraPrzyjmie(fw, fh, grain, gram, m, pozwolBypass = false) {
  const ciezki = gram >= m.progWloknaGram;
  const maxL = pozwolBypass ? m.dlugoscMaxBypass : m.dlugoscMax;
  // Dwie możliwe orientacje podawania: krawędzią fw albo krawędzią fh.
  const opcje = [
    { krawedz: fw, dlugosc: fh, wloknoWzdluzKrawedzi: grain === "x" },
    { krawedz: fh, dlugosc: fw, wloknoWzdluzKrawedzi: grain === "y" },
  ];
  let powod = "za duża na tor papieru";
  for (const o of opcje) {
    if (o.krawedz > m.krawedzMax + EPS) continue;
    if (o.dlugosc > maxL + EPS) { powod = "za długa"; continue; }
    if (o.krawedz + EPS < m.minKrawedz || o.dlugosc + EPS < m.minDlugosc) { powod = "za mała"; continue; }
    if (ciezki && !o.wloknoWzdluzKrawedzi) { powod = `przy ${gram} g włókno musi biec wzdłuż krawędzi wiodącej`; continue; }
    return { ok: true, krawedz: o.krawedz, dlugosc: o.dlugosc, bypass: o.dlugosc > m.dlugoscMax + EPS, powod: "" };
  }
  return { ok: false, powod };
}

// Mieści się w stacji o maks. formacie A × B (bez względu na włókno, w dowolnej orientacji).
// Arkusz kupowany: { a, b, wlokno } → wymiary i oś włókna (x = wzdłuż szerokości a)
export const arkuszZ = (A) => ({ w: A.a, h: A.b, grain: A.wlokno === "dlugie" ? (A.b >= A.a ? "y" : "x") : (A.b >= A.a ? "x" : "y") });

// ===== Kaszerowanie dwóch różnych papierów (ustalone z Radkiem 10.12.2026) =====
// Strona A = papier 1 (wierzch, z niego liczymy układ), strona B = papier 2 (spód). Uszlachetnienia — po kaszerowaniu, na kanapce.
// Papier 2 może mieć własny format zakupu, włókno, gramaturę, grubość i zwyżkę. Kawałek do sklejenia (kanapka B3 albo — z cyfrą —
// formatka) musi wyjść z arkusza papieru 2 w tym samym wymiarze i z włóknem w tym samym kierunku co na papierze 1: dwie warstwy
// sklejone w poprzek włókien pracują jak bimetal i kanapka się wygina. Gdy zgodne włókno jest niemożliwe — liczymy mimo to
// i ostrzegamy (decyzja Radka: ostrzeżenie, nie blokada).
export function papierDrugi(z, M, arkusz1, kawalek, potrzeba, arkuszyNetto1) {
  const P2 = z.papier2 || {};
  const zwyzka = Number.isFinite(P2.zwyzka) ? P2.zwyzka : z.zwyzkaArkuszy || 0;
  const g1 = (z.papier.mikrony || 300) / 1000, g2 = (P2.mikrony || z.papier.mikrony || 300) / 1000;
  const wys = M.gilotyna.wysokoscStosu || 80;
  if (!P2.arkusz || P2.arkusz.jakPapier1 !== false) {
    const arkuszy = arkuszyNetto1 + zwyzka;
    return { jakPapier1: true, arkusz: { w: arkusz1.w, h: arkusz1.h, grain: arkusz1.grain }, naArkusz: null, potrzeba, arkuszy, zwyzka,
      ciec: null, stosy: Math.max(1, Math.ceil((arkuszy * g2) / wys)), grubosc: g2, wloknoZgodne: true, ostrzezenie: null };
  }
  const A2 = arkuszZ(P2.arkusz);
  const ob = M.gilotyna.obciecieArkusza;
  const W = A2.w - 2 * ob, H = A2.h - 2 * ob;
  // kawalek.grain = oś włókna kawałka na papierze 1 (x = wzdłuż jego szerokości)
  const prosto = { w: kawalek.w, h: kawalek.h, rot: false }, obrot = { w: kawalek.h, h: kawalek.w, rot: true };
  const zgodne = [kawalek.grain === A2.grain && prosto, flip(kawalek.grain) === A2.grain && obrot].filter(Boolean);
  let g = gilotyna(W, H, zgodne), wloknoZgodne = true;
  if (!g.count) { g = gilotyna(W, H, [prosto, obrot]); wloknoZgodne = false; }
  if (!g.count) return { jakPapier1: false, arkusz: A2, naArkusz: 0, potrzeba, arkuszy: 0, zwyzka, ciec: 0, stosy: 0, grubosc: g2, wloknoZgodne,
    ostrzezenie: `Papier 2: ${kawalek.opis} ${kawalek.w} × ${kawalek.h} mm nie mieści się na arkuszu ${A2.w} × ${A2.h} mm.` };
  const arkuszy = Math.ceil(potrzeba / g.count) + zwyzka;
  return { jakPapier1: false, arkusz: A2, naArkusz: g.count, potrzeba, arkuszy, zwyzka, uklad: g.placements,
    ciec: g.ciec + 4, stosy: Math.max(1, Math.ceil((arkuszy * g2) / wys)), grubosc: g2, wloknoZgodne,
    ostrzezenie: wloknoZgodne ? null : `Papier 2: włókno w poprzek względem papieru 1 — z arkusza ${A2.w} × ${A2.h} mm nie da się wyciąć ${kawalek.opis} ${kawalek.w} × ${kawalek.h} mm ze zgodnym włóknem. Kanapka może się wyginać.` };
}

export const miesciSie = (w, h, s) => !s || !s.maxA || ((w <= s.maxA + EPS && h <= s.maxB + EPS) || (h <= s.maxA + EPS && w <= s.maxB + EPS));

// ===== Kaszerowanie: arkusz kaszerowany („kanapka”) =====
// Bez druku cyfrowego nie kaszerujemy pojedynczych formatek (jedynek do letterpressu / tłoczenia). Tak pracuje drukarnia:
// arkusz bazowy dzielimy na największe arkusze, jakie zmieszczą się na stanowisku kaszerowania (B3), kaszerujemy je
// (papier 1 + papier 2) i dopiero kanapkę tniemy na formatki. Podział: równe części pola użytecznego arkusza,
// najmniej części (= największa kanapka); przy kilku podziałach o tej samej liczbie części — ten, który da najwięcej formatek.
export function podzialyKanapki(W, H, st) {
  const opcje = [];
  for (let n = 1; n <= 12; n++) for (let m = 1; m <= 12; m++) {
    const w = Math.floor((W / n) * 10 + EPS) / 10, h = Math.floor((H / m) * 10 + EPS) / 10;
    if (miesciSie(w, h, st)) opcje.push({ n, m, w, h });
  }
  if (!opcje.length) return [];
  const min = Math.min(...opcje.map((o) => o.n * o.m));
  return opcje.filter((o) => o.n * o.m === min);
}

// Formatki na arkuszu bazowym przez kanapki: gilotyna na jednej kanapce, powielona n × m razy.
// Zwraca to samo co gilotyna() (count, placements, ciec = cięcia arkusz → kanapki) + opis kanapek.
export function naKanapkach(W, H, pieces, st) {
  let best = null;
  for (const o of podzialyKanapki(W, H, st)) {
    const g = gilotyna(o.w, o.h, pieces);
    if (!g.count) continue;
    if (!best || g.count * o.n * o.m > best.g.count * best.o.n * best.o.m) best = { o, g };
  }
  if (!best) return { count: 0, placements: [], ciec: 0 };
  const { o, g } = best;
  const placements = [], kan = [];
  for (let i = 0; i < o.n; i++) for (let j = 0; j < o.m; j++) {
    kan.push({ x: i * o.w, y: j * o.h, w: o.w, h: o.h });
    for (const p of g.placements) placements.push({ ...p, x: p.x + i * o.w, y: p.y + j * o.h });
  }
  return {
    count: g.count * o.n * o.m, placements,
    ciec: (o.n - 1) + (o.m - 1),
    kanapki: { n: o.n, m: o.m, w: o.w, h: o.h, naArkusz: o.n * o.m, formatekNaKanapce: g.count, ciec: g.ciec, uklad: kan },
  };
}

// ===== Cięcie gilotynowe =====
// Maksymalna liczba formatek (w jednej lub dwóch orientacjach) na prostokącie W × H.
// Programowanie dynamiczne po „pozycjach normalnych” (sumy wymiarów elementów) — tylko tam ma sens ciąć.
// pieces: [{ w, h, rot }] — dopuszczalne orientacje (już przefiltrowane przez reguły włókna).
export function gilotyna(W, H, pieces) {
  const P = pieces.filter((p) => p.w <= W + EPS && p.h <= H + EPS);
  if (!P.length) return { count: 0, placements: [], ciec: 0 };
  const S = 10; // obliczenia w dziesiątych częściach mm — liczby całkowite, bez błędów zaokrągleń
  const Wi = Math.floor(W * S + EPS), Hi = Math.floor(H * S + EPS);
  const Pi = P.map((p) => ({ ...p, wi: Math.round(p.w * S), hi: Math.round(p.h * S) }));

  const normal = (max, dims) => {
    const set = new Set([0]); let fr = [0];
    while (fr.length && set.size < 400) {
      const nf = [];
      for (const v of fr) for (const d of dims) { const n = v + d; if (n <= max && !set.has(n)) { set.add(n); nf.push(n); } }
      fr = nf;
    }
    if (set.size >= 400) { // za dużo kombinacji — zostają wielokrotności każdego wymiaru osobno
      set.clear(); set.add(0);
      for (const d of dims) for (let v = d; v <= max; v += d) set.add(v);
    }
    return [...set].sort((a, b) => a - b);
  };
  const NX = normal(Wi, [...new Set(Pi.map((p) => p.wi))]);
  const NY = normal(Hi, [...new Set(Pi.map((p) => p.hi))]);
  const floorN = (arr, v) => { let lo = 0, hi = arr.length - 1; while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (arr[mid] <= v) lo = mid; else hi = mid - 1; } return arr[lo]; };

  const memo = new Map();
  const best = (X, Y) => {
    const key = X * 100003 + Y;
    const c = memo.get(key); if (c) return c;
    let r = { n: 0 };
    for (const p of Pi) {
      const n = Math.floor(X / p.wi) * Math.floor(Y / p.hi);
      if (n > r.n) r = { n, kind: "grid", p };
    }
    for (const x of NX) {
      if (x <= 0) continue; if (x > X / 2) break;
      const a = best(x, Y), b = best(floorN(NX, X - x), Y);
      if (a.n + b.n > r.n) r = { n: a.n + b.n, kind: "v", x, X, Y };
    }
    for (const y of NY) {
      if (y <= 0) continue; if (y > Y / 2) break;
      const a = best(X, y), b = best(X, floorN(NY, Y - y));
      if (a.n + b.n > r.n) r = { n: a.n + b.n, kind: "h", y, X, Y };
    }
    memo.set(key, r);
    return r;
  };

  const placements = [];
  let ciec = 0;
  const build = (X, Y, ox, oy) => {
    const r = best(X, Y);
    if (!r.n) return;
    if (r.kind === "grid") {
      const nx = Math.floor(X / r.p.wi), ny = Math.floor(Y / r.p.hi);
      ciec += (nx - 1) + (ny - 1) + (nx * r.p.wi < X ? 1 : 0) + (ny * r.p.hi < Y ? 1 : 0);
      for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++)
        placements.push({ x: (ox + i * r.p.wi) / S, y: (oy + j * r.p.hi) / S, w: r.p.w, h: r.p.h, rot: r.p.rot });
    } else if (r.kind === "v") {
      ciec++; build(r.x, Y, ox, oy); build(floorN(NX, X - r.x), Y, ox + r.x, oy);
    } else {
      ciec++; build(X, r.y, ox, oy); build(X, floorN(NY, Y - r.y), ox, oy + r.y);
    }
  };
  const top = best(floorN(NX, Wi), floorN(NY, Hi));
  build(floorN(NX, Wi), floorN(NY, Hi), 0, 0);
  return { count: top.n, placements, ciec };
}

// ===== Planowanie: od zlecenia do listy scenariuszy =====
// z — zlecenie (patrz app/state.js → zlecenieDomyslne), M — maszyny (config.MASZYNY).
// Zwraca listę scenariuszy z pełną drogą cięcia i metrykami; posortowaną później przez wycenę.
export function planuj(z, M, gapDomyslny = 3) {
  // Rozcinka i margines ustawiane w zleceniu (domyślnie 3 i 7 mm); brak w zleceniu → wartości maszyn
  const gap = Number.isFinite(z.rozcinka) ? z.rozcinka : gapDomyslny;
  const arkusz = arkuszZ(z.arkusz);
  const ob = M.gilotyna.obciecieArkusza;
  const uzW = arkusz.w - 2 * ob, uzH = arkusz.h - 2 * ob; // pole użyteczne arkusza po obcięciu krawędzi
  const T = mapaTech(z);
  let ctx;
  const maCyfre = T.cyfra?.on;
  const gram = z.papier.gram;
  // Impozycja zagnieżdżona (17.12.2026): gdy technologie mają własne formatki (bloki), jednostką na formatce druku jest
  // najwyższy blok (np. 2 wizytówki do hot stampingu), z rozcinką tego bloku; użytków na formatce = jednostki × użytki w bloku.
  const B = blokiSciezki(z, gap);
  const u = B.top ? { w: B.top.w, h: B.top.h } : { w: z.uzytek.w, h: z.uzytek.h };
  const gapU = B.top ? B.top.gap : gap;
  const uzOK = (urot, g) => uzytekWlokno(z, B, urot, g);

  // Ograniczenia formatki wynikające ze ścieżki technologicznej
  const stacje = [];
  if (T.kaszerowanie?.on) stacje.push(M.kaszerowanie);
  if (T.sztancowanie?.on) stacje.push(M.sztancowanie);
  if (T.sito?.on && !maCyfre) stacje.push(M.sito);
  // Bez cyfry formatka służy situ / tłoczeniu — montaż od 1 do 4 użytków (arkusz: „jedynki, dwójki, trójki, czwórki”)
  const analog = !maCyfre && (T.sito?.on || T.tloczenie?.on || T.letterpress?.on);
  // Montaż 1–4 dotyczy technologii, które pracują na samej formatce; technologia z własną formatką ma montaż z bloku
  const bezBloku = (typ) => T[typ]?.on && !B.poziomy.some((p) => p.krok.typ === typ);
  const limity = [bezBloku("sito") && M.sito.montazMax, bezBloku("tloczenie") && M.tloczenie.montazMax, bezBloku("letterpress") && M.letterpress.montazMax].filter(Boolean);
  const maxUzytkow = analog && limity.length ? Math.min(...limity) : Infinity;
  const marginStacji = maCyfre ? M.cyfra.margines : analog ? M.sito.margines : 0;
  const margin = !maCyfre && !analog ? 0 : Number.isFinite(z.margines) ? z.margines : marginStacji;

  // Kandydaci na formatkę: siatki nx × ny użytków, w obu orientacjach użytku.
  const kandydaci = [];
  const orient = [{ uw: u.w, uh: u.h, urot: false }];
  if (Math.abs(u.w - u.h) > EPS) orient.push({ uw: u.h, uh: u.w, urot: true });
  const limit = maCyfre ? Math.max(M.cyfra.dlugoscMaxBypass, M.cyfra.krawedzMax) : Math.max(uzW, uzH);
  for (const o of orient) {
    const nxMax = ileWRzedzie(limit - 2 * margin, o.uw, gapU), nyMax = ileWRzedzie(limit - 2 * margin, o.uh, gapU);
    for (let nx = 1; nx <= nxMax; nx++) for (let ny = 1; ny <= nyMax; ny++) {
      if (nx * ny > maxUzytkow) continue;
      if (analog && limity.length && z.montaz && nx * ny !== z.montaz) continue; // montaż wybrany ręcznie (jedynki…czwórki)
      const f = wymiarFormatki(nx, ny, o.uw, o.uh, gapU, margin);
      kandydaci.push({ ...o, nx, ny, fw: f.w, fh: f.h, standard: false });
    }
  }
  // Formatka „bez formatki”: cięcie od razu na użytki netto (np. same uszlachetnienia po cięciu)
  if (!maCyfre && !analog) for (const o of orient) kandydaci.push({ ...o, nx: 1, ny: 1, fw: o.uw, fh: o.uh, standard: false, netto: true });
  // Standard SRA3+ 330 × 488 — tak liczy dziś arkusz, zawsze pokazujemy go dla porównania
  if (maCyfre) for (const o of orient) {
    const nx = ileWRzedzie(330 - 2 * margin, o.uw, gapU), ny = ileWRzedzie(488 - 2 * margin, o.uh, gapU);
    if (nx && ny) kandydaci.push({ ...o, nx, ny, fw: 330, fh: 488, standard: true });
  }

  const wyniki = [];
  // Kaszerowanie bez cyfry: formatki powstają z kaszerowanych arkuszy (kanapek), nie są kaszerowane pojedynczo
  const kanapki = !!T.kaszerowanie?.on && !maCyfre;
  ctx = { arkusz, uzW, uzH, stacje, maCyfre, gram, margin, gap: gapU, gapUzytkow: gap, kanapki, bloki: B };
  for (const k of kandydaci) {
    if (!stacje.every((s) => miesciSie(k.fw, k.fh, s))) continue;
    // Dwie orientacje formatki na arkuszu: rot=false (fw wzdłuż X arkusza), rot=true (obrócona o 90°).
    const dozw = [];
    let cyfraInfo = null;
    for (const rot of [false, true]) {
      // włókno w układzie formatki
      const g = rot ? flip(arkusz.grain) : arkusz.grain;
      if (!uzOK(k.urot, g)) continue;
      if (maCyfre) {
        const c = cyfraPrzyjmie(k.fw, k.fh, g, gram, M.cyfra, z.pozwolBypass);
        if (!c.ok) continue;
        cyfraInfo = cyfraInfo || c;
      }
      dozw.push({ w: rot ? k.fh : k.fw, h: rot ? k.fw : k.fh, rot });
    }
    if (!dozw.length) continue;
    const g = kanapki ? naKanapkach(uzW, uzH, dozw, M.kaszerowanie) : gilotyna(uzW, uzH, dozw);
    if (!g.count) continue;
    wyniki.push(metryki(z, M, arkusz, { ...k, gap: gapU, margin: k.netto ? 0 : margin }, g, cyfraInfo, B));
  }
  // Duplikaty (ta sama formatka z dwóch dróg) i scenariusze zdominowane wypadają
  const uniq = new Map();
  for (const w of wyniki) {
    // ta sama formatka obrócona o 90° to fizycznie ta sama formatka — klucz bez kolejności boków
    const a = Math.round(Math.min(w.formatka.w, w.formatka.h) * 10), b = Math.round(Math.max(w.formatka.w, w.formatka.h) * 10);
    const key = `${a}x${b}|${w.formatka.uzytkow}|${w.formatek.naArkusz}`;
    if (!uniq.has(key) || w.formatka.standard) uniq.set(key, w);
  }
  return { arkusz, scenariusze: [...uniq.values()], ctx };
}


// ===== Wzory =====
// Lista wzorów z nakładami. „Różne nakłady” (notatka Radka „Jeden wzór – różne nakłady”): z.wzoryRozne + z.wzoryLista.
// Inaczej nakład dzielony po równo na z.wzory wzorów (jak w arkuszu: C6 wzory, C9 nakład na wzór).
export function listaWzorow(z) {
  // id i „inny” (wariant z inną technologią niż wspólna — idzie na własne formatki, jego kroki liczone od jego ilości);
  // numer i id z pozycji na liście, zanim odpadną warianty bez ilości
  const L = (z.wzoryRozne && Array.isArray(z.wzoryLista) ? z.wzoryLista : [])
    .map((w, i) => ({ id: w.id || `w${i + 1}`, nazwa: (w.nazwa || "").trim() || `Wzór ${i + 1}`, naklad: Math.round(w.naklad), inny: !!w.inny }))
    .filter((w) => w.naklad > 0);
  if (L.length) return L;
  const n = Math.max(1, z.wzory || 1), q = Math.ceil(z.naklad / n);
  return Array.from({ length: n }, (_, i) => ({ nazwa: n > 1 ? `Wzór ${i + 1}` : "", naklad: q }));
}

// Ile formatek wydrukować, żeby każdy wzór miał swój nakład.
// Bez mieszania (sito, tłoczenie, letterpress): każdy wzór na własnych formatkach → Σ ⌈nakład / użytków na formatce⌉.
// Z mieszaniem (cyfra): JEDEN układ formatki powtarzany N razy (WARTOŚĆ ROBOCZA — tak najprościej w druku; różne
// układy na kolejnych arkuszach dałyby czasem mniej przelotów). Szukamy najmniejszego N, przy którym wzór i dostaje
// k = ⌈nakład / N⌉ miejsc, a Σ k mieści się na formatce. Gdy wzorów jest więcej niż miejsc — kilka układów: ⌈Σ / miejsc⌉.
export function rozkladWzorow(lista, upf, mieszaj) {
  const suma = lista.reduce((a, w) => a + w.naklad, 0);
  if (!lista.length) return { mieszane: mieszaj, formatek: 0, pozycje: [], suma: 0 };
  // Warianty „inne” (inna technologia) nie mieszają się z resztą — każdy na własnych formatkach
  if (mieszaj && lista.some((w) => w.inny) && lista.some((w) => !w.inny)) {
    const a = rozkladWzorow(lista.filter((w) => !w.inny), upf, true), b = rozkladWzorow(lista.filter((w) => w.inny), upf, false);
    const poz = lista.map((w) => [...a.pozycje, ...b.pozycje].find((p) => p === w || (p.id && p.id === w.id && p.nazwa === w.nazwa)));
    return { ...a, formatek: a.formatek + b.formatek, suma, pozycje: poz, osobne: b.formatek };
  }
  if (mieszaj && lista.every((w) => w.inny)) return rozkladWzorow(lista, upf, false);
  if (!mieszaj) {
    const poz = lista.map((w) => { const f = Math.ceil(w.naklad / upf); return { ...w, formatek: f, wydrukowane: f * upf, nadwyzka: f * upf - w.naklad }; });
    return { mieszane: false, formatek: poz.reduce((a, w) => a + w.formatek, 0), pozycje: poz, suma };
  }
  if (lista.length > upf) {
    const f = Math.ceil(suma / upf);
    return { mieszane: true, ukladow: Math.ceil(lista.length / upf), formatek: f, suma,
      pozycje: lista.map((w) => ({ ...w, miejsc: null, wydrukowane: w.naklad, nadwyzka: 0 })), wolne: f * upf - suma };
  }
  for (let n = Math.max(1, Math.ceil(suma / upf)); ; n++) {
    const k = lista.map((w) => Math.ceil(w.naklad / n));
    const zajete = k.reduce((a, b) => a + b, 0);
    if (zajete <= upf) {
      return { mieszane: true, ukladow: 1, formatek: n, suma, wolne: (upf - zajete) * n,
        pozycje: lista.map((w, i) => ({ ...w, miejsc: k[i], wydrukowane: k[i] * n, nadwyzka: k[i] * n - w.naklad })) };
    }
  }
}

function metryki(z, M, arkusz, k, g, cyfraInfo, B = blokiSciezki(z, Number.isFinite(z.rozcinka) ? z.rozcinka : 3)) {
  // Z blokami: jednostek na formatce k.nx × k.ny, każda z B.uzytkowNaJednostke użytków
  const naJedn = B?.uzytkowNaJednostke || 1;
  const upf = k.nx * k.ny * naJedn;
  const naArkusz = g.count;
  const uzytkiNaArkusz = upf * naArkusz;
  // Formatki: na cyfrze wzory można mieszać na jednej formatce; w sicie / tłoczeniu / letterpressie każdy wzór to osobne formatki.
  const mieszaj = !!mapaTech(z).cyfra?.on;
  const rw = rozkladWzorow(listaWzorow(z), upf, mieszaj);
  const formatekPotrzeba = rw.formatek;
  const arkuszyNetto = Math.ceil(formatekPotrzeba / naArkusz);
  const zwyzka = z.zwyzkaArkuszy || 0;
  const arkuszy = arkuszyNetto + zwyzka;
  const formatek = arkuszy * naArkusz;
  const poleArk = arkusz.w * arkusz.h;
  const poleUz = z.uzytek.w * z.uzytek.h;
  const wykorzystanie = (uzytkiNaArkusz * poleUz) / poleArk;
  // Cięcia: arkusz → formatki (+4 obcięcia krawędzi) i formatka → użytki (siatka + obcięcie marginesów),
  // na stosie — liczymy operacje na jeden stos, nie na arkusz.
  // Z kanapkami: arkusz → kanapki (+4), kanapka → formatki, formatka → użytki.
  const cieciaArkusz = g.ciec + 4;
  // (pasy przekładane na jeden stos — tak pracuje introligatornia). Rozcinka > 0 = 2 cięcia na przerwę, 0 = jedno wspólne;
  // margines > 0 = 4 cięcia obcinające brzegi formatki.
  const naPrzerwe = (k.gap ?? 3) > 0 ? 2 : 1;
  const cieciaFormatka = k.netto ? 0 : naPrzerwe * (k.nx - 1) + naPrzerwe * (k.ny - 1) + ((k.margin ?? 7) > 0 ? 4 : 0);
  // Stosy: ile razy trzeba powtórzyć każde cięcie, bo cały nakład nie mieści się pod nożem naraz.
  // Przy kaszerowaniu arkusz bazowy tniemy dla każdego papieru osobno (×2 stosy), a kanapkę / formatkę — w podwójnej grubości.
  // Papier 2 (kaszerowanie) liczony osobno: własny arkusz, włókno, grubość i zwyżka (papierDrugi).
  const grub = (z.papier.mikrony || 300) / 1000;
  const kasz = !!mapaTech(z).kaszerowanie?.on;
  const wys = M.gilotyna.wysokoscStosu || 80;
  const K = g.kanapki;
  const kanapki = K ? { ...K, zArkuszy: arkuszy * K.naArkusz } : null;
  let p2 = null;
  if (kasz) {
    // Kawałek do sklejenia: kanapka (bez cyfry) albo formatka drukowa (z cyfrą); oś włókna kawałka jak na papierze 1
    const rotF = g.placements.filter((p) => p.rot).length > g.placements.length / 2;
    const kaw = K ? { w: K.w, h: K.h, grain: arkusz.grain, opis: "kanapki" } : { w: k.fw, h: k.fh, grain: rotF ? flip(arkusz.grain) : arkusz.grain, opis: "formatki" };
    const potrzeba = K ? Math.ceil(formatekPotrzeba / K.formatekNaKanapce) : formatekPotrzeba;
    p2 = papierDrugi(z, M, arkusz, kaw, potrzeba, arkuszyNetto);
  }
  const grubKan = grub + (p2 ? p2.grubosc : 0);   // kanapka / formatka kaszerowana = suma grubości obu papierów
  const stosyArkusz1 = Math.max(1, Math.ceil((arkuszy * grub) / wys));
  const stosyArkusz = stosyArkusz1 + (p2 ? p2.stosy : 0);
  const stosyFormatka = Math.max(1, Math.ceil((formatek * grubKan) / wys));
  const stosyKanapka = K ? Math.max(1, Math.ceil((kanapki.zArkuszy * grubKan) / wys)) : 0;
  // Cięcie bloków (impozycja zagnieżdżona): formatka → bloki najwyższego poziomu (jak siatka użytków wyżej), dalej każdy
  // blok → jednostki niższego poziomu. Linie na sztukę = 2 na przerwę z rozcinką (1 bez), stosy z liczby sztuk ROBOCZO.
  const blokiCiecia = [];
  let sztuk = formatek * k.nx * k.ny;
  for (const p of B?.poziomy || []) {
    const nP = (p.gapWewn ?? 3) > 0 ? 2 : 1;
    const linii = nP * (p.nx - 1) + nP * (p.ny - 1);
    if (linii) blokiCiecia.push({ krok: p.krok.id, typ: p.krok.typ, linii, sztuk, stosy: Math.max(1, Math.ceil((sztuk * grubKan) / wys)), w: p.w, h: p.h, n: p.nx * p.ny });
    sztuk *= p.nx * p.ny;
  }
  return {
    id: `${k.fw}x${k.fh}-${k.nx}x${k.ny}${k.urot ? "r" : ""}${k.standard ? "-std" : ""}${K ? `-k${K.n}x${K.m}` : ""}`,
    formatka: { w: k.fw, h: k.fh, nx: k.nx, ny: k.ny, uw: k.uw, uh: k.uh, uzytkow: upf, jednostek: k.nx * k.ny, naJednostke: naJedn, urot: !!k.urot,
      standard: k.standard, netto: !!k.netto, gap: k.gap ?? 3, margin: k.margin ?? 0 },
    bloki: B?.poziomy?.length ? B.poziomy.map((p) => ({ krok: p.krok.id, typ: p.krok.typ, nx: p.nx, ny: p.ny, uw: p.uw, uh: p.uh, w: p.w, h: p.h, n: p.n, gap: p.gap, gapWewn: p.gapWewn, spad: p.spad, kolor: p.kolor })) : null,
    cyfra: cyfraInfo,
    uklad: g.placements,
    kanapki,
    papier2: p2,
    formatek: { naArkusz, potrzeba: formatekPotrzeba, zArkuszy: formatek },
    arkuszy, arkuszyNetto, zwyzka,
    uzytkiNaArkusz,
    wydrukowane: formatek * upf,
    wzory: rw,
    wykorzystanie,
    // arkusz2 = linie cięcia arkusza papieru 2 (ten sam układ co papier 1, gdy format jak papier 1)
    ciecia: { arkusz: cieciaArkusz, arkusz2: p2 ? p2.ciec ?? cieciaArkusz : 0, kanapka: K ? K.ciec : 0, formatka: cieciaFormatka,
      stosyArkusz, stosyArkusz1, stosyArkusz2: p2 ? p2.stosy : 0, stosyKanapka, stosyFormatka, bloki: blokiCiecia },
  };
}

// ===== Wybrana formatka =====
// Tak pracuje drukarnia: w wycenie wskazuje się formatkę druku (np. SRA3+ 330 × 488) i jej włókno — długie albo krótkie.
// Z tego wynika reszta: jak położyć formatki na arkuszu bazowym, żeby dostać to włókno, i ile użytków zmieści się
// na formatce przy wymogu włókna produktu. Reguły maszyn i stacji nie odrzucają wariantu — dają ostrzeżenia.
// f = { w, h, wlokno: "dlugie" | "krotkie", nx, ny (0 = najwięcej), urot: "auto" | true | false }
export function wariantFormatki(z, M, plan, f) {
  const { arkusz, uzW, uzH, stacje, maCyfre, gram, gap, kanapki, bloki: B } = plan.ctx;
  const jw = B?.top ? B.top.w : z.uzytek.w, jh = B?.top ? B.top.h : z.uzytek.h;   // jednostka na formatce: blok albo użytek
  // przy wskazanej formatce margines obowiązuje zawsze (także bez cyfry)
  const margin = Number.isFinite(z.margines) ? z.margines : plan.ctx.margin || M.cyfra.margines;
  const fw = f.w, fh = f.h, ostrz = [];
  // Arkusz bazowy = formatka (np. kupione SRA3): bez cięcia arkusza, włókno takie jak arkusza.
  const toSamo = (Math.abs(arkusz.w - fw) < 0.5 && Math.abs(arkusz.h - fh) < 0.5) || (Math.abs(arkusz.w - fh) < 0.5 && Math.abs(arkusz.h - fw) < 0.5);
  let g, placement;
  if (toSamo) {
    const rot = Math.abs(arkusz.w - fw) >= 0.5;
    g = rot ? flip(arkusz.grain) : arkusz.grain;
    placement = { count: 1, placements: [{ x: 0, y: 0, w: rot ? fh : fw, h: rot ? fw : fh, rot }], ciec: 0 };
  } else {
    // oś włókna w układzie formatki: długie = wzdłuż dłuższego boku
    const lng = osDlugiego(fw, fh) || "y";
    g = f.wlokno === "krotkie" ? flip(lng) : lng;
    // jedyna orientacja na arkuszu, która daje to włókno (kwadrat — obie)
    const rots = !osDlugiego(fw, fh) ? [false, true] : [arkusz.grain === g ? false : true];
    const pieces = rots.map((rot) => ({ w: rot ? fh : fw, h: rot ? fw : fh, rot }));
    placement = kanapki ? naKanapkach(uzW, uzH, pieces, M.kaszerowanie) : gilotyna(uzW, uzH, pieces);
    if (!placement.count && kanapki && !miesciSie(fw, fh, M.kaszerowanie)) return { pusty: true, ostrzezenia: [`Formatka ${fw} × ${fh} mm jest większa niż maks. format kaszerowania ${M.kaszerowanie.maxA} × ${M.kaszerowanie.maxB} mm.`] };
    if (!placement.count) return { pusty: true, ostrzezenia: [`Formatka ${fw} × ${fh} mm z włóknem ${f.wlokno === "krotkie" ? "krótkim" : "długim"} nie mieści się na ${kanapki ? `arkuszu do kaszerowania (maks. ${M.kaszerowanie.maxA} × ${M.kaszerowanie.maxB} mm)` : `arkuszu ${arkusz.w} × ${arkusz.h} (po obcięciu krawędzi)`}. Spróbuj drugiego kierunku włókna.`] };
  }
  // Użytki na formatce: orientacja zgodna z włóknem produktu, najwięcej sztuk; ręczna siatka nadpisuje
  const avW = fw - 2 * margin, avH = fh - 2 * margin;
  const opcje = [false, true].map((urot) => {
    const uw = urot ? jh : jw, uh = urot ? jw : jh;
    return { urot, uw, uh, nx: ileWRzedzie(avW, uw, gap), ny: ileWRzedzie(avH, uh, gap), wl: uzytekWlokno(z, B, urot, g) };
  });
  let o = f.urot === true || f.urot === false ? opcje.find((x) => x.urot === f.urot) : null;
  if (!o) {
    const zgodne = opcje.filter((x) => x.wl && x.nx * x.ny > 0);
    o = (zgodne.length ? zgodne : opcje).reduce((a, b) => (b.nx * b.ny > a.nx * a.ny ? b : a));
  }
  if (!o.wl) ostrz.push(`Włókno w użytku niezgodne z wymogiem produktu (${z.uzytek.wlokno === "dlugi" ? "wzdłuż dłuższego boku" : "wzdłuż krótszego boku"}) — przy tej formatce i tym włóknie nie da się tego spełnić.`);
  let nx = o.nx, ny = o.ny;
  if (f.nx > 0 || f.ny > 0) {
    const rx = f.nx > 0 ? Math.round(f.nx) : nx, ry = f.ny > 0 ? Math.round(f.ny) : ny;
    const need = wymiarFormatki(rx, ry, o.uw, o.uh, gap, margin);
    if (need.w > fw + EPS || need.h > fh + EPS) ostrz.push(`Siatka ${rx} × ${ry} nie mieści się w formatce — potrzeba ${need.w} × ${need.h} mm (z marginesem ${margin} mm i rozcinką ${gap} mm).`);
    nx = rx; ny = ry;
  }
  if (!nx || !ny) return { pusty: true, ostrzezenia: [...ostrz, B?.top ? `Blok ${Math.round(jw)} × ${Math.round(jh)} mm (własna formatka technologii) nie mieści się na formatce ${fw} × ${fh} mm z marginesem ${margin} mm.` : `Użytek ${z.uzytek.w} × ${z.uzytek.h} mm nie mieści się na formatce ${fw} × ${fh} mm z marginesem ${margin} mm.`] };
  if (maCyfre) {
    const c = cyfraPrzyjmie(fw, fh, g, gram, M.cyfra, z.pozwolBypass);
    if (!c.ok) ostrz.push(`${M.cyfra.nazwa}: ${c.powod}${c.powod.includes("włókno") ? " (zalecenie producentów maszyn — decyzja operatora)" : ""}.`);
  }
  for (const st of stacje) if (!miesciSie(fw, fh, st)) ostrz.push(`${st.nazwa}: formatka większa niż ${st.maxA} × ${st.maxB} mm.`);
  const cInfo = maCyfre ? (() => { const a = cyfraPrzyjmie(fw, fh, g, 0, M.cyfra, true); return a.ok ? a : null; })() : null;
  const k = { uw: o.uw, uh: o.uh, urot: o.urot, nx, ny, fw, fh, standard: false, wybrana: true, gap, margin };
  const m = metryki(z, M, arkusz, k, placement, cInfo, B);
  if (toSamo) { m.ciecia.arkusz = 0; if (m.papier2?.jakPapier1) m.ciecia.arkusz2 = 0; }
  if (m.papier2?.ostrzezenie) ostrz.push(m.papier2.ostrzezenie);
  m.id = "wybrana"; m.wybrana = true; m.ostrzezenia = ostrz;
  m.formatka.wlokno = osDlugiego(fw, fh) && g !== osDlugiego(fw, fh) ? "krotkie" : "dlugie";
  return m;
}

// Kierunek włókna formatki z sugestii (dla przycisku „przyjmij”): wg większości formatek na arkuszu
export function wloknoFormatki(plan, s) {
  const rot = s.uklad.filter((p) => p.rot).length > s.uklad.length / 2;
  const g = rot ? flip(plan.arkusz.grain) : plan.arkusz.grain;
  const lng = osDlugiego(s.formatka.w, s.formatka.h);
  return !lng || g === lng ? "dlugie" : "krotkie";
}
