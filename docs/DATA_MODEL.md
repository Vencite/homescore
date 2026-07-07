# Model danych

Etap 3 tworzy pierwsze kolekcje PocketBase: `users`, `households` i `household_members`. Pozostałe kolekcje są nadal planem dla kolejnych etapów.

## users

Wbudowana kolekcja auth PocketBase.

Najważniejsze pola:

* `email`
* `name`
* pola auth zarządzane przez PocketBase

Użytkownik nie jest hardcodowany w logice aplikacji.

W etapie 3 konta użytkowników są tworzone ręcznie w panelu PocketBase przez superusera. Publiczna rejestracja nie jest włączona.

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

W etapie 3 użytkownik tworzy pierwsze gospodarstwo po zalogowaniu i zostaje jego ownerem.

## household_members

Członkostwo użytkownika w gospodarstwie.

Najważniejsze pola:

* `household`
* `user`
* `role` (`owner`, `member`)
* `active`

Relacje:

* łączy `users` z `households`

W etapie 3 dodanie kolejnych członków odbywa się ręcznie w panelu PocketBase.

## rooms

Pomieszczenia albo obszary domu.

Najważniejsze pola:

* `household`
* `name`
* `sort_order`
* `active`

## task_categories

Kategorie zadań.

Najważniejsze pola:

* `household`
* `name`
* `kind`
* `color`
* `counts_for_clean_score`

Planowane kategorie startowe: sprzątanie, gotowanie/jedzenie, zwierzęta, inne.

## tasks

Katalog zadań.

Najważniejsze pola:

* `household`
* `room`
* `category`
* `name`
* `description`
* `points`
* `task_type` (`quick`, `normal`, `large`, `seasonal`)
* `interval_days`
* `priority`
* `counts_for_weekly_goal`
* `active`
* `archived_at`

## task_logs

Historia wykonania zadań.

Najważniejsze pola:

* `household`
* `task`
* `user`
* `done_at`
* `points_snapshot`
* `note`

`points_snapshot` przechowuje punkty z momentu wykonania.

## weekly_goals

Cele tygodniowe gospodarstwa.

Najważniejsze pola:

* `household`
* `week_start`
* `points_target`
* `clean_points_target`

Tydzień zaczyna się w poniedziałek i kończy w niedzielę.

## Zasady widoczności danych

* Użytkownik widzi tylko dane gospodarstw, których jest aktywnym członkiem.
* Zadania są wspólne dla gospodarstwa.
* Wykonania są przypisane do konkretnego użytkownika.
* Zwykły użytkownik może dodawać wykonania.
* Edycja struktury zadań może być dostępna dla członków gospodarstwa albo ograniczona do roli `owner`.
* Drugie gospodarstwo powinno być możliwe bez zmiany modelu danych.
