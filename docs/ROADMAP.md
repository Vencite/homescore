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

## Etap 10 - Dashboard i widoki pomieszczeń

* Dashboard `Dzisiaj`.
* Sekcje: Najbardziej warto teraz zrobić, Szybkie punkty, Duże zadania.
* Kafelki pomieszczeń ze statusem, liczbą zaległych zadań, liczbą szybkich zadań i ostatnią aktywnością.
* Szczegół pomieszczenia z zadaniami, ostatnimi wykonaniami, zaległościami, szybkimi rzeczami i większymi rzeczami.

## Etap 11 - PWA i mobile polish

* Manifest PWA.
* Ikona aplikacji.
* Możliwość dodania do ekranu głównego telefonu.
* Dobre działanie na mobile.
* Dolna nawigacja.
* Duże przyciski do szybkiego odhaczania.
* Loading states.
* Empty states.
* Toast po wykonaniu zadania.
* Podstawowe offline/cache tylko jeśli nie komplikuje MVP.

## Etap 12 - Statystyki i wykresy

* Recharts.
* Punkty w tygodniu.
* Punkty użytkowników.
* Podział punktów według kategorii.
* Najbardziej zaniedbane pomieszczenia.
* Najczęściej wykonywane zadania.
* Historia miesiąca.

## Etap 13 - Backup i homelab deployment

* Produkcyjny Docker Compose.
* Trwały wolumen PocketBase.
* Instrukcja backupu `pb_data`.
* Instrukcja przywracania backupu.
* Reverse proxy: Caddy, Nginx albo Traefik.
* Dostęp przez LAN albo Tailscale.
* Nie wystawiać aplikacji publicznie jako domyślnej konfiguracji.
* HTTPS tylko jeśli wymagane przez docelowy sposób dostępu.

## Etap 14 - Opcjonalne AI do opisowych porad

* AI/LLM nie jest wymagane do działania aplikacji.
* Algorytm nadal wybiera zadania deterministycznie.
* AI może tylko zamienić gotowe dane i rekomendacje na bardziej naturalny opis.
* Przykład: `W tym tygodniu kuchnia trochę odstaje, ale większość zaległości to szybkie rzeczy. Najlepiej zacząć od zlewu, śmieci i mikrofali.`
* Etap całkowicie opcjonalny.
