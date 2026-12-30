# Badania

Grudzień 2026, Claude Code 2.1.358, Opus 5.6 i Sonnet 5.6, effort medium, Windows 11. Kwoty to szacunki według cennika API, policzone przez `plugin/scripts/zuzycie.mjs`. W planie abonamentowym pokazują proporcje, a nie rachunek. Zadania, skrypty oceny i wszystkie przebiegi: [cyberiada-badania](https://github.com/Tom-Wasko/cyberiada-badania).

## Kiedy opłaca się duet
Te same zadania dostał sam Opus i duet. Wynik oceniały testy, których żaden wariant nie widział.

| Zadanie | Sam Opus | Duet | Różnica kosztu | Ukryte testy |
|---|---|---|---|---|
| Średnie: silnik arkusza, ok. 1000 linii | 1,15 USD, 4:22 | 1,13 USD, 3:51 | −1% | 40/40 i 40/40 |
| Duże: 8 modułów, 29.12, przebieg 1 | 2,38 USD, 9:07 | 1,54 USD, 6:56 | −35% | 12/12 i 12/12 |
| Duże, 29.12, przebieg 2 | 2,54 USD, 9:52 | 1,35 USD, 5:43 | −47% | 12/12 i 12/12 |
| Duże, 30.12, przebieg 1 | 2,38 USD, ok. 9:20 | 1,41 USD, 6:58 | −41% | 12/12 i 12/12 |
| Duże, 30.12, przebieg 2 | 2,72 USD, ok. 11:20 | 1,52 USD, 7:20 | −44% | 12/12 i 12/12 |

**Wniosek:** duży nowy kod wychodzi w duecie średnio o 42% taniej i ok. 30% szybciej. Opus kosztuje w nim ok. 0,4–0,7 USD (start, opis, odbiór), więc przy ok. 1000 linii oszczędność znika.

**Zadanie ze strojeniem** (sterownik lądowania, mało kodu, dużo prób): duet na wyraźne polecenie kosztował 1,70 USD i trwał 42 min z wynikiem 0,977. Sześć przebiegów v2 bez Sonneta: średnio 2,22 USD, 26 min i 0,977. Drugi przebieg duetu nie zdążył w 45 min. Duet był tu tańszy, ale wolniejszy, więc przy długim strojeniu opłacalność nie jest pewna.

**Zastrzeżenia:**
- Najwyżej cztery przebiegi na wariant. Wszystkie zadania to pisanie nowego kodu, a nie praca w istniejącym projekcie.
- Sonnet pisał zwięźlej: ok. 20% mniej kodu i ok. 30% mniej linii testów. Część oszczędności bierze się stąd.
- Między zadaniem średnim a dużym zmieniono rolę Opusa na lżejszy odbiór, więc różnica nie wynika wyłącznie z wielkości zadania.

## Test nocny: v1, v2 i zwykły Claude Code
30 przebiegów bez człowieka w nocy z 29 na 30 grudnia: po 4 na wariant w zadaniach A i B, po 2 w C.

| Średnio | v1 | v2 | zwykły |
|---|---|---|---|
| A. prognoza pogody (błąd, mniej = lepiej) | 0,480 | 0,419 | 0,481 |
| B. analiza lotu i lądowanie (max 1) | 0,978 | 0,976 | 0,979 |
| C. naprawa i rozbudowa programu | 46/46 | 46/46 | 46/46 |
| suma średnich kosztów A + B + C | 5,17 USD | 4,35 USD | 4,44 USD |

**Wniosek:** jakość jest taka sama, a v1 była o ok. 16% droższa od zwykłego Claude Code. Przewaga v2 w pogodzie wynika z jednego pomysłu (pomiary sąsiednich stacji), na który wpadła w 3 z 4 przebiegów, a pozostałe warianty w 2 z 8. Mogła być przypadkiem.

**Zastrzeżenia:** v2 ani razu nie użyła Sonneta, bo uznała zadania za zbyt małe. Każda sesja miała jedno dobrze opisane zadanie, więc test nie mówi nic o kolejce zadań, wielu projektach ani pracy przez tygodnie.

## Próg autocompact
Symulacja na 141 prawdziwych sesjach jednego użytkownika (12 226 tur), wobec braku streszczania:

| Założenie o odtwarzaniu kontekstu po streszczeniu | 200 tys. | 170 tys. | 150 tys. | 120 tys. | 100 tys. |
|---|---|---|---|---|---|
| żadne | −0,3% | −6,4% | −8,1% | −11,6% | −10,9% |
| lekkie (15 tys. tokenów, 3 tury) | +2,3% | −3,5% | −1,9% | −1,8% | +3,5% |
| ciężkie (40 tys. tokenów, 8 tur) | +6,7% | +1,4% | +8,4% | +14,4% | +27,5% |

**Wniosek:** sam próg niewiele oszczędza, a niski bywa droższy. Domyślne 200 tys. to zabezpieczenie przed bardzo długą rozmową, a nie sposób na oszczędność. Symulacja nie mierzy jakości pracy po streszczeniu.

## Co naprawdę kosztuje
Z zapisów z 45 dni:
- 79% kosztu to zapis i odczyt kontekstu, a 21% to pisanie odpowiedzi.
- 60% kosztu powstaje przy kontekście 100–200 tys. tokenów.
- Ok. 9–10% to ponowny zapis cache po przerwie dłuższej niż godzina albo po zmianie modelu.
- Automatyczne skracanie wyników testów i instalacji dotyczyłoby 0,4% znaków z narzędzi, dlatego cyberiada tego nie robi.

Stąd zasady: `/clear` między tematami, mało tur, czytanie fragmentów zamiast całych plików i stałe role zamiast przełączania modelu.

## Inne źródła
Wyniki z sieci są sprzeczne i rzadko opisują metodę. Znane nam z opisów w wyszukiwarce, bez sprawdzania szczegółów: [Morph](https://www.morphllm.com/multi-agent-model-routing) podaje ok. 28% oszczędności po zmianie wykonawcy na Sonneta, a [Akita](https://akitaonrails.com/en/2026/04/18/llm-benchmarks-part-2-multi-model/) stwierdza, że sam Opus wygrywa z takim połączeniem.

## Czego jeszcze nie zbadano
- Pracy w istniejącym, dużym projekcie przez wiele dni.
- Prowadzenia wielu zadań lub projektów naraz przez v1 i v2.
- Duetu przy długim strojeniu, w większej liczbie przebiegów.
- Jakości pracy przy różnych progach autocompact.
