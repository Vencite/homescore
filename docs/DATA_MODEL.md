# Model danych

Etap 4 tworzy docelowy szkielet kolekcji PocketBase pod zadania, historię i cele tygodniowe. Nadal nie ma tu pełnego CRUD w UI, punktacji tygodniowej ani rekomendacji, ale model i reguły dostępu są już odtwarzalne z migracji.

## users

Wbudowana kolekcja auth PocketBase.

Najważniejsze pola:

* `email`
* `name`
* `avatar` (pojedynczy plik JPG/PNG/WebP, max 5 MB; thumby `80x80f` i `160x160f`)
* pola auth zarządzane przez PocketBase

Konta użytkowników są nadal tworzone ręcznie w panelu PocketBase przez superusera. Publiczna rejestracja nie jest włączona.

Decyzja etapu 11 / HomeScore-UX task 2:

* `users.listRule` i `users.viewRule` dopuszczają odczyt własnego rekordu oraz aktywnych członków tego samego gospodarstwa, żeby `expand=user` w historii i statystykach zwracał czytelne `name`/`avatar` zamiast surowego id.
* `users.updateRule` pozostaje samoobsługowe (`id = @request.auth.id`).

## households

Gospodarstwo domowe.

Najważniejsze pola:

* `name`
* `created_by`
* `created`
* `updated`

Relacje:

* ma wielu członków przez `household_members`
* ma pokoje, kategorie, zadania, wykonania i cele tygodniowe

Użytkownik po zalogowaniu może utworzyć pierwsze gospodarstwo i zostaje jego ownerem.

## household_members

Członkostwo użytkownika w gospodarstwie.

Najważniejsze pola:

* `household`
* `user`
* `role` (`owner`, `member`)
* `active`

Relacje:

* łączy `users` z `households`

Dodanie kolejnych członków nadal odbywa się ręcznie w panelu PocketBase.

## rooms

Pomieszczenia albo obszary domu.

Najważniejsze pola:

* `household`
* `name`
* `icon`
* `sort_order`
* `is_active`

Relacje:

* każde pomieszczenie należy do jednego `household`

Decyzja HomeScore-UX task 3:

* `icon` jest edytowalny w UI przy tworzeniu i edycji pomieszczenia (`/ustawienia/pomieszczenia`). Formularz oferuje stały zestaw emoji oraz opcję `Brak` (czyszczenie do pustego ciągu). Wartość jest opcjonalna — bez ikony wiersze używają domyślnego `⌂`.

## task_categories

Kategorie zadań.

Najważniejsze pola:

* `household` opcjonalne
* `name`
* `kind`
* `sort_order`
* `is_active`

Obsługiwane `kind`:

* `cleaning`
* `cooking`
* `pets`
* `other`

Decyzja etapu 4:

* `household` jest opcjonalne.
* Rekord z pustym `household` jest globalnym seedem współdzielonym między gospodarstwami.
* Etap 4 nie dodaje jeszcze przykładowych seedów. Model tylko je dopuszcza.
* Globalne seedy są read-only z poziomu zwykłego klienta i mogą być dodawane tylko administracyjnie albo przez przyszłą migrację seedującą.

Decyzja etapu 5 (patch):

* `sort_order` w `rooms` i `task_categories` jest opcjonalne. Domyślna wartość `0` oznacza naturalną kolejność. Wymóg `required` został zdjęty, ponieważ PocketBase traktuje `required` dla pola liczbowego jako wymóg wartości niezerowej, co blokowało tworzenie rekordu z domyślnym zerem.

## tasks

Katalog zadań.

Najważniejsze pola:

* `household`
* `room`
* `category`
* `name`
* `description`
* `points`
* `task_type` (`quick`, `normal`, `big`, `seasonal`)
* `cadence_type` (`interval`, `on_demand`)
* `interval_days` (opcjonalne; wymagane tylko gdy `cadence_type = interval`)
* `counts_toward_weekly_goal`
* `priority`
* `is_active`
* `archived_at`
* `created_by`

Relacje:

* zadanie należy do jednego `household`
* zadanie wskazuje jedno `room`
* zadanie wskazuje jedną `task_category`

Decyzja etapu 4:

* Twarde kasowanie zadań z API klienta jest wyłączone.
* Soft delete to kombinacja `is_active = false` oraz opcjonalnego `archived_at`.
* `priority` jest opcjonalną liczbą całkowitą. Etap 4 nie narzuca jeszcze skali biznesowej ponad to, że większa wartość może oznaczać wyższy priorytet.

Decyzja etapu 5:

