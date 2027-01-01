# Architektura cyberiady v2

Nakładka na Claude Code: duet Opus + Sonnet, oszczędzanie tokenów, profil użytkownika. Repozytorium jest zarazem źródłem pluginów (`.claude-plugin/marketplace.json`), a sam plugin leży w `plugin/` (opis w `plugin/.claude-plugin/plugin.json`).

## Hooks

| Plik | Co robi |
|---|---|
| `plugin/hooks/hooks.json` | ładuje moduł `register.js`; na `SessionStart` i `PostModelSwitch` uruchamia `session-start.mjs` |
| `plugin/hooks/register.js` | panel `/panel` z zakładkami Teraz (Opus, Sonnet, pozostali, tokeny), Plan i Zapis, `/projekty`, tryb `/auto`, klikalne powiadomienia nad polem wpisywania o Sonnecie, limitach (80% i 95%) i wpisach do zapisania (dymek Claude Code nie obsługuje kliknięć), podpowiedź po wygaśnięciu cache, powrót do ostatniej rozmowy |

## Skrypty (`plugin/scripts/`)

| Skrypt | Rola | Kto go używa |
|---|---|---|
| `session-start.mjs` | składa kontekst sesji (zasady, preferencje, profil, rola, notatki, propozycje), zapisuje ID Sonneta, tworzy skróty w `bin/` | hooki |
| `duet.mjs` | `ensure`: znajduje, wznawia albo otwiera Sonneta w karcie Windows Terminal; `status`: sprawdza; `ensure 2`–`4`: dodatkowy Sonnet | Opus |
| `profil.mjs` | wpisy profilu, licznik nawyków, propozycje, analiza historii przez Haiku | Opus (przez `bin/`), `session-start.mjs`, instalator |
| `preferencje.mjs` | zamienia odpowiedzi z instalatora na zasady tekstowe | `session-start.mjs` |
| `rozmowa.mjs` | pamięta ostatnią rozmowę w folderze (`zapisz`, `zapomnij`, `znajdz`); `zapisz` po 3 dniach przerwy wypisuje prośbę o podsumowanie | `register.js` |
| `rejestr.mjs` | spis projektów: folder, archiwum, ostatnia praca, zadania | `rozmowa.mjs`, `okno-projektow.mjs` |
| `okno-projektow.mjs` | okno „Projekty” ze wszystkimi projektami; `otworz`, `dodaj <folder>`, `archiwizuj <folder>` | `register.js`, użytkownik |
| `projekt.mjs` | wypisuje katalog danych projektu | `register.js` |
| `podglad.mjs` | przyrostowo czyta zapis sesji i składa stan do paneli | `register.js`, `statusline.mjs` |
| `nieobecnosc.mjs` | godziny i teksty trybu `/auto`, bez importów Node | `register.js` |
| `licz.mjs` | cennik i liczenie zużycia, bez importów Node | `zuzycie.mjs`, `podglad.mjs` |
| `zuzycie.mjs` | wiersz poleceń: tokeny i koszt sesji razem z podagentami | użytkownik |
| `statusline.mjs` | pasek pod rozmową: kreski, limity z prognozą, pionowa linia, git, Sonnet | Claude Code (`statusLine` w `settings.json`) |
| `wersja.mjs` | przełącznik v1/v2 i zgoda na duet | instalator, użytkownik |
| `wspolne.mjs` | ścieżki, JSON, ustawienia, rozpoznanie projektu | pozostałe skrypty, instalator |

## Role i agenci

| Plik | Treść | Kiedy trafia do sesji |
|---|---|---|
| `plugin/roles/wspolne.md` | zasady oszczędzania i zadawania pytań | przy starcie, bez zmiany modelu w trakcie |
| `plugin/roles/profil.md` | jak uczyć się użytkownika | główna sesja, gdy pamięć nie jest wyłączona |
| `plugin/roles/opus.md` | planowanie i zlecanie zadań | sesja na Opusie, gdy duet jest włączony |
| `plugin/roles/sonnet.md` | wykonawca zadań | sesja z `CYBERIADA_ROLA=sonnet` |
| `plugin/agents/drobiazg.md` | agent na Haiku do prostych zadań, działa w tle | narzędzie Agent |

## Przepływ danych

