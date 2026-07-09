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

* `/` - Pulpit (rekomendacje)
* `/dzisiaj` - Dzisiaj (lista zadań)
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

## Pulpit (`/`)

Widok startowy aplikacji po zalogowaniu (etap 9). Pomaga wybrać zadanie na teraz zamiast wyświetlać surową listę. Zastąpił widok Dzisiaj na trasie `/`; dawna lista zadań jest dostępna pod `/dzisiaj`.

Sekcje:

* Nagłówek `Co zrobić teraz?` i krótki wstęp zachęcający do wyboru trybu.
* Skrót tygodniowego wyniku: cel gospodarstwa z paskiem postępu, brakujące punkty albo nadwyżkę oraz punkty per członek gospodarstwa (kto zaliczył ile). Brak celu pokazuje przycisk prowadzący do `/tydzien`.
* Przełącznik trybów rekomendacji — pozioma lista chipów z siedmioma trybami: `mam 5 minut`, `mam 15 minut`, `mam 30 minut`, `chcę nabić punkty`, `chcę ogarnąć najbardziej zaniedbane`, `chcę jedno większe zadanie`, `weekend`.
* Lista rekomendacji dla wybranego trybu: każda karta pokazuje nazwę, status, pomieszczenie, kategorię, typ, kadencję, punkty, powody rekomendacji oraz przycisk `Zrobione` (zapis wykonania natychmiast, data = dzisiaj, bez modala i notatki). Brak rekomendacji pokazuje stan pusty z linkiem do `/ustawienia/zadania`.
* Skrót pomieszczeń: dla każdego aktywnego pomieszczenia liczba zadań wymagających uwagi, liczba mocno zaległych, liczba bez historii, liczba szybkich oraz najwyżej oceniona rekomendacja w tym pomieszczeniu.
* Szybkie dostęp do `/katalog`, `/zalegle` i `/szybkie-punkty`.
* Link do pełnego widoku tygodnia pod `/tydzien`.

Rekomendacje są deterministyczne, regułowe i liczone na żywo — patrz `RECOMMENDATION_LOGIC.md`. Nie korzystają z LLM ani z losowości i nie są nigdzie zapisywane.

HomeScore-UX task 5: kafelki pulpitu mają silniejszą hierarchię nagłówków (tytuł sekcji 18px/600, eyebrow jako `section-label`, oddzielenie cienką linią `--color-hairline-soft`). Wiersze zadań pokazują ikonę pomieszczenia (`RoomIcon`), a przycisk `Zrobione` ma stałą szerokość — 118px w wariancie pełnym (`.today-done`) i 44px w wariancie ikony (`.today-done.widget-done`) — żeby nie resizował się przy zmianie etykiety (`Zrobione`/`Zapisywanie…`) ani przy wariantach ikonowych.

## Dzisiaj (`/dzisiaj`)

Dawna lista aktywnych zadań gospodarstwa (`is_active = true`, niezarchiwizowane), przeniesiona z `/` w etapie 9. Każda pozycja pokazuje nazwę, pomieszczenie, kategorię, typ, punkty, kadencję i interwał oraz przycisk `Zrobione`. Klik `Zrobione` zapisuje wykonanie natychmiast (data = dzisiaj, brak modala, brak notatki). Status zadania i tekst ostatniego wykonania pojawiają się jak w widoku Zaległe. Brak aktywnych zadań pokazuje stan pusty z linkiem do `/ustawienia/zadania`.

HomeScore-UX task 4: zadania na listach `/dzisiaj`, `/zalegle`, `/szybkie-punkty` oraz w detalu pomieszczenia (`/pomieszczenia/:id`) są grupowane po pomieszczeniu (nagłówek z ikoną i nazwą pokoju), a wewnątrz grupy podzielone na podgrupy `Do zrobienia` i `Zrobione` (na podstawie wykonania dzisiaj). Wspólne pomocniki: `lib/taskGrouping.ts` (`groupTasksByRoom`) i komponent `TaskRoomGroup`.

## Zaległe

Realny widok od etapu 8 (wcześniej placeholder). Pokazuje aktywne zadania wymagające uwagi:

* `mocno zaległe`, `zaległe`, `warto zrobić` oraz `brak historii` w sekcji `Zaległe i wymagające uwagi`.
* `zbliża się` w osobnej sekcji `Zbliżające się`.
* `ok` jest ukryte domyślnie. Przełącznik `Pokaż wszystko (w tym OK)` włącza sekcję `Na bieżąco`.

Każda karta pokazuje nazwę, status, pomieszczenie, kategorię, typ, punkty, interwał, ostatnie wykonanie oraz ile dni minęło, a dla aktywnych niezarchiwizowanych — przycisk `Zrobione` (ten sam co w Dzisiaj). Stan pusty: `Brak zaległych zadań. Na ten moment wszystko wygląda dobrze.`

Kolejność kart w obrębie sekcji to sortowanie po pilności (patrz `RECOMMENDATION_LOGIC.md`). Pełne filtry po pomieszczeniu, kategorii i typie to przyszłe etapy — w etapie 8 statusy są dostępne też w katalogu zadań z filtrem statusu.

## Szybkie punkty

