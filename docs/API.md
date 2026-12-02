# HomeScore REST API

[Kontrakt OpenAPI](openapi.yaml). Lokalna walidacja kontraktu, tabel i rejestracji tras: `cd backend && go test ./cmd/homescore -run TestAPIContract`.

Używaj adresu instancji, np. `https://homescore.example.test`, z prefiksem `/api`. W LAN lub Tailscale korzystaj z prywatnego HTTPS. Sposób uruchomienia opisuje [README](../README.md). Istniejące ścieżki i nazwy pól pozostają częścią kontraktu. Klient powinien tolerować nowe pola odpowiedzi. Zmiany niezgodne wymagają osobnego kontraktu wersjonowanego.

## Uwierzytelnianie i uprawnienia

- Integracja wysyła `Authorization: Bearer <token>`. Utwórz nazwany token w **Ustawienia → API i integracje**. Skopiuj go przy tworzeniu i przechowuj w sekrecie aplikacji. Baza zapisuje SHA-256 sekretu. Usunięcie konta, reset hasła i restore unieważniają tokeny. Token może mieć termin wygaśnięcia.
- Przeglądarka wysyła cookie `homescore_session`. Po zalogowaniu pobierz swoje ID z `GET /api/session` i wysyłaj je jako `X-HomeScore-User` przy chronionych zapisach, w tym przy wylogowaniu. Na chronionym odczycie nagłówek jest opcjonalny. Serwer odrzuca jego niezgodność z sesją. Kontrola żądań cross-site obowiązuje również dla klientów Bearer.
- Na trasach obsługujących Bearer obecność nagłówka Authorization wybiera uwierzytelnianie tokenem. Błędny token dostaje 401 nawet z ważnym cookie. Przy Bearer `X-HomeScore-User` jest opcjonalny i niezgodność zwraca 403. Trasy zastrzeżone dla sesji nie przyjmują tokenu.
- Każdy token otrzymuje `read`. Scope zapisu trzeba jawnie zaznaczyć. Rola administratora tokenu nie rozszerza. Prawa sesji podano w tabelach.

| Scope | Uprawnienia Bearer |
| --- | --- |
| `read` | Własna tożsamość i gospodarstwo, wspólny katalog i słowniki, historia, wynik, cel, sugestie |
| `completions:write` | Zapis, korekta i usunięcie własnego wykonania |
| `catalog:write` | Zapis zadań, kategorii i pomieszczeń oraz usunięcie kategorii zgodnie z jej regułami |
| `goals:write` | Ustawienie celu tygodnia |
| Tylko sesja | Tokeny, domownicy, profil i awatary, preferencje gospodarstwa, logowanie, konfiguracja i wszystkie operacje administracyjne |

## Format odpowiedzi

Pola JSON zapisuj z `Content-Type: application/json`. Nieznane pola są błędem. Limit zwykłego JSON to 64 KiB. Multipart i obraz są opisane przy profilu. Sukces zwraca 200, operacje bez treści zwracają JSON `null`. Listy bez dopasowań zwracają `[]`. ID to nieprzezroczyste napisy. Daty kalendarzowe mają format `YYYY-MM-DD`, godziny i znaczniki czasu format RFC 3339. Punkty są liczbami. Metoda HEAD dla tras GET ma tę samą autoryzację i nagłówki, z pustym body. Pobieranie ZIP wymaga GET.

| HTTP | `code` | Znaczenie |
| --- | --- | --- |
| 400 | `invalid_request` | Błędne pola, daty lub ograniczenia zasobu |
| 401 | `unauthenticated` | Brak ważnej sesji lub tokenu, błędne logowanie |
| 403 | `forbidden` | Uprawnienia, niezgodna tożsamość Bearer lub żądanie z obcej witryny |
| 404 | `not_found` | Brak trasy lub dostępnego zasobu, w tym cudzy wpis przy korekcie i usuwaniu |
| 405 | `method_not_allowed` | Metoda nieobsługiwana. Nagłówek `Allow` wymienia dostępne metody |
| 409 | `idempotency_conflict` | Ten sam klucz zapisu użyty z inną treścią |
| 409 | `conflict` | Ponowna konfiguracja lub niedostępne zadanie albo referencja |
| 412 | `session_changed` | `X-HomeScore-User` różni się od sesji lub brakuje go przy zapisie |
| 415 | `unsupported_media_type` | Endpoint JSON otrzymał inny typ treści |
| 422 | `early_confirmation_required` | Zapis katalogowy wymaga potwierdzenia minimalnego odstępu |
| 429 | `rate_limited` | Limit prób logowania |
| 500 | `internal_error` | Błąd serwera bez szczegółów wewnętrznych |

