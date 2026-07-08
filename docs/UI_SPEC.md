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
* `/ustawienia/zadania` - Katalog zadań
* `/ustawienia/pomieszczenia` - Zarządzanie pomieszczeniami
* `/ustawienia/kategorie` - Zarządzanie kategoriami

Na mobile używana jest dolna nawigacja. Na desktopie używany jest prostszy układ z boczną nawigacją.

## Dzisiaj

Widok startowy aplikacji po zalogowaniu.

Etap 6: prosta lista aktywnych zadań gospodarstwa (`is_active = true`, niezarchiwizowane). Każda pozycja pokazuje nazwę, pomieszczenie, kategorię, typ, punkty i interwał oraz przycisk `Zrobione`. Klik `Zrobione` zapisuje wykonanie natychmiast (data = dzisiaj, brak modala, brak notatki) — przycisk pokazuje `Zapisywanie…`, po zapisie pojawia się krótki komunikat inline, a zadanie zostaje na liście (nie znika). Błędny wpis usuwa się w `/historia`. Brak aktywnych zadań pokazuje stan pusty z linkiem do `/ustawienia/zadania`.

Docelowo (etapy 10+) pokazuje też:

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

Etap 6: lista wpisów `task_logs` bieżącego gospodarstwa, od najnowszych. Każdy wpis pokazuje nazwę (snapshot), wykonawcę, datę wykonania, punkty (snapshot), pomieszczenie i kategorię (z relacji `task`) oraz opcjonalną notatkę. Filtry: osoba (członkowie gospodarstwa), zadanie, pomieszczenie i zakres dat (`Od`/`Do` na `completed_at`), plus presety `Ostatnie 7 dni` i `Ostatnie 30 dni` oraz `Wyczyść filtry`. Brak sumowania punktów — to etap 7. Własny błędny wpis można usunąć przyciskiem kosza z potwierdzeniem; wpisów innych osób usuwać nie można.

Docelowo wspiera też filtrowanie po pomieszczeniu i dacie (zrealizowane w etapie 6) oraz podsumowania tygodniowe (etap 7).

## Ustawienia

Centrum konfiguracji gospodarstwa. Etap 5 zamknął tę stronę jako realny katalog: zamiast placeholdera pokazuje kafelki prowadzące do sekcji `Katalog zadań`, `Pomieszczenia`, `Kategorie` oraz informacyjny kafel `Gospodarstwo` (zarządzanie członkami czeka na późniejszy etap).

## Pomieszczenia (`/ustawienia/pomieszczenia`)

Słownik pomieszczeń gospodarstwa, dostępnny z Ustawień.

* Lista wszystkich pomieszczeń (aktywnych i wyłączonych), posortowana: najpierw aktywne.
* Każdy członek gospodarstwa może dodać pomieszczenie i edytować jego nazwę.
* Można włączać i wyłączać pomieszczenie (`is_active`). Wyłączone nie pojawia się w formularzu ani w filtrach katalogu zadań.
* Pełny widok pomieszczeń z podsumowaniem stanu powstanie w etapie 10 — obecny widok to tylko zarządzanie słownikiem.

## Kategorie (`/ustawienia/kategorie`)

Słownik kategorii gospodarstwa, dostępny z Ustawień.

* Lista kategorii własnych oraz globalnych (`household` puste). Globalne są oznaczone jako `Współdzielona` i read-only z poziomu aplikacji.
* Każdy członek gospodarstwa może dodać kategorię i edytować jej nazwę oraz rodzaj.
* Rodzaj kategorii: `cleaning` → Sprzątanie, `cooking` → Gotowanie, `pets` → Zwierzęta, `other` → Inne.
* Można włączać i wyłączać własne kategorie. Wyłączone nie pojawiają się w formularzu ani w filtrach katalogu zadań.

## Katalog zadań (`/ustawienia/zadania`)

Etap 5 dodaje pełny CRUD zadań pod ścieżką `/ustawienia/zadania`, dostępną z widoku Ustawienia, poza dolną nawigacją.

* Lista zadań z wyszukiwarką (nazwa i opis) oraz filtrami: pomieszczenie, kategoria i typ zadania.
* Przełącznik pokazywania zadań zarchiwizowanych.
* Każdy członek gospodarstwa może dodawać, edytować i archiwizować zadania. Przywracanie zadania przywraca je do aktywnej listy.
* Zamiast twardego usuwania zadanie jest archiwizowane (ustawiane `archived_at`), dzięki czemu historia wykonań pozostaje spójna.
* Formularz zadania otwiera się jako bottom-sheet na mobile i dialog na desktopie. Wymaga nazwy, pomieszczenia, kategorii, typu, interwału w dniach i punktów (dopuszczalne ułamki). Opis, priorytet, liczenie w celu tygodniowym i aktywność są opcjonalne.
* Jeśli gospodarstwo nie ma jeszcze pomieszczenia albo kategorii, katalog pokazuje akcję `Dodaj pierwsze pomieszczenie` i `Dodaj pierwszą kategorię`. Formularze te tworzą rekordy bezpośrednio z poziomu aplikacji — panel PocketBase nie jest wymagany do zamknięcia pierwszego zadania.
* Formularz pomieszczenia wymaga tylko nazwy. Formularz kategorii wymaga nazwy i rodzaju (`cleaning`/`cooking`/`pets`/`other`), pokazywanego po polsku. Sort order i `is_active` przyjmują wartości domyślne.

## Logowanie

Etap 3 dodaje prosty ekran logowania przez PocketBase auth.

Ekran logowania ma opcję `Zapamiętaj logowanie`. Zaznaczona opcja utrzymuje sesję po zamknięciu karty, a odznaczona ogranicza ją do bieżącej karty.

Jeśli użytkownik nie ma jeszcze gospodarstwa, aplikacja pokazuje ekran utworzenia pierwszego gospodarstwa. Po zalogowaniu istniejące trasy są chronione i nadal pokazują placeholdery widoków.
