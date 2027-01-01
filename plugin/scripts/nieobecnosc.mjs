// Tryb /auto: praca bez użytkownika do podanej godziny. Czyste funkcje, bez importów Node (używa ich panel).

// „11”, „11:00” albo „11.30” to najbliższa taka godzina, dziś lub jutro. Zwraca czas w ms albo 0.
export function godzinaPowrotu(tekst, teraz) {
  const m = String(tekst || '').trim().match(/^(\d{1,2})(?:[:.](\d{2}))?$/);
  if (!m || +m[1] > 23 || +(m[2] || 0) > 59) return 0;
  const d = new Date(teraz);
  d.setHours(+m[1], +(m[2] || 0), 0, 0);
  if (d.getTime() <= teraz) d.setDate(d.getDate() + 1);
  return d.getTime();
}

export const godzina = ms => { const d = new Date(ms); return `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`; };

// Na podsumowanie zostaje 10 minut, a przy krótkiej nieobecności piąta część czasu.
export const kiedyPodsumowac = (od, doKiedy) => doKiedy - Math.min(600000, (doKiedy - od) / 5);

export const naStart = (doKiedy, pytania) => `Użytkownik włączył tryb nieobecności: wraca o ${godzina(doKiedy)}. Do tego czasu pracuj sam.
1. Najpierw przejrzyj listę zadań i ustalenia. Jeśli coś naprawdę blokuje pracę, zapytaj o wszystko naraz w jednym polu pytania: to jedyna okazja, zanim użytkownik odejdzie. Napisz też od razu, jeśli sesja będzie prosić o zgody, bo bez niego praca wtedy stanie.
2. Potem rób zadania z listy po kolei, od razu przechodząc do następnego. Po każdym sprawdź wynik i odznacz je na liście.
3. Nowe pytania dopisuj do \`${pytania}\` (jedna linia na pytanie) i rób to, co od nich nie zależy. Nie wchodź w tryb planowania, bo czekałby na akceptację.
4. Nieobecność nie rozszerza zgód. Commit, push, publikacja, usuwanie i wydatki tylko wtedy, gdy były już uzgodnione.
5. Przed ${godzina(doKiedy)} zostaw krótkie podsumowanie: co zrobione i sprawdzone, co nie wyszło, jakie pytania czekają.`;

export const naPowrot = pytania => `Użytkownik wrócił, tryb nieobecności jest wyłączony. Najpierw odpowiedz na jego wiadomość. Jeśli nie widział jeszcze podsumowania, dodaj je krótko.${pytania ? ` Odłożone pytania zadaj w polu pytania, a potem wyczyść plik z nimi:\n${pytania}` : ''}`;
export const naKoniecCzasu = doKiedy => `Użytkownik wraca o ${godzina(doKiedy)}. Dokończ bieżący krok, nie zaczynaj nowego zadania, uaktualnij listę zadań i napisz podsumowanie.`;
export const naLimit = (nazwa, procent, wznowienie) => `Limit ${nazwa} jest zużyty w ${Math.round(procent)}%. Dokończ bieżący krok, zapisz stan na liście zadań i zakończ turę. ${wznowienie ? `Praca wznowi się sama o ${godzina(wznowienie)}.` : 'Limit odnowi się dopiero po powrocie użytkownika, więc dodaj podsumowanie.'}`;
export const POWTORKA = 'Limit się odnowił, a użytkownika nadal nie ma. Wróć do listy zadań i pracuj dalej.';
export const NASTEPNE = 'Użytkownika nadal nie ma, a na liście są otwarte zadania. Weź następne. Jeśli żadnego nie da się teraz ruszyć, dopisz przy odłożonych pytaniach dlaczego i zakończ podsumowaniem.';
export const BEZ_PYTAN = plik => `Użytkownika nie ma. Dopisz pytanie do \`${plik}\` i rób to, co od niego nie zależy.`;