```json
{"code":"forbidden","message":"Token nie ma dostępu do tej operacji."}
```

W przykładach pominięto część pól dłuższych odpowiedzi. Do każdej trasy chronionej stosują się również wspólne błędy uwierzytelniania i walidacji.

## Sesja, profile i dostęp

Dane konta `name`, `email`, `password` są wymaganymi napisami. Imię ma do 120 znaków, email do 254, hasło co najmniej 12 znaków i do 72 bajtów. Role to `owner` i `member`. Usunięcie domownika odbiera dostęp i zachowuje historię. Reset hasła kończy sesje i odwołuje tokeny danego konta.

| Żądanie | Dostęp i parametry | Odpowiedź i skutki |
| --- | --- | --- |
| `GET /api/session` | Publiczne z cookie lub Bearer `read`. Bez body | `{"needsSetup":true}` dla pustej instancji, `{"needsSetup":false}` dla gościa, albo `{"user":{"id":"u","name":"Ada","role":"owner"},"household":{"id":"home","name":"Dom"}}`. Sesja może zawierać email i wersję awatara |
| `POST /api/setup` | Jednorazowe, publiczne bez Bearer. `{"name":"Ada","email":"a@example.test","password":"example-pass-123","household":"Dom"}`, nazwa gospodarstwa do 120 znaków | Obiekt użytkownika `{"id":"u","email":"a@example.test","name":"Ada","role":"owner"}`, tworzy gospodarstwo i ustawia cookie. Przy ponowieniu 409 |
| `POST /api/login` | Publiczne bez Bearer. `{"email":"a@example.test","password":"example-pass-123","remember":true}`, `remember` domyślnie false | `null` i cookie. Sesja 12 godzin, zapamiętana 30 dni. 401 lub 429 |
| `POST /api/logout` | Cookie zgodne z nagłówkiem użytkownika przy aktywnej sesji. Bez body | `null`, usuwa bieżącą sesję i cookie |
| `GET /api/members` | Aktywna sesja. Bez body | `[{"id":"u","user":"u","role":"owner","household":"home","active":true,"expand":{"user":{"id":"u","email":"a@example.test","name":"Ada","role":"owner","avatar":null}}}]`, administrator pierwszy |
| `POST /api/members` | Administrator. `{"name":"Ola","email":"o@example.test","password":"example-pass-123"}` | Obiekt użytkownika z ID i rolą `member`. Tworzy konto bez logowania |
| `PUT /api/members/{id}/password` | Administrator. `{"password":"example-pass-456"}` | `null`. Reset i unieważnienie dostępu tymczasowego. 404 dla niedostępnego konta |
| `DELETE /api/members/{id}` | Administrator, ID domownika. Bez body | `null`, zachowuje stare wykonania. 400 przy próbie usunięcia administratora, 404 dla niedostępnego konta |
| `PATCH /api/profile` | Własna sesja. Multipart `name=Ada` i opcjonalnie `avatar=@photo.png` | `null`, zmienia imię i opcjonalnie wersję awatara |
| `PATCH /api/members/{id}/profile` | Własna sesja dla swojego ID albo administrator dla aktywnego domownika. Ten sam multipart | `null`, zmienia profil wskazanego konta |
| `GET /api/avatars/{id}/{version}` | Aktywna sesja. ID użytkownika i wersja z profilu | Dane obrazu z jego typem MIME, 404 jeśli wersja nie pasuje |
| `PUT /api/household/preferences` | Administrator. `{"category":"cooking"}`, ID aktywnej kategorii lub pusty napis | `null`. Aktualny wybór jest dostępny w `/api/scores`. Pusty napis wyłącza dodatkowy wynik |