* `points` dopuszcza wartości ułamkowe (np. `0.25`, `0.5`), żeby wspierać drobne szybkie zadania.
* Tworzenie, edycja i archiwizacja `tasks` jest dostępna dla każdego aktywnego członka gospodarstwa (nie tylko `owner`). Reguły wciąż wymagają, by `room` i `category` należały do tego samego gospodarstwa co zadanie, a `household` był niezmienny przy edycji.

Decyzja etapu 9:

* `cadence_type` rozróżnia zadania cykliczne (`interval`) od wykonywanych na żądanie (`on_demand`).
* Dla `cadence_type = on_demand` pole `interval_days` nie jest wymagane i może być puste; takie zadanie nigdy nie staje się zaległe (otrzymuje neutralny status `na żądanie`) i nie pojawia się w widoku `/zalegle`.
* Zmiana dotyczy wyłącznie statusu i widoczności — punkty, cel tygodniowy i historia wykonań działają tak samo dla obu typów kadencji.

## task_logs

Historia wykonania zadań.

Najważniejsze pola:

* `household`
* `task`
* `user`
* `completed_at`
* `points_snapshot`
* `task_name_snapshot`
* `note`

`points_snapshot` i `task_name_snapshot` przechowują stan zadania z momentu wykonania, więc historia nie zależy od późniejszych zmian w rekordzie `tasks`.

Decyzja etapu 6:

* `points_snapshot` dopuszcza wartości ułamkowe (zgodnie z `tasks.points` od etapu 5).
* `createRule` wymaga, by zadanie było aktywne (`is_active = true`) i niezarchiwizowane (`archived_at = ""`).
* `deleteRule` pozwala aktywnemu członkowi gospodarstwa usunąć tylko własny wpis (`user = @request.auth.id`).
* Brak `updateRule` — snapshotty i pozostałe pola są niezmienne z poziomu API klienta po utworzeniu.

## weekly_goals

Cele tygodniowe gospodarstwa.

Najważniejsze pola:

* `household`
* `week_start`
* `target_points`
* `include_categories`

Tydzień biznesowo zaczyna się w poniedziałek i kończy w niedzielę. `week_start` przechowuje datę poniedziałku danego tygodnia. Etap 7 normalizuje `week_start` do poniedziałku (`date-fns startOfWeek(weekStartsOn: 1)`) przy pobieraniu i zapisie celu.

Decyzja HomeScore-UX task 1:

* `week_start` zapisywany jest jako data PocketBase w postaci `YYYY-MM-DD 00:00:00.000Z` (frontend dokłada sufiks czasu przed wysłaniem i filtruje po kluczu `yyyy-MM-dd`). Bez tego sufiksu PocketBase odrzuca zapis polem typu `date` błędem 400, mimo że UI nadal operuje na samej dacie.

Decyzja etapu 7:

* `target_points` dopuszcza wartości ułamkowe (zmiana względem etapu 4, gdzie pole było liczbą całkowitą), żeby cel tygodniowy mógł pasować do ułamkowych `points_snapshot`.
* `createRule` pozwala każdemu aktywnemu członkowi gospodarstwa utworzyć cel (zmiana względem etapu 4, gdzie był to tylko `owner`).
* `updateRule` pozwala każdemu aktywnemu członkowi gospodarstwa zmienić cel przy niezmiennym `household` (zmiana względem etapu 4, gdzie był to tylko `owner`).
* `deleteRule` pozostaje rolą `owner`.
* Unikalny indeks `idx_weekly_goals_household_week_start` na `(household, week_start)` gwarantuje brak duplikatów celu dla tego samego tygodnia — aplikacja robi upsert (znajdź istniejący rekord, aktualizuj; utwórz, jeśli nie istnieje).

## Zasady widoczności danych

