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

export const KONTA = [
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
