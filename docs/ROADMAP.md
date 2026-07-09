# Roadmapa HomeScore

## Etap 1 - Szkielet projektu i dev runner - zrobione

* Struktura repo.
* Frontend React/Vite/TypeScript.
* PocketBase jako usługa dev.
* Docker Compose.
* `./dev.sh`.
* Dokumentacja startowa.
* Minimalny ekran startowy.
* Brak auth i brak logiki biznesowej.

## Etap 2 - Stabilne uruchamianie dev i bazowy layout aplikacji - zrobione

* Sprawdzenie, że projekt uruchamia się czysto w WSL.
* Bazowy layout mobile-first.
* Routing.
* Widoki placeholder: Dzisiaj, Zaległe, Szybkie punkty, Pomieszczenia, Tydzień, Historia, Ustawienia.
* Dolna nawigacja na mobile.
* Prostszy layout desktopowy.
* Nadal bez CRUD i bez auth, chyba że będzie to konieczne do przygotowania tras.

## Etap 3 - PocketBase auth i gospodarstwo domowe - zrobione

* Logowanie użytkowników.
* Rejestracja albo ręczne tworzenie kont.
* Model gospodarstwa domowego.
* Członkostwo użytkowników w gospodarstwie.
* Ochrona tras.
* Logout.
* Brak hardcodowania Bartka i Martyny w logice aplikacji.
* Konta użytkowników tworzone ręcznie w PocketBase.
* Pierwsze gospodarstwo tworzone w aplikacji po pierwszym logowaniu.

## Etap 4 - Model danych i kolekcje PocketBase - zrobione

* Kolekcje: users, households, household_members, rooms, task_categories, tasks, task_logs, weekly_goals.
* Użytkownik widzi tylko dane swojego gospodarstwa.
* Zadania są wspólne dla gospodarstwa.
* Wykonania są przypisane do użytkownika.
* Zwykły użytkownik może dodawać wykonania.
* Edycja struktury zadań może być ograniczona do członków gospodarstwa albo roli admin/owner.
* Migracje lub powtarzalny sposób utworzenia kolekcji.

## Etap 5 - Katalog zadań - zrobione

* Lista, dodawanie i edycja zadań.
* Archiwizacja zadania zamiast twardego usuwania.
* Pomieszczenie, kategoria, punkty, typ i interwał.
* Typy zadań: szybkie, normalne, duże, sezonowe.
* Flaga, czy zadanie liczy się do punktów tygodniowych.
* Flaga, czy zadanie jest aktywne.

## Etap 6 - Historia wykonań - zrobione

* Przycisk `Zrobione`.
* Zapis wykonania do `task_logs`.
* Data wykonania, domyślnie dzisiaj.
* Możliwość ręcznej zmiany daty.
* Osoba wykonująca.
* Punkty zapisane przy wykonaniu.
* Opcjonalna notatka.
* Widok historii.
* Filtrowanie historii po osobie, zadaniu, pomieszczeniu i dacie.
* Usuwanie własnego błędnego wpisu z historii (z potwierdzeniem).
* Reguły `task_logs`: zapis tylko dla aktywnego i niezarchiwizowanego zadania, usuwanie tylko własnego wpisu.

## Etap 7 - Tydzień i punktacja - zrobione

* Widok obecnego tygodnia.
* Punkty per użytkownik.
* Punkty całego gospodarstwa.
* Cel tygodniowy.
* Historia tygodnia.
* Podział punktów według kategorii: sprzątanie, gotowanie/jedzenie, zwierzęta, inne.
* Wynik ogólny i wynik stricte porządkowy.
* Tydzień liczony od poniedziałku do niedzieli.

## Etap 8 - Statusy zadań na podstawie daty - zrobione

* Status każdego zadania liczony deterministycznie.
* Statusy: brak historii, ok, zbliża się, warto zrobić, zaległe, mocno zaległe.
* Status liczony na podstawie ostatniej daty wykonania, interwału zadania, typu zadania i ewentualnego priorytetu.
* Logika wydzielona do testowalnych funkcji.
* Bez LLM do wyliczania statusu.

Przykład dla interwału 7 dni:

* 0-5 dni od wykonania: ok
* 6-7 dni: zbliża się
* 8-10 dni: warto zrobić
* 11-14 dni: zaległe
* 15+ dni: mocno zaległe

## Etap 9 - Rekomendacje `Co zrobić teraz?` - zrobione

* Ekran rekomendacji.
* Tryby: mam 5 minut, mam 15 minut, mam 30 minut, chcę nabić punkty, chcę ogarnąć najbardziej zaniedbane, chcę jedno większe zadanie, weekend.
* Algorytm regułowy i testowalny.
* Czynniki: dni po terminie, punkty, szybkość, rozmiar, zaległości pomieszczenia, brak historii, brakujące punkty do celu tygodniowego.
* Bez LLM do wyboru zadań.

## Etap 10 - Dashboard, pomieszczenia i wyszukiwanie - zrobione

* Dashboard `Start` jako widgety.
* Kompaktowe `Co zrobić teraz?` (max 3).
* Szybkie punkty (max 3).
* Zaległe (liczba + max 3).
* Cel tygodniowy.
* Ostatnia aktywność (max 5).
* Podsumowanie pomieszczeń.
* Rozwijane pomieszczenia na dashboardzie z odhaczaniem.
* Widok `Pomieszczenia` (lista ze statusem i licznikami).
* Szczegół pomieszczenia `/pomieszczenia/:id`.
* Wyszukiwarka zadań (nazwa, pomieszczenie, kategoria, rozmiar) z odhaczaniem.
* Odhaczanie z dashboardu, pomieszczeń i wyników wyszukiwania bez ręcznego odświeżania.
* Deterministyczne statusy pomieszczeń (`OK`, `Do ogarnięcia`, `Zaniedbane`), logika poza JSX.

## Etap 11 - Statystyki i wykresy - zrobione

* Recharts.
* Punkty w tygodniu dzień po dniu (poniedziałek–niedziela).
* Punkty użytkowników (ranking lub prosty wynik przy jednym użytkowniku).
* Podział punktów według kategorii.
* Najbardziej zaniedbane pomieszczenia.
* Najczęściej wykonywane zadania.
* Historia miesiąca (suma, liczba zadań, najlepsze dni, wykres).

## Etap 12 - Mobile polish i PWA

* Poprawki mobile.
* Dolna nawigacja, jeśli będzie potrzebna.
* Duże przyciski na mobile.
* Loading states.
* Empty states.
* Toast po wykonaniu zadania.
* Manifest PWA.
* Ikona aplikacji.
* Dodanie do ekranu głównego.
* Podstawowy offline/cache tylko jeśli nie komplikuje aplikacji.

## Później / parking

Nie implementować teraz. Przeniesione z aktywnych etapów technicznych:

* Deployment na VPS.
* Backup `pb_data` i instrukcja przywracania.
* Homelab deployment (produkcyjny Docker Compose, trwały wolumen).
* Reverse proxy (Caddy, Nginx albo Traefik).
* Dostęp przez LAN albo Tailscale.
* Opcjonalne AI / LLM do opisowych porad (algorytm nadal wybiera zadania deterministycznie).
* Mobile push.
