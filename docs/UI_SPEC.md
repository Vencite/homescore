# Specyfikacja UI

UI HomeScore jest po polsku, mobile-first i ma trzymać się `DESIGN-clay.md`.

## Założenia ogólne

* Telefon jest pierwszym ekranem projektowym.
* Desktop ma być wygodniejszą wersją tych samych przepływów, nie osobnym produktem.
* Główne akcje muszą być łatwe do użycia jedną ręką.
* Aplikacja ma pomagać wybrać zadanie, nie tylko wyświetlać tabelę.

## Etap 2

Etap 2 zawiera tylko bazowy shell aplikacji, routing i placeholdery widoków.

Trasy:

* `/` - Dzisiaj
* `/zalegle` - Zaległe
* `/szybkie-punkty` - Szybkie punkty
* `/pomieszczenia` - Pomieszczenia
* `/tydzien` - Tydzień
* `/historia` - Historia
* `/ustawienia` - Ustawienia

Na mobile używana jest dolna nawigacja. Na desktopie używany jest prostszy układ z boczną nawigacją.

## Dzisiaj

Widok startowy aplikacji po zalogowaniu w późniejszych etapach.

Docelowo pokazuje:

* najbardziej sensowne zadania na teraz,
* szybkie punkty,
* większe zadania,
* skrót do tygodniowego wyniku.

## Zaległe

Lista zadań w statusach `warto zrobić`, `zaległe` i `mocno zaległe`.

Docelowo umożliwia filtrowanie po pomieszczeniu, kategorii i typie zadania.

## Szybkie punkty

Widok krótkich zadań, które można zrobić od razu.

Docelowo wspiera tryby `mam 5 minut` i `mam 15 minut`.

## Pomieszczenia

Lista pomieszczeń z podsumowaniem stanu.

Kafelek pomieszczenia pokazuje:

* status,
* liczbę zaległych zadań,
* liczbę szybkich zadań,
* ostatnią aktywność.

## Tydzień

Widok punktów od poniedziałku do niedzieli.

Docelowo pokazuje:

* punkty per użytkownik,
* punkty całego gospodarstwa,
* cel tygodniowy,
* podział według kategorii.

## Historia

Lista wykonanych zadań.

Docelowo wspiera filtrowanie po osobie, zadaniu, pomieszczeniu i dacie.

## Ustawienia

Docelowo zawiera ustawienia gospodarstwa, użytkowników, kategorii, pomieszczeń i celów tygodniowych.

## Logowanie

Etap 3 dodaje prosty ekran logowania przez PocketBase auth.

Ekran logowania ma opcję `Zapamiętaj logowanie`. Zaznaczona opcja utrzymuje sesję po zamknięciu karty, a odznaczona ogranicza ją do bieżącej karty.

Jeśli użytkownik nie ma jeszcze gospodarstwa, aplikacja pokazuje ekran utworzenia pierwszego gospodarstwa. Po zalogowaniu istniejące trasy są chronione i nadal pokazują placeholdery widoków.