Od etapu 8: prosty widok aktywnych zadań typu `Szybkie` z bieżącym statusem i przyciskiem `Zrobione`. Od etapu 9 tryby 5/15/30 minut, nabór punktów i logika weekendowa żyją na trasie `/` (Pulpit) — tu pozostaje prosta lista szybkich zadań.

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
* HomeScore-UX task 7: Tydzień jest przede wszystkim porównaniem członków gospodarstwa. Sekcja `Punkty domowników` pokazuje wykres słupkowy `WeekPointsChart` z jednym słupkiem per domownik w dedykowanym kolorze (dzień po dniu, pon–nd) oraz legendę z kolorowymi kropkami i nazwami.
* Punkty per użytkownik: każdy członek gospodarstwa widoczny jest z `UserAvatar`, czytelną nazwą, sumą punktów i liczbą zadań, również przy 0 punktach. Sortowanie malejąco po punktach, potem stabilnie po nazwie.
* Podział według kategorii: cztery kafelki — `Sprzątanie`, `Gotowanie`, `Zwierzęta`, `Inne` — każdy z sumą punktów i liczbą zadań. Bez wykresów (etap 12).
* Historia tygodnia: lista wpisów `task_logs` obecnego tygodnia od najnowszych, w układzie z `/historia`. Brak wpisów pokazuje stan pusty z linkiem do `/`.

Tydzień liczony jest wyłącznie z `points_snapshot`, więc zmiana `tasks.points` nie wpływa na stary wynik. Widok pokazuje tylko bieżący tydzień; nawigacja po poprzednich tygodniach nie jest zaimplementowana.

## Historia

Lista wykonanych zadań.

Etap 6: lista wpisów `task_logs` bieżącego gospodarstwa, od najnowszych. Każdy wpis pokazuje nazwę (snapshot), wykonawcę, datę wykonania, punkty (snapshot), pomieszczenie i kategorię (z relacji `task`) oraz opcjonalną notatkę. Filtry: osoba (członkowie gospodarstwa), zadanie, pomieszczenie i zakres dat (`Od`/`Do` na `completed_at`), plus presety `Ostatnie 7 dni` i `Ostatnie 30 dni` oraz `Wyczyść filtry`. Brak sumowania punktów — to etap 7. Własny błędny wpis można usunąć przyciskiem kosza z potwierdzeniem; wpisów innych osób usuwać nie można.

HomeScore-UX task 6: wykonawca renderowany jest przez `UserAvatar` z czytelną nazwą (`getUserDisplayName` — preferuje `name`, potem e-mail, z fallbackiem `Domownik`), a nie surowy id. To samo dotyczy list członków i wyników w Tygodniu. Działa to dzięki rozluźnionym regułom `users` (aktywni członkowie tego samego gospodarstwa widzą swoje rekordy) i `expand=user` w zapytaniach.

Docelowo wspiera też filtrowanie po pomieszczeniu i dacie (zrealizowane w etapie 6) oraz podsumowania tygodniowe (etap 7).

## Ustawienia

Centrum konfiguracji gospodarstwa. Etap 5 zamknął tę stronę jako realny katalog: zamiast placeholdera pokazuje kafelki prowadzące do sekcji `Katalog zadań`, `Pomieszczenia`, `Kategorie` oraz informacyjny kafel `Gospodarstwo` (zarządzanie członkami czeka na późniejszy etap).

HomeScore-UX task 8: na górze Ustawień jest kafelek `Profil` (`ProfileTile`) z awatarem zalogowanego użytkownika i jego imieniem. Edycja pozwala zmienić imię oraz wgrać/usunąć awatar (plik JPG/PNG/WebP, max 5 MB) przez `updateUserProfile`; po zapisie sesja odświeża się, żeby nawigacja i historie pokazywały nowy awatar/nazwę.

## Pomieszczenia (`/ustawienia/pomieszczenia`)

Słownik pomieszczeń gospodarstwa, dostępnny z Ustawień.

* Lista wszystkich pomieszczeń (aktywnych i wyłączonych), posortowana: najpierw aktywne.
* Każdy członek gospodarstwa może dodać pomieszczenie i edytować jego nazwę.
* Można włączać i wyłączać pomieszczenie (`is_active`). Wyłączone nie pojawia się w formularzu ani w filtrach katalogu zadań.
* HomeScore-UX task 3: formularz tworzenia/edycji pomieszczenia ma wybór ikony (stały zestaw emoji + opcja `Brak` czyszcząca `rooms.icon`). Ikona pojawia się w wierszach zadań, grupach zadań i kafelkach pulpitu; brak ikony daje domyślne `⌂`.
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
* Formularz zadania otwiera się jako bottom-sheet na mobile i dialog na desktopie. Wymaga nazwy, pomieszczenia, kategorii, typu, kadencji (`interval` albo `on_demand`), punktów (dopuszczalne ułamki) oraz — tylko dla kadencji `interval` — interwału w dniach. Opis, priorytet, liczenie w celu tygodniowym i aktywność są opcjonalne.
* Jeśli gospodarstwo nie ma jeszcze pomieszczenia albo kategorii, katalog pokazuje akcję `Dodaj pierwsze pomieszczenie` i `Dodaj pierwszą kategorię`. Formularze te tworzą rekordy bezpośrednio z poziomu aplikacji — panel PocketBase nie jest wymagany do zamknięcia pierwszego zadania.
* Formularz pomieszczenia wymaga tylko nazwy. Formularz kategorii wymaga nazwy i rodzaju (`cleaning`/`cooking`/`pets`/`other`), pokazywanego po polsku. Sort order i `is_active` przyjmują wartości domyślne.

## Logowanie

Etap 3 dodaje prosty ekran logowania przez PocketBase auth.

Ekran logowania ma opcję `Zapamiętaj logowanie`. Zaznaczona opcja utrzymuje sesję po zamknięciu karty, a odznaczona ogranicza ją do bieżącej karty.

Jeśli użytkownik nie ma jeszcze gospodarstwa, aplikacja pokazuje ekran utworzenia pierwszego gospodarstwa. Po zalogowaniu istniejące trasy są chronione i nadal pokazują placeholdery widoków.