Multipart wymaga imienia. Opcjonalny obraz ma format PNG, JPEG lub WebP i maksymalnie 5 MiB. Pominięcie pliku zachowuje bieżący awatar.

## Tokeny

| Żądanie | Dostęp i parametry | Odpowiedź i skutki |
| --- | --- | --- |
| `GET /api/tokens` | Własna sesja. Bez body | `[{"id":"tok","name":"Hermes","scopes":["read","completions:write"],"issued":"2026-12-01T10:00:00Z","expires":null}]`. Najnowsze na początku, bez sekretów |
| `POST /api/tokens` | Własna sesja. `{"name":"Hermes","scopes":["completions:write"],"expires":"2027-01-01T12:00:00Z"}`. Nazwa 1–80 znaków, opcjonalne scope, opcjonalna przyszła data wygaśnięcia | Obiekt z listy plus jednorazowe pole `token` zawierające 64 znaki hex. Kolejne utworzenie nie odwołuje innych tokenów |
| `DELETE /api/tokens/{id}` | Własna sesja, ID własnego tokenu. Bez body | `null`, odwołuje wskazany token. 404 dla nieznanego lub cudzego ID |

## Katalog

Sesja każdego aktywnego domownika może odczytywać i zapisywać katalog. W przypadku Bearer odczyty wymagają `read`, zapisy `catalog:write`.

- Zadanie wymaga przy tworzeniu `name` (1–160), `category` (ID) i `points` (liczba ( (0,100] )). Opcjonalne: `room` (ID albo `""`, domyślnie brak), `description` (do 2000 znaków), `aliases` (do 300), `task_type` (`quick`, `normal` domyślnie, `big`, `seasonal`), `cadence_type` (`interval` domyślnie, `on_demand`), `interval_days` (1–36500 dla cyklicznego, domyślnie 7, dla na żądanie 0), `min_gap_days` (0–36500), `estimated_minutes` (0–1440, 0 to brak szacunku), `priority` (0–1000000), `counts_toward_weekly_goal` (domyślnie true), `is_active` (domyślnie true), `needs_done` (domyślnie false, dotyczy zadań na żądanie). Napisy opcjonalne zaczynają jako puste, wartości całkowite bez podanej wartości zaczynają od zera z wyjątkiem interwału. W PATCH pominięte pola pozostają bez zmian, z uwzględnieniem przeliczenia interwału przy zmianie typu.
- Pokój i kategoria wymagają przy tworzeniu `name` (1–120). Kategoria wymaga `kind` z wartości `cleaning`, `cooking`, `pets`, `other`. Opcjonalne `icon` (napis do 64 bajtów, domyślnie pusty), `sort_order` (liczba całkowita, 0), `is_active` (boolean, true). PATCH przyjmuje pola opcjonalnie. Kategoria wbudowana zachowuje rodzaj. Kategoria `other` pozostaje aktywnym zasobem domyślnym.