| Od | Do | Co i którędy |
|---|---|---|
| `ustawienia.json`, `profil.md`, `notatki.md` | sesja | `session-start.mjs` dodaje je do kontekstu |
| Sonnet | `duet.json` | przy starcie zapisuje `sessionId` i ścieżkę zapisu sesji |
| Opus | Sonnet | `duet.mjs ensure` zwraca nazwę, zadanie idzie przez `SendMessage`, a odpowiedź tą samą drogą |
| Opus, `ensure 2`–`4` | użytkownik | hook `tool.call` w `register.js` pyta o zgodę przy każdym otwarciu; bez zgody i w trybie `/auto` odrzuca polecenie |
| `duet.json`, `duet-2.json`… i zapisy Sonnetów | `/panel`, zakładka Teraz | `register.js` co 3 s doczytuje nowe wiersze przez `podglad.mjs` |
| zapisy rozmów, agentów i Sonneta | `/panel`, zakładka Teraz | to samo, sumowane od włączenia Claude'a |
| `zadania.md` projektu | `/panel`, zakładka Plan; otwarte zadania na starcie sesji | listę prowadzi Claude według `roles/zadania.md`; polecenia w tle i budziki dochodzą z końca ostatniej tury (`classic.Stop`) |
| pierwsza wiadomość w rozmowie | `rozmowy/`, `projekt.json` | `register.js` zapisuje ID i wpisuje projekt na listę (zarchiwizowany wraca z archiwum); `/clear` usuwa ID |
| katalogi `projekty/`, zapisy rozmów | okno Projekty | `okno-projektow.mjs` czyta je co 3 s; projektów bez `projekt.json` lub z usuniętym folderem nie pokazuje |
| ustalenia Claude'a i Sonneta | `propozycje.json`, po zgodzie `profil.md` lub `notatki.md` | `profil.mjs zaproponuj`; `register.js` pokazuje je w `/panel`, zakładka Zapis, a przyciski wywołują `profil.mjs odpowiedz` |
| `/auto <godzina>` | sesja | `register.js` trzyma tryb w pamięci: jedno pole pytań, potem `AskUserQuestion` jest odrzucane, a `classic.Stop` każe brać następne zadanie (najwyżej dwa razy bez zmian na liście) |
| `history.jsonl` Claude Code | `nawyki.json`, `propozycje.json` | `profil.mjs` czyta tylko nowe wiersze |
| `history.jsonl` po cenzurze | Haiku, potem `profil.md` i `propozycje.json` | `profil.mjs analizuj`: wszystkie wpisy czekają na zgodę; `session-start.mjs` uruchamia go w tle co 150 wiadomości |

Sesje uruchomione przez SDK lub `claude -p` nie dostają kontekstu z `session-start.mjs`. Wznowiona sesja, która ma już zasady w zapisie, nie dostaje ich drugi raz. Sonnet dostaje tylko zasady, swoją rolę i notatki.

Duet otwiera świeżą sesję Sonneta zamiast wznawiać, gdy od ostatniej odpowiedzi minęło ponad 60 minut i kontekst przekracza 100 000 tokenów (domyślnie, `swiezaSesja`).

## Dane w `~/.cyberiada`

Katalog można zmienić zmienną `CYBERIADA_HOME`. Nic z niego nie należy do repozytorium.

| Ścieżka | Zawartość |
|---|---|
| `ustawienia.json` | odpowiedzi z instalatora i nadpisania domyślnych |
| `profil.md` | profil użytkownika, można edytować ręcznie |
| `nawyki.json` | liczniki komend i zwrotów, pozycja w historii |
| `propozycje.json` | wpisy do zapisania i rady: czekające, przyjęte, odrzucone |
| `bin/duet.mjs`, `bin/profil.mjs` | stałe adresy skryptów, niezależne od wersji pluginu |
| `rozmowy/<skrót>.json` | ostatnia rozmowa w folderze |
| `projekty/<nazwa-skrót>/notatki.md` | trwałe ustalenia (do kontekstu trafia pierwsze 6000 znaków) |
| `projekty/<nazwa-skrót>/pytania.md` | pytania odłożone w trybie `/auto` |
| `projekty/<nazwa-skrót>/duet.json`, `sonnet-settings.json`, `start.lock` | stan duetu i blokada podwójnego startu; dodatkowe Sonnety mają te same pliki z końcówką `-2`, `-3`, `-4` |
| `projekty/<nazwa-skrót>/projekt.json` | folder projektu i znacznik archiwum |
| `projekty.otwarte` | znak, że okno Projekty działa |
| `projekty/<nazwa-skrót>/opusy.json` | procesy pracujące na Opusie |
| `archiwum-v1/` | `stan.json`, kopie `settings.json` i odłożone wpisy z `~/.claude` |

Projekt to najbliższy katalog nadrzędny (lub bieżący) zawierający `.git` albo plik `.cyberiada` (folder o tej nazwie się nie liczy), a bez nich bieżący.

## Instalator

`instaluj.bat` sprawdza, czy jest Node, i uruchamia `instaluj.mjs`. Wymagane: Node 20.11+ i Claude Code 2.1.296+.

| Wywołanie | Działanie |
|---|---|
| `node instaluj.mjs` | pytania, zapis `ustawienia.json`, instalacja pluginu, włączenie v2 (albo odświeżenie, gdy już działa) |
| `--domyslne` | to samo bez pytań: zapisane lub domyślne odpowiedzi |
| `--aktualizuj` | `git pull --ff-only`, aktualizacja pluginu, odświeżenie ustawień |
| `--odinstaluj` | powrót do v1 i usunięcie pluginu; profil i notatki zostają |
| `--bez-pluginu` | pomija polecenia `claude plugin` i pierwszą analizę |

Przełączenie na v2 (`wersja.mjs`) kopiuje `settings.json`, zapamiętuje zmieniane klucze, przenosi wskazane wpisy do archiwum, ustawia pasek, próg streszczania, plugin i ewentualnie jedną regułę uprawnień dla `duet.mjs ensure`. `wersja.mjs v1` to odwraca.

Pasek działa z folderu repozytorium, więc nie należy go usuwać.
