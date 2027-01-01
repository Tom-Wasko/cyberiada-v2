# Cyberiada v2

Nakładka na Claude Code, która pomaga prowadzić projekty, pilnuje zużycia tokenów i uczy się Twojego stylu pracy.

## Co robi
- **Duet:** Opus planuje i odpowiada za wynik, a duże kawałki pracy może oddać stałemu Sonnetowi w osobnej karcie. Sonnet pamięta projekt także po zamknięciu karty. Gdy praca dzieli się na niezależne części, Opus może poprosić o dodatkowe Sonnety (do czterech naraz). Za każdym razem pyta Cię o zgodę.
- **Duże i małe prace:** przy dużej Claude sam przechodzi w tryb planowania, dopytuje w polach pytań i przedstawia plan do akceptacji. Małą robi od razu. Działa przy wyborze „Duże etapy” w instalatorze.
- **Podgląd:** `/panel` otwiera obok rozmowy panel z zakładkami: **Teraz** (co robią Opus, Sonnet i pozostali, ostatnie kroki, tokeny i czas), **Plan** (co trwa i co jest zaplanowane) i **Zapis** (co czeka na Twoją zgodę). Zakładki zmienia kliknięcie albo klawisze 1–3. Kontekst i limity są na dolnym pasku. Krótkie powiadomienie nad polem wpisywania da znać, gdy Sonnet skończy albo utknie oraz gdy limit 5 h lub tygodnia dojdzie do 80% i 95%. Kliknięcie powiadomienia otwiera właściwą zakładkę. Panel z boku wymaga trybu `/tui fullscreen`.
- **Projekty:** `/projekty` otwiera osobne okno ze wszystkimi projektami: kiedy ostatnio nad nimi pracowano, co trwa, co jest w planie i co czeka na Ciebie. Strzałki wybierają projekt, Enter otwiera go w nowej karcie, `a` przenosi do archiwum i z powrotem (foldery zostają bez zmian). Okno nie zużywa tokenów.
- **Powrót do rozmowy:** samo `claude` w folderze otwiera ostatnią rozmowę z tego folderu. Nową zaczyna `/clear`. Po co najmniej 3 dniach przerwy Claude zaczyna od trzech zdań: co było, co zostało i co dalej.
- **Oszczędzanie:** krótkie zasady dla Claude'a, streszczanie długich rozmów i podpowiedź, kiedy opłaca się `/clear`.
- **Praca bez Ciebie:** `/auto 11:00` włącza pracę do podanej godziny. Claude pyta o wszystko na początku, potem bierze kolejne zadania z listy, a nowe pytania odkłada. Przy 90% limitu 5 h (lub 95% tygodnia) zapisuje stan i sam wraca po odnowieniu. Przed Twoim powrotem pisze podsumowanie. Tryb wyłącza dowolna wiadomość albo `/auto stop`. Zgody na uprawnienia działają jak zwykle, więc pytanie o zgodę zatrzyma pracę.
- **Personalizacja:** lokalny profil z Twoim stylem i sposobem pracy oraz notatki projektu. Claude niczego nie zapamięta bez zgody: propozycja pokazuje się jako powiadomienie i czeka w `/panel`, zakładka Zapis, z przyciskami Zapisz, Edytuj i Odrzuć. Odrzuconych nie proponuje ponownie. Wyjątkiem jest lista zadań.
- **Pasek:** model, kontekst i limity jako kreski, a pod nimi czas do odnowienia, prognoza limitu 5 h, gałąź gita i praca Sonneta.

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