| Żądanie przykładowe | Parametry i skutek | Odpowiedź przykładowa |
| --- | --- | --- |
| `GET /api/tasks?all=true&q=okno` | `all=true` obejmuje archiwum. `q` szuka fragmentu nazwy, aliasów lub opisu bez rozróżniania wielkości liter, z normalizacją białych znaków. Aktywne najpierw, potem nazwa i ID | `[{"id":"t","name":"Umyć okno","points":2,"is_active":true,"statusInfo":{"status":"no_history"}}]` |
| `GET /api/tasks/{id}?all=true` | ID, opcjonalne `all=true` dla archiwum | Obiekt zadania jak na liście, 404 jeśli niedostępne |
| `POST /api/tasks` | `{"name":"Okno","category":"cleaning","points":2}` | Obiekt nowego zadania `{"id":"t","name":"Okno","points":2}` |
| `PATCH /api/tasks/{id}` | `{"is_active":false}` archiwizuje, true przywraca, `needs_done` oznacza potrzebę wykonania | Obiekt po zmianie `{"id":"t","is_active":false}` |
| `GET /api/categories?all=true` | Opcjonalne `all=true` obejmuje wyłączone. Aktywne najpierw, potem kolejność, nazwa i ID | `[{"id":"cleaning","name":"Sprzątanie","kind":"cleaning","icon":"","sort_order":1,"is_active":true,"builtin":true}]` |
| `GET /api/categories/{id}` | ID, opcjonalne `all=true` obejmuje wyłączone | Obiekt kategorii jak na liście, 404 po usunięciu |
| `POST /api/categories` | `{"name":"Ogród","kind":"other","icon":"leaf"}` | `{"id":"c","name":"Ogród","kind":"other","icon":"leaf","sort_order":0,"is_active":true,"builtin":false}` |
| `PATCH /api/categories/{id}` | `{"name":"Rośliny"}` | Obiekt po zmianie `{"id":"c","name":"Rośliny"}` |
| `DELETE /api/categories/{id}` | Przenosi zadania do `other`, czyści preferencję, zachowuje snapshoty. 404 dla `other` i usuniętej kategorii | `null` |
| `GET /api/rooms?all=true` | Opcjonalne `all=true` obejmuje wyłączone. Aktywne najpierw, potem kolejność, nazwa i ID | `[{"id":"r","name":"Salon","icon":"sofa","sort_order":0,"is_active":true}]` |
| `GET /api/rooms/{id}` | ID, opcjonalne `all=true` obejmuje wyłączone | Obiekt jak na liście lub 404 |
| `POST /api/rooms` | `{"name":"Salon","icon":"sofa"}` | `{"id":"r","name":"Salon","icon":"sofa","sort_order":0,"is_active":true}` |
| `PATCH /api/rooms/{id}` | `{"is_active":false}` wyłącza, true przywraca | Obiekt po zmianie `{"id":"r","is_active":false}` |

Zadania zwracają m.in. `expand.room`, `expand.category`, `archived_at`, `created_by` i wyliczone `statusInfo`. Ostatnie wykonanie jest wspólne dla gospodarstwa. Statusy to `no_history`, `ok`, `due`, `needed` i `on_demand`. Zmiana katalogu nie zmienia zapisanych wykonań.

## Dziennik, wyniki i cele

Domyślna data wykonania pochodzi ze strefy instancji, zwykle `Europe/Warsaw`. `week_start` to poniedziałek tygodnia rozliczenia. Można go podać niezależnie od daty wykonania. Planowane wpisy z przyszłą datą nie liczą się do dnia wykonania. Wynik tygodnia uwzględnia przypisany tydzień, historia miesiąca datę wykonania.

