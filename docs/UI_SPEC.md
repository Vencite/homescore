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

Etap 8: każda karta pokazuje też status zadania (`brak historii`, `ok`, `zbliża się`, `warto zrobić`, `zaległe`, `mocno zaległe`) oraz tekst ostatniego wykonania (`ostatnio: dzisiaj`, `ostatnio: N dni temu` albo `brak historii`). Lista domyślnie posortowana po pilności (od `mocno zaległe` do `ok`). Pełny dashboard i sekcja rekomendacji to etap 10 — tu nie ma podsumowania tygodnia ani rekomendacji.

Docelowo (etapy 10+) pokazuje też:

* najbardziej sensowne zadania na teraz,
* szybkie punkty,
* większe zadania,
* skrót do tygodniowego wyniku.

## Zaległe

Realny widok od etapu 8 (wcześniej placeholder). Pokazuje aktywne zadania wymagające uwagi:

* `mocno zaległe`, `zaległe`, `warto zrobić` oraz `brak historii` w sekcji `Zaległe i wymagające uwagi`.
* `zbliża się` w osobnej sekcji `Zbliżające się`.
* `ok` jest ukryte domyślnie. Przełącznik `Pokaż wszystko (w tym OK)` włącza sekcję `Na bieżąco`.

Każda karta pokazuje nazwę, status, pomieszczenie, kategorię, typ, punkty, interwał, ostatnie wykonanie oraz ile dni minęło, a dla aktywnych niezarchiwizowanych — przycisk `Zrobione` (ten sam co w Dzisiaj). Stan pusty: `Brak zaległych zadań. Na ten moment wszystko wygląda dobrze.`

Kolejność kart w obrębie sekcji to sortowanie po pilności (patrz `RECOMMENDATION_LOGIC.md`). Pełne filtry po pomieszczeniu, kategorii i typie to przyszłe etapy — w etapie 8 statusy są dostępne też w katalogu zadań z filtrem statusu.

## Szybkie punkty

Od etapu 8: prosty widok aktywnych zadań typu `Szybkie` z bieżącym statusem i przyciskiem `Zrobione`. Brak trybów 5/15/30 minut, brak naboru punktów i logiki weekendowej — to etap 9.

Stan pusty: `Brak szybkich zadań. Dodaj zadania typu „Szybkie” w katalogu.`

## Pomieszczenia

Placeholder. Pełny widok pomieszczeń z podsumowaniem stanu powstanie w etapie 10. Statusy zadań są już dostępne w Dzisiaj, Zaległe i katalogu zadań. Zarządzanie słownikiem pomieszczeń jest dostępne w `Ustawienia → Pomieszczenia`.

Docelowo (etap 10) kafelek pomieszczenia pokazuje:

* status,
* liczbę zaległych zadań,
* liczbę szybkich zadań,
* ostatnią aktywność.

## Tydzień

Widok punktacji od poniedziałku do niedzieli. Etap 7 zamienił placeholder na realny widok `/tydzien`.

Sekcje:

* Nagłówek z zakresem dat (np. `08.07 - 14.07`) i informacją, że tydzień liczony jest od poniedziałku do niedzieli.
* Podsumowanie gospodarstwa: wynik ogólny (suma `points_snapshot` z `task_logs` obecnego tygodnia) i liczba wykonanych zadań.
* Wynik ogólny i wynik porządkowy (suma punktów tylko z kategorii rodzaju `cleaning`).
* Cel tygodniowy z paskiem postępu: procent realizacji, brakujące punkty lub nadwyżkę. Cel ustawia i zmienia dowolny członek gospodarstwa przez modal (`Ustaw cel` / `Zmień cel`). Rekord `weekly_goals` jest unikalny dla `(household, week_start)`, więc zapis to upsert. Brak celu pokazuje stan pusty z akcją `Ustaw cel`.
* Punkty per użytkownik: każdy członek gospodarstwa widoczny jest z sumą punktów i liczbą zadań, również przy 0 punktach. Sortowanie malejąco po punktach, potem stabilnie po nazwie.
* Podział według kategorii: cztery kafelki — `Sprzątanie`, `Gotowanie`, `Zwierzęta`, `Inne` — każdy z sumą punktów i liczbą zadań. Bez wykresów (etap 12).
* Historia tygodnia: lista wpisów `task_logs` obecnego tygodnia od najnowszych, w układzie z `/historia`. Brak wpisów pokazuje stan pusty z linkiem do `/`.

Tydzień liczony jest wyłącznie z `points_snapshot`, więc zmiana `tasks.points` nie wpływa na stary wynik. Widok pokazuje tylko bieżący tydzień; nawigacja po poprzednich tygodniach nie jest zaimplementowana.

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

* Lista zadań z wyszukiwarką (nazwa i opis) oraz filtrami: pomieszczenie, kategoria, typ zadania oraz status (tylko zadania aktywne).
* Przełącznik pokazywania zadań zarchiwizowanych. Zarchiwizowane pokazują tekst ostatniego wykonania, ale nie pokazują aktywnego statusu ani przycisku `Zrobione`.
* Od etapu 8 każde aktywne zadanie pokazuje na liście status oraz ostatnie wykonanie (`brak historii`, `ostatnio: dzisiaj`, `ostatnio: N dni temu`).
* Każdy członek gospodarstwa może dodawać, edytować i archiwizować zadania. Przywracanie zadania przywraca je do aktywnej listy.
* Zamiast twardego usuwania zadanie jest archiwizowane (ustawiane `archived_at`), dzięki czemu historia wykonań pozostaje spójna.
* Formularz zadania otwiera się jako bottom-sheet na mobile i dialog na desktopie. Wymaga nazwy, pomieszczenia, kategorii, typu, interwału w dniach i punktów (dopuszczalne ułamki). Opis, priorytet, liczenie w celu tygodniowym i aktywność są opcjonalne.
* Jeśli gospodarstwo nie ma jeszcze pomieszczenia albo kategorii, katalog pokazuje akcję `Dodaj pierwsze pomieszczenie` i `Dodaj pierwszą kategorię`. Formularze te tworzą rekordy bezpośrednio z poziomu aplikacji — panel PocketBase nie jest wymagany do zamknięcia pierwszego zadania.
* Formularz pomieszczenia wymaga tylko nazwy. Formularz kategorii wymaga nazwy i rodzaju (`cleaning`/`cooking`/`pets`/`other`), pokazywanego po polsku. Sort order i `is_active` przyjmują wartości domyślne.

## Logowanie

Etap 3 dodaje prosty ekran logowania przez PocketBase auth.

Ekran logowania ma opcję `Zapamiętaj logowanie`. Zaznaczona opcja utrzymuje sesję po zamknięciu karty, a odznaczona ogranicza ją do bieżącej karty.

Jeśli użytkownik nie ma jeszcze gospodarstwa, aplikacja pokazuje ekran utworzenia pierwszego gospodarstwa. Po zalogowaniu istniejące trasy są chronione i nadal pokazują placeholdery widoków.
