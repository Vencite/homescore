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

Kopię można wykonać w trakcie pracy. Polecenie tworzy samodzielny, spójny plik SQLite z bieżącymi danymi. Kopia zawiera prywatne dane i skróty haseł domowników.

```bash
backup="homescore-$(date +%Y%m%d-%H%M%S).sqlite"
docker compose exec -T homescore homescore backup "/data/$backup"
(umask 077; docker compose cp "homescore:/data/$backup" "./$backup")
```

Odtworzenie wymaga pustego wolumenu i unieważnia sesje i tokeny API z kopii. Poniżej nowy projekt Compose dostaje własny wolumen. Podstaw ścieżkę do właściwej kopii w zmiennej `backup`.

```bash
docker compose -p homescore-restored run --rm --no-deps --build -T homescore restore - < "$backup"
docker compose stop homescore
docker compose -p homescore-restored up -d
```

Po zalogowaniu sprawdź historię i katalog zadań. Od tej pory komendy dla odtworzonej instancji uruchamiaj z `-p homescore-restored`. Powrót do poprzedniego wolumenu jest możliwy po zatrzymaniu odtworzonej instancji i ponownym uruchomieniu pierwotnego projektu.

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
