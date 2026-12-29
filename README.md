# Cyberiada v2

Nakładka na Claude Code: stały duet Opus + Sonnet, oszczędzanie tokenów i (wkrótce) personalizacja. Projekt w budowie.

## Co już jest
- **Duet:** Opus planuje i sprawdza, a większość kodu pisze stały Sonnet w osobnej karcie terminala. Karta otwiera się przy pierwszym zadaniu i po zamknięciu wraca z pamięcią rozmowy.
- **Agent `drobiazg`:** Haiku do prostych, jednorazowych zadań.
- **Pasek:** model, kontekst, limit 5 h i tygodniowy.
- **Autocompact:** 200 tys. tokenów dla sesji, 100 tys. dla Haiku.
- **Przełącznik:** powrót do poprzedniej konfiguracji jedną komendą.

## Wymagania
Windows 10/11, Windows Terminal, Node 20.11+, Claude Code 2.1.296+.

## Instalacja
```
git clone https://github.com/Tom-Wasko/cyberiada-v2.git
cd cyberiada-v2
claude plugin marketplace add .
claude plugin install cyberiada@cyberiada
node plugin/scripts/wersja.mjs v2
```
W trybie auto Claude Code może blokować Opusowi otwieranie karty Sonneta. Jeśli chcesz na to pozwolić: `node plugin/scripts/wersja.mjs zgoda-duet tak`. Dodaje to jedną regułę tylko dla tego polecenia, a `nie` ją usuwa.

Nie usuwaj potem tego folderu, bo pasek uruchamia się z niego.

Własne wpisy z `~/.claude`, które mają być odłożone na czas używania v2, podaj po `v2`, np. `rules/moje.md skills/moj`. Powrót: `node plugin/scripts/wersja.mjs v1`.

## Prywatność
Ustawienia, notatki i dane projektów są zapisywane tylko lokalnie, w `~/.cyberiada`.

## Testy
`node --test tests/`