| Żądanie | Dostęp i parametry | Odpowiedź i skutki |
| --- | --- | --- |
| `GET /api/completions?category=cleaning` | Sesja lub `read`. Opcjonalne filtry `category`, `room`, `task`, `user` to ID. `dateFrom`, `dateTo` są włączne. `week_start` to poniedziałek. Filtr kategorii korzysta z historycznego ID | `[{"id":"e","task":"t","completed_at":"2026-12-01","week_start":"2026-11-30","points_snapshot":2,"task_name_snapshot":"Okno","source":"catalog","planned":false}]`. Malejąco według daty i czasu zapisu. Widoczne wykonania wspólne, Bearer pomija email |
| `GET /api/completions/{id}` | Sesja lub `read`. ID także cudzego wpisu | Obiekt jak na liście z polami `is_mine`, `is_today`, `counts_toward_goal`, `user`, `note`, `created`, `expand` lub 404 |
| `POST /api/completions` | Sesja lub `completions:write`. Katalogowe `{"task":"t","idempotency_key":"key1"}`. Jednorazowe `{"name":"Pomalowałem drzwi","points":3,"idempotency_key":"key2"}`. Opcjonalne `completed_at`, `week_start`, `note` do 2000, `confirm_early` domyślnie false. Dla jednorazowego opcjonalne także `category` (domyślnie `other`) i `room` (bez pokoju) | Obiekt nowego wykonania. Zadanie katalogowe samodzielnie ustala punkty i kategorię. Wpis jednorazowy wymaga nazwy do 160 znaków i dodatnich punktów. 422 przy minimalnym odstępie |
| `PATCH /api/completions/{id}` | Sesja lub `completions:write`, własny wpis. `{"completed_at":"2026-12-01","week_start":"2026-11-30","note":"Sprawdzono"}`. Data wymagana, pominięty tydzień jest na nowo liczony z daty. Pominięta notatka jest czyszczona. Tylko jednorazowe dopuszczają też `name`, `points`, `category`, `room` | Obiekt po korekcie, 404 dla cudzych wpisów. Dane katalogowe ze snapshotu pozostają zapisane |
| `DELETE /api/completions/{id}` | Sesja lub `completions:write`, własne ID. Bez body | `null`, 404 dla cudzych lub już usuniętych. Klucz idempotencji pozostaje wykorzystany |
| `GET /api/scores?week=2026-11-30` | Sesja lub `read`. Domyślnie bieżący tydzień | `{"today":"2026-12-01","weekStart":"2026-11-30","weekEnd":"2026-12-06","target":20,"members":{},"additionalPoints":{},"excludedCategory":"cooking","excludedCategoryName":"Gotowanie"}`. Zwraca też `month`, `monthEnd`, `week`, `monthly`, `categories`, `daily`, `topTasks`. Sumy mają `points`, `goalPoints`, `withoutCooking`, `tasksCount`. Dodatkowy wynik ma sumy według ID domowników |
| `GET /api/weekly-goals/{week}` | Sesja lub `read`, poniedziałek | `null` gdy brak jawnego celu, inaczej obiekt celu jak przy PUT. Wynik rozlicza domyślnie 20 pkt |
| `PUT /api/weekly-goals/{week}` | Sesja domownika lub `goals:write`. `{"target_points":32}`, wymagana liczba 0–10000 | `{"id":"2026-11-30","week_start":"2026-11-30","target_points":32,"created":"2026-12-01T10:00:00Z","updated":"2026-12-01T10:00:00Z"}`. Ustawia wspólną wartość celu na osobę |
| `GET /api/recommendations?minutes=15` | Sesja lub `read`. `minutes` opcjonalne 5, 15, 30, bez parametru brak limitu | `[{"task":{"id":"t","name":"Okno"},"reasons":["brak historii"]}]`. Ranking serwera. Limit minut wyklucza zadania bez szacunku |

Klucz idempotencji to wymagany napis do 128 znaków. Po utracie odpowiedzi ponów z tym samym kluczem i identyczną treścią. Kolejny zamierzony wpis używa nowego klucza. Ten sam klucz z inną treścią zwraca 409, a powtórzenie oryginału po usunięciu wpisu zwraca 404. Na 422 można po świadomej decyzji powtórzyć żądanie z tym samym kluczem i `confirm_early:true`. Idempotencja w tej postaci dotyczy wyłącznie POST wykonań. Do celu wchodzą tylko kwalifikowane punkty. Dodatkowy wynik sumuje punkty poza wskazanym historycznym ID kategorii.

## Przykłady curl

Ustaw `BASE_URL` i `TOKEN` w prywatnej konfiguracji. Przykłady wymagają `jq` do odczytu identyfikatorów i `openssl` do generowania kluczy. Do tworzenia danych użyj tokenu z `catalog:write` i `completions:write`.

