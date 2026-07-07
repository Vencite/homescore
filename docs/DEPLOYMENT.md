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

Etap 1 Compose zawiera tylko usługę PocketBase.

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

PocketBase admin jest osobnym panelem technicznym. W etapie 2 nie jest jeszcze połączony z logowaniem do aplikacji HomeScore.

Pierwsze wejście:

1. Uruchom `./dev.sh`.
2. Otwórz `http://localhost:8090/_/`.
3. Przy pierwszym uruchomieniu utwórz konto superusera w panelu instalacyjnym.
4. Alternatywnie utwórz superusera z terminala:

```bash
docker compose exec pocketbase /pb/pocketbase superuser create EMAIL HASLO
```

Nie twórz jeszcze kolekcji aplikacyjnych. Model danych i reguły dostępu zaczynają się w późniejszych etapach.

## Dane PocketBase

Dane są lokalnie w:

```text
pocketbase/pb_data/
```

Katalog nie jest wersjonowany.

## Homelab

Docelowo aplikacja będzie self-hosted w Dockerze. Domyślny tryb nie powinien wystawiać aplikacji publicznie.

Planowany dostęp:

* LAN,
* ewentualnie Tailscale,
* reverse proxy w późniejszym etapie.

## Reverse proxy

Reverse proxy nie jest częścią etapu 1. W późniejszym etapie można użyć Caddy, Nginx albo Traefik.

## Backup

Backup nie jest częścią etapu 1.

Docelowo trzeba opisać:

* backup `pocketbase/pb_data`,
* zatrzymanie aplikacji przed prostym backupem plikowym,
* przywracanie backupu,
* ewentualny harmonogram backupów w homelabie.

## HTTPS

HTTPS nie jest wymagany w etapie 1. Będzie potrzebny tylko, jeśli docelowy sposób dostępu tego wymaga.
