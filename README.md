# Cyberiada v2

Nakładka na Claude Code, która pomaga prowadzić projekty, pilnuje zużycia tokenów i uczy się Twojego stylu pracy.

## Co robi
- **Duet:** Opus planuje i odpowiada za wynik, a duże kawałki pracy może oddać stałemu Sonnetowi w osobnej karcie. Sonnet pamięta projekt także po zamknięciu karty.
- **Podgląd:** `/sonnet` pokazuje obok rozmowy, co robi Sonnet, które pliki zmienia i ile to kosztuje. Krótkie powiadomienie da znać, gdy skończy albo utknie.
- **Stan sesji:** `/stan` pokazuje czas, koszt, limity i zmienione pliki od włączenia Claude'a, razem z Sonnetem i agentami.
- **Powrót do rozmowy:** samo `claude` w folderze otwiera ostatnią rozmowę z tego folderu. Nową zaczyna `/clear`.
- **Oszczędzanie:** krótkie zasady dla Claude'a, streszczanie długich rozmów i podpowiedź, kiedy opłaca się `/clear`.
- **Personalizacja:** lokalny profil z Twoim stylem i sposobem pracy. Przed większymi zmianami Claude pyta o zgodę.
- **Pasek:** model, kontekst, limit 5 h i tygodniowy.

## Wymagania
Windows 10/11, Windows Terminal, git, Node 20.11+, Claude Code 2.1.296+.

## Instalacja
```
git clone https://github.com/Tom-Wasko/cyberiada-v2.git
cd cyberiada-v2
instaluj.bat
```
Instalator zada kilka pytań. Uruchom go ponownie, aby zmienić odpowiedzi. Nie usuwaj potem tego folderu, bo działa z niego pasek.

| Polecenie | Działanie |
|---|---|
| `node instaluj.mjs --aktualizuj` | pobiera nową wersję |
| `node instaluj.mjs --odinstaluj` | usuwa plugin i przywraca poprzednią konfigurację |
| `node plugin/scripts/wersja.mjs v1` / `v2` | przełącza między poprzednią konfiguracją a cyberiadą |
| `node plugin/scripts/profil.mjs pokaz` | pokazuje, co cyberiada o Tobie wie |
| `node plugin/scripts/zuzycie.mjs <id sesji>` | liczy tokeny i koszt sesji |

Plik `.cyberiada` w podfolderze robi z niego osobny projekt, z własnym Sonnetem i notatkami.

## Czy duet się opłaca?
Przy dużych zadaniach. Opis i odbiór kosztują prawie tyle samo niezależnie od wielkości, więc przy małych Opus pracuje sam. Szczegóły: [docs/badania.md](docs/badania.md).

## Prywatność
Profil, notatki i ustawienia są tylko na Twoim komputerze, w `~/.cyberiada`. Analiza stylu jest dobrowolna: wysyła do Anthropic Twoje dotychczasowe wiadomości po wycięciu haseł, kluczy, adresów e-mail i telefonów. Automatyczne wycinanie może coś przeoczyć.

## Testy
`node --test tests/` oraz `claude plugin test plugin`