```bash
hs() { curl --fail-with-body -sS -H "Authorization: Bearer $TOKEN" "$@"; }
hs "$BASE_URL/api/categories"
hs "$BASE_URL/api/rooms"
hs "$BASE_URL/api/tasks"
hs --get --data-urlencode 'q=okno' "$BASE_URL/api/tasks"

category=$(hs --json '{"name":"Ogród","kind":"other"}' "$BASE_URL/api/categories" | jq -er .id)
hs -X PATCH --json '{"icon":"leaf"}' "$BASE_URL/api/categories/$category"
room=$(hs --json '{"name":"Taras"}' "$BASE_URL/api/rooms" | jq -er .id)
hs -X PATCH --json '{"icon":"flower"}' "$BASE_URL/api/rooms/$room"
task=$(hs --json "{\"name\":\"Podlać rośliny\",\"category\":\"$category\",\"room\":\"$room\",\"points\":2}" "$BASE_URL/api/tasks" | jq -er .id)
hs -X PATCH --json '{"estimated_minutes":5}' "$BASE_URL/api/tasks/$task"
key=$(openssl rand -hex 16)
entry=$(hs --json "{\"task\":\"$task\",\"idempotency_key\":\"$key\"}" "$BASE_URL/api/completions" | jq -er .id)
key=$(openssl rand -hex 16)
hs --json "{\"name\":\"Pomalowałem drzwi\",\"points\":3,\"idempotency_key\":\"$key\"}" "$BASE_URL/api/completions"
today=$(hs "$BASE_URL/api/scores" | jq -er .today)
week=$(hs "$BASE_URL/api/scores" | jq -er .weekStart)
hs -X PATCH --json "{\"completed_at\":\"$today\",\"week_start\":\"$week\",\"note\":\"Zrobione rano\"}" "$BASE_URL/api/completions/$entry"
hs "$BASE_URL/api/completions?category=$category"
hs "$BASE_URL/api/scores?week=$week"
hs "$BASE_URL/api/weekly-goals/$week"
hs "$BASE_URL/api/recommendations?minutes=15"
hs -X DELETE "$BASE_URL/api/completions/$entry"

# 403 forbidden, zarządzanie tokenami wymaga sesji.
hs "$BASE_URL/api/tokens"
```

## Kopie zapasowe i diagnostyka

Trasy pod `/api/admin` wymagają aktywnej sesji właściciela (`owner`). Goście, domownicy i integracje Bearer mają zablokowany dostęp, również gdy właściciel wystawił token ze wszystkimi zakresami. Obowiązują te same reguły cross-origin co w pozostałym API. Przy zapisie `X-HomeScore-User` jest wymagany i musi wskazywać użytkownika sesji. Przy odczycie ten nagłówek jest opcjonalny. Wszystkie odpowiedzi mają `Cache-Control: no-store`.

| Metoda i trasa | Wejście | Odpowiedź 200 i skutki operacji |
| --- | --- | --- |
| `GET /api/admin/backups` | Bez parametrów | Status, ustawienia i lista kopii. Odczyt nie tworzy snapshotu. |
| `POST /api/admin/backups` | Bez treści | Metadane nowej kopii ręcznej. Tworzy i weryfikuje snapshot SQLite, następnie wykonuje retencję. |
| `PUT /api/admin/backup-settings` | `application/json`, pełny obiekt `config` z opisanymi niżej polami | Zapisuje ustawienia i zwraca zaakceptowany obiekt `config`. Harmonogram odczytuje je najpóźniej przy kolejnym sprawdzeniu, co minutę. |
| `GET /api/admin/backups/{id}/zip` | `id` z listy kopii, 24 małe cyfry szesnastkowe | Strumień `application/zip` i `Content-Disposition: attachment; filename="homescore-backup-YYYYMMDD-HHMMSS.zip"`. Weryfikuje SHA-256 źródła i przesyła `homescore.sqlite`, `manifest.json` i `README.txt`. Kopia jest chroniona przed retencją w trakcie przesyłania. |
| `GET /api/admin/diagnostics` | Bez parametrów | Tablica maksymalnie 100 zredagowanych zdarzeń z 30 dni, od najnowszego. |
| `GET /api/admin/diagnostics/download` | Bez parametrów | Te same zdarzenia w kolejności zapisu jako `application/json` z `Content-Disposition: attachment; filename="homescore-diagnostyka.json"`. |

### Pola statusu kopii

- `config` z polami `enabled` (boolean), `time` (`HH:mm` w strefie instancji), `daily`, `manual`, `preUpdate` (liczby całkowite od 1 do 365) oraz `budgetMiB` i `reserveMiB` (liczby całkowite od 1 do 1048576). Domyślne wartości to `true`, `03:00`, `14`, `5`, `3`, `1024` i `64`. Nieznane pola JSON są odrzucane.
- `backups` od najstarszej kopii, `bytes` z ich łącznym rozmiarem SQLite oraz `timezone` z nazwą strefy instancji. Przy przekroczonym budżecie chronionych kopii pojawia się `problem`.
- `lastSuccess` i `next` z czasem RFC 3339 lub `null`. `last` to `null` albo obiekt `{time, kind, outcome, message}` ostatniej próby. `outcome` przyjmuje `ok` lub `error`.