* Użytkownik widzi tylko dane gospodarstw, których jest aktywnym członkiem.
* W kolekcji `users` użytkownik widzi siebie oraz aktywnych członków własnego gospodarstwa; nie widzi użytkowników obcych gospodarstw.
* `rooms`, `tasks`, `task_logs` i `weekly_goals` są widoczne tylko w obrębie własnych gospodarstw.
* `task_categories` są widoczne z własnych gospodarstw oraz jako globalne seedy z pustym `household`.
* Zadania są wspólne dla gospodarstwa.
* Wykonania są przypisane do konkretnego użytkownika.
* Zwykły użytkownik może dodawać wykonania tylko dla siebie i tylko do zadań ze swojego gospodarstwa.
* Zwykły użytkownik nie może dopisywać wykonania komuś innemu.
* Zwykły użytkownik nie może dopisywać wykonania do zadania z obcego gospodarstwa.
* Edycja struktury `weekly_goals` (tworzenie i aktualizacja celu) jest dostępna dla każdego aktywnego członka gospodarstwa (etap 7). Twarde usuwanie `weekly_goals` oraz `rooms` i `task_categories` pozostaje rolą `owner`.
* Tworzenie i edycja `rooms` oraz `task_categories` (własnych gospodarstwa) jest dostępna dla każdego aktywnego członka gospodarstwa (etap 5, patch). Edycja globalnych kategorii (`household = ""`) jest zablokowana z poziomu API klienta.
* Tworzenie, edycja i archiwizacja `tasks` jest dostępna dla każdego aktywnego członka gospodarstwa (etap 5). Reguły zachowują `created_by = auth.id` przy tworzeniu, weryfikują przynależność `room` i `category` do tego samego gospodarstwa oraz blokują zmianę `household` przy edycji.
* Korekty `task_logs` pozostają poza API klienta (brak `updateRule`). Usuwanie własnego wpisu jest dozwolone od etapu 6 (`deleteRule`: aktywny członek gospodarstwa i `user = auth.id`).
* Drugie gospodarstwo jest wspierane bez zmiany modelu danych.

## Odtworzenie od zera

1. Uruchom PocketBase:

```bash
docker compose up -d pocketbase
```

2. Wykonaj migracje:

```bash
docker compose exec pocketbase /pb/pocketbase migrate up
```

3. Sprawdź w panelu `http://localhost:8090/_/`, że istnieją kolekcje:

* `users`
* `households`
* `household_members`
* `rooms`
* `task_categories`
* `tasks`
* `task_logs`
* `weekly_goals`

Migracje źródłowe:

* `pocketbase/pb_migrations/1783431000_stage3_auth_households.js`
* `pocketbase/pb_migrations/1783518000_stage4_task_model.js`
* `pocketbase/pb_migrations/1783604400_stage5_task_catalog.js`
* `pocketbase/pb_migrations/1783604401_stage5b_refs_member_rules.js`
* `pocketbase/pb_migrations/1783604402_stage5c_sort_order_optional.js`
* `pocketbase/pb_migrations/1783690800_stage6_task_logs_rules.js`
* `pocketbase/pb_migrations/1783800000_stage7_weekly_goals_rules.js`
* `pocketbase/pb_migrations/1783886400_users_avatar_household_visibility.js`
* `pocketbase/pb_migrations/1783900100_stage9_task_cadence_type.js`

## Jak zweryfikować reguły dostępu

Najprostszy wariant to dwa konta użytkowników i dwa gospodarstwa:

1. Utwórz w panelu PocketBase dwóch użytkowników, np. `owner-a@example.com` i `member-b@example.com`.
2. Utwórz dwa gospodarstwa i odpowiednie rekordy w `household_members`, tak aby:
   * użytkownik A był `owner` w gospodarstwie A,
   * użytkownik B był `member` w gospodarstwie A,
   * użytkownik B miał osobne gospodarstwo B albo nie był członkiem innego gospodarstwa.
3. Zaloguj się tokenem użytkownika A i utwórz rekordy w `rooms`, `task_categories`, `tasks`, `weekly_goals`.
4. Sprawdź, że użytkownik B:
   * widzi dane gospodarstwa A, jeśli jest jego członkiem,
   * nie widzi rekordów gospodarstwa, do którego nie należy,
   * nie może tworzyć `weekly_goals` dla gospodarstwa, do którego nie należy,
   * może tworzyć, edytować i usuwać `rooms`, `task_categories` i `tasks` w swoim gospodarstwie jako zwykły członek (tworzenie/edycja `weekly_goals` od etapu 7, usuwanie `weekly_goals` nadal tylko `owner`),
   * może utworzyć `task_logs` tylko z `user = własne_id`,
   * dostaje błąd przy próbie utworzenia `task_logs` z `user = cudze_id`,
   * dostaje błąd przy próbie utworzenia `task_logs` dla zadania spoza swojego gospodarstwa,
   * dostaje błąd przy próbie utworzenia `task_logs` dla zadania zarchiwizowanego lub nieaktywnego,
   * może usunąć tylko własny wpis `task_logs` (etap 6),
   * nie może usunąć wpisu `task_logs` innego członka gospodarstwa.

Minimalny zestaw endpointów do ręcznej weryfikacji:

* `GET /api/collections/tasks/records`
* `GET /api/collections/weekly_goals/records`
* `POST /api/collections/tasks/records`
* `POST /api/collections/task_logs/records`
* `DELETE /api/collections/task_logs/records/{id}`
