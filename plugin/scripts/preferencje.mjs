// Zamienia odpowiedzi z instalatora na krótkie zasady dla Claude'a.
const TEKSTY = {
  github: {
    push: 'Po każdym ukończonym i sprawdzonym etapie zrób commit i push bieżącej gałęzi, jeśli projekt ma zdalne repo. To stała zgoda użytkownika na ten push; force push i nowe repo wymagają pytania.',
    commit: 'Po każdym ukończonym i sprawdzonym etapie zrób commit. Push tylko za zgodą użytkownika.',
    nie: 'Commit i push rób tylko na prośbę.',
  },
  dokumentacja: {
    pelna: 'Prowadź dokumentację projektu w `docs/` i aktualizuj ją razem ze zmianami.',
    krotka: 'Utrzymuj aktualny README. Innej dokumentacji nie twórz bez prośby.',
    nie: 'Nie twórz plików dokumentacji bez prośby.',
  },
  tempo: {
    etapy: 'Użytkownik woli duże etapy: przy większym projekcie najpierw pytania i plan, potem samodzielna praca do końca etapu i krótkie podsumowanie.',
    kroki: 'Użytkownik woli małe kroki: jedna funkcja naraz, po każdej pokaż wynik i zapytaj o następną. Decyzje zostaw jemu.',
  },
  podpis: { nie: 'Do commitów i PR nie dodawaj dopisku o Claude ani współautorstwa.' },
};
export function preferencje(u) {
  const l = Object.keys(TEKSTY).map(k => TEKSTY[k][u[k]]).filter(Boolean);
  return l.length ? `## Ustawienia użytkownika\n${l.map(t => `- ${t}`).join('\n')}\nBieżąca prośba użytkownika i zasady projektu są ważniejsze.` : '';
}