Każda pozycja kopii zawiera `format` (obecnie `1`), `id`, `created` (UTC), `kind` (`daily`, `manual`, `pre-update`), `appVersion`, `schema`, `bytes`, `sha256`, `verification` (`ok`) i boolean `pinned`. Manifest ZIP ma te same pola bez `pinned`. Zdarzenie diagnostyczne ma pola `time` (UTC), `level` (`info` lub `error`), `module`, `id` i `message`. ZIP jest niezaszyfrowany i zawiera prywatne dane.

### Błędy i ponawianie

Odpowiedzi błędów mają format JSON `{code, message}`.

- `400 invalid_request` dla nieprawidłowego JSON lub ustawień i `415 unsupported_media_type` dla zapisu ustawień bez `application/json`.
- `401 unauthenticated` bez aktywnej sesji, `403 forbidden` przy braku uprawnień lub zapisie cross-origin oraz `412 session_changed` przy niezgodności `X-HomeScore-User`.
- `404 not_found` dla nieznanego albo nieprawidłowego identyfikatora kopii.
- `409 maintenance_busy` gdy blokadę trzyma inna operacja konserwacyjna lub trwa pobieranie. Można ponowić po zakończeniu bieżącej operacji. Po niejednoznacznym błędzie sieci podczas `POST` odśwież listę przed ponowieniem, żeby nie tworzyć kolejnej kopii.
- `409 backup_budget_exceeded` gdy budżet koliduje z ochroną kopii, `507 insufficient_storage` przy zbyt małej ilości wolnego miejsca, `500 internal_error` przy innym błędzie operacji. Jeśli transfer ZIP przerwie się po wysłaniu nagłówków, połączenie zostanie zamknięte.

Ręczne odtwarzanie i eksport na dowolną ścieżkę są dostępne przez CLI. [Instrukcje CLI, retencji i odtwarzania](../README.md#kopia-i-odtworzenie)


## Aktualizacje

Operacje wymagają aktywnej sesji właściciela. Token Bearer nie ma dostępu. Przy zapisach obowiązuje `X-HomeScore-User`. HTTP nie udostępnia poświadczeń, ścieżek, poleceń hosta ani ręcznego rollbacku.

| Metoda i trasa | Wejście | Odpowiedź 200 i skutki operacji |
| --- | --- | --- |
| `GET /api/admin/updates` | Bez parametrów | `currentVersion` i `currentCommit` z działającego buildu. Pole `online` wymaga świeżego sygnału hosta. `auto`, `checked`, `next`, `available`, `operation` opisują ostatni trwały stan. Kandydat to `{version,commit,digest}`. Daty w RFC 3339 lub null. |
| `POST /api/admin/updates/check` | Bez body | `{id,phase:"queued"}`. Zleca odczyt GitHub Releases. Nie instaluje. |
| `POST /api/admin/updates/install` | Wskazany kandydat `{version,commit,digest}` z odczytu | `{id,phase:"queued"}`. Host ponownie sprawdza wydanie i porównuje komplet pól. |
| `PUT /api/admin/updates/settings` | `{"enabled":false}` | `{id,phase:"queued"}`. Dotyczy okresowej instalacji. Okresowe sprawdzanie i tryb ręczny są dostępne także przy `false`. |

HTTP 200 na zapisie oznacza przyjęcie do kolejki. Odczytuj `operation.id` i `phase` statusu, aby poznać wynik. Identyczne oczekujące żądanie zwraca ten sam ID, konflikt zwraca `409 update_busy`. Jeżeli kandydat już się zmienił, serwer zwraca `409 update_changed`. Po przyjęciu pole `operation.message` opisuje błąd ponownej weryfikacji. Nie ponawiaj zapisu automatycznie po niejednoznacznym błędzie transportu. Porównaj stan operacji i potwierdzony cel. Brak świeżego sygnału hosta zwraca `503 updater_unavailable` przy próbie zapisu. Podczas wymiany obrazu API może zwrócić `503 service_updating` albo być czasowo nieosiągalne. Wszystkie istniejące operacje zachowują dotychczasowe ścieżki i model dostępu. [Protokół i procedury hosta](UPDATES.md).
