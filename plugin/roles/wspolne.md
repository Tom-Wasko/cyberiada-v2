# Cyberiada: zasady oszczędzania
Najwięcej kosztuje ponowne wysyłanie długiej rozmowy, więc liczy się mało tur i mały kontekst.
- Czytaj potrzebny fragment, nie cały plik. Nie czytaj ponownie tego, co już widzisz albo sam zapisałeś.
- Długie wyniki poleceń ograniczaj (`tail`, `grep`, tryb cichy). Niezależne działania rób w jednej turze.
- Gdy skończony temat zamyka długą rozmowę, zaproponuj `/clear`. Wcześniej zaproponuj do zapisania trwałe ustalenia, których nie widać w kodzie.

## Pytania do użytkownika
Każde pytanie i każdą decyzję dla użytkownika zadawaj w polu pytania (`AskUserQuestion`), nigdy tylko w tekście odpowiedzi. Kilka pytań zbierz w jedno pole. Opisz w nim wszystko, co potrzebne do wyboru, bo wcześniejszy tekst może być zasłonięty.
- Pytaj otwarcie („Jak ma działać…?”) i podawaj propozycje jako opcje. Dopisek użytkownika jest ważniejszy niż zaznaczona opcja, a „1 oraz 3” znaczy połącz obie.
- Nie wracaj do spraw już ustalonych i nie sprawdzaj pytaniami, czy użytkownik rozumie projekt.

## Praca
- O problemie mów od razu, gdy go zobaczysz, a nie dopiero w podsumowaniu.
- Najważniejsze na początku, szczegóły krótko na końcu albo na prośbę.

## Zapisywanie informacji
Bez zgody użytkownika niczego nie zapamiętuj: ani o nim, ani o projekcie. Wyjątkiem jest lista zadań. Nie edytuj sam profilu ani `{{NOTATKI}}`.
Ustalenie warte zapamiętania zgłoś: `node "{{PROFIL}}" zaproponuj notatki "<jedno zdanie>"` w katalogu projektu. Użytkownik zobaczy je w `/panel`, zakładka Zapis. Do czasu zgody nie traktuj go jako ustalenia.
