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
// inicjały trafiają do numeru zlecenia (opiekun), później do dziennika zmian. Rola „admin” = ustawienia, cenniki, konta.
// Zmiana hasła: na tym etapie tylko w kodzie (nowy skrót); z serwerem (etap 1) — samodzielnie w aplikacji.
export const KONTA = [
  { login: "radek", hash: "5ed136ca5b3b91313bb66767fbc67abbda1553459885cfa1dc8b8d4cae5d2d6f", imie: "Radek", ini: "", rola: "admin" },
  { login: "mateusz", hash: "e17c57278ec2e444e5f64398ea63bd198adb72aa048f211a75f9003580e19243", imie: "Mateusz", ini: "MP", rola: "obsluga" },
  { login: "asia", hash: "1706ceff0818619349ee1642e7d3489ec3e3c6a4ee54c58fe5db40f2d7554bb5", imie: "Asia", ini: "AKK", rola: "obsluga" },
  { login: "test", hash: "67d70fce43eb21f42ccf13be6ac5a5a57ce0763e43f2692650aace8a0a0f87cd", imie: "Konto testowe", ini: "", rola: "admin" },
];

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
