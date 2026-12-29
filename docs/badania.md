# Badania

Grudzień 2026, Claude Code 2.1.358, Opus 5.6 i Sonnet 5.6, effort medium, Windows 11. Kwoty to szacunki według cennika API, policzone przez `plugin/scripts/zuzycie.mjs`. W planie abonamentowym pokazują proporcje, a nie rachunek.

## Kiedy opłaca się duet
Te same zadania dostał sam Opus i duet. Wynik oceniały testy, których żaden wariant nie widział.

| Zadanie | Sam Opus | Duet | Różnica kosztu | Ukryte testy |
|---|---|---|---|---|
| Średnie: silnik arkusza, ok. 1000 linii | 1,15 USD, 4:22 | 1,13 USD, 3:51 | −1% | 40/40 i 40/40 |
| Duże: 8 modułów, ok. 2500 linii, przebieg 1 | 2,38 USD, 9:07 | 1,54 USD, 6:56 | −35% | 12/12 i 12/12 |
| Duże, przebieg 2 | 2,54 USD, 9:52 | 1,35 USD, 5:43 | −47% | 12/12 i 12/12 |

**Wniosek:** Opus kosztuje w duecie zawsze ok. 0,5–0,7 USD (start, opis, odbiór). Przy ok. 1000 linii zjada to oszczędność, a przy dużej pracy duet jest wyraźnie tańszy i szybszy. Dlatego Opus zleca Sonnetowi tylko duże kawałki.

**Zastrzeżenia:**
- Po jednym lub dwóch przebiegach na wariant. Wszystkie zadania to pisanie nowego kodu, a nie praca w istniejącym projekcie.
- Sonnet pisał zwięźlej: ok. 20% mniej kodu i ok. 30% mniej linii testów. Część oszczędności bierze się stąd.
- Między zadaniem średnim a dużym zmieniono rolę Opusa na lżejszy odbiór, więc różnica nie wynika wyłącznie z wielkości zadania.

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
- Porównania ze starą wersją cyberiady.
- Jakości pracy przy różnych progach autocompact.
