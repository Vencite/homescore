# Deployment i środowisko dev

## Dev w WSL

Docelowy tryb lokalny:

* PocketBase działa w Dockerze.
* Frontend działa lokalnie przez Vite.
* Hot reload frontendu działa bez kontenera.

## Dev przez `./dev.sh`

```bash
./dev.sh
```

Skrypt startuje PocketBase i frontend oraz wypisuje adresy usług.

## Docker Compose

Obecny Compose zawiera tylko usługę PocketBase. Frontend działa lokalnie przez Vite.

```bash
docker compose up -d pocketbase
```

Zatrzymanie:

```bash
docker compose down
```

## Lokalne porty

* Frontend: `5173`
* PocketBase: `8090`

Porty można nadpisać przez `.env`.

Endpointy PocketBase w dev:

* API health: `http://localhost:8090/api/health`
* Admin UI: `http://localhost:8090/_/`
* Root `http://localhost:8090/` może zwracać 404 i nie jest używany jako ekran startowy.

## PocketBase admin

PocketBase admin jest osobnym panelem technicznym. Konto superusera PocketBase nie jest kontem użytkownika HomeScore.

Pierwsze wejście:

1. Uruchom `./dev.sh`.
2. Otwórz `http://localhost:8090/_/`.
3. Przy pierwszym uruchomieniu utwórz konto superusera w panelu instalacyjnym.
4. PocketBase może wypisać w logach link instalacyjny z adresem `0.0.0.0:8080`; w przeglądarce użyj tego samego path pod `http://localhost:8090`.
5. Najprościej utworzyć albo nadpisać superusera z terminala:

```bash
docker compose exec pocketbase /pb/pocketbase superuser upsert EMAIL HASLO
```

Po etapie 4 migracje tworzą kolekcje aplikacyjne `users`, `households`, `household_members`, `rooms`, `task_categories`, `tasks`, `task_logs` i `weekly_goals`. Jeśli panel admina jest pusty poza kolekcjami systemowymi, sprawdź logi kontenera i uruchom ręcznie:

```bash
docker compose exec pocketbase /pb/pocketbase migrate up
```

Konta HomeScore tworzy się ręcznie w kolekcji `users`. Pierwsze gospodarstwo użytkownik tworzy po zalogowaniu w aplikacji.

## Dane PocketBase

Dane są lokalnie w:

```text
pocketbase/pb_data/
```

Katalog nie jest wersjonowany.

Migracje są wersjonowane w:

```text
pocketbase/pb_migrations/
```

Odtwarzanie modelu danych i checklistę weryfikacji reguł dostępu opisuje `docs/DATA_MODEL.md`.

## Homelab

Docelowo aplikacja będzie self-hosted w Dockerze. Domyślny tryb nie powinien wystawiać aplikacji publicznie.

Planowany dostęp:

* LAN,
* ewentualnie Tailscale,
* reverse proxy w późniejszym etapie.

## Reverse proxy

Reverse proxy nie jest częścią etapu 2. W późniejszym etapie można użyć Caddy, Nginx albo Traefik.

Produkcja musi mieć fallback SPA do `index.html` dla tras frontendu takich jak `/pomieszczenia` i `/historia`; inaczej odświeżenie deep linku zwróci 404.

## Backup

Backup nie jest częścią etapu 2.

Docelowo trzeba opisać:

* backup `pocketbase/pb_data`,
* zatrzymanie aplikacji przed prostym backupem plikowym,
* przywracanie backupu,
* ewentualny harmonogram backupów w homelabie.

## HTTPS

HTTPS nie jest wymagany w obecnym dev. Będzie potrzebny tylko, jeśli docelowy sposób dostępu tego wymaga.
