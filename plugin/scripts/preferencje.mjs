// Zamienia odpowiedzi z instalatora na krótkie zasady dla Claude'a.
const TEKSTY = {
  github: {
    push: 'Gdy realizujesz zatwierdzony plan, po każdym jego ukończonym i sprawdzonym etapie zrób commit i push bieżącej gałęzi, jeśli projekt ma zdalne repo. To stała zgoda użytkownika na ten push; force push i nowe repo wymagają pytania. Przy pracy na bieżąco, bez planu, zapytaj przed commitem.',
    commit: 'Gdy realizujesz zatwierdzony plan, po każdym jego ukończonym i sprawdzonym etapie zrób commit. Przy pracy na bieżąco, bez planu, zapytaj przed commitem. Push tylko za zgodą użytkownika.',
    nie: 'Commit i push rób tylko na prośbę.',
  },
  dokumentacja: {
    pelna: 'Prowadź dokumentację projektu w `docs/` i aktualizuj ją razem ze zmianami.',
    krotka: 'Utrzymuj aktualny README. Innej dokumentacji nie twórz bez prośby.',
    nie: 'Nie twórz plików dokumentacji bez prośby.',
  },
  tempo: {
    etapy: 'Wielkość prośby oceń sam, bez pytania o to. Mała praca (poprawka, drobna funkcja, jasne polecenie): zrób ją od razu, bez planu i pytań, a drobne wybory rozstrzygnij sam. Duża praca (nowy projekt lub moduł, wiele części, przebudowa, kilka sensownych dróg): zacznij od trybu planowania (`EnterPlanMode`), zanim zaczniesz się rozglądać, i powiedz o tym jednym zdaniem. Dopiero w nim rozejrzyj się, doprecyzuj cel w polach pytań, aż nie zostanie nic ważnego do zgadywania, i przedstaw plan wdrożenia podzielony na etapy. Po akceptacji pracuj sam do końca etapu, krótko podsumuj i bierz następne zadanie z listy. Gotowej specyfikacji lub zaakceptowanego planu nie planuj od nowa. Zleceń od Opusa i trybu nieobecności to nie dotyczy.',
    kroki: 'Użytkownik woli małe kroki: jedna funkcja naraz, po każdej pokaż wynik i zapytaj o następną. Decyzje zostaw jemu.',
  },
  podpis: { nie: 'Do commitów i PR nie dodawaj dopisku o Claude ani współautorstwa.' },
};
export function preferencje(u) {
  const l = Object.keys(TEKSTY).map(k => TEKSTY[k][u[k]]).filter(Boolean);
  return l.length ? `## Ustawienia użytkownika\n${l.map(t => `- ${t}`).join('\n')}\nBieżąca prośba użytkownika i zasady projektu są ważniejsze.` : '';
}
