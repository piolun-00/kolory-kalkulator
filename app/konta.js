/* KALKULATOR POLIGRAFICZNY KHOREI — Copyright © 2026 Radosław Prośniak (KHOREI).
   Wszelkie prawa zastrzeżone. Licencja użytkowa: patrz LICENSE.
   Zastrzeżenie TDM (art. 4 dyrektywy 2019/790): eksploracja tekstów i danych zabroniona bez zgody autora. */

// KONTA — ETAP TESTOWY
// Dopóki aplikacja nie ma serwera (etap 1: home.pl), logowanie działa tylko w przeglądarce. To bramka do testów
// (kto pracuje, jaka rola), a NIE zabezpieczenie: kod jest publiczny, a dane leżą w localStorage przeglądarki.
// W etapie 1 ten moduł zastąpi logowanie kontem Google z domeny Kolorów, sprawdzane po stronie serwera —
// reszta aplikacji korzysta tylko z sesja() / zaloguj() / wyloguj(), więc wymiana nie dotknie interfejsu.
//
// Hasło nie jest zapisane w kodzie wprost — tylko jego skrót SHA-256 („kolory-kalkulator:login:hasło”).

// Konta imienne (nie mailowe): Kolory mają wspólną skrzynkę info@kolory.co, a w aplikacji liczy się, KTO pracuje —
// inicjały trafiają do numeru zlecenia (opiekun), login do historii zleceń i ruchów magazynu.
// Zmiana hasła: na tym etapie tylko w kodzie (nowy skrót); z serwerem (etap 1) — samodzielnie w aplikacji.
// ETAP TESTOWY (decyzja Radka 10.12.2026): hasła proste — „login-1” (np. mateusz-1); admin — „admin1” (Radek, 17.12.2026).
// Przed wspólną bazą zmienić na prawdziwe.
export const KONTA = [
  { login: "admin", hash: "e2fdcd4663d9b32b7595e9ad7f0d9497c1e4407accf5b9e8e73856fb0ee7236f", imie: "Admin", ini: "", rola: "admin" },
  { login: "marcin", hash: "5e6636efa61fa1b6491807c0dfcad5bb2634d2a7ddd0960e9f1ee4387418db73", imie: "Marcin", ini: "", rola: "menadzer" },
  { login: "mateusz", hash: "5278f32d06d5515f7bd59a8239ed04865549c3fb0856e2cf9b8ce3c9e7fd6602", imie: "Mateusz", ini: "MP", rola: "obsluga" },
  { login: "asia", hash: "3ddcce8b52b9b5da58a438ed62cdfee16e02769a0dc71e1b825de50db8c54f30", imie: "Asia", ini: "AKK", rola: "obsluga" },
  { login: "produkcja", hash: "fb6d84b67c6b67101a829c931f9bd11ee427624cb51263636432e6c7563d49a8", imie: "Produkcja", ini: "", rola: "produkcja" },
];

// ROLE I UPRAWNIENIA (ustalone przez Radka 10.12.2026)
//   admin     — pełny dostęp, w tym konfiguracja (maszyny, opiekunowie, konta)
//   menadzer  — ceny, papiery (kartoteka), magazyn, podgląd pracy i statusy
//   obsluga   — wyceny, zlecenia, statusy, etapy produkcji (odhacza też etapy — Radek 10.12.2026)
//   produkcja — tylko zlecenia: etapy „Gotowe”, bez cen
// Ilość papieru (dostawa, pocięto, zostało, korekta) zmienia KAŻDA rola. Kalendarz terminów widzą wszyscy;
// termin zmieniają role ze „statusy”, próg „pilne” — admin i menadżer („terminyUstawienia”).
// Raporty (przychód opiekunów, czasy etapów) — obsługa klienta i wyżej (bez produkcji: to kwoty).
// Nieobecności: każdy dodaje swoje; admin i menadżer — także za innych.
// Wydarzenia firmowe w kalendarzu (dzień wolny, spotkanie, dostawa, inne) — obsługa klienta i wyżej.
export const ROLE = {
  admin: { nazwa: "Admin", prawa: ["wycena", "ceny", "raporty", "zlecenia", "kalendarz", "wydarzenia", "statusy", "etapy", "papierIlosc", "magazyn", "kartoteka", "cenniki", "maszyny", "opiekunowie", "terminyUstawienia"] },
  menadzer: { nazwa: "Menadżer", prawa: ["wycena", "ceny", "raporty", "zlecenia", "kalendarz", "wydarzenia", "statusy", "etapy", "papierIlosc", "magazyn", "kartoteka", "cenniki", "terminyUstawienia"] },
  obsluga: { nazwa: "Obsługa klienta", prawa: ["wycena", "ceny", "raporty", "zlecenia", "kalendarz", "wydarzenia", "statusy", "etapy", "papierIlosc", "magazyn"] },
  produkcja: { nazwa: "Produkcja", prawa: ["zlecenia", "kalendarz", "etapy", "papierIlosc"] },
};
export const moze = (konto, prawo) => !!konto && (ROLE[konto.rola]?.prawa || []).includes(prawo);

const KLUCZ = "kk.sesja";

async function skrot(t) {
  const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(t));
  return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
}

export function sesja() {
  try { const s = JSON.parse(localStorage.getItem(KLUCZ)); return s && KONTA.some((k) => k.login === s.login) ? s : null; } catch { return null; }
}

export async function zaloguj(login, haslo) {
  const l = String(login || "").trim().toLowerCase();
  const k = KONTA.find((x) => x.login === l);
  if (!k || (await skrot(`kolory-kalkulator:${l}:${haslo}`)) !== k.hash) return { blad: "Nieprawidłowy login lub hasło." };
  const s = { login: k.login, imie: k.imie, ini: k.ini, rola: k.rola, od: new Date().toISOString() };
  try { localStorage.setItem(KLUCZ, JSON.stringify(s)); } catch {}
  return { sesja: s };
}

export function wyloguj() {
  try { localStorage.removeItem(KLUCZ); } catch {}
}
