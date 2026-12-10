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
export const KONTA = [
  { login: "admin", hash: "b3e0f70075f54e33692ad72fbe5d2f2f65dc5f0b8e526664350bf0c7f97dab0f", imie: "Admin", ini: "", rola: "admin" },
  { login: "marcin", hash: "e8f76f93e0e667a7f901d1cdcfbf5662260aa86b6ae1c8c1a2c71ed5e670a7ba", imie: "Marcin", ini: "", rola: "menadzer" },
  { login: "mateusz", hash: "e17c57278ec2e444e5f64398ea63bd198adb72aa048f211a75f9003580e19243", imie: "Mateusz", ini: "MP", rola: "obsluga" },
  { login: "asia", hash: "1706ceff0818619349ee1642e7d3489ec3e3c6a4ee54c58fe5db40f2d7554bb5", imie: "Asia", ini: "AKK", rola: "obsluga" },
  { login: "produkcja", hash: "02a20eebd15ad747aa6d8f9786d3cf1acb7c76be8eea363b30d08b4d4a03043a", imie: "Produkcja", ini: "", rola: "produkcja" },
];

// ROLE I UPRAWNIENIA (ustalone przez Radka 10.12.2026)
//   admin     — pełny dostęp, w tym konfiguracja (maszyny, opiekunowie, konta)
//   menadzer  — ceny, papiery (kartoteka), magazyn, podgląd pracy i statusy
//   obsluga   — wyceny, zlecenia, statusy, podgląd produkcji
//   produkcja — tylko zlecenia: etapy „Gotowe”, bez cen
// Ilość papieru (dostawa, pocięto, zostało, korekta) zmienia KAŻDA rola.
export const ROLE = {
  admin: { nazwa: "Admin", prawa: ["wycena", "ceny", "zlecenia", "statusy", "etapy", "papierIlosc", "magazyn", "kartoteka", "cenniki", "maszyny", "opiekunowie"] },
  menadzer: { nazwa: "Menadżer", prawa: ["wycena", "ceny", "zlecenia", "statusy", "etapy", "papierIlosc", "magazyn", "kartoteka", "cenniki"] },
  obsluga: { nazwa: "Obsługa klienta", prawa: ["wycena", "ceny", "zlecenia", "statusy", "papierIlosc", "magazyn"] },
  produkcja: { nazwa: "Produkcja", prawa: ["zlecenia", "etapy", "papierIlosc"] },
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
