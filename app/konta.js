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
// ETAP TESTOWY (decyzja Radka 10.12.2026): hasła proste — hasło = login. Przed wspólną bazą zmienić na prawdziwe.
export const KONTA = [
  { login: "admin", hash: "8c7b9729836ed4df3c4247af68190b473ac07b6ac669fdd1de0ad884a039ecf5", imie: "Admin", ini: "", rola: "admin" },
  { login: "marcin", hash: "f8c20b60d1629dff4634b3e989c0aa046b3078abbc363f094f38b7e2cccb0b8c", imie: "Marcin", ini: "", rola: "menadzer" },
  { login: "mateusz", hash: "3634da560fdff103a7a6cc648c3b5c9803ba6ede0348a9f444598bf5a430dec1", imie: "Mateusz", ini: "MP", rola: "obsluga" },
  { login: "asia", hash: "ac48f5021ca27bbea43a343b693da430aa712fb40e4fcf28bd4f480309405253", imie: "Asia", ini: "AKK", rola: "obsluga" },
  { login: "produkcja", hash: "7ef2afd6f3452c1385d063c953742ce294de0998cd1bf4e048aa14a9a64bcc05", imie: "Produkcja", ini: "", rola: "produkcja" },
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
