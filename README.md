# HomeScore

Prywatna aplikacja dla domowników. Wspólny katalog obowiązków, historia wykonań, statystyki i sugestie zadań w polskim interfejsie.

## Uruchomienie

Zainstaluj Docker z Compose v2. W katalogu repozytorium uruchom poniższe polecenie.

```bash
docker compose up -d --build
```

Otwórz [HomeScore](http://127.0.0.1:8080). Przy pierwszym uruchomieniu podaj nazwę gospodarstwa i utwórz konto administratora. Kolejne konta dodasz w **Ustawienia → Użytkownicy → Dodaj użytkownika**. Ekran logowania pojawia się po wylogowaniu lub wygaśnięciu sesji.

Serwer obsługuje API i interfejs pod jednym adresem. Baza `homescore.sqlite` znajduje się w nazwanym wolumenie `homescore-data` pod `/data`. Ponowne uruchomienie lub aktualizacja kontenera zachowuje wolumen.

Opcjonalne ustawienia są w [.env.example](.env.example). Domyślne wartości to `127.0.0.1:8080` i `Europe/Warsaw`. Przy dostępie z innych urządzeń udostępnij aplikację przez HTTPS i ustaw `HOMESCORE_SECURE_COOKIES=true`. Dokończ pierwszą konfigurację lokalnie przed udostępnieniem adresu innym urządzeniom.

## Wykonania i tygodnie

„Dodaj wykonanie” zapisuje zadanie z katalogu lub jednorazowy obowiązek. Domyślna data pochodzi z zegara serwera. Tydzień rozliczeniowy domyślnie obejmuje datę wykonania i można wybrać inny zakres tygodnia. Wpisy z przyszłą datą są planowane i zaczynają się liczyć w dniu wykonania. Cel tygodnia wynosi domyślnie 20 pkt na osobę. Do celu wchodzą tylko kwalifikowane punkty, a dodatkowy wynik pomija kategorię wybraną w ustawieniach punktacji.

`POST /api/completions` wymaga pola `idempotency_key` unikatowego dla świadomego zapisu danego użytkownika. Powtórzenie z tym samym kluczem i treścią używa istniejącego wpisu. Klucz zachowuje ważność po usunięciu wpisu. W uwierzytelnionych żądaniach zapisu nagłówek `X-HomeScore-User` musi odpowiadać identyfikatorowi otrzymanemu z `GET /api/session`.

Migracja 002 zachowuje wcześniejsze punkty i kategorię. Przypisuje zapisane wykonania do tygodnia obejmującego ich datę oraz zalicza je do celu, ponieważ poprzedni model nie przechowywał historycznej flagi i zaliczał wszystkie punkty.

## Katalog i sugestie

Zadanie może działać cyklicznie albo według potrzeby. Pomieszczenie, szacowany czas i minimalny odstęp są opcjonalne. Minimalny odstęp wywołuje ostrzeżenie z możliwością potwierdzenia zapisu. Zadania według potrzeby można oznaczyć do wykonania w menu zadania. Migracja 003 zachowuje dawne dane katalogu i historię. Typ i priorytet pozostają polami zgodności starszych rekordów i API.

`GET /api/tasks` zwraca stan wyliczony na podstawie ostatniego rzeczywistego wykonania w gospodarstwie. `GET /api/recommendations` zwraca ten sam ranking, z którego korzysta ekran Start. Parametr `minutes` przyjmuje 5, 15 albo 30 i uwzględnia wyłącznie zadania o znanym czasie w wybranym limicie. Po zapisie ostrzeżonym przez API kodem 422 wyślij to samo żądanie z `confirm_early: true`, jeśli użytkownik potwierdził zapis.

## API i integracje

Utwórz nazwany token w **Ustawienia → API i integracje**. Opcjonalne zakresy pozwalają zapisywać własne wykonania, zmieniać katalog lub ustawiać cele. Zapisz sekret w prywatnej konfiguracji klienta.

```bash
curl --fail-with-body -sS -H "Authorization: Bearer $TOKEN" "$BASE_URL/api/tasks"
```

[Dokumentacja REST API](docs/API.md) opisuje wszystkie trasy, uprawnienia i przykłady, także dla Hermesa.

## Telefon

Otwórz prywatny adres HTTPS. W Androidzie wybierz instalację aplikacji z menu przeglądarki, a w Safari na iOS wybierz **Udostępnij → Do ekranu początkowego**. HomeScore wymaga połączenia z domowym serwerem.

## Kopia i odtworzenie

Administrator znajdzie harmonogram, retencję i listę kopii w **Ustawienia → Kopie zapasowe**. Kliknij **Utwórz kopię teraz** albo **Pobierz ZIP** przy istniejącej kopii. Pobranie nie zapisuje dodatkowej kopii na serwerze. ZIP zawiera prywatne dane, skróty haseł i dane sesji. Archiwum jest niezaszyfrowane, dlatego przechowuj je z ograniczonym dostępem.

Domyślnie HomeScore tworzy kopię codziennie o **03:00 w strefie instancji**. Po przerwie nadrabia najwyżej ostatni zaległy termin. Zachowuje 14 kopii dziennych, 5 ręcznych i 3 sprzed aktualizacji, z łącznym budżetem 1 GiB i rezerwą wolnego miejsca 64 MiB. Limity i godzinę można zmienić w ustawieniach, a harmonogram wyłączyć. Jeśli ostatnia zweryfikowana kopia i przypięte kopie uniemożliwiają dotrzymanie budżetu, HomeScore zgłasza błąd. Budżet uwzględnia pliki bazy oraz rezerwę na metadane. Podczas tworzenia nowej kopii potrzebne jest także miejsce na plik tymczasowy.

Compose montuje osobny wolumen `homescore-backups` pod `/backups`. Aby użyć innego dysku, utwórz na nim prywatny katalog i ustaw jego bezwzględną ścieżkę w `HOMESCORE_BACKUP_VOLUME`. Na Linuksie możesz przygotować katalog tym poleceniem.

```bash
sudo install -d -m 700 -o 65532 -g 65532 /mnt/backup-disk/homescore
HOMESCORE_BACKUP_VOLUME=/mnt/backup-disk/homescore docker compose up -d --build
```

Po zmianie miejsca dotychczasowe kopie i ustawienia pozostają w poprzednim wolumenie. Domyślny wolumen na tym samym dysku nie chroni przed jego awarią. Poza Compose `HOMESCORE_BACKUP_DIR` wskazuje prywatny katalog poza katalogiem danych. Jego katalog nadrzędny musi istnieć. Domyślna ścieżka powstaje przez dopisanie `-backups` do ścieżki danych.

### Odtworzenie na świeżej instancji

Zapisz ZIP z interfejsu do prywatnego katalogu. Zatrzymaj zapisy przed przełączeniem instancji i zachowaj oryginalny wolumen. Przywracaj do nowego projektu Compose z osobnymi wolumenami danych i kopii. Podstaw ścieżkę ZIP-a w zmiennej `backup`. Używaj osobnego katalogu kopii przy każdym dalszym uruchomieniu projektu odtworzonego.

```bash
backup=/path/to/homescore-backup-20261202-030000.zip
HOMESCORE_BACKUP_VOLUME=homescore-backups docker compose -p homescore-restored run --rm --no-deps --build -T homescore restore - < "$backup"
docker compose stop homescore
HOMESCORE_BACKUP_VOLUME=homescore-backups docker compose -p homescore-restored up -d
```

CLI przyjmuje ścieżkę do ZIP-a albo `-` dla standardowego wejścia. Sprawdza format archiwum, SHA-256, integralność SQLite i zgodność migracji przed publikacją. Obsługuje maksymalnie 4 GiB nieskompresowanej bazy. Przekazanie ścieżki do ZIP-a pozwala uniknąć tymczasowego zapisu samego archiwum. CLI przyjmuje również wcześniejsze pliki SQLite. Ich integralność i schemat są sprawdzane bez manifestu. Ręczne odtwarzanie unieważnia sesje i tokeny API.

ZIP obejmuje katalog, wykonania, punkty, konta, awatary i ustawienia gospodarstwa z SQLite. Osobno zachowaj prywatną konfigurację instancji, w tym `.env`, strefę czasową, ustawienia HTTPS i montowania. Ustawienia harmonogramu i retencji są w `settings.json` w katalogu kopii. Możesz skonfigurować je ponownie albo przenieść ten plik podczas postoju z zachowaniem uprawnień 0600. Przed przełączeniem ruchu zaloguj się i sprawdź katalog, historię, punkty, domowników i ustawienia. W razie potrzeby zatrzymaj odtworzoną instancję i uruchom poprzedni projekt z jego wolumenem.

### Obsługa z CLI i integracja updatera

```bash
docker compose exec -T homescore homescore maintenance backup manual
docker compose exec -T homescore homescore maintenance backup pre-update
docker compose exec -T homescore homescore maintenance unpin ID
```

Zarządzana kopia wypisuje ID na standardowe wyjście, a szczegóły operacji kieruje na standardowe wyjście błędów. Kody wyjścia to `0` dla sukcesu, `1` dla błędu, `2` dla błędnego użycia i `3` dla pominięcia z powodu zajętej blokady. ID może pojawić się również przy kodzie `1`, jeśli zapisano zweryfikowaną kopię, a później zawiódł zapis statusu lub retencja. Wtedy updater powinien zatrzymać aktualizację i sprawdzić podaną kopię. Typ `pre-update` przypina kopię przy publikacji. Zwolnij ją poleceniem `maintenance unpin ID` po zakończeniu aktualizacji lub rollbacku. Identyfikator wskazuje pliki `ID/homescore.sqlite` i `ID/manifest.json` w katalogu kopii.

`homescore maintenance lock COMMAND [ARGS...]` trzyma wyłączną blokadę `.homescore-maintenance.lock` na tym samym lokalnym wolumenie danych. Hostowy updater musi wskazać katalogi tych samych wolumenów przez `HOMESCORE_DATA_DIR` i `HOMESCORE_BACKUP_DIR` oraz mieć uprawnienia użytkownika instancji. Uruchamiaj zagnieżdżone polecenia kopii i odpięcia bezpośrednio jako procesy potomne, z zachowaniem deskryptora 3 i zmiennej `HOMESCORE_MAINTENANCE_FD`. Przejście przez `docker exec` nie przekazuje tego deskryptora. Przed uruchomieniem procesu, który otworzy bazę i wykona migracje, zwolnij blokadę. Istniejący serwer może nadal obsługiwać zapisy podczas tworzenia snapshotu. Przed podmianą plików lub rollbackiem updater musi zatrzymać serwer i utrzymać blokadę do końca operacji na danych. Polecenie `restore` służy do odtwarzania ręcznego. Ścieżka rollbacku aktualizacji ma użyć dokładnego snapshotu bez zmian sesji i bez uruchamiania migracji nowszym binarium.

`maintenance update-event STAGE` zapisuje do wspólnego dziennika jeden ze statusów `started`, `succeeded`, `failed` i `rolled-back`. Hostowy updater powinien również ograniczać własne logi. HomeScore zapisuje redagowany dziennik w wolumenie danych, zachowując do 100 zdarzeń przez 30 dni. Administrator może go pobrać w **Ustawienia → Diagnostyka**. Pełne logi procesu są dostępne przez `docker compose logs homescore`, z rotacją do trzech plików po 10 MB.

Starsze polecenie `homescore backup DESTINATION` nadal eksportuje spójny i sprawdzony plik SQLite do podanej ścieżki. Ten eksport pozostaje poza zarządzaną listą i retencją.

Jeżeli masz dane starego prototypu w `pocketbase/pb_data/`, zachowaj cały katalog wraz z plikami PocketBase. Ten format wymaga osobnego importu do nowej bazy.

## Praca lokalna

Do pracy lokalnej potrzebujesz Go 1.26, Node.js 24 i npm. Polecenie uruchamia Vite z odświeżaniem zmian w interfejsie i przebudowuje backend przy zmianach w Go lub migracjach. Dane deweloperskie trafiają domyślnie do `.data/`.

```bash
./dev.sh

(cd backend && go test ./... && go build ./...)
(cd frontend && npm ci && npm run typecheck && npm run lint && npm test && npm run build)
docker compose config
```

Lokalny interfejs jest dostępny pod [127.0.0.1:5173](http://127.0.0.1:5173). Vite przekazuje żądania `/api` do procesu Go na porcie `HOMESCORE_PORT`.

## Kod

- `backend/cmd/homescore` uruchamia HTTP, składa moduły i serwuje build React.
- `backend/internal/auth` odpowiada za gospodarstwo, konta, profil i unieważnialne sesje. `database` utrzymuje migracje SQL, backup i odtwarzanie.
- `backend/internal/tasks` obsługuje katalog i liczy statusy zadań. `completions` zapisuje wykonania wraz z wartościami z katalogu w chwili zapisu. `scoring` liczy okresy i punktację, a `recommendations` szereguje sugestie. Interfejs pobiera te wyniki z uwierzytelnionego API.
- `frontend/src/features` zawiera ustawienia, konfigurację kont i elementy widoku tygodnia. `views` składa ekrany, `components` udostępnia współdzielone elementy, a `lib/api.ts` wykonuje żądania JSON.

Bieżący zakres prac jest opisany w [GitHub Issues](https://github.com/Vencite/homescore/issues).
